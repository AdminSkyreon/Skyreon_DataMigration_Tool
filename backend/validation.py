"""Pure validation and transformation logic for migration rows."""

from __future__ import annotations

import math
from datetime import date, datetime
from typing import Any

STRING_TYPES = frozenset({"varchar", "varchar2"})

_TYPE_ALIASES = {
    "int": "number",
    "integer": "number",
    "text": "varchar2",
    "str": "varchar2",
    "string": "varchar2",
}


def normalize_data_type(data_type: str) -> str:
    normalized = data_type.strip().lower()
    return _TYPE_ALIASES.get(normalized, normalized)


def is_string_like_type(data_type: str) -> bool:
    return normalize_data_type(data_type) in STRING_TYPES


def effective_allow_special_chars(column: dict[str, Any]) -> bool:
    data_type = normalize_data_type(column.get("type", "varchar2"))
    if data_type == "varchar2":
        return True
    if data_type == "varchar":
        return False
    return True


def column_letter_to_index(letter: str) -> int:
    normalized = letter.strip().upper()
    if not normalized or not normalized.isalpha():
        return -1
    index = 0
    for char in normalized:
        index = index * 26 + (ord(char) - 64)
    return index - 1


def _value_map_lookup_key(value: Any) -> str:
    if is_null(value):
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return str(value).strip()
    if isinstance(value, int):
        return str(value)
    return str(value).strip()


def apply_value_map(value: Any, value_map: str) -> Any:
    """Map source values using rules like ``1=true;0=false``."""
    if not value_map or not value_map.strip():
        return value
    lookup = _value_map_lookup_key(value)
    for part in value_map.split(";"):
        part = part.strip()
        if not part or "=" not in part:
            continue
        src, dst = part.split("=", 1)
        src_key = src.strip()
        if src_key.lower() in {"true", "false"}:
            src_key = src_key.lower()
        if src_key == lookup:
            return dst.strip()
    return value


def resolve_column_value(
    row: dict[str, Any],
    column: dict[str, Any],
    source_columns: list[str] | None,
) -> Any:
    source = column.get("source")
    raw_value = row.get(source) if source else None
    value_map = column.get("value_map")

    if not is_null(raw_value) and value_map:
        return apply_value_map(raw_value, value_map)

    return raw_value


def is_null(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, float) and math.isnan(value):
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def sanitize_default_value(value: Any) -> Any:
    """Strip SQL-style wrapping quotes from template default values."""
    if value is None or not isinstance(value, str):
        return value
    text = value.strip()
    if not text:
        return text
    if len(text) >= 2 and text[0] == text[-1] and text[0] in {"'", '"'}:
        return text[1:-1]
    if text.startswith("'") and not text.endswith("'"):
        return text[1:]
    if text.endswith("'") and not text.startswith("'"):
        return text[:-1]
    return text


def effective_default(column: dict[str, Any]) -> Any:
    default = column.get("default")
    if default is None:
        return None
    return sanitize_default_value(default)


DYNAMIC_DATE_TOKENS = frozenset(
    {"sysdate", "sys_date", "today", "current_date", "current date", "now"}
)


def resolve_default_value(
    column: dict[str, Any],
    run_date: date | None = None,
) -> Any:
    """Resolve template default, including dynamic tokens like SYSDATE."""
    default = effective_default(column)
    if default is None or not isinstance(default, str):
        return default
    token = default.strip().lower()
    if token not in DYNAMIC_DATE_TOKENS:
        return default
    today = (run_date or date.today()).isoformat()
    data_type = normalize_data_type(column.get("type", "varchar2"))
    if data_type == "date" or is_string_like_type(data_type):
        return today
    return default


def _parse_enum_values(column: dict[str, Any]) -> list[str]:
    raw = column.get("enum_values")
    if raw is None:
        return []
    if isinstance(raw, list):
        return [str(v).strip() for v in raw if str(v).strip()]
    return [part.strip() for part in str(raw).split(",") if part.strip()]


def _check_special_chars(text: str, column: dict[str, Any]) -> str | None:
    allowed_special = column.get("allowed_special_chars") or ""
    if allowed_special:
        allowed = set(allowed_special)
        for char in text:
            if char.isalnum() or char.isspace() or char in allowed:
                continue
            return f"contains disallowed character '{char}'"
        return None
    if effective_allow_special_chars(column):
        return None
    for char in text:
        if not (char.isalnum() or char.isspace()):
            return f"contains special character '{char}'"
    return None


def coerce_value(value: Any, column: dict[str, Any]) -> Any:
    data_type = normalize_data_type(column["type"])

    if is_string_like_type(data_type):
        if is_null(value):
            return None
        return str(value).strip()

    if data_type == "number":
        if is_null(value):
            return None
        if isinstance(value, bool):
            raise ValueError("expected number, got boolean")
        if isinstance(value, int):
            return value
        if isinstance(value, float):
            if value.is_integer():
                return int(value)
            raise ValueError(f"expected number, got '{value}'")
        text = str(value).strip()
        if text.isdigit() or (text.startswith("-") and text[1:].isdigit()):
            return int(text)
        raise ValueError(f"expected number, got '{value}'")

    if data_type == "decimal":
        if is_null(value):
            return None
        if isinstance(value, bool):
            raise ValueError("expected decimal, got boolean")
        return float(value)

    if data_type == "date":
        if is_null(value):
            return None
        if isinstance(value, datetime):
            return value.date().isoformat()
        if isinstance(value, date):
            return value.isoformat()
        text = str(value).strip()
        for fmt in (
            "%Y-%m-%d",
            "%d-%m-%Y",
            "%m-%d-%Y",
            "%m/%d/%Y",
            "%d/%m/%Y",
            "%Y/%m/%d",
            "%d.%m.%Y",
            "%Y.%m.%d",
            "%d-%b-%Y",
            "%d %b %Y",
            "%d-%B-%Y",
            "%d %B %Y",
        ):
            try:
                return datetime.strptime(text, fmt).date().isoformat()
            except ValueError:
                continue
        try:
            parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return parsed.date().isoformat()
        except ValueError:
            pass
        raise ValueError(f"expected date, got '{value}'")

    if data_type == "boolean":
        if is_null(value):
            return None
        if isinstance(value, bool):
            return value
        text = str(value).strip().lower()
        if text in {"true", "1", "yes", "y", "t"}:
            return True
        if text in {"false", "0", "no", "n", "f"}:
            return False
        raise ValueError(f"expected boolean, got '{value}'")

    if data_type == "enum":
        if is_null(value):
            return None
        return str(value).strip()

    raise ValueError(f"unsupported type: {data_type}")


def _validate_string(value: str, column: dict[str, Any], target: str) -> list[str]:
    errors: list[str] = []
    max_length = column.get("max_length")
    if max_length is not None and len(value) > max_length:
        errors.append(f"{target}: length {len(value)} exceeds max length {max_length}")
    special_error = _check_special_chars(value, column)
    if special_error:
        errors.append(f"{target}: {special_error}")
    return errors


def validate_row(
    row: dict[str, Any],
    schema_columns: list[dict[str, Any]],
    unique_trackers: dict[str, set[Any]] | None = None,
    source_columns: list[str] | None = None,
    run_date: date | None = None,
) -> list[str]:
    """Validate a single source row against schema rules."""
    errors: list[str] = []
    trackers = unique_trackers if unique_trackers is not None else {}

    for column in schema_columns:
        target = column["target"]
        source = column.get("source")
        required = column.get("required", False)
        default = resolve_default_value(column, run_date)
        is_pk = column.get("is_pk", False)

        if is_pk:
            continue

        value = resolve_column_value(row, column, source_columns)

        if is_null(value):
            if default is not None and str(default).strip() != "":
                value = default
            elif required and source:
                errors.append(f"{target}: required field is empty")
                continue
            else:
                continue

        try:
            coerced = coerce_value(value, column)
        except (ValueError, TypeError) as exc:
            errors.append(f"{target}: {exc}")
            continue

        if coerced is None:
            continue

        if is_string_like_type(normalize_data_type(column["type"])):
            errors.extend(_validate_string(str(coerced), column, target))
        elif normalize_data_type(column["type"]) == "enum":
            allowed = _parse_enum_values(column)
            if allowed and str(coerced) not in allowed:
                errors.append(f"{target}: value '{coerced}' is not in allowed enum values")

        if column.get("unique") and coerced is not None:
            seen = trackers.setdefault(target, set())
            if coerced in seen:
                errors.append(f"{target}: duplicate value '{coerced}'")

    return errors


def register_unique_values(
    row: dict[str, Any],
    schema_columns: list[dict[str, Any]],
    unique_trackers: dict[str, set[Any]],
    source_columns: list[str] | None = None,
    run_date: date | None = None,
) -> None:
    for column in schema_columns:
        if not column.get("unique") or column.get("is_pk"):
            continue
        target = column["target"]
        default = resolve_default_value(column, run_date)
        value = resolve_column_value(row, column, source_columns)
        if is_null(value) and default is not None and str(default).strip() != "":
            value = default
        try:
            coerced = coerce_value(value, column)
        except (ValueError, TypeError):
            continue
        if coerced is not None:
            unique_trackers.setdefault(target, set()).add(coerced)


def transform_row(
    row: dict[str, Any],
    schema_columns: list[dict[str, Any]],
    pk_state: dict[str, dict[str, int]] | None = None,
    source_columns: list[str] | None = None,
    run_date: date | None = None,
) -> dict[str, Any]:
    transformed: dict[str, Any] = {}
    pk_counters = pk_state if pk_state is not None else {}

    for column in schema_columns:
        target = column["target"]
        default = resolve_default_value(column, run_date)
        is_pk = column.get("is_pk", False)

        if is_pk:
            state = pk_counters.setdefault(
                target,
                {"seed": column.get("seed", 1), "step": column.get("step", 1), "count": 0},
            )
            transformed[target] = state["seed"] + state["count"] * state["step"]
            state["count"] += 1
            continue

        value = resolve_column_value(row, column, source_columns)
        if is_null(value) and default is not None and str(default).strip() != "":
            value = default

        transformed[target] = coerce_value(value, column)

    return transformed


def normalize_schema_columns(schema_columns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized_columns: list[dict[str, Any]] = []
    for column in schema_columns:
        updated = dict(column)
        updated["type"] = normalize_data_type(str(column.get("type", "varchar2")))
        normalized_columns.append(updated)
    return normalized_columns


def active_columns(schema_columns: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return list(schema_columns)


def target_column_names(schema_columns: list[dict[str, Any]]) -> list[str]:
    return [column["target"] for column in active_columns(schema_columns)]
