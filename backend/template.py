from __future__ import annotations

import io
import re
from typing import Any, Optional

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.worksheet import Worksheet
from validation import sanitize_default_value

DATA_TYPE_OPTIONS = [
    "number",
    "varchar",
    "varchar2",
    "decimal",
    "date",
    "boolean",
    "enum",
]
VALID_DATA_TYPES = frozenset(DATA_TYPE_OPTIONS)
YES_NO_OPTIONS = ["yes", "no"]
FLAG_OPTIONS = ["K", "MIU", "IU"]
FLAG_REFERENCE: list[tuple[str, str]] = [
    ("K", "Primary Key"),
    ("MIU", "Must Update or Insert"),
    ("IU", "Insert Update"),
]
MAPPING_DATA_ROWS = 500

from sheet_names import INSTRUCTIONS_SHEET, MAPPING_SHEET, find_mapping_sheet

SIMPLIFIED_TEMPLATE_KEYS = (
    "source_letter",
    "target_column",
    "reference_flag",
    "data_type",
    "required",
    "default_value",
    "unique",
    "is_pk",
    "seed",
    "step",
    "max_length",
    "value_map",
)


def _field(
    key: str,
    header: str,
    required: bool,
    description: str,
    example: str = "",
    when: str = "",
) -> dict[str, Any]:
    return {
        "key": key,
        "header": header,
        "required": required,
        "description": description,
        "example": example,
        "when": when,
    }


TEMPLATE_COLUMNS: list[dict[str, Any]] = [
    _field("source_letter", "Source Column Letter", False, "Optional Excel column letter (A, B, D).", "D", "When source has this column."),
    _field("target_column", "Target Column Name", True, "Output column name.", "CustomerName", "Always."),
    _field("reference_flag", "Flag", False, "Reference only (K, MIU, IU). Not used in migration.", "IU", "Optional notes."),
    _field("data_type", "Data Type", True, "number, varchar, varchar2, decimal, date, boolean, enum.", "varchar2", "Always."),
    _field("required", "Required", False, "yes = value required when mapped.", "no", "Optional."),
    _field("default_value", "Default Value", False, "Used when source is empty. Use SYSDATE or TODAY for current date on date columns.", "SYSDATE", "Optional."),
    _field("unique", "Unique", False, "yes = no duplicates allowed.", "no", "Optional."),
    _field("is_pk", "Primary Key", False, "yes = auto-generate IDs.", "no", "Optional."),
    _field("seed", "PK Seed", False, "Start ID when Primary Key = yes.", "1", "With Primary Key."),
    _field("step", "PK Step", False, "ID increment when Primary Key = yes.", "1", "With Primary Key."),
    _field("max_length", "Max Length", False, "Max characters for text types.", "100", "Text types."),
    _field("value_map", "Value Mapping", False, "Convert values, e.g. 1=true;0=false.", "1=true;0=false", "Optional."),
]

YES_NO_FIELD_KEYS = ("required", "unique", "is_pk")


def _empty_sample_row(**overrides: Any) -> dict[str, Any]:
    row = {field["key"]: "" for field in TEMPLATE_COLUMNS}
    row.update({"required": "no", "unique": "no", "is_pk": "no"})
    row.update(overrides)
    return row


SAMPLE_ROWS: list[dict[str, Any]] = [
    _empty_sample_row(source_letter="A", target_column="RecordId", reference_flag="K", data_type="number", required="yes"),
    _empty_sample_row(source_letter="B", target_column="Name", reference_flag="MIU", data_type="varchar2", required="yes", max_length="100"),
    _empty_sample_row(source_letter="D", target_column="SourceId", reference_flag="IU", data_type="number", required="yes"),
    _empty_sample_row(source_letter="C", target_column="IsActive", data_type="boolean", value_map="1=true;0=false"),
    _empty_sample_row(target_column="Notes", data_type="varchar2", default_value="ABC", max_length="2000"),
]
HEADER_FILL = PatternFill("solid", fgColor="1F4E79")
REQUIRED_FILL = PatternFill("solid", fgColor="FFF2CC")
OPTIONAL_FILL = PatternFill("solid", fgColor="E2EFDA")
HEADER_FONT = Font(bold=True, color="FFFFFF")
BOLD = Font(bold=True)


def _style_header_row(sheet: Worksheet, row: int, column_count: int) -> None:
    for col in range(1, column_count + 1):
        cell = sheet.cell(row=row, column=col)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)


def _autosize_columns(sheet: Worksheet, max_width: int = 48) -> None:
    for column_cells in sheet.columns:
        letter = get_column_letter(column_cells[0].column)
        length = max(len(str(cell.value or "")) for cell in column_cells)
        sheet.column_dimensions[letter].width = min(max(length + 2, 12), max_width)


def _write_instructions_sheet(sheet: Worksheet) -> None:
    sheet["A1"] = "Skyreon Data Migration — Target Template Guide"
    sheet["A1"].font = Font(bold=True, size=14)
    sheet.merge_cells("A1:E1")

    instructions = [
        "",
        "How to use this file:",
        "1. Add one row per target column on the 'Mapping' sheet.",
        "2. Required columns: Target Column Name and Data Type only.",
        "3. Source Column Letter is optional — fill it only when your source file has that column.",
        "4. No source? Leave Source Column Letter blank — the target column still appears in output (blank).",
        "5. Data Type column has a dropdown — click the cell to pick a type.",
        "6. Primary Key = yes only when you need auto-generated IDs (no source column needed).",
        "7. Max Length applies to text types (varchar, varchar2).",
        "8. Value Mapping: use 1=true;0=false when source column has codes to convert.",
        "9. Default Value is used when the source cell is empty.",
        "",
        "Flag reference (optional — for your notes only, not used in migration):",
    ]
    for idx, line in enumerate(instructions, start=2):
        sheet.cell(row=idx, column=1, value=line)

    flag_row = len(instructions) + 2
    sheet.cell(row=flag_row, column=1, value="Code")
    sheet.cell(row=flag_row, column=2, value="Meaning")
    _style_header_row(sheet, flag_row, 2)
    for offset, (code, meaning) in enumerate(FLAG_REFERENCE, start=1):
        row = flag_row + offset
        sheet.cell(row=row, column=1, value=code)
        sheet.cell(row=row, column=2, value=meaning)

    start_row = flag_row + len(FLAG_REFERENCE) + 2
    sheet.cell(row=start_row - 1, column=1, value="Field reference:")
    headers = ["Field", "Required", "Description", "Example", "When to use"]
    for col, header in enumerate(headers, start=1):
        sheet.cell(row=start_row, column=col, value=header)
    _style_header_row(sheet, start_row, len(headers))

    for offset, field in enumerate(TEMPLATE_COLUMNS, start=1):
        row = start_row + offset
        required_label = "Yes" if field["required"] else "No"
        sheet.cell(row=row, column=1, value=field["header"])
        req_cell = sheet.cell(row=row, column=2, value=required_label)
        req_cell.fill = REQUIRED_FILL if field["required"] else OPTIONAL_FILL
        sheet.cell(row=row, column=3, value=field["description"])
        sheet.cell(row=row, column=4, value=field["example"])
        sheet.cell(row=row, column=5, value=field["when"])
        for col in range(1, 6):
            sheet.cell(row=row, column=col).alignment = Alignment(wrap_text=True, vertical="top")

    _autosize_columns(sheet, max_width=60)
    sheet.freeze_panes = f"A{start_row + 1}"


def _column_index(key: str) -> int:
    for index, field in enumerate(TEMPLATE_COLUMNS, start=1):
        if field["key"] == key:
            return index
    raise KeyError(key)


def _list_validation(options: list[str], allow_blank: bool = True) -> DataValidation:
    return DataValidation(
        type="list",
        formula1=f'"{",".join(options)}"',
        allow_blank=allow_blank,
        showDropDown=False,
        showErrorMessage=True,
        errorTitle="Invalid value",
        error="Choose a value from the dropdown list.",
    )


def _apply_mapping_validations(sheet: Worksheet, header_row: int) -> None:
    first_row = header_row + 1
    last_row = header_row + MAPPING_DATA_ROWS

    type_col = get_column_letter(_column_index("data_type"))
    type_validation = _list_validation(DATA_TYPE_OPTIONS, allow_blank=False)
    type_validation.add(f"{type_col}{first_row}:{type_col}{last_row}")
    sheet.add_data_validation(type_validation)

    for key in YES_NO_FIELD_KEYS:
        col = get_column_letter(_column_index(key))
        yes_no_validation = _list_validation(YES_NO_OPTIONS)
        yes_no_validation.add(f"{col}{first_row}:{col}{last_row}")
        sheet.add_data_validation(yes_no_validation)

    flag_col = get_column_letter(_column_index("reference_flag"))
    flag_validation = _list_validation(FLAG_OPTIONS)
    flag_validation.add(f"{flag_col}{first_row}:{flag_col}{last_row}")
    sheet.add_data_validation(flag_validation)


def _write_mapping_sheet(sheet: Worksheet) -> None:
    sheet["A1"] = "Fill one row per target column. Only Target Column Name* and Data Type* are required."
    sheet["A1"].font = BOLD
    sheet.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(TEMPLATE_COLUMNS))
    sheet["A2"] = "Source Column Letter is optional — leave blank for target columns with no source (output will be blank)."
    sheet["A2"].font = Font(italic=True, color="666666")
    sheet.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(TEMPLATE_COLUMNS))

    header_row = 4
    for col, field in enumerate(TEMPLATE_COLUMNS, start=1):
        label = f"{field['header']}*" if field["required"] else field["header"]
        sheet.cell(row=header_row, column=col, value=label)
    _style_header_row(sheet, header_row, len(TEMPLATE_COLUMNS))

    for row_offset, sample in enumerate(SAMPLE_ROWS, start=1):
        row = header_row + row_offset
        for col, field in enumerate(TEMPLATE_COLUMNS, start=1):
            sheet.cell(row=row, column=col, value=sample.get(field["key"], ""))

    _apply_mapping_validations(sheet, header_row)
    sheet.freeze_panes = f"A{header_row + 1}"
    _autosize_columns(sheet)


def generate_template_workbook() -> bytes:
    workbook = Workbook()
    mapping_sheet = workbook.active
    mapping_sheet.title = MAPPING_SHEET
    _write_mapping_sheet(mapping_sheet)

    instructions_sheet = workbook.create_sheet(INSTRUCTIONS_SHEET, 0)
    _write_instructions_sheet(instructions_sheet)

    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _cell_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _normalize_data_type(value: str) -> str:
    aliases = {
        "number": "number",
        "num": "number",
        "int": "number",
        "integer": "number",
        "float": "decimal",
        "double": "decimal",
        "decimal": "decimal",
        "text": "varchar2",
        "str": "varchar2",
        "string": "varchar2",
        "varchar": "varchar",
        "varchar2": "varchar2",
        "date": "date",
        "datetime": "date",
        "bool": "boolean",
        "boolean": "boolean",
        "enum": "enum",
    }
    return aliases.get(value.lower(), value.lower())


def _parse_bool(value: Any, default: bool = False) -> bool:
    text = _cell_str(value).lower()
    if not text:
        return default
    return text in {"yes", "y", "true", "1", "on"}


def _parse_optional_int(value: Any) -> Optional[int]:
    text = _cell_str(value)
    if not text:
        return None
    try:
        return int(float(text))
    except ValueError:
        return None


def _normalize_header(value: Any) -> str:
    text = _cell_str(value).lower()
    text = re.sub(r"[^a-z0-9]+", "_", text)
    return text.strip("_")


def _resolve_header_key(normalized: str) -> str:
    aliases = {
        "source_column_letter": "source_letter",
        "source_letter": "source_letter",
        "target_column_name": "target_column",
        "target_column": "target_column",
        "target": "target_column",
        "flag": "reference_flag",
        "flags": "reference_flag",
        "reference_flag": "reference_flag",
        "data_type": "data_type",
        "type": "data_type",
        "default": "default_value",
        "default_value": "default_value",
        "primary_key_auto_id": "is_pk",
        "primary_key": "is_pk",
        "is_pk": "is_pk",
        "pk_seed": "seed",
        "pk_step": "step",
        "allowed_values_enum": "enum_values",
        "enum_values": "enum_values",
        "value_mapping": "value_map",
        "value_map": "value_map",
    }
    return aliases.get(normalized, normalized)


def _build_header_map(sheet: Worksheet, header_row: int) -> dict[str, int]:
    mapping: dict[str, int] = {}
    for col in range(1, sheet.max_column + 1):
        raw = sheet.cell(row=header_row, column=col).value
        if raw is None:
            continue
        normalized = _normalize_header(str(raw).replace("*", ""))
        if normalized:
            mapping[normalized] = col

    resolved: dict[str, int] = {}
    for header, col in mapping.items():
        resolved[_resolve_header_key(header)] = col
    return resolved


def _row_value(sheet: Worksheet, row: int, header_map: dict[str, int], key: str) -> Any:
    col = header_map.get(key)
    if not col:
        return None
    return sheet.cell(row=row, column=col).value


def _build_column_dict(
    sheet: Worksheet,
    row: int,
    header_map: dict[str, int],
    target: str,
    source_letter: str,
    data_type: str,
) -> dict[str, Any]:
    enum_raw = _cell_str(_row_value(sheet, row, header_map, "enum_values"))
    enum_values = enum_raw if enum_raw else None

    return {
        "source": None,
        "source_letter": source_letter or None,
        "target": target,
        "type": data_type,
        "required": _parse_bool(_row_value(sheet, row, header_map, "required")),
        "unique": _parse_bool(_row_value(sheet, row, header_map, "unique")),
        "is_pk": _parse_bool(_row_value(sheet, row, header_map, "is_pk")),
        "seed": _parse_optional_int(_row_value(sheet, row, header_map, "seed")) or 1,
        "step": _parse_optional_int(_row_value(sheet, row, header_map, "step")) or 1,
        "default": sanitize_default_value(
            _cell_str(_row_value(sheet, row, header_map, "default_value")) or None
        ),
        "value_map": _cell_str(_row_value(sheet, row, header_map, "value_map")) or None,
        "enum_values": enum_values,
        "max_length": _parse_optional_int(_row_value(sheet, row, header_map, "max_length")),
    }


def parse_template_workbook(content: bytes) -> dict[str, Any]:
    workbook = load_workbook(io.BytesIO(content), data_only=True)
    sheet = find_mapping_sheet(workbook)

    header_row = 1
    for row in range(1, min(10, sheet.max_row + 1)):
        normalized_cells = []
        for col in range(1, sheet.max_column + 1):
            raw = sheet.cell(row=row, column=col).value
            if raw in (None, ""):
                continue
            normalized_cells.append(
                _resolve_header_key(_normalize_header(str(raw).replace("*", "")))
            )
        if "target_column" in normalized_cells and "data_type" in normalized_cells:
            header_row = row
            break

    header_map = _build_header_map(sheet, header_row)
    required_keys = {"target_column", "data_type"}
    missing = [key for key in required_keys if key not in header_map]
    if missing:
        labels = ", ".join(field["header"] for field in TEMPLATE_COLUMNS if field["key"] in missing)
        raise ValueError(f"Template is missing required columns: {labels}")

    columns: list[dict[str, Any]] = []
    for row in range(header_row + 1, sheet.max_row + 1):
        target = _cell_str(_row_value(sheet, row, header_map, "target_column"))
        source_letter = _cell_str(_row_value(sheet, row, header_map, "source_letter")).upper()
        data_type = _normalize_data_type(_cell_str(_row_value(sheet, row, header_map, "data_type")))

        if not target and not source_letter and not data_type:
            continue
        if not target:
            raise ValueError(f"Row {row}: Target Column Name is required.")
        if not data_type:
            raise ValueError(f"Row {row}: Data Type is required.")
        if data_type not in VALID_DATA_TYPES:
            raise ValueError(
                f"Row {row}: Invalid Data Type '{data_type}'. "
                "Use number, varchar, varchar2, decimal, date, boolean, or enum."
            )

        columns.append(
            _build_column_dict(sheet, row, header_map, target, source_letter, data_type)
        )

    if not columns:
        raise ValueError("Template has no mapping rows. Add at least one row on the Mapping sheet.")

    template_name = None
    if "Instructions" in workbook.sheetnames:
        template_name = "Target mapping template"

    return {"version": 1, "name": template_name, "columns": columns}
