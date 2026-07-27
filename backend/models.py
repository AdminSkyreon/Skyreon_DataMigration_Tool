from __future__ import annotations

from typing import Any, Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator

DataType = Literal["varchar", "varchar2", "number", "decimal", "date", "boolean", "enum"]

_TYPE_ALIASES = {
    "int": "number",
    "integer": "number",
    "text": "varchar2",
    "str": "varchar2",
    "string": "varchar2",
}
JobStatus = Literal["pending", "processing", "completed", "failed"]
OutputFormat = Literal["csv", "xlsx"]


class SchemaColumn(BaseModel):
    source: Optional[str] = None
    source_letter: Optional[str] = None
    target: str
    type: DataType
    required: bool = False
    unique: bool = False
    is_pk: bool = False
    seed: int = 1
    step: int = 1
    default: Optional[str] = None
    max_length: Optional[int] = None
    value_map: Optional[str] = None
    enum_values: Optional[Union[list[str], str]] = None

    @field_validator("type", mode="before")
    @classmethod
    def normalize_type(cls, value: Any) -> Any:
        if isinstance(value, str):
            normalized = value.strip().lower()
            return _TYPE_ALIASES.get(normalized, normalized)
        return value


class SchemaDefinition(BaseModel):
    columns: list[SchemaColumn]


class UploadResponse(BaseModel):
    upload_id: str
    filename: str
    columns: list[str]
    sample_rows: list[dict[str, Any]]
    row_count: int
    mapping_columns: Optional[list[SchemaColumn]] = None
    has_embedded_mapping: bool = False


class MigrateResponse(BaseModel):
    job_id: str


class ErrorBreakdown(BaseModel):
    error_type: str
    count: int


class MigrateStatusResponse(BaseModel):
    job_id: str
    status: JobStatus
    total_rows: int
    processed_rows: int
    success_count: int
    error_count: int
    output_format: OutputFormat = "csv"
    error_breakdown: list[ErrorBreakdown] = Field(default_factory=list)
    error_message: Optional[str] = None


class TemplateParseResponse(BaseModel):
    version: int = 1
    name: Optional[str] = None
    columns: list[SchemaColumn]


class DatabaseConnectionRequest(BaseModel):
    server: str
    database: str
    username: Optional[str] = None
    password: Optional[str] = None
    trusted_connection: bool = False


class DatabaseTableRequest(DatabaseConnectionRequest):
    table: str
    where_clause: Optional[str] = None


class DatabaseTablesResponse(BaseModel):
    tables: list[str]


class DatabaseColumnsResponse(BaseModel):
    columns: list[str]
