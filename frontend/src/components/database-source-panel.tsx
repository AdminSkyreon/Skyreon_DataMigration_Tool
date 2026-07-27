"use client";

import { useState } from "react";
import { Database, Loader2 } from "lucide-react";

import {
  fetchDatabaseColumns,
  fetchDatabaseTables,
  loadDatabaseTable,
} from "@/lib/api";
import type { UploadResponse } from "@/lib/types";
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

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Database className="size-5" />
          Connect to database
        </CardTitle>
        <CardDescription>
          SQL Server connection. Select a table, map columns, then run migration.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="db-server">Server</Label>
            <Input
              id="db-server"
              placeholder="localhost or server.database.windows.net"
              value={connection.server}
              disabled={busy}
              onChange={(e) => updateConnection({ server: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="db-name">Database</Label>
            <Input
              id="db-name"
              placeholder="MyDatabase"
              value={connection.database}
              disabled={busy}
              onChange={(e) => updateConnection({ database: e.target.value })}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="trusted-connection"
            checked={connection.trusted_connection}
            disabled={busy}
            onCheckedChange={(value) =>
              updateConnection({ trusted_connection: value === true })
            }
          />
          <Label htmlFor="trusted-connection">Use Windows / trusted connection</Label>
        </div>

        {!connection.trusted_connection && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="db-user">Username</Label>
              <Input
                id="db-user"
                value={connection.username}
                disabled={busy}
                onChange={(e) => updateConnection({ username: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="db-password">Password</Label>
              <Input
                id="db-password"
                type="password"
                value={connection.password}
                disabled={busy}
                onChange={(e) => updateConnection({ password: e.target.value })}
              />
            </div>
          </div>
        )}

        <Button disabled={busy || !connection.server || !connection.database} onClick={() => void handleConnect()}>
          {isConnecting ? <Loader2 className="size-4 animate-spin" /> : null}
          Connect &amp; load tables
        </Button>

        {tables.length > 0 && (
          <div className="space-y-4 border-t pt-4">
            <div className="space-y-2">
              <Label>Table</Label>
              <Select
                value={selectedTable}
                disabled={busy}
                onValueChange={(value) => setSelectedTable(value ?? "")}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a table" />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((table) => (
                    <SelectItem key={table} value={table}>
                      {table}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="where-clause">WHERE clause (optional)</Label>
              <Input
                id="where-clause"
                placeholder="e.g. Status = 'Active'"
                value={whereClause}
                disabled={busy}
                onChange={(e) => setWhereClause(e.target.value)}
              />
            </div>
            <Button
              disabled={busy || !selectedTable}
              onClick={() => void handleLoadTable()}
            >
              {isLoadingTable ? <Loader2 className="size-4 animate-spin" /> : null}
              Load table data
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
