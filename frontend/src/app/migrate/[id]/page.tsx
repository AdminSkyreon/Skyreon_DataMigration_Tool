"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Download,
  Loader2,
  Rocket,
  Send,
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
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Migration results</h1>
        <p className="text-muted-foreground text-sm">Job {jobId}</p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Validation Result Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {isRunning ? (
              <Loader2 className="size-5 animate-spin" />
            ) : isComplete ? (
              <CheckCircle2 className="size-5 text-green-600" />
            ) : (
              <AlertCircle className="size-5" />
            )}
            {status?.status ?? "Loading..."}
          </CardTitle>
          <CardDescription>
            {status
              ? `${status.processed_rows.toLocaleString()} / ${status.total_rows.toLocaleString()} rows processed`
              : "Fetching migration status..."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Validation Progress</span>
              <span>{progress}%</span>
            </div>
            <Progress value={progress} />
          </div>

          {status && (
            <div className="rounded-lg border p-4 text-sm">
              <p>
                <strong>{status.total_rows.toLocaleString()}</strong> rows total ·{" "}
                <strong className="text-green-700">{status.success_count.toLocaleString()}</strong>{" "}
                succeeded ·{" "}
                <strong className="text-destructive">{status.error_count.toLocaleString()}</strong>{" "}
                failed
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge variant="secondary">
                  Output: {status.output_format.toUpperCase()}
                </Badge>
              </div>
            </div>
          )}

          {isFailed && status?.error_message && (
            <Alert variant="destructive">
              <AlertTitle>Migration failed</AlertTitle>
              <AlertDescription>{status.error_message}</AlertDescription>
            </Alert>
          )}

          {isComplete && status && status.error_breakdown.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-sm font-medium">Error breakdown</h2>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Error type</TableHead>
                    <TableHead className="text-right">Count</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {status.error_breakdown.map((item) => (
                    <TableRow key={item.error_type}>
                      <TableCell>{item.error_type}</TableCell>
                      <TableCell className="text-right">{item.count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {isComplete && (
            <div className="flex flex-wrap gap-3">
              <Button
                onClick={() => void handleDownload("success")}
                disabled={downloading !== null}
              >
                {downloading === "success" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                Download Success File
              </Button>
              <Button
                variant="outline"
                onClick={() => void handleDownload("errors")}
                disabled={downloading !== null}
              >
                {downloading === "errors" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                Download Error File
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleDownload("both")}
                disabled={downloading !== null}
              >
                {downloading === "both" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
                Download both (ZIP)
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Direct IFS Cloud Migration Section */}
      {isComplete && (status?.success_count ?? 0) > 0 && (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Cloud className="size-5 text-primary" />
              <CardTitle className="text-lg">Direct Push to IFS Cloud</CardTitle>
            </div>
            <CardDescription>
              Target Entity: <span className="font-mono text-xs font-semibold">{ifsJobMeta?.ifs_entity_set ?? "CustomerInfoSet"}</span> ({ifsJobMeta?.ifs_projection ?? "CustomerHandling.svc"})
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {!ifsPushStatus ? (
              <div className="space-y-4">
                <p className="text-sm text-foreground">
                  Ready to insert <strong>{status?.success_count}</strong> validated records directly into your IFS Cloud table via the OData API.
                </p>
                <Button
                  size="lg"
                  className="w-full sm:w-auto gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
                  disabled={isStartingPush}
                  onClick={() => void handleProceedToIFS()}
                >
                  {isStartingPush ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Connecting to IFS...
                    </>
                  ) : (
                    <>
                      <Rocket className="size-4" />
                      Proceed &amp; Migrate to IFS Cloud
                    </>
                  )}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm font-medium">
                    <span className="flex items-center gap-1.5">
                      {isPushing ? (
                        <>
                          <Loader2 className="size-4 animate-spin text-primary" />
                          Pushing records to IFS Cloud...
                        </>
                      ) : isPushCompleted ? (
                        <>
                          <CheckCircle2 className="size-4 text-emerald-600" />
                          IFS Cloud Push Completed!
                        </>
                      ) : (
                        "IFS Push Failed"
                      )}
                    </span>
                    <span>{pushProgress}%</span>
                  </div>
                  <Progress value={pushProgress} />
                </div>

                <div className="rounded-lg border bg-background p-4 text-sm space-y-1">
                  <p>
                    <strong>{ifsPushStatus.total_rows}</strong> total ·{" "}
                    <strong className="text-emerald-700">{ifsPushStatus.pushed_count} created in IFS</strong> ·{" "}
                    <strong className={ifsPushStatus.failed_count > 0 ? "text-destructive" : "text-muted-foreground"}>
                      {ifsPushStatus.failed_count} failed
                    </strong>
                  </p>
                </div>

                {isPushCompleted && ifsPushStatus.failed_count === 0 && (
                  <Alert className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800">
                    <CheckCircle2 className="size-4 text-emerald-600" />
                    <AlertTitle>Migration Complete</AlertTitle>
                    <AlertDescription>
                      All {ifsPushStatus.pushed_count} records were successfully created in IFS Cloud table {ifsJobMeta?.ifs_entity_set ?? "CustomerInfoSet"}!
                    </AlertDescription>
                  </Alert>
                )}

                {ifsPushStatus.push_errors.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-medium text-destructive">IFS API Rejections</h3>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-16">Row</TableHead>
                          <TableHead>Error from IFS Cloud</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {ifsPushStatus.push_errors.map((err) => (
                          <TableRow key={err.row_index}>
                            <TableCell className="font-mono text-xs">{err.row_index}</TableCell>
                            <TableCell className="text-xs text-destructive">{err.error_message}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            )}

            {pushError && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" />
                <AlertTitle>Push Error</AlertTitle>
                <AlertDescription>{pushError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      <BackToDashboard />
    </main>
  );
}

