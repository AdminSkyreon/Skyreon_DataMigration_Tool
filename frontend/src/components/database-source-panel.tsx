"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Filter,
  Layers,
  Loader2,
  Lock,
  Server,
  Shield,
  TableProperties,
} from "lucide-react";

import {
  fetchDatabaseColumns,
  fetchDatabaseTables,
  loadDatabaseTable,
} from "@/lib/api";
import type { UploadResponse } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface DatabaseConnection {
  server: string;
  database: string;
  username: string;
  password: string;
  trusted_connection: boolean;
}

interface DatabaseSourcePanelProps {
  disabled?: boolean;
  onLoaded: (data: UploadResponse, connection: DatabaseConnection, table: string) => void;
  onError: (message: string) => void;
}

export function DatabaseSourcePanel({
  disabled,
  onLoaded,
  onError,
}: DatabaseSourcePanelProps) {
  const [connection, setConnection] = useState<DatabaseConnection>({
    server: "",
    database: "",
    username: "",
    password: "",
    trusted_connection: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [whereClause, setWhereClause] = useState("");
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingTable, setIsLoadingTable] = useState(false);

  const updateConnection = (patch: Partial<DatabaseConnection>) => {
    setConnection((prev) => ({ ...prev, ...patch }));
  };

  const handleConnect = async () => {
    onError("");
    setIsConnecting(true);
    setTables([]);
    setSelectedTable("");
    try {
      const result = await fetchDatabaseTables(connection);
      setTables(result.tables);
      if (result.tables.length === 0) {
        onError("No tables found in this database.");
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to connect to database.");
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLoadTable = async () => {
    if (!selectedTable) {
      onError("Select a table first.");
      return;
    }
    onError("");
    setIsLoadingTable(true);
    try {
      await fetchDatabaseColumns({ ...connection, table: selectedTable });
      const data = await loadDatabaseTable({
        ...connection,
        table: selectedTable,
        where_clause: whereClause.trim() || undefined,
      });
      onLoaded(data, connection, selectedTable);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load table data.");
    } finally {
      setIsLoadingTable(false);
    }
  };

  const busy = disabled || isConnecting || isLoadingTable;
  const isConnected = tables.length > 0;

  return (
    <Card className="relative overflow-hidden border border-border shadow-xs">
      <div className="h-1 w-full bg-gradient-to-r from-blue-600 to-indigo-500" />
      
      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Database className="size-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                SQL Server Database Source
                {isConnected && (
                  <Badge variant="outline" className="border-emerald-500/30 text-emerald-700 bg-emerald-500/10 text-[11px] gap-1 font-medium">
                    <CheckCircle2 className="size-3" />
                    {tables.length} Tables Discovered
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                Connect directly to your Microsoft SQL Server or Azure SQL database instance.
              </CardDescription>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="db-server" className="text-xs font-semibold text-foreground/90 flex items-center gap-1.5">
                <Server className="size-3.5 text-blue-500" />
                Server Hostname / Instance <span className="text-destructive">*</span>
              </Label>
              <Input
                id="db-server"
                placeholder="localhost or server.database.windows.net"
                value={connection.server}
                disabled={busy}
                onChange={(e) => updateConnection({ server: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="db-name" className="text-xs font-semibold text-foreground/90 flex items-center gap-1.5">
                <Database className="size-3.5 text-blue-500" />
                Database Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="db-name"
                placeholder="e.g. ERP_Master_DB"
                value={connection.database}
                disabled={busy}
                onChange={(e) => updateConnection({ database: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <Checkbox
              id="trusted-connection"
              checked={connection.trusted_connection}
              disabled={busy}
              onCheckedChange={(value) =>
                updateConnection({ trusted_connection: value === true })
              }
            />
            <Label htmlFor="trusted-connection" className="text-xs font-medium cursor-pointer flex items-center gap-1.5 text-foreground/90">
              <Shield className="size-3.5 text-indigo-500" />
              Use Windows Integrated Authentication (Trusted Connection)
            </Label>
          </div>

          {!connection.trusted_connection && (
            <div className="grid gap-4 md:grid-cols-2 pt-1 border-t border-border/60">
              <div className="space-y-1.5">
                <Label htmlFor="db-user" className="text-xs font-semibold text-foreground/90">
                  SQL Username <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="db-user"
                  placeholder="sa"
                  value={connection.username}
                  disabled={busy}
                  onChange={(e) => updateConnection({ username: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="db-password" className="text-xs font-semibold text-foreground/90 flex items-center gap-1">
                  <Lock className="size-3 text-muted-foreground" />
                  SQL Password <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="db-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter SQL password"
                    value={connection.password}
                    disabled={busy}
                    onChange={(e) => updateConnection({ password: e.target.value })}
                    className="h-9 text-xs font-mono pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="pt-2">
            <Button
              disabled={busy || !connection.server || !connection.database}
              onClick={() => void handleConnect()}
              size="sm"
              className="gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium shadow-xs"
            >
              {isConnecting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Connecting to SQL Server...
                </>
              ) : (
                <>
                  <Database className="size-3.5" />
                  Connect &amp; List Tables
                </>
              )}
            </Button>
          </div>
        </div>

        {tables.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-4 space-y-4 shadow-xs animate-in fade-in slide-in-from-top-2 duration-300">
            <div className="flex items-center gap-2 border-b border-border/60 pb-2">
              <TableProperties className="size-4 text-blue-600" />
              <h4 className="font-semibold text-sm text-foreground">Select Source Table &amp; Filter</h4>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground/90">Source Table <span className="text-destructive">*</span></Label>
                <Select
                  value={selectedTable}
                  disabled={busy}
                  onValueChange={(value) => setSelectedTable(value ?? "")}
                >
                  <SelectTrigger className="w-full h-9 text-xs font-mono">
                    <SelectValue placeholder="Choose a table from database" />
                  </SelectTrigger>
                  <SelectContent>
                    {tables.map((table) => (
                      <SelectItem key={table} value={table} className="text-xs font-mono">
                        {table}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="where-clause" className="text-xs font-semibold text-foreground/90 flex items-center gap-1">
                  <Filter className="size-3 text-muted-foreground" />
                  SQL WHERE Filter (Optional)
                </Label>
                <Input
                  id="where-clause"
                  placeholder="e.g. Status = 'ACTIVE' AND Year = 2026"
                  value={whereClause}
                  disabled={busy}
                  onChange={(e) => setWhereClause(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <Button
              disabled={busy || !selectedTable}
              onClick={() => void handleLoadTable()}
              size="sm"
              className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-xs"
            >
              {isLoadingTable ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Reading Records &amp; Columns...
                </>
              ) : (
                <>
                  <Layers className="size-3.5" />
                  Load Table Data For Migration
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
