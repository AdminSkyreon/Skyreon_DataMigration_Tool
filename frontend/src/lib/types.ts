export type DataType =
  | "varchar"
  | "varchar2"
  | "number"
  | "decimal"
  | "date"
  | "boolean"
  | "enum";

export interface SchemaColumn {
  source: string | null;
  source_letter?: string | null;
  target: string;
  type: DataType;
  required: boolean;
  unique: boolean;
  is_pk: boolean;
  seed: number;
  step: number;
  default: string | null;
  max_length: number | null;
  value_map?: string | null;
  enum_values?: string | null;
}

export interface UploadResponse {
  upload_id: string;
  filename: string;
  columns: string[];
  sample_rows: Record<string, unknown>[];
  row_count: number;
  mapping_columns?: SchemaColumn[] | null;
  has_embedded_mapping?: boolean;
}

export interface MigrateResponse {
  job_id: string;
}

export interface ErrorBreakdown {
  error_type: string;
  count: number;
}

export interface MigrateStatus {
  job_id: string;
  status: "pending" | "processing" | "completed" | "failed";
  total_rows: number;
  processed_rows: number;
  success_count: number;
  error_count: number;
  output_format: "csv" | "xlsx";
  error_breakdown: ErrorBreakdown[];
  error_message: string | null;
}

export const DATA_TYPES: DataType[] = [
  "varchar",
  "varchar2",
  "number",
  "decimal",
  "date",
  "boolean",
  "enum",
];

export function isStringLikeType(type: DataType): boolean {
  return type === "varchar" || type === "varchar2";
}

export function createDefaultColumn(source: string | null, target?: string): SchemaColumn {
  const defaultTarget =
    target ??
    (source ? source.toLowerCase().replace(/\s+/g, "_") : `column_${Date.now()}`);
  return {
    source,
    target: defaultTarget,
    type: "varchar2",
    required: false,
    unique: false,
    is_pk: false,
    seed: 1,
    step: 1,
    default: null,
    max_length: null,
  };
}

export function schemaToExport(columns: SchemaColumn[]) {
  return {
    columns: columns.map((column) => ({
      ...column,
      enum_values: column.enum_values
        ? column.enum_values.split(",").map((v) => v.trim()).filter(Boolean)
        : null,
    })),
  };
}


export interface IFSCredentials {
  client_id: string;
  client_secret: string;
  token_url: string;
  base_url: string;
}

export interface IFSConnectResponse {
  connected: boolean;
  environment: string;
  token_type: string;
  message: string;
}

export interface IFSPushError {
  row_index: number;
  payload: Record<string, unknown>;
  error_message: string;
}

export interface IFSPushStatus {
  job_id: string;
  status: "pushing" | "completed" | "failed";
  total_rows: number;
  pushed_count: number;
  failed_count: number;
  push_errors: IFSPushError[];
  error_message: string | null;
}