"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  Plus,
  Upload,
} from "lucide-react";

import { DatabaseSourcePanel } from "@/components/database-source-panel";
import { IFSAuthPanel } from "@/components/ifs-auth-panel";
import { SchemaColumnCard } from "@/components/schema-column-card";
import {
  downloadTargetTemplateExcel,
  parseTargetTemplate,
  startMigration,
  uploadFile,
} from "@/lib/api";
import {
  applyMappingTemplate,
  columnIndexToLetter,
  templateFromParsedColumns,
  type ColumnMappingTemplate,
} from "@/lib/column-mapping";
import {
  createDefaultColumn,
  type IFSCredentials,
  type SchemaColumn,
  type UploadResponse,
} from "@/lib/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const SOURCE_EXTENSIONS = [".csv", ".xlsx", ".xls"];
const MAX_SIZE_MB = 500;

function isSourceFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return SOURCE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

interface FileDropZoneProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  accept: string;
  hint: string;
  fileName?: string | null;
  isDragging: boolean;
  disabled?: boolean;
  onDragState: (dragging: boolean) => void;
  onFile: (file: File) => void;
  footer?: React.ReactNode;
}

function FileDropZone({
  title,
  description,
  icon,
  accept,
  hint,
  fileName,
  isDragging,
  disabled,
  onDragState,
  onFile,
  footer,
}: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Card className="flex-1">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          {icon}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) onDragState(true);
          }}
          onDragLeave={() => onDragState(false)}
          onDrop={(e) => {
            e.preventDefault();
            onDragState(false);
            if (disabled) return;
            const file = e.dataTransfer.files[0];
            if (file) onFile(file);
          }}
          className={`flex min-h-44 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 transition-colors ${
            isDragging
              ? "border-primary bg-primary/5"
              : fileName
                ? "border-emerald-500/40 bg-emerald-500/5"
                : "border-muted-foreground/25"
          }`}
        >
          {fileName ? (
            <>
              <CheckCircle2 className="size-8 text-emerald-600" />
              <p className="text-center font-medium break-all">{fileName}</p>
              <p className="text-muted-foreground text-xs">Ready</p>
            </>
          ) : (
            <>
              <Upload className="text-muted-foreground size-8" />
              <p className="text-center font-medium">Drop file here</p>
              <p className="text-muted-foreground text-center text-xs">{hint}</p>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            className="hidden"
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onFile(file);
              e.target.value = "";
            }}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {fileName ? "Replace file" : "Browse"}
          </Button>
        </div>
        {footer ? <div className="mt-3">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

type SourceMode = "file" | "database";
type TargetMode = "file" | "ifs";

export default function DashboardPage() {
  const router = useRouter();

  // Mode Selection
  const [sourceMode, setSourceMode] = useState<SourceMode>("file");
  const [targetMode, setTargetMode] = useState<TargetMode>("ifs");

  // IFS State
  const [ifsCredentials, setIfsCredentials] = useState<IFSCredentials | null>(null);
  const [ifsTargetInfo, setIfsTargetInfo] = useState<{
    projection: string;
    entitySet: string;
  } | null>(null);

  // Source Data & Mapping State
  const [sourceData, setSourceData] = useState<UploadResponse | null>(null);
  const [template, setTemplate] = useState<ColumnMappingTemplate | null>(null);
  const [columns, setColumns] = useState<SchemaColumn[]>([]);
  const [templateFileName, setTemplateFileName] = useState<string | null>(null);
  const [databaseTableName, setDatabaseTableName] = useState<string | null>(null);

  // Drag states
  const [sourceDragging, setSourceDragging] = useState(false);
  const [templateDragging, setTemplateDragging] = useState(false);

  // Loading states
  const [isUploadingSource, setIsUploadingSource] = useState(false);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync columns when source or template changes (for File / Database mode without IFS)
  useEffect(() => {
    if (!sourceData) {
      if (targetMode !== "ifs") {
        setColumns([]);
      }
      return;
    }

    if (targetMode === "ifs") {
      // In IFS mode, keep the IFS target columns and auto-map source columns
      if (columns.length > 0) {
        setColumns((prevCols) =>
          prevCols.map((col) => {
            if (col.source && sourceData.columns.includes(col.source)) {
              return col;
            }
            const match = sourceData.columns.find(
              (src) =>
                src.toLowerCase() === col.target.toLowerCase() ||
                src.toLowerCase().replace(/[\s_-]/g, "") ===
                  col.target.toLowerCase().replace(/[\s_-]/g, ""),
            );
            return {
              ...col,
              source: match ?? col.source ?? null,
            };
          }),
        );
      }
      return;
    }

    if (sourceMode === "database") {
      setColumns(
        sourceData.columns.map((name) => createDefaultColumn(name, name)),
      );
      return;
    }

    if (!template) {
      setColumns([]);
      return;
    }

    setColumns(applyMappingTemplate(template, sourceData.columns));
  }, [sourceData, template, sourceMode, targetMode]);

  // Handler when IFS Schema is fetched from $metadata
  const handleIFSSchemaLoaded = useCallback(
    (ifsColumns: SchemaColumn[], projectionName: string, entitySetName: string) => {
      setError(null);
      setIfsTargetInfo({ projection: projectionName, entitySet: entitySetName });

      // If we already have source data, try matching source columns to IFS target names
      if (sourceData) {
        const mapped = ifsColumns.map((targetCol) => {
          const match = sourceData.columns.find(
            (src) =>
              src.toLowerCase() === targetCol.target.toLowerCase() ||
              src.toLowerCase().replace(/[\s_-]/g, "") ===
                targetCol.target.toLowerCase().replace(/[\s_-]/g, ""),
          );
          return {
            ...targetCol,
            source: match ?? null,
          };
        });
        setColumns(mapped);
      } else {
        setColumns(ifsColumns);
      }
    },
    [sourceData],
  );

  const mappedFromSourceCount = useMemo(
    () => columns.filter((column) => column.source || column.source_letter).length,
    [columns],
  );

  const defaultValueCount = useMemo(
    () => columns.filter((column) => column.default).length,
    [columns],
  );

  const applyTemplateFromColumns = useCallback(
    (parsedColumns: SchemaColumn[], name?: string, fileLabel?: string) => {
      setTemplate(templateFromParsedColumns(parsedColumns, name));
      setTemplateFileName(fileLabel ?? null);
    },
    [],
  );

  const handleDatabaseLoaded = useCallback(
    (data: UploadResponse, _connection: unknown, table: string) => {
      setError(null);
      setSourceData(data);
      setDatabaseTableName(table);
      setTemplate(null);
      setTemplateFileName(null);
      sessionStorage.setItem(`upload:${data.upload_id}`, JSON.stringify(data));
    },
    [],
  );

  const switchSourceMode = (mode: SourceMode) => {
    setSourceMode(mode);
    setSourceData(null);
    if (targetMode !== "ifs") {
      setTemplate(null);
      setTemplateFileName(null);
      setColumns([]);
    }
    setDatabaseTableName(null);
    setError(null);
  };

  const switchTargetMode = (mode: TargetMode) => {
    setTargetMode(mode);
    setError(null);
    if (mode === "file") {
      setIfsTargetInfo(null);
      if (!template) {
        setColumns([]);
      }
    }
  };

  const handleSourceFile = useCallback(
    async (file: File) => {
      setError(null);

      if (!isSourceFile(file)) {
        setError("Source file must be .csv, .xlsx, or .xls.");
        return;
      }

      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        setError(`Source file exceeds the ${MAX_SIZE_MB}MB limit.`);
        return;
      }

      setIsUploadingSource(true);
      try {
        const result = await uploadFile(file);
        setSourceData(result);
        setDatabaseTableName(null);
        if (result.mapping_columns?.length && targetMode !== "ifs") {
          applyTemplateFromColumns(
            result.mapping_columns,
            result.filename,
            `${file.name} · Mapping sheet`,
          );
        }
        sessionStorage.setItem(`upload:${result.upload_id}`, JSON.stringify(result));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Source upload failed.");
      } finally {
        setIsUploadingSource(false);
      }
    },
    [applyTemplateFromColumns, targetMode],
  );

  const handleTemplateFile = useCallback(async (file: File) => {
    setError(null);

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setError("Target template must be an Excel file (.xlsx).");
      return;
    }

    setIsLoadingTemplate(true);
    try {
      const parsed = await parseTargetTemplate(file);
      if (!parsed.columns.length) {
        throw new Error("Template has no column mappings.");
      }
      setTemplate(templateFromParsedColumns(parsed.columns, parsed.name ?? undefined));
      setTemplateFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to read template.");
      setTemplate(null);
      setTemplateFileName(null);
    } finally {
      setIsLoadingTemplate(false);
    }
  }, []);

  const handleDownloadTemplate = async () => {
    setError(null);
    setIsDownloadingTemplate(true);
    try {
      await downloadTargetTemplateExcel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download template.");
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const updateColumn = (index: number, patch: Partial<SchemaColumn>) => {
    setColumns((prev) =>
      prev.map((column, columnIndex) =>
        columnIndex === index ? { ...column, ...patch } : column,
      ),
    );
  };

  const addColumn = () => {
    setColumns((prev) => [...prev, createDefaultColumn(null)]);
  };

  const removeColumn = (index: number) => {
    setColumns((prev) => prev.filter((_, columnIndex) => columnIndex !== index));
  };

  const handleRunMigration = async () => {
    if (!sourceData || columns.length === 0) return;

    setIsRunning(true);
    setError(null);
    try {
      const result = await startMigration(sourceData.upload_id, columns);
      sessionStorage.setItem(
        `job:${result.job_id}`,
        JSON.stringify({
          upload_id: sourceData.upload_id,
          filename: sourceData.filename,
          template: templateFileName,
          target_mode: targetMode,
          ifs_environment: ifsCredentials?.base_url,
          ifs_projection: ifsTargetInfo?.projection,
          ifs_entity_set: ifsTargetInfo?.entitySet,
        }),
      );
      router.push(`/migrate/${result.job_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Migration failed to start.");
      setIsRunning(false);
    }
  };

  const isBusy = isUploadingSource || isLoadingTemplate || isRunning || isDownloadingTemplate;

  // Can run if we have source data AND columns mapped (in IFS mode or DB mode, separate template file is not required)
  const canRun =
    targetMode === "ifs" || sourceMode === "database"
      ? Boolean(sourceData && columns.length > 0 && !isBusy)
      : Boolean(sourceData && template && columns.length > 0 && !isBusy);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      {/* Header Banner */}
      <div className="space-y-2 text-center">
        <p className="text-primary text-sm font-medium tracking-wide uppercase">
          Skyreon
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Data Migration Tool
        </h1>
        <p className="text-muted-foreground mx-auto max-w-2xl text-sm">
          Migrate and validate data seamlessly from files or databases directly into IFS Cloud or Excel sheets.
        </p>
      </div>

      {/* Target Destination Switcher */}
      <div className="flex flex-col items-center gap-2">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
          Target Destination
        </p>
        <div className="flex gap-2">
          <Button
            variant={targetMode === "ifs" ? "default" : "outline"}
            onClick={() => switchTargetMode("ifs")}
            disabled={isBusy}
            className="gap-2"
          >
            <Cloud className="size-4" />
            IFS Cloud
          </Button>
          <Button
            variant={targetMode === "file" ? "default" : "outline"}
            onClick={() => switchTargetMode("file")}
            disabled={isBusy}
            className="gap-2"
          >
            <FileSpreadsheet className="size-4" />
            File Export (Excel / CSV)
          </Button>
        </div>
      </div>

      {/* IFS Authentication & Schema Discovery Panel (When Target = IFS Cloud) */}
      {targetMode === "ifs" && (
        <IFSAuthPanel
          disabled={isBusy}
          onConnectionChange={(creds) => setIfsCredentials(creds)}
          onSchemaLoaded={handleIFSSchemaLoaded}
        />
      )}

      {/* Source Ingestion Selector */}
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b pb-2">
          <h2 className="text-base font-semibold">Source Ingestion</h2>
          <div className="flex gap-2">
            <Button
              variant={sourceMode === "file" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => switchSourceMode("file")}
              disabled={isBusy}
            >
              <Upload className="size-3.5 mr-1" />
              File Upload
            </Button>
            <Button
              variant={sourceMode === "database" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => switchSourceMode("database")}
              disabled={isBusy}
            >
              <Database className="size-3.5 mr-1" />
              SQL Database
            </Button>
          </div>
        </div>

        {sourceMode === "file" ? (
          <div className="flex flex-col gap-4 lg:flex-row">
            <FileDropZone
              title="1. Source Data File"
              description="Excel (.xlsx, .xls) or CSV with data to migrate."
              icon={<FileSpreadsheet className="size-5" />}
              accept=".csv,.xlsx,.xls"
              hint={`Excel or CSV file · max ${MAX_SIZE_MB}MB`}
              fileName={sourceData?.filename ?? null}
              isDragging={sourceDragging}
              disabled={isBusy}
              onDragState={setSourceDragging}
              onFile={(file) => void handleSourceFile(file)}
            />

            {targetMode === "file" && (
              <FileDropZone
                title="2. Mapping Template (optional)"
                description="Target column schema if not embedded in source file."
                icon={<FileSpreadsheet className="size-5" />}
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                hint="Skip if your workbook already has a Mapping sheet."
                fileName={templateFileName}
                isDragging={templateDragging}
                disabled={isBusy}
                onDragState={setTemplateDragging}
                onFile={(file) => void handleTemplateFile(file)}
                footer={
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    disabled={isBusy}
                    onClick={() => void handleDownloadTemplate()}
                  >
                    {isDownloadingTemplate ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Download className="size-4 mr-1.5" />
                    )}
                    Download template (Excel)
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <DatabaseSourcePanel
            disabled={isBusy}
            onLoaded={handleDatabaseLoaded}
            onError={(message) => setError(message || null)}
          />
        )}
      </div>

      {/* Column Mapping Section */}
      {sourceData && columns.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">Column Mapping</CardTitle>
                <CardDescription>
                  {columns.length} target column{columns.length === 1 ? "" : "s"}
                  {" · "}
                  {mappedFromSourceCount} mapped from source
                  {" · "}
                  {defaultValueCount} with default values
                  {sourceMode === "database" && databaseTableName
                    ? ` · Table: ${databaseTableName}`
                    : template?.name
                      ? ` · Template: ${template.name}`
                      : ""}
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={addColumn} disabled={isBusy}>
                <Plus className="size-4 mr-1" />
                Add column
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {columns.map((column, index) => (
              <SchemaColumnCard
                key={`${column.target}-${index}`}
                column={column}
                index={index}
                sourceColumns={sourceData.columns}
                sampleValue={
                  column.source
                    ? sourceData.sample_rows[0]?.[column.source]
                    : undefined
                }
                onChange={updateColumn}
                onRemove={columns.length > 1 ? removeColumn : undefined}
              />
            ))}
            {sourceData.sample_rows[0] && (
              <p className="text-muted-foreground text-xs">
                Source preview:{" "}
                {sourceData.columns
                  .slice(0, 6)
                  .map(
                    (col, i) =>
                      `${columnIndexToLetter(i)}=${String(sourceData.sample_rows[0][col] ?? "")}`,
                  )
                  .join(" · ")}
                {sourceData.columns.length > 6 ? " · …" : ""}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Action Footer */}
      <div className="flex flex-col items-center gap-3">
        <Button
          size="lg"
          className="min-w-48"
          disabled={!canRun}
          onClick={() => void handleRunMigration()}
        >
          {isRunning ? (
            <>
              <Loader2 className="size-4 animate-spin mr-1.5" />
              Starting migration…
            </>
          ) : (
            <>
              <Play className="size-4 mr-1.5" />
              Validate &amp; Run Migration
            </>
          )}
        </Button>

        {sourceMode === "file" && !sourceData ? (
          <p className="text-muted-foreground text-sm">
            Upload a source data file (.xlsx or .csv) to begin.
          </p>
        ) : sourceMode === "file" && sourceData && !template ? (
          <p className="text-muted-foreground text-sm">
            Add a Mapping sheet to your file or upload a mapping template.
          </p>
        ) : sourceMode === "database" && !sourceData ? (
          <p className="text-muted-foreground text-sm">
            Connect to a database and load a table to enable migration.
          </p>
        ) : columns.length === 0 ? (
          <p className="text-amber-600 text-sm">
            No column mappings defined yet.
          </p>
        ) : null}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </main>
  );
}