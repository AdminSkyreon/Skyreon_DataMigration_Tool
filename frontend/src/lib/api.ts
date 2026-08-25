import type {
  MigrateResponse,
  MigrateStatus,
  SchemaColumn,
  UploadResponse,
} from "./types";
import { schemaToExport } from "./types";
import type { IFSCredentials, IFSConnectResponse } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface TemplateParseResponse {
  version: number;
  name?: string | null;
  columns: SchemaColumn[];
}

export interface DatabaseConnectionPayload {
  server: string;
  database: string;
  username?: string;
  password?: string;
  trusted_connection?: boolean;
}

export interface DatabaseTablePayload extends DatabaseConnectionPayload {
  table: string;
  where_clause?: string;
}

export interface DatabaseTablesResponse {
  tables: string[];
}

export interface DatabaseColumnsResponse {
  columns: string[];
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options);
  if (!response.ok) {
    let detail = "Request failed";
    try {
      const body = await response.json();
      detail = body.detail ?? JSON.stringify(body);
    } catch {
      detail = response.statusText;
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export async function fetchDatabaseTables(
  connection: DatabaseConnectionPayload,
): Promise<DatabaseTablesResponse> {
  return request<DatabaseTablesResponse>("/api/database/tables", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(connection),
  });
}

export async function fetchDatabaseColumns(
  payload: DatabaseTablePayload,
): Promise<DatabaseColumnsResponse> {
  return request<DatabaseColumnsResponse>("/api/database/columns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function loadDatabaseTable(
  payload: DatabaseTablePayload,
): Promise<UploadResponse> {
  return request<UploadResponse>("/api/database/load", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function uploadFile(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return request<UploadResponse>("/api/upload", {
    method: "POST",
    body: formData,
  });
}

export async function parseTargetTemplate(file: File): Promise<TemplateParseResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return request<TemplateParseResponse>("/api/template/parse", {
    method: "POST",
    body: formData,
  });
}

export async function downloadTargetTemplateExcel(): Promise<void> {
  const response = await fetch(`${API_BASE}/api/template/download`);
  if (!response.ok) {
    let detail = "Failed to download target template";
    try {
      const body = await response.json();
      detail = body.detail ?? detail;
    } catch {
      detail = response.statusText || detail;
    }
    throw new Error(detail);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = "target-mapping-template.xlsx";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function startMigration(
  uploadId: string,
  columns: SchemaColumn[],
): Promise<MigrateResponse> {
  const formData = new FormData();
  formData.append("upload_id", uploadId);
  formData.append("schema", JSON.stringify(schemaToExport(columns)));
  return request<MigrateResponse>("/api/migrate", {
    method: "POST",
    body: formData,
  });
}

export async function getMigrationStatus(jobId: string): Promise<MigrateStatus> {
  return request<MigrateStatus>(`/api/migrate/status/${jobId}`);
}

export function getDownloadUrl(
  jobId: string,
  kind: "success" | "errors" | "both",
): string {
  if (kind === "both") {
    return `${API_BASE}/api/download/both/${jobId}`;
  }
  return `${API_BASE}/api/download/${kind}/${jobId}`;
}

export async function downloadMigrationFile(
  jobId: string,
  kind: "success" | "errors" | "both",
  outputFormat: "csv" | "xlsx" = "xlsx",
): Promise<void> {
  const filename =
    kind === "success"
      ? `success.${outputFormat}`
      : kind === "errors"
        ? `errors.${outputFormat}`
        : "migration_results.zip";

  const response = await fetch(getDownloadUrl(jobId, kind));
  if (!response.ok) {
    let detail = `Failed to download ${filename}`;
    try {
      const body = await response.json();
      detail = body.detail ?? detail;
    } catch {
      detail = response.statusText || detail;
    }
    throw new Error(detail);
  }

  const blob = await response.blob();
  if (
    blob.type.includes("json") ||
    blob.type.includes("text/plain") ||
    blob.type.includes("text/html")
  ) {
    const text = await blob.text();
    throw new Error(text || `Failed to download ${filename}`);
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}


export async function connectIFS(
  credentials: IFSCredentials,
): Promise<IFSConnectResponse> {
  return request<IFSConnectResponse>("/api/ifs/connect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
}


export interface IFSSchemaPayload extends IFSCredentials {
  projection?: string;
  entity_set?: string;
}

export interface IFSSchemaResponse {
  projection: string;
  entity_set: string;
  columns: SchemaColumn[];
  total_columns: number;
}

export async function fetchIFSSchema(
  payload: IFSSchemaPayload,
): Promise<IFSSchemaResponse> {
  return request<IFSSchemaResponse>("/api/ifs/schema", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      projection: payload.projection ?? "CustomerHandling.svc",
      entity_set: payload.entity_set ?? "CustomerInfoSet",
    }),
  });
}

export interface IFSPushPayload extends IFSCredentials {
  job_id: string;
  projection?: string;
  entity_set?: string;
}

export interface IFSPushStartResponse {
  job_id: string;
  status: string;
  message: string;
}

export async function startIFSPush(
  payload: IFSPushPayload,
): Promise<IFSPushStartResponse> {
  return request<IFSPushStartResponse>("/api/ifs/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      projection: payload.projection ?? "CustomerHandling.svc",
      entity_set: payload.entity_set ?? "CustomerInfoSet",
    }),
  });
}

export async function getIFSPushStatus(
  jobId: string,
): Promise<import("./types").IFSPushStatus> {
  return request<import("./types").IFSPushStatus>(`/api/ifs/push/status/${jobId}`);
}



