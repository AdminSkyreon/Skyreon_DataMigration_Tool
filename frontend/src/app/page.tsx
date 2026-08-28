"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  TableProperties,
  Upload,
  Workflow,
  X,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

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
    <Card className="flex-1 border border-border/80 shadow-xs hover:border-border transition-all">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            {icon}
          </div>
          <div>
            <CardTitle className="text-base font-bold">{title}</CardTitle>
            <CardDescription className="text-xs">{description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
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
          className={`flex min-h-40 flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed p-6 transition-all duration-200 ${
            isDragging
              ? "border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/20 scale-[0.99]"
              : fileName
                ? "border-emerald-500/50 bg-emerald-500/[0.04]"
                : "border-border/80 bg-muted/20 hover:border-indigo-500/40 hover:bg-muted/40"
          }`}
        >
          {fileName ? (
            <div className="flex flex-col items-center gap-1.5 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                <CheckCircle2 className="size-6" />
              </div>
              <p className="font-mono text-xs font-semibold text-foreground break-all max-w-xs">
                {fileName}
              </p>
              <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                File Loaded &amp; Parsed
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Upload className="size-5" />
              </div>
              <p className="font-semibold text-xs text-foreground">
                Drag and drop file here, or click Browse
              </p>
              <p className="text-muted-foreground text-[11px]">{hint}</p>
            </div>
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
            variant={fileName ? "outline" : "secondary"}
            size="sm"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="mt-1 h-8 text-xs font-medium"
          >
            {fileName ? "Replace with another file" : "Browse computer"}
          </Button>
        </div>
        {footer ? <div>{footer}</div> : null}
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

  // Column filter & search state
  const [columnSearch, setColumnSearch] = useState("");
  const [columnFilter, setColumnFilter] = useState<"all" | "mapped" | "unmapped" | "required">("all");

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

  const requiredCount = useMemo(
    () => columns.filter((column) => column.required).length,
    [columns],
  );

  const unmappedCount = useMemo(
    () => columns.filter((column) => !column.source && !column.default && !column.is_pk).length,
    [columns],
  );

  // Filtered columns for search & tags
  const filteredColumns = useMemo(() => {
    return columns
      .map((col, originalIndex) => ({ col, originalIndex }))
      .filter(({ col }) => {
        if (columnSearch) {
          const q = columnSearch.toLowerCase();
          const matchTarget = col.target.toLowerCase().includes(q);
          const matchSource = col.source?.toLowerCase().includes(q);
          if (!matchTarget && !matchSource) return false;
        }
        if (columnFilter === "mapped") {
          return Boolean(col.source || col.default || col.is_pk);
        }
        if (columnFilter === "unmapped") {
          return !col.source && !col.default && !col.is_pk;
        }
        if (columnFilter === "required") {
          return Boolean(col.required);
        }
        return true;
      });
  }, [columns, columnSearch, columnFilter]);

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

  const canRun =
    targetMode === "ifs" || sourceMode === "database"
      ? Boolean(sourceData && columns.length > 0 && !isBusy)
      : Boolean(sourceData && template && columns.length > 0 && !isBusy);

  // Workflow progress indicators
  const stepTargetDone = Boolean(targetMode === "ifs" ? ifsTargetInfo : template || targetMode === "file");
  const stepSourceDone = Boolean(sourceData);
  const stepMappingDone = Boolean(columns.length > 0 && mappedFromSourceCount > 0);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 sm:px-6 lg:px-8 py-8">
      {/* Hero / Header Section */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-900/10 via-background to-sky-900/10 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <Sparkles className="size-3.5" />
              Automated Data Migration Pipeline
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Skyreon Data Migration Tool
            </h1>
            <p className="text-muted-foreground text-xs sm:text-sm leading-relaxed">
              Seamlessly ingest, map, validate, and synchronize records from Excel/CSV workbooks or SQL databases directly into IFS Cloud or clean export packages.
            </p>
          </div>

          {/* Quick Stats Pill */}
          <div className="flex sm:flex-col gap-3 shrink-0">
            <div className="rounded-xl border border-border/80 bg-card/80 p-3 shadow-xs min-w-[140px]">
              <span className="text-[11px] text-muted-foreground font-medium block">Active Target</span>
              <span className="text-sm font-bold text-foreground flex items-center gap-1.5 mt-0.5">
                {targetMode === "ifs" ? (
                  <>
                    <Cloud className="size-4 text-emerald-600" />
                    IFS Cloud OData
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="size-4 text-indigo-600" />
                    Excel / CSV Export
                  </>
                )}
              </span>
            </div>

            <div className="rounded-xl border border-border/80 bg-card/80 p-3 shadow-xs min-w-[140px]">
              <span className="text-[11px] text-muted-foreground font-medium block">Source Stream</span>
              <span className="text-sm font-bold text-foreground flex items-center gap-1.5 mt-0.5">
                {sourceData ? (
                  <span className="text-emerald-600 dark:text-emerald-400 truncate max-w-[130px] font-mono text-xs">
                    ✓ {sourceData.filename}
                  </span>
                ) : (
                  <span className="text-muted-foreground font-normal text-xs">No Source Loaded</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Guided Stepper Bar */}
        <div className="mt-6 pt-6 border-t border-border/60 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
            stepTargetDone ? "bg-emerald-500/[0.06] border-emerald-500/30 text-emerald-700 dark:text-emerald-400" : "bg-card border-border text-foreground"
          }`}>
            <div className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${
              stepTargetDone ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"
            }`}>
              1
            </div>
            <div className="text-xs font-semibold leading-tight">
              <span>Target Mode</span>
              <span className="block text-[10px] font-normal text-muted-foreground">{targetMode === "ifs" ? "IFS Cloud" : "File Export"}</span>
            </div>
          </div>

          <div className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
            stepSourceDone ? "bg-emerald-500/[0.06] border-emerald-500/30 text-emerald-700 dark:text-emerald-400" : "bg-card border-border text-foreground"
          }`}>
            <div className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${
              stepSourceDone ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"
            }`}>
              2
            </div>
            <div className="text-xs font-semibold leading-tight">
              <span>Source Ingestion</span>
              <span className="block text-[10px] font-normal text-muted-foreground">{sourceData ? `${sourceData.row_count} rows` : "Pending"}</span>
            </div>
          </div>

          <div className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
            stepMappingDone ? "bg-emerald-500/[0.06] border-emerald-500/30 text-emerald-700 dark:text-emerald-400" : "bg-card border-border text-foreground"
          }`}>
            <div className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${
              stepMappingDone ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"
            }`}>
              3
            </div>
            <div className="text-xs font-semibold leading-tight">
              <span>Schema &amp; Map</span>
              <span className="block text-[10px] font-normal text-muted-foreground">{columns.length > 0 ? `${mappedFromSourceCount}/${columns.length} mapped` : "Pending"}</span>
            </div>
          </div>

          <div className={`flex items-center gap-2 p-2 rounded-lg border transition-all ${
            canRun ? "bg-indigo-500/[0.08] border-indigo-500/40 text-indigo-700 dark:text-indigo-400 font-bold" : "bg-card border-border text-muted-foreground"
          }`}>
            <div className={`flex size-6 items-center justify-center rounded-full text-xs font-bold ${
              canRun ? "bg-indigo-600 text-white" : "bg-muted text-muted-foreground"
            }`}>
              4
            </div>
            <div className="text-xs font-semibold leading-tight">
              <span>Validate &amp; Run</span>
              <span className="block text-[10px] font-normal text-muted-foreground">{canRun ? "Ready to Launch" : "Waiting Setup"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: Target Destination Switcher */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">1</span>
            <h2 className="text-base font-bold text-foreground">Select Target Destination</h2>
          </div>
          <span className="text-xs text-muted-foreground font-medium">Where should validated records go?</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Option A: IFS Cloud */}
          <button
            type="button"
            onClick={() => switchTargetMode("ifs")}
            disabled={isBusy}
            className={`group text-left p-4 rounded-xl border-2 transition-all relative ${
              targetMode === "ifs"
                ? "border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-xs"
                : "border-border hover:border-border/80 bg-card hover:bg-muted/30"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className={`p-2.5 rounded-xl transition-colors ${
                targetMode === "ifs" ? "bg-indigo-600 text-white" : "bg-muted text-muted-foreground group-hover:text-foreground"
              }`}>
                <Cloud className="size-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-foreground">IFS Cloud OData API</span>
                  {targetMode === "ifs" && (
                    <Badge className="bg-indigo-600 text-white text-[10px] px-1.5 py-0">Active</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Discover entity structures automatically, validate constraints, and push directly into IFS table entities.
                </p>
              </div>
            </div>
          </button>

          {/* Option B: File Export */}
          <button
            type="button"
            onClick={() => switchTargetMode("file")}
            disabled={isBusy}
            className={`group text-left p-4 rounded-xl border-2 transition-all relative ${
              targetMode === "file"
                ? "border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-xs"
                : "border-border hover:border-border/80 bg-card hover:bg-muted/30"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className={`p-2.5 rounded-xl transition-colors ${
                targetMode === "file" ? "bg-indigo-600 text-white" : "bg-muted text-muted-foreground group-hover:text-foreground"
              }`}>
                <FileSpreadsheet className="size-5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-foreground">Excel / CSV File Package</span>
                  {targetMode === "file" && (
                    <Badge className="bg-indigo-600 text-white text-[10px] px-1.5 py-0">Active</Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Export validated rows and error audit logs into formatted Excel/CSV workbooks for offline review.
                </p>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* SECTION 2: IFS Connection Panel (when IFS mode is active) */}
      {targetMode === "ifs" && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">2</span>
            <h2 className="text-base font-bold text-foreground">IFS Cloud Authentication &amp; Schema Target</h2>
          </div>
          <IFSAuthPanel
            disabled={isBusy}
            onConnectionChange={(creds) => setIfsCredentials(creds)}
            onSchemaLoaded={handleIFSSchemaLoaded}
          />
        </div>
      )}

      {/* SECTION 3: Source Data Ingestion */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">
              {targetMode === "ifs" ? "3" : "2"}
            </span>
            <h2 className="text-base font-bold text-foreground">Source Data Ingestion</h2>
          </div>

          {/* Segmented Source Mode Toggle */}
          <div className="inline-flex rounded-lg border border-border/80 bg-muted/30 p-1">
            <button
              type="button"
              onClick={() => switchSourceMode("file")}
              disabled={isBusy}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all ${
                sourceMode === "file"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Upload className="size-3.5" />
              File Upload (.xlsx / .csv)
            </button>
            <button
              type="button"
              onClick={() => switchSourceMode("database")}
              disabled={isBusy}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-all ${
                sourceMode === "database"
                  ? "bg-background text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Database className="size-3.5" />
              SQL Database Source
            </button>
          </div>
        </div>

        {sourceMode === "file" ? (
          <div className="flex flex-col gap-4 lg:flex-row">
            <FileDropZone
              title="1. Source Data File"
              description="Upload your Excel workbook (.xlsx, .xls) or CSV with raw records."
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
                description="Upload custom target schema definition if not embedded in file."
                icon={<Workflow className="size-5" />}
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                hint="Skip if your workbook already has a Mapping sheet."
                fileName={templateFileName}
                isDragging={templateDragging}
                disabled={isBusy}
                onDragState={setTemplateDragging}
                onFile={(file) => void handleTemplateFile(file)}
                footer={
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full h-8 text-xs font-medium"
                    disabled={isBusy}
                    onClick={() => void handleDownloadTemplate()}
                  >
                    {isDownloadingTemplate ? (
                      <Loader2 className="size-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Download className="size-3.5 mr-1.5 text-indigo-600" />
                    )}
                    Download Schema Template (Excel)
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

      {/* SECTION 4: Column Mapping Workbench */}
      {sourceData && columns.length > 0 && (
        <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <Card className="border border-border shadow-xs overflow-hidden">
            <div className="h-1 w-full bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-500" />
            
            <CardHeader className="p-4 sm:p-5 border-b border-border/70">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="flex size-6 items-center justify-center rounded-full bg-indigo-600 text-white text-xs font-bold">
                      {targetMode === "ifs" ? "4" : "3"}
                    </span>
                    <CardTitle className="text-lg font-bold">Field Mapping &amp; Validation Workbench</CardTitle>
                  </div>
                  <CardDescription className="text-xs">
                    Map each incoming source column to target IFS / Excel fields and configure validation rules.
                  </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={addColumn} disabled={isBusy} className="h-8 text-xs gap-1">
                    <Plus className="size-3.5 text-indigo-600" />
                    Add Custom Target Field
                  </Button>
                </div>
              </div>

              {/* Metrics Summary Strip */}
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border/50 text-xs">
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/60">
                  <span className="text-[11px] text-muted-foreground block">Target Fields</span>
                  <span className="text-base font-bold text-foreground">{columns.length}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/[0.06] border border-emerald-500/20 text-emerald-700 dark:text-emerald-400">
                  <span className="text-[11px] block">Mapped From Source</span>
                  <span className="text-base font-bold">{mappedFromSourceCount}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-rose-500/[0.06] border border-rose-500/20 text-rose-700 dark:text-rose-400">
                  <span className="text-[11px] block">Required Fields</span>
                  <span className="text-base font-bold">{requiredCount}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-500/[0.06] border border-amber-500/20 text-amber-700 dark:text-amber-400">
                  <span className="text-[11px] block">Unmapped / Defaults</span>
                  <span className="text-base font-bold">{unmappedCount}</span>
                </div>
              </div>

              {/* Search & Filter Toolbar */}
              <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search target or source fields..."
                    value={columnSearch}
                    onChange={(e) => setColumnSearch(e.target.value)}
                    className="h-8 pl-8 text-xs"
                  />
                  {columnSearch && (
                    <button
                      type="button"
                      onClick={() => setColumnSearch("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                  <button
                    type="button"
                    onClick={() => setColumnFilter("all")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      columnFilter === "all" ? "bg-indigo-600 text-white" : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All ({columns.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setColumnFilter("mapped")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      columnFilter === "mapped" ? "bg-indigo-600 text-white" : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Mapped ({mappedFromSourceCount + defaultValueCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setColumnFilter("unmapped")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      columnFilter === "unmapped" ? "bg-indigo-600 text-white" : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Unmapped ({unmappedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setColumnFilter("required")}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      columnFilter === "required" ? "bg-indigo-600 text-white" : "bg-muted/60 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Required ({requiredCount})
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 space-y-3 max-h-[700px] overflow-y-auto">
              {filteredColumns.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground text-xs">
                  No columns match your search &amp; filter criteria.
                </div>
              ) : (
                filteredColumns.map(({ col, originalIndex }) => (
                  <SchemaColumnCard
                    key={`${col.target}-${originalIndex}`}
                    column={col}
                    index={originalIndex}
                    sourceColumns={sourceData.columns}
                    sampleValue={
                      col.source
                        ? sourceData.sample_rows[0]?.[col.source]
                        : undefined
                    }
                    onChange={updateColumn}
                    onRemove={columns.length > 1 ? removeColumn : undefined}
                  />
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* SECTION 5: Execution Action Center */}
      <div className="sticky bottom-4 z-40 rounded-2xl border border-border/80 bg-background/95 backdrop-blur-md p-4 sm:p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <span className="text-xs font-bold text-foreground">Migration Readiness Checklist</span>
              {canRun ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="size-3" />
                  Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                  Setup Incomplete
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-xs">
              {!sourceData
                ? "Upload or connect to a source data file or SQL database."
                : targetMode === "file" && !template
                  ? "Load a mapping template or workbook with a Mapping sheet."
                  : columns.length === 0
                    ? "Target column definitions are required."
                    : `${sourceData.row_count.toLocaleString()} rows ready for validation and transformation.`}
            </p>
          </div>

          <Button
            size="lg"
            className="w-full sm:w-auto min-w-[240px] h-12 bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white font-bold shadow-md shadow-indigo-500/20 text-sm gap-2 transition-all hover:scale-[1.02]"
            disabled={!canRun}
            onClick={() => void handleRunMigration()}
          >
            {isRunning ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Executing Migration Pipeline…
              </>
            ) : (
              <>
                <Play className="size-4 fill-white" />
                Validate &amp; Run Migration
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5 animate-in fade-in">
          <AlertCircle className="size-4" />
          <AlertTitle className="text-xs font-bold">Migration Pipeline Error</AlertTitle>
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}
    </main>
  );
}