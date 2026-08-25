"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  TableProperties,
  Trash2,
} from "lucide-react";

import { connectIFS, fetchIFSSchema } from "@/lib/api";
import type { IFSCredentials, IFSConnectResponse, SchemaColumn } from "@/lib/types";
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
import { Label } from "@/components/ui/label";

const IFS_STORAGE_KEY = "skyreon_ifs_credentials";

interface IFSAuthPanelProps {
  onConnectionChange: (credentials: IFSCredentials | null) => void;
  onSchemaLoaded: (columns: SchemaColumn[], projection: string, entitySet: string) => void;
  disabled?: boolean;
}

export function IFSAuthPanel({
  onConnectionChange,
  onSchemaLoaded,
  disabled,
}: IFSAuthPanelProps) {
  const [credentials, setCredentials] = useState<IFSCredentials>({
    base_url: "https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1",
    token_url: "https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4dev2/protocol/openid-connect/token",
    client_id: "",
    client_secret: "",
  });

  const [projection, setProjection] = useState("CustomerHandling.svc");
  const [entitySet, setEntitySet] = useState("CustomerInfoSet");

  const [showSecret, setShowSecret] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingSchema, setIsLoadingSchema] = useState(false);
  const [connectionInfo, setConnectionInfo] = useState<IFSConnectResponse | null>(null);
  const [loadedSchemaInfo, setLoadedSchemaInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // Auto-load saved credentials from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(IFS_STORAGE_KEY);
      if (saved) {
        const parsed: IFSCredentials = JSON.parse(saved);
        if (parsed.client_id && parsed.client_secret) {
          setCredentials(parsed);
          verifyAndConnect(parsed, false);
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, []);

  const updateCred = (patch: Partial<IFSCredentials>) => {
    setCredentials((prev) => ({ ...prev, ...patch }));
  };

  const verifyAndConnect = async (credsToVerify: IFSCredentials, isUserClick = true) => {
    if (!credsToVerify.client_id || !credsToVerify.client_secret || !credsToVerify.token_url) {
      if (isUserClick) setError("Please fill in all required IFS credentials.");
      return;
    }

    setError(null);
    setIsConnecting(true);

    try {
      const res = await connectIFS(credsToVerify);
      setConnectionInfo(res);
      setIsEditing(false);
      localStorage.setItem(IFS_STORAGE_KEY, JSON.stringify(credsToVerify));
      onConnectionChange(credsToVerify);

      // Automatically fetch schema for CustomerHandling upon initial connect
      if (isUserClick) {
        await handleFetchSchema(credsToVerify);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to authenticate with IFS.";
      setError(msg);
      setConnectionInfo(null);
      onConnectionChange(null);
      if (!isUserClick) setIsEditing(true);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleFetchSchema = async (activeCreds = credentials) => {
    if (!activeCreds.client_id || !activeCreds.client_secret) {
      setError("Connect to IFS first.");
      return;
    }

    setError(null);
    setIsLoadingSchema(true);

    try {
      const res = await fetchIFSSchema({
        ...activeCreds,
        projection,
        entity_set: entitySet,
      });

      setLoadedSchemaInfo(`${res.total_columns} columns loaded from ${entitySet}`);
      onSchemaLoaded(res.columns, projection, entitySet);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to fetch IFS table schema.";
      setError(msg);
    } finally {
      setIsLoadingSchema(false);
    }
  };

  const handleClearCredentials = () => {
    localStorage.removeItem(IFS_STORAGE_KEY);
    setCredentials({
      base_url: "https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1",
      token_url: "https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4dev2/protocol/openid-connect/token",
      client_id: "",
      client_secret: "",
    });
    setConnectionInfo(null);
    setLoadedSchemaInfo(null);
    setError(null);
    setIsEditing(true);
    onConnectionChange(null);
  };

  const isConnected = Boolean(connectionInfo?.connected && !isEditing);
  const busy = disabled || isConnecting || isLoadingSchema;

  return (
    <Card className={isConnected ? "border-emerald-500/30 bg-emerald-500/5" : ""}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className={`size-5 ${isConnected ? "text-emerald-600" : "text-primary"}`} />
            <CardTitle className="text-lg">IFS Cloud Target Connection</CardTitle>
          </div>
          {isConnected && (
            <Badge variant="outline" className="border-emerald-500 text-emerald-700 bg-emerald-50 gap-1.5 py-1 px-3">
              <CheckCircle2 className="size-3.5" />
              Connected: {connectionInfo?.environment}
            </Badge>
          )}
        </div>
        <CardDescription>
          {isConnected
            ? "Authenticated with IFS Cloud. Fetch target table schemas to map against your source data."
            : "Enter your IAM Client credentials to discover IFS projections and table structures."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isConnected ? (
          <div className="space-y-4">
            {/* Connection Bar */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-lg border bg-background p-3.5 text-sm">
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">
                  Client ID: <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">{credentials.client_id}</span>
                </p>
                <p className="text-muted-foreground text-xs truncate max-w-md">
                  Base URL: {credentials.base_url}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  disabled={busy}
                >
                  <KeyRound className="size-3.5 mr-1" />
                  Edit Credentials
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleClearCredentials}
                  disabled={busy}
                >
                  <Trash2 className="size-3.5 mr-1" />
                  Disconnect
                </Button>
              </div>
            </div>

            {/* Target Projection & Table Selection */}
            <div className="rounded-lg border bg-background p-4 space-y-4">
              <div className="flex items-center gap-2 font-medium text-sm border-b pb-2">
                <TableProperties className="size-4 text-primary" />
                Select IFS Target Table
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="ifs-projection">Projection Name</Label>
                  <Input
                    id="ifs-projection"
                    value={projection}
                    disabled={busy}
                    placeholder="CustomerHandling.svc"
                    onChange={(e) => setProjection(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">e.g. CustomerHandling.svc</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ifs-entity-set">Entity Set (Target Table)</Label>
                  <Input
                    id="ifs-entity-set"
                    value={entitySet}
                    disabled={busy}
                    placeholder="CustomerInfoSet"
                    onChange={(e) => setEntitySet(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">e.g. CustomerInfoSet</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button
                  onClick={() => void handleFetchSchema()}
                  disabled={busy || !projection || !entitySet}
                  className="gap-1.5"
                >
                  {isLoadingSchema ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Fetching $metadata from IFS...
                    </>
                  ) : (
                    <>
                      <Database className="size-4" />
                      Fetch Target Schema
                    </>
                  )}
                </Button>

                {loadedSchemaInfo && (
                  <span className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="size-4" />
                    {loadedSchemaInfo}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ifs-base-url">IFS Projection Base URL</Label>
              <Input
                id="ifs-base-url"
                placeholder="https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1"
                value={credentials.base_url}
                disabled={busy}
                onChange={(e) => updateCred({ base_url: e.target.value })}
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ifs-client-id">IAM Client ID *</Label>
                <Input
                  id="ifs-client-id"
                  placeholder="e.g. IFS_postman"
                  value={credentials.client_id}
                  disabled={busy}
                  onChange={(e) => updateCred({ client_id: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ifs-client-secret">IAM Client Secret *</Label>
                <div className="relative">
                  <Input
                    id="ifs-client-secret"
                    type={showSecret ? "text" : "password"}
                    placeholder="Enter IAM client secret"
                    value={credentials.client_secret}
                    disabled={busy}
                    onChange={(e) => updateCred({ client_secret: e.target.value })}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(!showSecret)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ifs-token-url">OAuth2 Token Endpoint URL *</Label>
              <Input
                id="ifs-token-url"
                placeholder="https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4dev2/protocol/openid-connect/token"
                value={credentials.token_url}
                disabled={busy}
                onChange={(e) => updateCred({ token_url: e.target.value })}
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <Button
                disabled={busy || !credentials.client_id || !credentials.client_secret}
                onClick={() => void verifyAndConnect(credentials, true)}
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin mr-1.5" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4 mr-1.5" />
                    Connect &amp; Fetch Schema
                  </>
                )}
              </Button>
              {isEditing && connectionInfo && (
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
                  Cancel
                </Button>
              )}
            </div>
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>IFS Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}