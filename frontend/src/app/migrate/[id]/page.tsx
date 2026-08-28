"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  Layers,
  Loader2,
  RefreshCw,
  Rocket,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";

import {
  downloadMigrationFile,
  getIFSPushStatus,
  getMigrationStatus,
  startIFSPush,
} from "@/lib/api";
import { BackToDashboard } from "@/components/back-to-dashboard";
import type { IFSCredentials, IFSPushStatus, MigrateStatus } from "@/lib/types";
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
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const POLL_INTERVAL_MS = 1500;
const IFS_STORAGE_KEY = "skyreon_ifs_credentials";

export default function MigrationResultsPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;

  const [status, setStatus] = useState<MigrateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<
    "success" | "errors" | "both" | null
  >(null);

  // IFS Push State
  const [ifsPushStatus, setIfsPushStatus] = useState<IFSPushStatus | null>(null);
  const [isStartingPush, setIsStartingPush] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [ifsJobMeta, setIfsJobMeta] = useState<{
    target_mode?: string;
    ifs_projection?: string;
    ifs_entity_set?: string;
  } | null>(null);

  // Load cached job metadata
  useEffect(() => {
    try {
      const cached = sessionStorage.getItem(`job:${jobId}`);
      if (cached) {
        setIfsJobMeta(JSON.parse(cached));
      }
    } catch {
      // Ignore
    }
  }, [jobId]);

  const handleDownload = async (kind: "success" | "errors" | "both") => {
    setDownloading(kind);
    setError(null);
    try {
      await downloadMigrationFile(jobId, kind, status?.output_format ?? "xlsx");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloading(null);
    }
  };

  // Poll validation status
  useEffect(() => {
    let active = true;

    const poll = async () => {
      try {
        const result = await getMigrationStatus(jobId);
        if (!active) return;
        setStatus(result);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load status.");
      }
    };

    void poll();
    const interval = setInterval(() => {
      void poll();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [jobId]);

  // Poll IFS Push status if pushing
  useEffect(() => {
    if (!ifsPushStatus || ifsPushStatus.status === "completed" || ifsPushStatus.status === "failed") {
      return;
    }

    let active = true;
    const interval = setInterval(async () => {
      try {
        const res = await getIFSPushStatus(jobId);
        if (!active) return;
        setIfsPushStatus(res);
      } catch {
        // Continue polling
      }
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [jobId, ifsPushStatus]);

  // Handle Proceed to Push to IFS
  const handleProceedToIFS = async () => {
    setPushError(null);
    setIsStartingPush(true);

    try {
      const savedCreds = localStorage.getItem(IFS_STORAGE_KEY);
      if (!savedCreds) {
        throw new Error("No IFS credentials found. Please reconnect to IFS on the dashboard.");
      }

      const creds: IFSCredentials = JSON.parse(savedCreds);
      const projection = ifsJobMeta?.ifs_projection ?? "CustomerHandling.svc";
      const entitySet = ifsJobMeta?.ifs_entity_set ?? "CustomerInfoSet";

      await startIFSPush({
        ...creds,
        job_id: jobId,
        projection,
        entity_set: entitySet,
      });

      setIfsPushStatus({
        job_id: jobId,
        status: "pushing",
        total_rows: status?.success_count ?? 0,
        pushed_count: 0,
        failed_count: 0,
        push_errors: [],
        error_message: null,
      });
    } catch (err) {
      setPushError(err instanceof Error ? err.message : "Failed to initiate push to IFS.");
    } finally {
      setIsStartingPush(false);
    }
  };

  const progress =
    status && status.total_rows > 0
      ? Math.round((status.processed_rows / status.total_rows) * 100)
      : 0;

  const isComplete = status?.status === "completed";
  const isFailed = status?.status === "failed";
  const isRunning =
    status?.status === "processing" || status?.status === "pending";

  const passRate =
    status && status.total_rows > 0
      ? Math.round((status.success_count / status.total_rows) * 100)
      : 0;

  const isPushing = ifsPushStatus?.status === "pushing";
  const isPushCompleted = ifsPushStatus?.status === "completed";
  const isPushFailed = ifsPushStatus?.status === "failed";

  const pushProgress =
    ifsPushStatus && ifsPushStatus.total_rows > 0
      ? Math.round(
          ((ifsPushStatus.pushed_count + ifsPushStatus.failed_count) /
            ifsPushStatus.total_rows) *
            100,
        )
      : 0;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 sm:px-6 lg:px-8 py-8">
      {/* Top Breadcrumb & Job Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <BackToDashboard />
            <ChevronRight className="size-3.5" />
            <span>Execution Summary</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground flex items-center gap-3">
            Migration Execution Center
            {isRunning && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75"></span>
                  <span className="relative inline-flex size-2 rounded-full bg-indigo-500"></span>
                </span>
                Processing Pipeline
              </span>
            )}
            {isComplete && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                <CheckCircle2 className="size-3.5" />
                Validation Completed
              </span>
            )}
          </h1>
          <p className="text-xs text-muted-foreground font-mono">
            Job ID: {jobId}
          </p>
        </div>
      </div>

      {error && (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
          <AlertCircle className="size-4" />
          <AlertTitle className="text-xs font-bold">Migration Error</AlertTitle>
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {/* KPI Stats Cards */}
      {status && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card className="border border-border/80 shadow-xs bg-card/80">
            <CardHeader className="p-4 pb-1">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
                <Layers className="size-3.5 text-indigo-500" />
                Total Records
              </span>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-foreground">
                {status.total_rows.toLocaleString()}
              </span>
              <span className="block text-[11px] text-muted-foreground mt-0.5">
                {status.processed_rows.toLocaleString()} processed
              </span>
            </CardContent>
          </Card>

          <Card className="border border-emerald-500/30 shadow-xs bg-emerald-500/[0.03]">
            <CardHeader className="p-4 pb-1">
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" />
                Validated Clean
              </span>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {status.success_count.toLocaleString()}
              </span>
              <span className="block text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                Passed all constraints
              </span>
            </CardContent>
          </Card>

          <Card className={`border shadow-xs ${
            status.error_count > 0 
              ? "border-rose-500/30 bg-rose-500/[0.03]" 
              : "border-border/80 bg-card/80"
          }`}>
            <CardHeader className="p-4 pb-1">
              <span className={`text-xs font-semibold flex items-center gap-1.5 ${
                status.error_count > 0 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground"
              }`}>
                <ShieldAlert className="size-3.5" />
                Rejections
              </span>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              <span className={`text-2xl sm:text-3xl font-extrabold ${
                status.error_count > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"
              }`}>
                {status.error_count.toLocaleString()}
              </span>
              <span className="block text-[11px] text-muted-foreground mt-0.5">
                Failed schema/rules
              </span>
            </CardContent>
          </Card>

          <Card className="border border-border/80 shadow-xs bg-card/80">
            <CardHeader className="p-4 pb-1">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-sky-500" />
                Quality Pass Rate
              </span>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-foreground">
                {passRate}%
              </span>
              <span className="block text-[11px] text-muted-foreground mt-0.5">
                Format: {status.output_format.toUpperCase()}
              </span>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Validation Progress Card */}
      <Card className="border border-border shadow-xs overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-indigo-500 to-teal-400" />
        
        <CardHeader className="p-5 pb-3">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                {isRunning ? (
                  <>
                    <Loader2 className="size-4 animate-spin text-indigo-600" />
                    Validation In Progress...
                  </>
                ) : isComplete ? (
                  <>
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    Transformation &amp; Validation Finished
                  </>
                ) : (
                  <>
                    <AlertCircle className="size-4 text-rose-600" />
                    Pipeline Execution Stalled
                  </>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                {status
                  ? `Processed ${status.processed_rows.toLocaleString()} of ${status.total_rows.toLocaleString()} records`
                  : "Connecting to validation worker..."}
              </CardDescription>
            </div>
            <span className="text-sm font-bold font-mono text-foreground">
              {progress}%
            </span>
          </div>
        </CardHeader>

        <CardContent className="p-5 pt-0 space-y-6">
          {/* Visual Progress Bar */}
          <div className="space-y-2">
            <Progress value={progress} className="h-2.5" />
          </div>

          {isFailed && status?.error_message && (
            <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
              <AlertTitle className="text-xs font-bold">Process Error</AlertTitle>
              <AlertDescription className="text-xs">{status.error_message}</AlertDescription>
            </Alert>
          )}

          {/* Error Breakdown Section */}
          {isComplete && status && status.error_breakdown.length > 0 && (
            <div className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
                  <ShieldAlert className="size-4 text-rose-500" />
                  Validation Rejection Breakdown
                </h3>
                <span className="text-[11px] text-muted-foreground">
                  {status.error_breakdown.length} issue categories detected
                </span>
              </div>

              <div className="rounded-lg border border-border bg-card overflow-hidden">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="text-xs font-semibold">Violation Rule / Constraint</TableHead>
                      <TableHead className="text-xs font-semibold text-right">Violating Rows</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {status.error_breakdown.map((item) => (
                      <TableRow key={item.error_type} className="hover:bg-muted/30">
                        <TableCell className="text-xs font-medium text-foreground py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-1.5 rounded-full bg-rose-500" />
                            {item.error_type}
                          </span>
                        </TableCell>
                        <TableCell className="text-xs font-mono font-bold text-right py-2.5 text-rose-600 dark:text-rose-400">
                          {item.count.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* Export Downloads Toolbar */}
          {isComplete && (
            <div className="space-y-2 pt-2 border-t border-border/60">
              <span className="text-xs font-semibold text-foreground block">
                Export Validation Results:
              </span>
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={() => void handleDownload("success")}
                  disabled={downloading !== null}
                  size="sm"
                  className="h-9 gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs text-xs"
                >
                  {downloading === "success" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5" />
                  )}
                  Download Validated Records ({status?.success_count.toLocaleString()})
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownload("errors")}
                  disabled={downloading !== null || status?.error_count === 0}
                  className="h-9 gap-2 text-xs font-medium"
                >
                  {downloading === "errors" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5 text-rose-500" />
                  )}
                  Download Rejection Audit Log ({status?.error_count.toLocaleString()})
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDownload("both")}
                  disabled={downloading !== null}
                  className="h-9 gap-2 text-xs font-medium"
                >
                  {downloading === "both" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Download className="size-3.5" />
                  )}
                  Download Complete Bundle (ZIP)
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Direct Push to IFS Cloud Section */}
      {isComplete && (status?.success_count ?? 0) > 0 && (
        <Card className="relative overflow-hidden border-2 border-indigo-500/30 bg-gradient-to-br from-indigo-900/[0.04] via-background to-sky-900/[0.04] shadow-md">
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500" />
          
          <CardHeader className="p-5 pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                  <Cloud className="size-5" />
                </div>
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    Synchronize Directly to IFS Cloud
                    <Badge className="bg-indigo-600 text-white text-[10px]">OData Sync</Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Target Table: <span className="font-mono font-semibold text-foreground">{ifsJobMeta?.ifs_entity_set ?? "CustomerInfoSet"}</span> ({ifsJobMeta?.ifs_projection ?? "CustomerHandling.svc"})
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5 pt-1 space-y-5">
            {!ifsPushStatus ? (
              <div className="space-y-4 rounded-xl border border-border/80 bg-card p-4">
                <div className="flex items-center gap-2 text-xs text-foreground">
                  <Zap className="size-4 text-indigo-500" />
                  <span>
                    Ready to stream <strong>{status?.success_count.toLocaleString()}</strong> clean validated records into IFS Cloud entity set via REST/OData API.
                  </span>
                </div>

                <Button
                  size="lg"
                  className="w-full sm:w-auto h-11 px-6 gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold shadow-md shadow-emerald-500/20 text-xs sm:text-sm"
                  disabled={isStartingPush}
                  onClick={() => void handleProceedToIFS()}
                >
                  {isStartingPush ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Connecting to IFS OData API...
                    </>
                  ) : (
                    <>
                      <Rocket className="size-4" />
                      Proceed &amp; Migrate to IFS Cloud
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-border/80 bg-card p-4">
                <div className="space-y-2">
                  <div className="flex justify-between items-center text-xs font-semibold">
                    <span className="flex items-center gap-2 text-foreground">
                      {isPushing ? (
                        <>
                          <Loader2 className="size-4 animate-spin text-indigo-600" />
                          Streaming Records into IFS Cloud Table...
                        </>
                      ) : isPushCompleted ? (
                        <>
                          <CheckCircle2 className="size-4 text-emerald-600" />
                          IFS Cloud Migration Complete!
                        </>
                      ) : (
                        <>
                          <AlertCircle className="size-4 text-rose-600" />
                          IFS Migration Encountered Issues
                        </>
                      )}
                    </span>
                    <span className="font-mono text-sm font-bold">{pushProgress}%</span>
                  </div>
                  <Progress value={pushProgress} className="h-2.5" />
                </div>

                <div className="rounded-lg border border-border/80 bg-muted/20 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="space-x-2">
                    <span className="text-muted-foreground">Total to Sync:</span>
                    <strong className="text-foreground">{ifsPushStatus.total_rows}</strong>
                  </div>
                  <div className="space-x-2">
                    <span className="text-muted-foreground">Created in IFS:</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{ifsPushStatus.pushed_count}</strong>
                  </div>
                  <div className="space-x-2">
                    <span className="text-muted-foreground">Rejections:</span>
                    <strong className={ifsPushStatus.failed_count > 0 ? "text-rose-600 font-bold" : "text-muted-foreground"}>
                      {ifsPushStatus.failed_count}
                    </strong>
                  </div>
                </div>

                {isPushCompleted && ifsPushStatus.failed_count === 0 && (
                  <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <AlertTitle className="text-xs font-bold">Migration Success!</AlertTitle>
                    <AlertDescription className="text-xs">
                      All {ifsPushStatus.pushed_count} records were successfully created in IFS Cloud table {ifsJobMeta?.ifs_entity_set ?? "CustomerInfoSet"}.
                    </AlertDescription>
                  </Alert>
                )}

                {ifsPushStatus.push_errors.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-xs font-bold text-rose-600 flex items-center gap-1.5">
                      <ShieldAlert className="size-3.5" />
                      IFS Cloud API Rejection Log ({ifsPushStatus.push_errors.length})
                    </h3>
                    <div className="rounded-lg border border-border bg-background overflow-hidden max-h-60 overflow-y-auto">
                      <Table>
                        <TableHeader className="bg-muted/40">
                          <TableRow>
                            <TableHead className="w-16 text-xs font-semibold">Row #</TableHead>
                            <TableHead className="text-xs font-semibold">API Error Message</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {ifsPushStatus.push_errors.map((err) => (
                            <TableRow key={err.row_index} className="hover:bg-muted/30">
                              <TableCell className="font-mono text-xs font-bold py-2">{err.row_index}</TableCell>
                              <TableCell className="text-xs text-rose-600 dark:text-rose-400 py-2 font-mono">{err.error_message}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {pushError && (
              <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
                <AlertCircle className="size-4" />
                <AlertTitle className="text-xs font-bold">IFS Push Connection Error</AlertTitle>
                <AlertDescription className="text-xs">{pushError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
