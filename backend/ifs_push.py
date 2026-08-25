from __future__ import annotations
import asyncio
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


IFS_ENTITY_DEFAULTS: dict[str, dict[str, Any]] = {
    "CustomerInfoSet": {
        "PartyType": "Customer",
        "DefaultDomain": True,
        "IdentifierRefValidation": "None",
        "OneTime": False,
        "CustomerCategory": "Customer",
        "ValidDataProcessingPurpose": True,
    }
}


IFS_EXCLUDED_FIELDS = {
    "luname", "keyref", "Objgrants", "Party", "Error", "row_status",
    "VisibleDataSubConstColumn", "PictureId", "@odata.context", "@odata.etag"
}

def clean_ifs_payload(raw_row: dict[str, Any], entity_set: str = "CustomerInfoSet") -> dict[str, Any]:
    payload: dict[str, Any] = {}
    
    defaults = IFS_ENTITY_DEFAULTS.get(entity_set, {})

    for def_key, def_val in defaults.items():
        payload[def_key] = def_val

    for key, value in raw_row.items():
        if not key or key in IFS_EXCLUDED_FIELDS or key.startswith("__"):
            continue
        if value is None or str(value).strip() == "" or str(value).lower() == "nan":
            continue
        
        if isinstance(value, str):
            if value.lower() in ("true", "1", "yes", "y"):
                if key.lower().startswith("is") or "b2b" in key.lower() or "flag" in key.lower() or "domain" in key.lower() or "onetime" in key.lower() or "purpose" in key.lower():
                    value = True

            elif value.lower() in ("false", "0", "no", "n"):
                if key.lower().startswith("is") or "b2b" in key.lower() or "flag" in key.lower() or "domain" in key.lower() or "onetime" in key.lower() or "purpose" in key.lower():
                    value = False

        elif isinstance(value, (int, float)) and (
            key.lower().startswith("is") or "b2b" in key.lower() or "domain" in key.lower() or "onetime" in key.lower()
        ):
            value = bool(value)


        if hasattr(value, "strftime"):
            value = value.strftime("%Y-%m-%d")
        elif isinstance(value, str) and "T" in value:
            value = value.split("T")[0]

        payload[key] = value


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
) -> tuple[bool, Optional[str]]:
    
    try:
        response = await http_client.post(url, json=payload, headers=headers)
        if response.status_code in (200, 201):
            return True, None
        error_msg = response.text

        try:
            err_json = response.json()
            error_msg = (
                err_json.get('error', {}).get('message')
                or err_json.get('message')
                or response.text
            )
        except Exception as e:
            print(e)
            pass
        return False, f'HTTP {response.status_code}: {error_msg}'
    
    except Exception as exc:
        return False, str(exc)


async def execute_ifs_push(
    job_id: str,
    auth_manager: IFSAuthManager,
    base_url: str,
    projection: str,
    entity_set: str,
    success_file_path: Path,
) -> None:
    
    push_state = ifs_push_jobs.setdefault(job_id, {
        'status': 'pushing',
        'total_rows': 0,
        'pushed_count': 0,
        'failed_count': 0,
        'push_errors': [],
        'error_message': None,
    })

    try:
        rows = read_success_rows(success_file_path)
        push_state['total_rows'] = len(rows)
        
        if not rows:
            push_state['status'] = 'completed'
            return

        token = await auth_manager.get_token()
        clean_base = base_url.strip().rstrip('/')
        target_url = f'{clean_base}/{projection}/{entity_set}'

        headers = {
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        }

        async with httpx.AsyncClient(timeout=30.0) as http_client:
            for idx, raw_row in enumerate(rows, start=1):
                payload = clean_ifs_payload(raw_row, entity_set=entity_set)
                
                success, error_msg = await post_record_to_ifs(
                    http_client=http_client,
                    url=target_url,
                    headers=headers,
                    payload=payload,
                )

                if success:
                    push_state['pushed_count'] += 1
                else:
                    push_state['failed_count'] += 1
                    push_state['push_errors'].append({
                        'row_index': idx,
                        'payload': payload,
                        'error_message': error_msg,
                    })

                await asyncio.sleep(0.02)

        push_state['status'] = 'completed'
    except Exception as exc:
        push_state['status'] = 'failed'
        push_state['error_message'] = str(exc)