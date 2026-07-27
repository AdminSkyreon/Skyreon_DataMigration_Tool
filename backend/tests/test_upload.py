from pathlib import Path

import services
from openpyxl import Workbook
from sheet_names import MAPPING_SHEET, SOURCE_SHEET


def _write_source_sheet(workbook: Workbook) -> None:
    sheet = workbook.create_sheet(SOURCE_SHEET)
    sheet.append(["Codice", "Descrizione", "Cod Client"])
    sheet.append(["1", "Contract A", "C001"])
    sheet.append(["2", "Contract B", "C002"])


def _write_mapping_sheet(workbook: Workbook) -> None:
    sheet = workbook.create_sheet(MAPPING_SHEET)
    sheet.cell(4, 1, "Source Column Letter")
    sheet.cell(4, 2, "Target Column Name*")
    sheet.cell(4, 4, "Data Type*")
    sheet.cell(4, 6, "Default Value")
    sheet.cell(5, 1, "B")
    sheet.cell(5, 2, "Name")
    sheet.cell(5, 4, "varchar2")
    sheet.cell(6, 1, "C")
    sheet.cell(6, 2, "CustomerId")
    sheet.cell(6, 4, "varchar2")
    sheet.cell(7, 2, "Status")
    sheet.cell(7, 4, "varchar2")
    sheet.cell(7, 6, "Active")


def test_parse_upload_reads_source_and_embedded_mapping(tmp_path: Path):
    workbook = Workbook()
    default_sheet = workbook.active
    workbook.remove(default_sheet)
    _write_source_sheet(workbook)
    _write_mapping_sheet(workbook)
    file_path = tmp_path / "workbook.xlsx"
    workbook.save(file_path)

    columns, sample_rows, row_count, mapping = services.parse_upload(file_path, ".xlsx")

    assert columns == ["Codice", "Descrizione", "Cod Client"]
    assert row_count == 2
    assert sample_rows[0]["Descrizione"] == "Contract A"
    assert mapping is not None
    assert len(mapping) == 3
    name = next(item for item in mapping if item["target"] == "Name")
    assert name["source_letter"] == "B"
    status = next(item for item in mapping if item["target"] == "Status")
    assert status["default"] == "Active"
    assert status["source_letter"] is None


def test_parse_upload_without_mapping_sheet_returns_none_mapping(tmp_path: Path):
    workbook = Workbook()
    default_sheet = workbook.active
    default_sheet.title = SOURCE_SHEET
    default_sheet.append(["A", "B"])
    default_sheet.append(["1", "2"])
    file_path = tmp_path / "source_only.xlsx"
    workbook.save(file_path)

    _, _, _, mapping = services.parse_upload(file_path, ".xlsx")
    assert mapping is None
