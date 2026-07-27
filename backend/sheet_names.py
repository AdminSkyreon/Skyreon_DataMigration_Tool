from __future__ import annotations

from openpyxl.workbook.workbook import Workbook
from openpyxl.worksheet.worksheet import Worksheet

SOURCE_SHEET = "Source"
MAPPING_SHEET = "Mapping"
INSTRUCTIONS_SHEET = "Instructions"
LEGACY_MAPPING_SHEET = "Column Mapping"


def find_source_sheet(workbook: Workbook) -> Worksheet:
    if SOURCE_SHEET in workbook.sheetnames:
        return workbook[SOURCE_SHEET]
    raise ValueError(
        f"Source Excel file must contain a sheet named '{SOURCE_SHEET}'. "
        f"Found: {', '.join(workbook.sheetnames) or '(none)'}"
    )


def has_mapping_sheet(sheetnames: list[str]) -> bool:
    if MAPPING_SHEET in sheetnames or LEGACY_MAPPING_SHEET in sheetnames:
        return True
    return any("mapping" in name.lower() for name in sheetnames)


def find_mapping_sheet(workbook: Workbook) -> Worksheet:
    if MAPPING_SHEET in workbook.sheetnames:
        return workbook[MAPPING_SHEET]
    if LEGACY_MAPPING_SHEET in workbook.sheetnames:
        return workbook[LEGACY_MAPPING_SHEET]
    for name in workbook.sheetnames:
        if "mapping" in name.lower():
            return workbook[name]
    return workbook.active
