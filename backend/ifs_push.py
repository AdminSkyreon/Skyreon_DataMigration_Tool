from __future__ import annotations
import asyncio
import json
from pathlib import Path
from typing import Any, Optional
import httpx
import pandas as pd
from openpyxl import load_workbook
from ifs_auth import IFSAuthManager

ifs_push_jobs: dict[str, dict[str, Any]] = {}


def read_success_rows(file_path: Path) -> list[dict[str, Any]]:
    ext = file_path.suffix.lower()
    if ext == '.csv':
        df = pd.read_csv(file_path)
        return df.where(pd.notnull(df), None).to_dict(orient='records')

    workbook = load_workbook(file_path, data_only=True)
    try:
        sheet = workbook.active
        rows = sheet.iter_rows(values_only=True)
        headers = [str(cell).strip() if cell is not None else '' for cell in next(rows)]
        records: list[dict[str, Any]] = []
        for values in rows:
            record: dict[str, Any] = {}
            for header, value in zip(headers, values):
                if header and value is not None and str(value).strip() != '':
                    record[header] = value
            if record:
                records.append(record)
        return records
    finally:
        workbook.close()


def normalize_entity_set(entity_set: str) -> str:
    cleaned = entity_set.strip()
    if not cleaned.endswith("Set"):
        cleaned = f"{cleaned}Set"
    return cleaned




IFS_SERVER_MANAGED_FIELDS: set[str] = {
    # OData metadata
    "@odata.context", "@odata.etag", "@odata.type", "@odata.id",

    # IFS internal tracking (always server-generated)
    "luname", "keyref", "objgrants", "party",

    # Audit / status columns added by the migration tool itself
    "error", "row_status",

    # Read-only display-only fields
    "visibledatasubconstcolumn", "pictureid",

    # Navigation properties – these are sub-collection *links*, not columns.
    # Sending them in a POST body causes IFS to reject the whole request.
    "customerinfoaddresses",
    "customerinfocontacts",
    "communicationmethods",
    "messagesetups",
    "customerinvoicecompanies",
    "customerpayments",
    "customerprjrepcompanies",
    "custordcustomers",
    "customercreditinfoarray",
    "customercrminfoarray",
    "ourids",

    # *Ref fields are server-resolved lookup references – read-only
    "associationnoref",
    "corporateformref",
    "customertaxusagetyperef",
    "businessclassificationref",
}


def is_server_managed(field_name: str) -> bool:

    lower = field_name.lower().strip()

    if lower.startswith("@odata."):
        return True

    if lower.endswith("ref") and len(lower) > 3:
        return True

    return lower in IFS_SERVER_MANAGED_FIELDS


IFS_ENTITY_DEFAULTS: dict[str, dict[str, Any]] = {
    "CustomerInfoSet": {
        "PartyType": "Customer",
        "DefaultDomain": True,
        "IdentifierRefValidation": "None",
        "OneTime": False,
        "CustomerCategory": "Customer",
        "ValidDataProcessingPurpose": True,
    },
    "CustomerInfoAddress": {
        "PartyType": "Customer",
        "DefaultDomain": True,
    },
    "CustomerInfoAddressSet": {
        "PartyType": "Customer",
        "DefaultDomain": True,
    },
}



def build_ifs_payload(raw_row: dict[str, Any], entity_set: str = "CustomerInfoSet") -> dict[str, Any]:

    payload: dict[str, Any] = {}

    norm_set = normalize_entity_set(entity_set)
    defaults = IFS_ENTITY_DEFAULTS.get(norm_set, IFS_ENTITY_DEFAULTS.get(entity_set, {}))
    for def_key, def_val in defaults.items():
        payload[def_key] = def_val

    for key, value in raw_row.items():
        if not key or is_server_managed(key) or key.startswith("__"):
            continue

        if value is None or str(value).strip() == "" or str(value).lower() == "nan":
            continue

        bool_like_key = (
            key.lower().startswith("is")
            or "b2b" in key.lower()
            or "flag" in key.lower()
            or "domain" in key.lower()
            or "onetime" in key.lower()
            or "purpose" in key.lower()
            or "valid" in key.lower()
        )

        if isinstance(value, str) and bool_like_key:
            if value.lower() in ("true", "1", "yes", "y"):
                value = True
            elif value.lower() in ("false", "0", "no", "n"):
                value = False
        elif isinstance(value, (int, float)) and bool_like_key:
            value = bool(value)

        if hasattr(value, "strftime"):
            value = value.strftime("%Y-%m-%d")
        elif "date" in key.lower() and isinstance(value, str) and "T" in value:
            value = value.split("T")[0]

        payload[key] = value

    if "address" in entity_set.lower():
        if "CountryCode" in payload and "Country" not in payload:
            payload["Country"] = str(payload.pop("CountryCode")).strip()
        elif "CountryCode" in payload and "Country" in payload:
            payload.pop("CountryCode", None)
    elif norm_set == "CustomerInfoSet":
        if "Country" in payload and "CountryCode" not in payload:
            payload["CountryCode"] = str(payload["Country"]).strip()
        elif "CountryCode" in payload and "Country" not in payload:
            payload["Country"] = str(payload["CountryCode"]).strip()

    return payload



async def post_record_to_ifs(
    http_client: httpx.AsyncClient,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    row_idx: int = 1,
) -> tuple[bool, Optional[str]]:
    print(f"\n[IFS PUSH] Row {row_idx} → POST {url}")
    print(f"Payload: {json.dumps(payload, indent=2, default=str)}")

    try:
        response = await http_client.post(url, json=payload, headers=headers)
        print(f"[IFS PUSH] Row {row_idx} status: {response.status_code}")

        if response.status_code in (200, 201):
            return True, None

        error_msg = f"HTTP {response.status_code}"
        try:
            err_json = response.json().get("error", {})
            details = err_json.get("details", [])
            if details and isinstance(details, list) and details[0].get("message"):
                error_msg = details[0]["message"]
            elif err_json.get("message"):
                error_msg = err_json["message"]
            else:
                error_msg = response.text
        except Exception:
            error_msg = response.text

        print(f"[IFS PUSH] Row {row_idx} rejection: {error_msg}")
        return False, error_msg

    except Exception as exc:
        print(f"[IFS PUSH] Row {row_idx} exception: {exc}")
        return False, str(exc)



async def execute_ifs_push(
    job_id: str,
    auth_manager: IFSAuthManager,
    base_url: str,
    projection: str,
    entity_set: str,          # already normalised by the endpoint before calling this
    success_file_path: Path,
) -> None:
    push_state = ifs_push_jobs.setdefault(job_id, {
        "status": "pushing",
        "total_rows": 0,
        "pushed_count": 0,
        "failed_count": 0,
        "push_errors": [],
        "error_message": None,
    })

    try:
        rows = read_success_rows(success_file_path)
        push_state["total_rows"] = len(rows)
        print(f"\n[IFS PUSH] Job {job_id}: {len(rows)} rows to push → {projection}/{entity_set}")

        if not rows:
            push_state["status"] = "completed"
            return

        token = await auth_manager.get_token()
        target_url = f"{base_url.strip().rstrip('/')}/{projection}/{entity_set}"
        print(f"[IFS PUSH] Target URL: {target_url}")

        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

        async with httpx.AsyncClient(timeout=30.0) as http_client:
            for idx, raw_row in enumerate(rows, start=1):
                payload = build_ifs_payload(raw_row, entity_set=entity_set)

                # Smart sub-entity routing in IFS Projections (e.g. CustomerInfoSet(CustomerId='...')/CustomerInfoAddresses)
                row_url = target_url
                if "address" in entity_set.lower() and payload.get("CustomerId"):
                    cust_id = payload["CustomerId"]
                    row_url = f"{base_url.strip().rstrip('/')}/{projection}/CustomerInfoSet(CustomerId='{cust_id}')/CustomerInfoAddresses"

                success, error_msg = await post_record_to_ifs(
                    http_client=http_client,
                    url=row_url,
                    headers=headers,
                    payload=payload,
                    row_idx=idx,
                )

                if success:
                    push_state["pushed_count"] += 1
                else:
                    push_state["failed_count"] += 1
                    push_state["push_errors"].append({
                        "row_index": idx,
                        "payload": payload,
                        "error_message": error_msg,
                    })

                await asyncio.sleep(0.02)

        print(
            f"[IFS PUSH] Job {job_id} done. "
            f"OK={push_state['pushed_count']}  FAIL={push_state['failed_count']}"
        )
        push_state["status"] = "completed"

    except Exception as exc:
        print(f"[IFS PUSH] Job {job_id} fatal error: {exc}")
        push_state["status"] = "failed"
        push_state["error_message"] = str(exc)