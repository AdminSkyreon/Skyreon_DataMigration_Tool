import io

import template as template_service
from openpyxl import Workbook, load_workbook


def test_contract_id_row_without_source():
    headers = (
        "Source Column Letter\tTarget Column Name*\tFlag\tData Type*\tRequired\t"
        "Default Value\tUnique\tPrimary Key\tPK Seed\tPK Step\tMax Length\tValue Mapping"
    ).split("\t")
    wb = Workbook()
    ws = wb.active
    ws.title = "Mapping"
    for index, header in enumerate(headers, start=1):
        ws.cell(3, index, header)
    values = ["", "CONTRACT_ID", "K", "number", "no", "ABC", "no", "no", "", "", "", ""]
    for index, value in enumerate(values, start=1):
        ws.cell(4, index, value)
    buffer = io.BytesIO()
    wb.save(buffer)
    parsed = template_service.parse_template_workbook(buffer.getvalue())
    column = parsed["columns"][0]
    assert column["target"] == "CONTRACT_ID"
    assert column["type"] == "number"
    assert column["default"] == "ABC"
    assert column["source_letter"] is None
    assert "reference_flag" not in column


def test_generate_and_parse_template_roundtrip():
    workbook_bytes = template_service.generate_template_workbook()
    parsed = template_service.parse_template_workbook(workbook_bytes)

    assert parsed["version"] == 1
    assert len(parsed["columns"]) == 5
    notes = next(column for column in parsed["columns"] if column["target"] == "Notes")
    assert notes["default"] == "ABC"
    source_id = next(column for column in parsed["columns"] if column["target"] == "SourceId")
    assert source_id["source_letter"] == "D"
    active = next(column for column in parsed["columns"] if column["target"] == "IsActive")
    assert active["value_map"] == "1=true;0=false"


def test_template_has_twelve_columns():
    assert len(template_service.TEMPLATE_COLUMNS) == 12
    assert list(template_service.SIMPLIFIED_TEMPLATE_KEYS) == [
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
    ]


def test_generated_workbook_uses_mapping_sheet_name():
    workbook_bytes = template_service.generate_template_workbook()
    workbook = load_workbook(io.BytesIO(workbook_bytes))
    assert "Mapping" in workbook.sheetnames
    assert "Instructions" in workbook.sheetnames


def test_legacy_integer_alias_parses_as_number():
    headers = (
        "Source Column Letter\tTarget Column Name*\tFlag\tData Type*\tRequired\t"
        "Default Value\tUnique\tPrimary Key\tPK Seed\tPK Step\tMax Length\tValue Mapping"
    ).split("\t")
    wb = Workbook()
    ws = wb.active
    ws.title = "Mapping"
    for index, header in enumerate(headers, start=1):
        ws.cell(3, index, header)
    values = ["A", "RecordId", "K", "integer", "yes", "", "no", "no", "", "", "", ""]
    for index, value in enumerate(values, start=1):
        ws.cell(4, index, value)
    buffer = io.BytesIO()
    wb.save(buffer)
    parsed = template_service.parse_template_workbook(buffer.getvalue())
    assert parsed["columns"][0]["type"] == "number"


def test_legacy_string_alias_parses_as_varchar2():
    headers = (
        "Source Column Letter\tTarget Column Name*\tFlag\tData Type*\tRequired\t"
        "Default Value\tUnique\tPrimary Key\tPK Seed\tPK Step\tMax Length\tValue Mapping"
    ).split("\t")
    wb = Workbook()
    ws = wb.active
    ws.title = "Mapping"
    for index, header in enumerate(headers, start=1):
        ws.cell(3, index, header)
    values = ["B", "Name", "", "string", "yes", "", "no", "no", "", "", "100", ""]
    for index, value in enumerate(values, start=1):
        ws.cell(4, index, value)
    buffer = io.BytesIO()
    wb.save(buffer)
    parsed = template_service.parse_template_workbook(buffer.getvalue())
    column = parsed["columns"][0]
    assert column["type"] == "varchar2"
    assert column["max_length"] == 100


def test_generated_workbook_has_dropdowns():
    workbook_bytes = template_service.generate_template_workbook()
    workbook = load_workbook(io.BytesIO(workbook_bytes))
    mapping = workbook["Mapping"]
    assert mapping.data_validations.dataValidation
    formulas = [dv.formula1 for dv in mapping.data_validations.dataValidation]
    assert any("number" in formula and "varchar2" in formula for formula in formulas)
    assert any("yes" in formula and "no" in formula for formula in formulas)
    assert any("K" in formula and "MIU" in formula for formula in formulas)
    assert "integer" not in "".join(formulas)
    assert "string" not in "".join(formulas)
