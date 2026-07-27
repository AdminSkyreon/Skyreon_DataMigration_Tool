from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pandas as pd

from services import SAMPLE_ROWS, dataframe_to_records, sanitize_value

TABLE_NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$")
WHERE_FORBIDDEN = re.compile(
    r"\b(DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|EXEC|EXECUTE|TRUNCATE|MERGE|GRANT|REVOKE)\b",
    re.IGNORECASE,
)


class DatabaseConnectionError(Exception):
    pass


def _import_pyodbc():
    try:
        import pyodbc
    except ImportError as exc:
        raise DatabaseConnectionError(
            "Database support requires pyodbc and unixODBC. "
            "Install with: pip install pyodbc && brew install unixodbc"
        ) from exc
    return pyodbc


def build_connection_string(
    server: str,
    database: str,
    username: str | None = None,
    password: str | None = None,
    trusted_connection: bool = False,
) -> str:
    server = server.strip()
    database = database.strip()
    if not server or not database:
        raise DatabaseConnectionError("Server and database are required.")

    if trusted_connection:
        return (
            "DRIVER={ODBC Driver 18 for SQL Server};"
            f"SERVER={server};DATABASE={database};"
            "Trusted_Connection=yes;TrustServerCertificate=yes;"
        )

    if not username or password is None:
        raise DatabaseConnectionError("Username and password are required for SQL authentication.")

    return (
        "DRIVER={ODBC Driver 18 for SQL Server};"
        f"SERVER={server};DATABASE={database};"
        f"UID={username};PWD={password};TrustServerCertificate=yes;"
    )


def _connect(connection_string: str):
    pyodbc = _import_pyodbc()
    try:
        return pyodbc.connect(connection_string, timeout=15)
    except Exception as exc:
        raise DatabaseConnectionError(str(exc)) from exc


def validate_where_clause(where_clause: str | None) -> str | None:
    if not where_clause or not where_clause.strip():
        return None
    cleaned = where_clause.strip()
    if ";" in cleaned or "--" in cleaned or "/*" in cleaned:
        raise DatabaseConnectionError("WHERE clause cannot contain ';' or comments.")
    if WHERE_FORBIDDEN.search(cleaned):
        raise DatabaseConnectionError("WHERE clause contains forbidden keywords.")
    return cleaned


def _qualify_table_name(table: str) -> str:
    table = table.strip()
    if not TABLE_NAME_PATTERN.match(table):
        raise DatabaseConnectionError("Invalid table name. Use schema.table or table.")
    if "." in table:
        schema, name = table.split(".", 1)
        return f"[{schema}].[{name}]"
    return f"[{table}]"


def list_tables(connection_string: str) -> list[str]:
    query = (
        "SELECT TABLE_SCHEMA, TABLE_NAME "
        "FROM INFORMATION_SCHEMA.TABLES "
        "WHERE TABLE_TYPE = 'BASE TABLE' "
        "ORDER BY TABLE_SCHEMA, TABLE_NAME"
    )
    with _connect(connection_string) as conn:
        cursor = conn.cursor()
        cursor.execute(query)
        return [f"{schema}.{name}" for schema, name in cursor.fetchall()]


def list_columns(connection_string: str, table: str) -> list[str]:
    qualified = _qualify_table_name(table)
    schema_name, table_name = (
        table.split(".", 1) if "." in table else ("dbo", table)
    )
    query = (
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS "
        "WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? "
        "ORDER BY ORDINAL_POSITION"
    )
    with _connect(connection_string) as conn:
        cursor = conn.cursor()
        cursor.execute(query, schema_name, table_name)
        columns = [row[0] for row in cursor.fetchall()]
        if not columns:
            raise DatabaseConnectionError(f"No columns found for table '{table}'.")
        return columns


def _build_select_query(table: str, where_clause: str | None) -> str:
    qualified = _qualify_table_name(table)
    query = f"SELECT * FROM {qualified}"
    if where_clause:
        query += f" WHERE {where_clause}"
    return query


def preview_table(
    connection_string: str,
    table: str,
    where_clause: str | None = None,
) -> tuple[list[str], list[dict[str, Any]], int]:
    where_sql = validate_where_clause(where_clause)
    query = _build_select_query(table, where_sql)
    try:
        df = pd.read_sql(query, _connect(connection_string))
    except Exception as exc:
        raise DatabaseConnectionError(f"Failed to read table: {exc}") from exc

    columns = [str(name) for name in df.columns]
    sample_df = df.head(SAMPLE_ROWS)
    sample_rows = dataframe_to_records(sample_df)
    return columns, sample_rows, len(df)


def export_table_to_csv(
    connection_string: str,
    table: str,
    output_path: Path,
    where_clause: str | None = None,
) -> tuple[list[str], list[dict[str, Any]], int]:
    where_sql = validate_where_clause(where_clause)
    query = _build_select_query(table, where_sql)
    try:
        df = pd.read_sql(query, _connect(connection_string))
    except Exception as exc:
        raise DatabaseConnectionError(f"Failed to export table: {exc}") from exc

    df = df.apply(lambda col: col.map(sanitize_value))
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(output_path, index=False)

    columns = [str(name) for name in df.columns]
    sample_rows = dataframe_to_records(df.head(SAMPLE_ROWS))
    return columns, sample_rows, len(df)
