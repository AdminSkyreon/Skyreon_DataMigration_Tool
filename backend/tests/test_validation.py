import pytest

from validation import coerce_value, is_null, transform_row, validate_row


def col(**kwargs):
    base = {
        "source": "field",
        "target": "field",
        "type": "varchar2",
        "required": False,
        "unique": False,
        "is_pk": False,
    }
    base.update(kwargs)
    return base


def test_is_null():
    assert is_null(None) is True
    assert is_null(float("nan")) is True
    assert is_null("") is True
    assert is_null("  ") is True
    assert is_null("hello") is False
    assert is_null(0) is False


def test_required_field():
    errors = validate_row({"field": ""}, [col(required=True)])
    assert any("required field is empty" in e for e in errors)


def test_default_value_allows_empty():
    errors = validate_row(
        {"field": ""},
        [col(required=True, default="active")],
    )
    assert errors == []


def test_default_value_strips_sql_quotes():
    errors = validate_row(
        {"field": ""},
        [col(type="varchar2", default="'FALSE'")],
    )
    assert errors == []


def test_sanitize_default_value():
    from validation import sanitize_default_value

    assert sanitize_default_value("'FALSE'") == "FALSE"
    assert sanitize_default_value("'FR-43'") == "FR-43"
    assert sanitize_default_value("814300'") == "814300"
    assert sanitize_default_value("27/07/2026") == "27/07/2026"


def test_sysdate_default_for_date_column():
    from datetime import date

    run_date = date(2026, 7, 27)
    errors = validate_row(
        {"field": ""},
        [col(type="date", default="SYSDATE")],
        run_date=run_date,
    )
    assert errors == []
    row = transform_row(
        {"field": ""},
        [col(type="date", default="sysdate")],
        run_date=run_date,
    )
    assert row["field"] == "2026-07-27"


def test_number_type_mismatch():
    errors = validate_row({"field": "ABC"}, [col(type="number")])
    assert any("expected number" in e for e in errors)


def test_varchar_max_length():
    errors = validate_row(
        {"field": "abcdefghij"},
        [col(type="varchar2", max_length=5)],
    )
    assert any("exceeds max length" in e for e in errors)


def test_special_chars_blocked_for_varchar():
    errors = validate_row(
        {"field": "hello@world"},
        [col(type="varchar")],
    )
    assert any("special character" in e for e in errors)


def test_special_chars_allowed_for_varchar2():
    errors = validate_row({"field": "hello@world"}, [col(type="varchar2")])
    assert errors == []


def test_allowed_special_chars_whitelist():
    errors = validate_row(
        {"field": "hello@world"},
        [col(type="varchar", allowed_special_chars="@")],
    )
    assert errors == []


def test_enum_membership():
    errors = validate_row(
        {"field": "X"},
        [col(type="enum", enum_values=["A", "B"])],
    )
    assert any("enum" in e.lower() for e in errors)


def test_unique_duplicate():
    trackers = {"field": {"first"}}
    errors = validate_row({"field": "first"}, [col(unique=True)], trackers)
    assert any("duplicate value" in e for e in errors)


def test_pk_column_skips_source_validation():
    errors = validate_row({"id": "not-a-number"}, [col(source="id", target="id", type="number", is_pk=True)])
    assert errors == []


def test_transform_row_pk_generation():
    schema = [
        col(source="name", target="name", type="varchar2"),
        col(source=None, target="id", type="number", is_pk=True, seed=10, step=5),
    ]
    transformed = transform_row({"name": "Alice"}, schema)
    assert transformed["name"] == "Alice"
    assert transformed["id"] == 10

    transformed2 = transform_row({"name": "Bob"}, schema, {"id": {"seed": 10, "step": 5, "count": 1}})
    assert transformed2["id"] == 15


def test_transform_row_applies_default_and_types():
    row = {
        "id": "42",
        "active": "yes",
        "amount": "12.5",
        "created": "2024-01-15",
        "status": "",
    }
    schema = [
        col(source="id", target="id", type="number", required=True),
        col(source="active", target="active", type="boolean"),
        col(source="amount", target="amount", type="decimal"),
        col(source="created", target="created", type="date"),
        col(source="status", target="status", type="varchar2", required=True, default="unknown"),
    ]
    transformed = transform_row(row, schema)
    assert transformed["id"] == 42
    assert transformed["active"] is True
    assert transformed["amount"] == 12.5
    assert transformed["created"] == "2024-01-15"
    assert transformed["status"] == "unknown"


def test_coerce_value_boolean():
    assert coerce_value("yes", col(type="boolean")) is True
    assert coerce_value("no", col(type="boolean")) is False


def test_number_type_coercion():
    assert coerce_value("42", col(type="number")) == 42


def test_value_map_one_zero_to_boolean():
    schema = [
        col(
            source="Active",
            target="IsActive",
            type="boolean",
            value_map="1=true;0=false",
        )
    ]
    assert transform_row({"Active": 1}, schema)["IsActive"] is True
    assert transform_row({"Active": 0}, schema)["IsActive"] is False
    assert transform_row({"Active": "1"}, schema)["IsActive"] is True
