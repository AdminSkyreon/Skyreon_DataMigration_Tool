export const SCHEMA_FIELD_HELP = {
  source:
    "Pick which uploaded column feeds this target. Options show the Excel-style letter (A, B, D) and the header from your file.",
  target: "The column name in the output success file. You can rename it here.",
  type: "How values in this column should be validated and converted. varchar2 allows special characters; varchar does not.",
  required: "If on, empty cells fail validation for this column.",
  unique: "If on, duplicate values within the uploaded file fail after the first occurrence.",
  is_pk:
    "If on, the source value is ignored and an auto-increment ID is generated for each valid row.",
  seed: "Starting number for auto-generated IDs. Step=1 gives seed, seed+step, seed+2×step, …",
  step: "How much the auto-generated ID increases for each valid row.",
  default: "Used when the source cell is empty. For today's date use SYSDATE or TODAY (date columns only).",
  enum_values: "Comma-separated list of allowed values when type is enum.",
  max_length: "Maximum number of characters allowed for varchar and varchar2.",
  value_map: "Convert source values, e.g. 1=true;0=false",
} as const;
