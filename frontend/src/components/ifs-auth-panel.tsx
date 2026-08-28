"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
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
    <Card className={`relative overflow-hidden transition-all duration-300 border ${
      isConnected 
        ? "border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.03] to-transparent shadow-xs" 
        : "border-border shadow-xs"
    }`}>
      {/* Top indicator bar */}
      <div className={`h-1 w-full ${isConnected ? "bg-gradient-to-r from-emerald-500 to-teal-400" : "bg-gradient-to-r from-indigo-500 to-sky-400"}`} />

      <CardHeader className="pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex size-10 items-center justify-center rounded-xl transition-colors ${
              isConnected 
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" 
                : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
            }`}>
              <Cloud className="size-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                IFS Cloud Target Connector
                {isConnected && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="relative flex size-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500"></span>
                    </span>
                    Live OData Connection
                  </span>
                )}
              </CardTitle>
              <CardDescription className="text-xs">
                {isConnected
                  ? "Connected via OAuth2 Client Credentials. Ready to pull live entity sets and synchronize data."
                  : "Authenticate with your IFS Cloud IAM to auto-discover table fields and validate schema."}
              </CardDescription>
            </div>
          </div>

          {isConnected && (
            <Badge variant="outline" className="self-start sm:self-auto border-emerald-500/30 text-emerald-700 dark:text-emerald-300 bg-emerald-500/5 px-2.5 py-1 text-xs font-mono">
              Env: {connectionInfo?.environment || "IFS Cloud Dev"}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        {isConnected ? (
          <div className="space-y-4">
            {/* Connected Info Panel */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-600" />
                  <span className="font-semibold text-foreground">Client ID:</span>
                  <span className="font-mono bg-background px-2 py-0.5 rounded border text-foreground/90 font-medium">
                    {credentials.client_id}
                  </span>
                </div>
                <p className="text-muted-foreground truncate max-w-lg text-[11px]">
                  Endpoint: {credentials.base_url}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  disabled={busy}
                  className="h-8 text-xs font-medium"
                >
                  <KeyRound className="size-3.5 mr-1 text-indigo-500" />
                  Change Credentials
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={handleClearCredentials}
                  disabled={busy}
                >
                  <Trash2 className="size-3.5 mr-1" />
                  Disconnect
                </Button>
              </div>
            </div>

            {/* Target Projection & Table Selection */}
            <div className="rounded-xl border border-border/90 bg-card p-4 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-1 rounded-md bg-indigo-500/10 text-indigo-600">
                    <TableProperties className="size-4" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-foreground">Target Entity &amp; Projection</h4>
                    <p className="text-muted-foreground text-xs">Select which IFS OData entity table to migrate records into</p>
                  </div>
                </div>
                {loadedSchemaInfo && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                    <CheckCircle2 className="size-3.5" />
                    {loadedSchemaInfo}
                  </span>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ifs-projection" className="text-xs font-semibold text-foreground/90">
                    Projection Service
                  </Label>
                  <Input
                    id="ifs-projection"
                    value={projection}
                    disabled={busy}
                    placeholder="CustomerHandling.svc"
                    onChange={(e) => setProjection(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <p className="text-muted-foreground text-[11px]">e.g. CustomerHandling.svc or PartCatalogHandling.svc</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ifs-entity-set" className="text-xs font-semibold text-foreground/90">
                    Entity Set (Target Table)
                  </Label>
                  <Input
                    id="ifs-entity-set"
                    value={entitySet}
                    disabled={busy}
                    placeholder="CustomerInfoSet"
                    onChange={(e) => setEntitySet(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <p className="text-muted-foreground text-[11px]">e.g. CustomerInfoSet or PartCatalogSet</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Button
                  onClick={() => void handleFetchSchema()}
                  disabled={busy || !projection || !entitySet}
                  size="sm"
                  className="h-9 gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs font-medium"
                >
                  {isLoadingSchema ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Discovering Schema via $metadata...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="size-3.5" />
                      Fetch &amp; Auto-Map Schema
                    </>
                  )}
                </Button>

                <p className="text-[11px] text-muted-foreground">
                  Fetches live EDM properties, types, requirements and keys automatically.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ifs-base-url" className="text-xs font-semibold text-foreground/90">
                IFS Projection Base URL
              </Label>
              <Input
                id="ifs-base-url"
                placeholder="https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1"
                value={credentials.base_url}
                disabled={busy}
                onChange={(e) => updateCred({ base_url: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ifs-client-id" className="text-xs font-semibold text-foreground/90">
                  IAM Client ID <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="ifs-client-id"
                  placeholder="e.g. IFS_postman or SKYREON_MIGRATOR"
                  value={credentials.client_id}
                  disabled={busy}
                  onChange={(e) => updateCred({ client_id: e.target.value })}
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ifs-client-secret" className="text-xs font-semibold text-foreground/90">
                  IAM Client Secret <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="ifs-client-secret"
                    type={showSecret ? "text" : "password"}
                    placeholder="Enter IAM client secret"
                    value={credentials.client_secret}
                    disabled={busy}
                    onChange={(e) => updateCred({ client_secret: e.target.value })}
                    className="h-9 text-xs font-mono pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(!showSecret)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showSecret ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ifs-token-url" className="text-xs font-semibold text-foreground/90">
                OAuth2 Token Endpoint URL <span className="text-destructive">*</span>
              </Label>
              <Input
                id="ifs-token-url"
                placeholder="https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4dev2/protocol/openid-connect/token"
                value={credentials.token_url}
                disabled={busy}
                onChange={(e) => updateCred({ token_url: e.target.value })}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-3 pt-2">
              <Button
                disabled={busy || !credentials.client_id || !credentials.client_secret}
                onClick={() => void verifyAndConnect(credentials, true)}
                className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium shadow-xs"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Authenticating with IFS IAM...
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4" />
                    Connect &amp; Auto-Discover Schema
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
          <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
            <AlertCircle className="size-4" />
            <AlertTitle className="text-xs font-semibold">IFS Connection Issue</AlertTitle>
            <AlertDescription className="text-xs">{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}