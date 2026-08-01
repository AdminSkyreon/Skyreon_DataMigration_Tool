from __future__ import annotations

import csv
import io
import json
import math
import re
import shutil
import time
import uuid
import zipfile
from datetime import date, datetime
from pathlib import Path
from typing import Any, Iterator

import pandas as pd
from openpyxl import Workbook, load_workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font, PatternFill

import template as template_service
from models import SchemaDefinition
from sheet_names import SOURCE_SHEET, find_source_sheet, has_mapping_sheet
from validation import (
    active_columns,
    normalize_schema_columns,
    register_unique_values,
    target_column_names,
    transform_row,
    validate_row,
)

BASE_DIR = Path(__file__).resolve().parent
UPLOADS_DIR = BASE_DIR / "tmp" / "uploads"
CHUNK_SIZE = 5000
SAMPLE_ROWS = 5
CSV_OUTPUT_THRESHOLD = 500_000
EXCEL_ROW_LIMIT = 1_048_576
MAX_UPLOAD_BYTES = 500 * 1024 * 1024
ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls"}
JOB_TTL_SECONDS = 3600
XLSX_HEADER_FILL = PatternFill(start_color="C6EFCE", end_color="C6EFCE", fill_type="solid")
XLSX_HEADER_FONT = Font(bold=True)


def ensure_directories() -> None:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def cleanup_old_artifacts(max_age_seconds: int = JOB_TTL_SECONDS) -> None:
    if not UPLOADS_DIR.exists():
        return
    cutoff = time.time() - max_age_seconds
    for item in UPLOADS_DIR.iterdir():
        try:
            if item.stat().st_mtime < cutoff:
                if item.is_dir():
                    shutil.rmtree(item, ignore_errors=True)
                else:
                    item.unlink(missing_ok=True)
        except OSError:
            continue


def new_id() -> str:
    return str(uuid.uuid4())


def validate_upload_file(filename: str, file_size: int) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Only .csv, .xlsx, and .xls files are supported.")
    if file_size > MAX_UPLOAD_BYTES:
        raise ValueError(f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)}MB upload limit.")
    return ext


def sanitize_value(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    if value is pd.NaT:
        return None
    if isinstance(value, pd.Timestamp):
        if pd.isna(value):
            return None
        return value.to_pydatetime().isoformat()
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date) and not isinstance(value, datetime):
        return value.isoformat()
    if hasattr(value, "item"):
        try:
            return value.item()
        except (ValueError, AttributeError):
            pass
    return value


def read_sample_dataframe(file_path: Path, ext: str, nrows: int = SAMPLE_ROWS) -> pd.DataFrame:
    if ext == ".csv":
        return pd.read_csv(file_path, nrows=nrows)
    if ext == ".xls":
        return pd.read_excel(file_path, sheet_name=SOURCE_SHEET, nrows=nrows, engine="xlrd")
    return pd.read_excel(file_path, sheet_name=SOURCE_SHEET, nrows=nrows, engine="openpyxl")


def count_csv_rows(file_path: Path) -> int:
    total = 0
    for chunk in pd.read_csv(file_path, chunksize=CHUNK_SIZE):
        total += len(chunk)
    return total


def count_xlsx_rows(file_path: Path) -> int:
    workbook = load_workbook(file_path, read_only=True, data_only=True)
    try:
        sheet = find_source_sheet(workbook)
        total = 0
        for idx, _ in enumerate(sheet.iter_rows(values_only=True)):
            if idx == 0:
                continue
            total += 1
        return total
    finally:
        workbook.close()


def count_total_rows(file_path: Path, ext: str) -> int:
    if ext == ".csv":
        return count_csv_rows(file_path)
    if ext == ".xls":
        df = pd.read_excel(file_path, sheet_name=SOURCE_SHEET, engine="xlrd")
        return len(df)
    return count_xlsx_rows(file_path)


def dataframe_to_records(df: pd.DataFrame) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for row in df.to_dict(orient="records"):
        records.append({str(k): sanitize_value(v) for k, v in row.items()})
    return records


def try_parse_embedded_mapping(
    file_path: Path,
    ext: str,
) -> list[dict[str, Any]] | None:
    if ext != ".xlsx":
        return None
    workbook = load_workbook(file_path, read_only=True)
    try:
        if not has_mapping_sheet(workbook.sheetnames):
            return None
    finally:
        workbook.close()
    try:
        parsed = template_service.parse_template_workbook(file_path.read_bytes())
    except ValueError:
        return None
    columns = parsed.get("columns") or []
    return columns if columns else None


def parse_upload(
    file_path: Path,
    ext: str,
) -> tuple[list[str], list[dict[str, Any]], int, list[dict[str, Any]] | None]:
    try:
        sample_df = read_sample_dataframe(file_path, ext, nrows=SAMPLE_ROWS)
    except ValueError as exc:
        raise ValueError(str(exc)) from exc
    except Exception as exc:
        if ext in {".xlsx", ".xls"}:
            raise ValueError(
                f"Could not read source file. Excel files must contain a sheet named '{SOURCE_SHEET}'."
            ) from exc
        raise
    columns = [str(name) for name in sample_df.columns]
    sample_rows = dataframe_to_records(sample_df)
    row_count = count_total_rows(file_path, ext)
    mapping_columns = try_parse_embedded_mapping(file_path, ext)
    return columns, sample_rows, row_count, mapping_columns


def schema_to_dicts(schema: SchemaDefinition) -> list[dict[str, Any]]:
    return [column.model_dump() for column in schema.columns]


def choose_output_format(row_count: int) -> str:
    return "csv" if row_count >= CSV_OUTPUT_THRESHOLD else "xlsx"


def classify_error(error_message: str) -> str:
    lower = error_message.lower()
    if "required field" in lower:
        return "Required field missing"
    if "duplicate value" in lower:
        return "Duplicate value"
    if "length" in lower or "max length" in lower:
        return "Length violation"
    if "enum" in lower or "allowed" in lower:
        return "Enum violation"
    if "special character" in lower or "disallowed character" in lower:
        return "Special character violation"
    if "expected" in lower:
        return "Type mismatch"
    return "Other validation error"


def iter_csv_rows(file_path: Path) -> Iterator[dict[str, Any]]:
    for chunk in pd.read_csv(file_path, chunksize=CHUNK_SIZE):
        for row in chunk.to_dict(orient="records"):
            yield {str(k): sanitize_value(v) for k, v in row.items()}


def iter_xlsx_rows(file_path: Path) -> Iterator[dict[str, Any]]:
    workbook = load_workbook(file_path, read_only=True, data_only=True)
    try:
        sheet = find_source_sheet(workbook)
        rows = sheet.iter_rows(values_only=True)
        headers = [str(cell) if cell is not None else "" for cell in next(rows)]
        for values in rows:
            row_dict: dict[str, Any] = {}
            for header, value in zip(headers, values):
                row_dict[header] = sanitize_value(value)
            yield row_dict
    finally:
        workbook.close()


def iter_file_rows(file_path: Path, ext: str) -> Iterator[dict[str, Any]]:
    if ext == ".csv":
        yield from iter_csv_rows(file_path)
        return
    if ext == ".xls":
        df = pd.read_excel(file_path, sheet_name=SOURCE_SHEET, engine="xlrd")
        for row in df.to_dict(orient="records"):
            yield {str(k): sanitize_value(v) for k, v in row.items()}
        return
    yield from iter_xlsx_rows(file_path)


class CsvStreamWriter:
    def __init__(self, path: Path, headers: list[str]) -> None:
        self.path = path
        self.headers = headers
        self._file = path.open("w", newline="", encoding="utf-8")
        self._writer = csv.DictWriter(self._file, fieldnames=headers, extrasaction="ignore")
        self._writer.writeheader()

    def write_row(self, row: dict[str, Any]) -> None:
        self._writer.writerow({key: row.get(key) for key in self.headers})

    def close(self) -> None:
        self._file.close()


class XlsxStreamWriter:
    def __init__(self, path: Path, headers: list[str]) -> None:
        self.path = path
        self.headers = headers
        self.workbook = Workbook(write_only=True)
        self.sheet = self.workbook.create_sheet("Sheet1")
        styled_headers: list[WriteOnlyCell] = []
        for header in headers:
            cell = WriteOnlyCell(self.sheet, value=header)
            cell.font = XLSX_HEADER_FONT
            cell.fill = XLSX_HEADER_FILL
            styled_headers.append(cell)
        self.sheet.append(styled_headers)
        self.row_count = 0

    def write_row(self, row: dict[str, Any]) -> None:
        if self.row_count >= EXCEL_ROW_LIMIT:
            raise ValueError("Excel row limit exceeded; use CSV output for large files.")
        self.sheet.append([row.get(header) for header in self.headers])
        self.row_count += 1

    def close(self) -> None:
        self.workbook.save(self.path)


def create_output_writer(path: Path, headers: list[str], output_format: str):
    if output_format == "csv":
        return CsvStreamWriter(path, headers)
    return XlsxStreamWriter(path, headers)


def process_migration(job_id: str, jobs: dict[str, dict[str, Any]]) -> None:
    job = jobs.get(job_id)
    if not job:
        return

    success_writer = None
    error_writer = None

    try:
        file_path = Path(job["source_file_path"])
        ext = job["file_ext"]
        schema_columns = normalize_schema_columns(job["schema"])
        output_format = job["output_format"]
        job_dir = file_path.parent

        success_name = f"success.{output_format}"
        error_name = f"errors.{output_format}"
        success_path = job_dir / success_name
        error_path = job_dir / error_name

        job["status"] = "processing"
        job["processed_rows"] = 0
        job["success_count"] = 0
        job["error_count"] = 0
        job["error_breakdown"] = {}

        target_headers = target_column_names(schema_columns)
        source_headers = job.get("source_columns") or []
        error_headers = [*source_headers, "Error"]

        success_writer = create_output_writer(success_path, target_headers, output_format)
        error_writer = create_output_writer(error_path, error_headers, output_format)

        unique_trackers: dict[str, set[Any]] = {
            column["target"]: set()
            for column in active_columns(schema_columns)
            if column.get("unique")
        }
        pk_state: dict[str, dict[str, int]] = {}
        run_date = date.today()
        for row in iter_file_rows(file_path, ext):
            row_errors = validate_row(
                row, schema_columns, unique_trackers, source_headers, run_date
            )
            job["processed_rows"] += 1

            if row_errors:
                error_record = {header: row.get(header) for header in source_headers}
                error_record["Error"] = "; ".join(row_errors)
                error_writer.write_row(error_record)
                job["error_count"] += 1
                for message in row_errors:
                    category = classify_error(message)
                    job["error_breakdown"][category] = job["error_breakdown"].get(category, 0) + 1
            else:
                register_unique_values(
                    row, schema_columns, unique_trackers, source_headers, run_date
                )
                success_writer.write_row(
                    transform_row(row, schema_columns, pk_state, source_headers, run_date)
                )
                job["success_count"] += 1

            if job["processed_rows"] % CHUNK_SIZE == 0:
                save_job_meta(job_id, job)

        success_writer.close()
        error_writer.close()

        job["success_output_path"] = str(success_path)
        job["error_output_path"] = str(error_path)
        job["status"] = "completed"
        save_job_meta(job_id, job)
    except Exception as exc:
        job["status"] = "failed"
        job["error_message"] = str(exc)
        save_job_meta(job_id, job)
        if success_writer is not None:
            try:
                success_writer.close()
            except Exception:
                pass
        if error_writer is not None:
            try:
                error_writer.close()
            except Exception:
                pass


def save_job_meta(job_id: str, job: dict[str, Any]) -> None:
    job_dir = UPLOADS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    serializable = {**job}
    serializable["error_breakdown"] = dict(job.get("error_breakdown", {}))
    (job_dir / "job.json").write_text(json.dumps(serializable, indent=2), encoding="utf-8")


def load_job_meta(job_id: str) -> dict[str, Any] | None:
    meta_path = UPLOADS_DIR / job_id / "job.json"
    if not meta_path.exists():
        return None
    try:
        return json.loads(meta_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def get_or_load_job(job_id: str, jobs: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    job = jobs.get(job_id)
    if job:
        return job
    loaded = load_job_meta(job_id)
    if loaded:
        jobs[job_id] = loaded
        return loaded
    return None


def create_zip_download(success_path: Path, error_path: Path) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        if success_path.exists():
            archive.write(success_path, arcname=success_path.name)
        if error_path.exists():
            archive.write(error_path, arcname=error_path.name)
    buffer.seek(0)
    return buffer.getvalue()
