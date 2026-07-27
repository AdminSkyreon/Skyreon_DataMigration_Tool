"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Download, Loader2 } from "lucide-react";

import { downloadMigrationFile, getMigrationStatus } from "@/lib/api";
import { BackToDashboard } from "@/components/back-to-dashboard";
import type { MigrateStatus } from "@/lib/types";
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

export default function MigrationResultsPage() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;

  const [status, setStatus] = useState<MigrateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<
    "success" | "errors" | "both" | null
  >(null);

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

  const progress =
    status && status.total_rows > 0
      ? Math.round((status.processed_rows / status.total_rows) * 100)
      : 0;

  const isComplete = status?.status === "completed";
  const isFailed = status?.status === "failed";
  const isRunning =
    status?.status === "processing" || status?.status === "pending";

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
              <span>Progress</span>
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

          <BackToDashboard />
        </CardContent>
      </Card>
    </main>
  );
}
