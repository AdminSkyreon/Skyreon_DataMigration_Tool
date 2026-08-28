from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response

import database_source
import services
import template as template_service
from models import (
    DatabaseColumnsResponse,
    DatabaseConnectionRequest,
    DatabaseTableRequest,
    DatabaseTablesResponse,
    ErrorBreakdown,
    MigrateResponse,
    MigrateStatusResponse,
    SchemaDefinition,
    TemplateParseResponse,
    UploadResponse,
)
from state import jobs, uploads

from pydantic import BaseModel
from ifs_auth import IFSAuthManager, IFSAuthError
from ifs_schema import fetch_ifs_schema

ALLOWED_ORIGIN_REGEX = r"http://(localhost|127\.0\.0\.1)(:\d+)?"


@asynccontextmanager
async def lifespan(_: FastAPI):
    services.ensure_directories()
    services.cleanup_old_artifacts()
    yield


app = FastAPI(title="Skyreon Data Migration Tool", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=ALLOWED_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


def require_upload(upload_id: str) -> dict:
    upload = uploads.get(upload_id)
    if not upload:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return upload


def require_job(job_id: str) -> dict:
    job = services.get_or_load_job(job_id, jobs)
    if not job:
        raise HTTPException(status_code=404, detail="Migration job not found.")
    return job


def _connection_string(request: DatabaseConnectionRequest) -> str:
    try:
        return database_source.build_connection_string(
            server=request.server,
            database=request.database,
            username=request.username,
            password=request.password,
            trusted_connection=request.trusted_connection,
        )
    except database_source.DatabaseConnectionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/database/tables", response_model=DatabaseTablesResponse)
def database_tables(request: DatabaseConnectionRequest) -> DatabaseTablesResponse:
    connection_string = _connection_string(request)
    try:
        tables = database_source.list_tables(connection_string)
    except database_source.DatabaseConnectionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return DatabaseTablesResponse(tables=tables)


@app.post("/api/database/columns", response_model=DatabaseColumnsResponse)
def database_columns(request: DatabaseTableRequest) -> DatabaseColumnsResponse:
    connection_string = _connection_string(request)
    try:
        columns = database_source.list_columns(connection_string, request.table)
    except database_source.DatabaseConnectionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return DatabaseColumnsResponse(columns=columns)


@app.post("/api/database/load", response_model=UploadResponse)
def database_load(request: DatabaseTableRequest) -> UploadResponse:
    connection_string = _connection_string(request)
    upload_id = services.new_id()
    upload_dir = services.UPLOADS_DIR / upload_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    source_path = upload_dir / f"{request.table.replace('.', '_')}.csv"

    try:
        columns, sample_rows, row_count = database_source.export_table_to_csv(
            connection_string,
            request.table,
            source_path,
            request.where_clause,
        )
    except database_source.DatabaseConnectionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    filename = source_path.name
    uploads[upload_id] = {
        "filename": filename,
        "source_file_path": str(source_path),
        "file_ext": "csv",
        "columns": columns,
        "row_count": row_count,
    }

    return UploadResponse(
        upload_id=upload_id,
        filename=filename,
        columns=columns,
        sample_rows=sample_rows,
        row_count=row_count,
    )


@app.post("/api/upload", response_model=UploadResponse)
async def upload_file(file: UploadFile = File(...)) -> UploadResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="A file must be provided.")

    content = await file.read()
    try:
        ext = services.validate_upload_file(file.filename, len(content))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    upload_id = services.new_id()
    upload_dir = services.UPLOADS_DIR / upload_id
    upload_dir.mkdir(parents=True, exist_ok=True)
    source_path = upload_dir / file.filename
    source_path.write_bytes(content)

    try:
        columns, sample_rows, row_count, mapping_dicts = services.parse_upload(
            source_path, ext
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse file: {exc}") from exc

    mapping_columns = None
    if mapping_dicts:
        mapping_columns = SchemaDefinition.model_validate(
            {"columns": mapping_dicts}
        ).columns

    uploads[upload_id] = {
        "filename": file.filename,
        "source_file_path": str(source_path),
        "file_ext": ext,
        "columns": columns,
        "row_count": row_count,
    }

    return UploadResponse(
        upload_id=upload_id,
        filename=file.filename,
        columns=columns,
        sample_rows=sample_rows,
        row_count=row_count,
        mapping_columns=mapping_columns,
        has_embedded_mapping=bool(mapping_columns),
    )


@app.get("/api/template/download")
def download_target_template() -> Response:
    payload = template_service.generate_template_workbook()
    return Response(
        content=payload,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="target-mapping-template.xlsx"'
        },
    )


@app.post("/api/template/parse", response_model=TemplateParseResponse)
async def parse_target_template(file: UploadFile = File(...)) -> TemplateParseResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="A template file must be provided.")

    lower = file.filename.lower()
    if not lower.endswith((".xlsx", ".xls")):
        raise HTTPException(
            status_code=400,
            detail="Target template must be an Excel file (.xlsx).",
        )

    content = await file.read()
    try:
        parsed = template_service.parse_template_workbook(content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to read template file: {exc}",
        ) from exc

    schema = SchemaDefinition.model_validate(parsed)
    return TemplateParseResponse(
        version=parsed.get("version", 1),
        name=parsed.get("name"),
        columns=schema.columns,
    )


@app.post("/api/migrate", response_model=MigrateResponse)
async def migrate(
    background_tasks: BackgroundTasks,
    upload_id: str = Form(...),
    schema: str = Form(...),
) -> MigrateResponse:
    upload = require_upload(upload_id)

    try:
        schema_definition = SchemaDefinition.model_validate_json(schema)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid schema JSON: {exc}") from exc

    if not schema_definition.columns:
        raise HTTPException(status_code=400, detail="Schema must include at least one column.")

    job_id = services.new_id()
    job_dir = services.UPLOADS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    source_path = Path(upload["source_file_path"])
    job_source = job_dir / source_path.name
    job_source.write_bytes(source_path.read_bytes())

    output_format = services.choose_output_format(upload["row_count"])
    schema_dicts = services.schema_to_dicts(schema_definition)

    jobs[job_id] = {
        "status": "pending",
        "upload_id": upload_id,
        "total_rows": upload["row_count"],
        "processed_rows": 0,
        "success_count": 0,
        "error_count": 0,
        "source_file_path": str(job_source),
        "file_ext": upload["file_ext"],
        "source_columns": upload["columns"],
        "schema": schema_dicts,
        "output_format": output_format,
        "success_output_path": None,
        "error_output_path": None,
        "error_breakdown": {},
        "error_message": None,
    }
    services.save_job_meta(job_id, jobs[job_id])

    background_tasks.add_task(services.process_migration, job_id, jobs)
    return MigrateResponse(job_id=job_id)


@app.get("/api/migrate/status/{job_id}", response_model=MigrateStatusResponse)
def migrate_status(job_id: str) -> MigrateStatusResponse:
    job = require_job(job_id)
    breakdown = [
        ErrorBreakdown(error_type=key, count=value)
        for key, value in sorted(job.get("error_breakdown", {}).items())
    ]
    return MigrateStatusResponse(
        job_id=job_id,
        status=job["status"],
        total_rows=job["total_rows"],
        processed_rows=job["processed_rows"],
        success_count=job["success_count"],
        error_count=job["error_count"],
        output_format=job.get("output_format", "csv"),
        error_breakdown=breakdown,
        error_message=job.get("error_message"),
    )


def _download_job_file(job_id: str, path_key: str, fallback_name: str) -> FileResponse:
    job = require_job(job_id)
    if job["status"] != "completed":
        raise HTTPException(status_code=404, detail="Output file is not ready yet.")

    path = Path(job[path_key]) if job.get(path_key) else services.UPLOADS_DIR / job_id / fallback_name
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"{fallback_name} is not available.")

    media_type = (
        "text/csv"
        if path.suffix.lower() == ".csv"
        else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    )
    return FileResponse(
        path,
        filename=path.name,
        media_type=media_type,
        content_disposition_type="attachment",
    )


@app.get("/api/download/success/{job_id}")
def download_success(job_id: str) -> FileResponse:
    job = require_job(job_id)
    ext = job.get("output_format", "csv")
    return _download_job_file(job_id, "success_output_path", f"success.{ext}")


@app.get("/api/download/errors/{job_id}")
def download_errors(job_id: str) -> FileResponse:
    job = require_job(job_id)
    ext = job.get("output_format", "csv")
    return _download_job_file(job_id, "error_output_path", f"errors.{ext}")


@app.get("/api/download/both/{job_id}")
def download_both(job_id: str) -> Response:
    job = require_job(job_id)
    if job["status"] != "completed":
        raise HTTPException(status_code=404, detail="Output files are not ready yet.")

    success_path = Path(job["success_output_path"])
    error_path = Path(job["error_output_path"])
    payload = services.create_zip_download(success_path, error_path)
    return Response(
        content=payload,
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="migration_results.zip"'},
    )


class IFSConnectPayload(BaseModel):
    client_id : str
    client_secret : str
    token_url : str
    base_url : str


@app.post('/api/ifs/connect')
async def ifs_connect(payload : IFSConnectPayload):
    try:
        auth_mgr = IFSAuthManager(
            client_id=payload.client_id,
            client_secret=payload.client_secret,
            token_url= payload.token_url
        )

        token = await auth_mgr.get_token()

        env_name = 'IFS Cloud'
        if 'build.ifs.cloud' in payload.base_url:
            env_name = payload.base_url.split('https://')[-1].split('.build.ifs.cloud')[0]
        elif 'build.ifs.cloud' in payload.token_url:
            env_name = payload.token_url.split('https://')[-1].split('.build.ifs.cloud')[0]

        return {
            'connected' : True,
            'environment' : env_name,
            'token_type' : auth_mgr._token_type,
            'message' : f'Successfully authenticated with IFS cloud ({env_name})'
        }

    except IFSAuthError as exc:
        raise HTTPException(
            status_code = exc.status_code or 400,
            detail = f'Authentication failed : {exc}'
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code = 400,
            detail = f'Failed to connect to IFS: {exc}'
        ) from exc


class IFFSchemaRequestPayload(BaseModel):
    client_id : str
    client_secret:str
    token_url : str
    base_url : str
    projection : str = 'CustomerHandling.svc'
    entity_set : str = 'CustomerInfoSet'


@app.post('/api/ifs/schema')
async def ifs_schema(payload : IFFSchemaRequestPayload):
    try:
        from ifs_push import normalize_entity_set
        norm_entity_set = normalize_entity_set(payload.entity_set)

        auth_mgr = IFSAuthManager(
            client_id=payload.client_id,
            client_secret=payload.client_secret,
            token_url=payload.token_url
        )

        columns = await fetch_ifs_schema(
            auth_manager=auth_mgr,
            base_url=payload.base_url,
            projection=payload.projection,
            entity_set=norm_entity_set
        )

        return {
            'projection' : payload.projection,
            'entity_set' : norm_entity_set,
            'columns' : columns,
            'total_columns' : len(columns)
        }

    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f'Failed to fetch IFS schema : {exc}'
        ) from exc


class IFSPushRequestPayload(BaseModel):
    job_id: str
    client_id: str
    client_secret: str
    token_url: str
    base_url: str
    projection: str = "CustomerHandling.svc"
    entity_set: str = "CustomerInfoSet"


@app.post("/api/ifs/push")
async def ifs_push( payload: IFSPushRequestPayload, background_tasks: BackgroundTasks):

    job = require_job(payload.job_id)

    if job["status"] != "completed":
        raise HTTPException(status_code=400, detail="Job must be completed before pushing to IFS.")

    success_path_str = job.get("success_output_path")

    if not success_path_str:
        ext = job.get("output_format", "xlsx")
        success_path_str = str(services.UPLOADS_DIR / payload.job_id / f"success.{ext}")

    success_path = Path(success_path_str)
    
    if not success_path.exists():
        raise HTTPException(status_code=404, detail="Success output file not found.")

    try:
        from ifs_push import execute_ifs_push, ifs_push_jobs, normalize_entity_set

        # Normalize entity_set: 'CustomerInfo' -> 'CustomerInfoSet', etc.
        norm_entity_set = normalize_entity_set(payload.entity_set)

        auth_mgr = IFSAuthManager(
            client_id=payload.client_id,
            client_secret=payload.client_secret,
            token_url=payload.token_url,
        )

        ifs_push_jobs[payload.job_id] = {
            "status": "pushing",
            "total_rows": job.get("success_count", 0),
            "pushed_count": 0,
            "failed_count": 0,
            "push_errors": [],
            "error_message": None,
        }

        background_tasks.add_task(
            execute_ifs_push,
            payload.job_id,
            auth_mgr,
            payload.base_url,
            payload.projection,
            norm_entity_set,
            success_path,
        )

        return {
            "job_id": payload.job_id,
            "status": "pushing",
            "message": f"Started pushing {job.get('success_count', 0)} records to IFS Cloud ({norm_entity_set})",
        }

    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to start IFS push: {exc}") from exc


@app.get("/api/ifs/push/status/{job_id}")
def ifs_push_status(job_id: str):
    """
    Polls the progress of an ongoing IFS push.
    """
    from ifs_push import ifs_push_jobs

    push_state = ifs_push_jobs.get(job_id)
    if not push_state:
        raise HTTPException(status_code=404, detail="No IFS push job found for this job ID.")

    return {
        "job_id": job_id,
        "status": push_state["status"],
        "total_rows": push_state["total_rows"],
        "pushed_count": push_state["pushed_count"],
        "failed_count": push_state["failed_count"],
        "push_errors": push_state["push_errors"],
        "error_message": push_state.get("error_message"),
    }
