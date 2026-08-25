"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { connectIFS } from "@/lib/api";
import type { IFSCredentials, IFSConnectResponse } from "@/lib/types";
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
  disabled?: boolean;
}

export function IFSAuthPanel({ onConnectionChange, disabled }: IFSAuthPanelProps) {
  const [credentials, setCredentials] = useState<IFSCredentials>({
    base_url: "https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1",
    token_url: "https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4-dev2/protocol/openid-connect/token",
    client_id: "",
    client_secret: "",
  });

  const [showSecret, setShowSecret] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionInfo, setConnectionInfo] = useState<IFSConnectResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // Auto-load saved credentials from localStorage on initial render
  useEffect(() => {
    try {
      const saved = localStorage.getItem(IFS_STORAGE_KEY);
      if (saved) {
        const parsed: IFSCredentials = JSON.parse(saved);
        if (parsed.client_id && parsed.client_secret) {
          setCredentials(parsed);
          // Silently verify or auto-connect
          verifyAndSave(parsed, false);
        }
      }
    } catch {
      // Ignore parse error
    }
  }, []);

  const updateCred = (patch: Partial<IFSCredentials>) => {
    setCredentials((prev) => ({ ...prev, ...patch }));
  };

  const verifyAndSave = async (credsToVerify: IFSCredentials, isUserClick = true) => {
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

      // Save to localStorage
      localStorage.setItem(IFS_STORAGE_KEY, JSON.stringify(credsToVerify));
      onConnectionChange(credsToVerify);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to authenticate with IFS.";
      setError(msg);
      setConnectionInfo(null);
      onConnectionChange(null);
      if (!isUserClick) setIsEditing(true); // Open edit mode if auto-connect failed
    } finally {
      setIsConnecting(false);
    }
  };

  const handleClearCredentials = () => {
    localStorage.removeItem(IFS_STORAGE_KEY);
    setCredentials({
      base_url: "https://prahor4-dev2.build.ifs.cloud/main/ifsapplications/projection/v1",
      token_url: "https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4-dev2/protocol/openid-connect/token",
      client_id: "",
      client_secret: "",
    });
    setConnectionInfo(null);
    setError(null);
    setIsEditing(true);
    onConnectionChange(null);
  };

  const isConnected = Boolean(connectionInfo?.connected && !isEditing);
  const busy = disabled || isConnecting;

  return (
    <Card className={isConnected ? "border-emerald-500/30 bg-emerald-500/5" : ""}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className={`size-5 ${isConnected ? "text-emerald-600" : "text-primary"}`} />
            <CardTitle className="text-lg">IFS Cloud Authentication</CardTitle>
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
            ? "Your IAM credentials are authenticated and saved securely in local storage."
            : "Enter your IFS IAM Client credentials to obtain an OAuth2 access token."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isConnected ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-lg border bg-background p-4 text-sm">
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                Client ID: <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">{credentials.client_id}</span>
              </p>
              <p className="text-muted-foreground text-xs truncate max-w-md">
                Environment: {credentials.base_url}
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
                Change Credentials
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
                  placeholder="e.g. migration_iam_client"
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
                placeholder="https://prahor4-dev2.build.ifs.cloud/auth/realms/prahor4-dev2/protocol/openid-connect/token"
                value={credentials.token_url}
                disabled={busy}
                onChange={(e) => updateCred({ token_url: e.target.value })}
              />
              <p className="text-muted-foreground text-xs">
                Tokens are fetched using the Client Credentials grant and refreshed automatically.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <Button
                disabled={busy || !credentials.client_id || !credentials.client_secret}
                onClick={() => void verifyAndSave(credentials, true)}
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin mr-1.5" />
                    Authenticating with IFS...
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4 mr-1.5" />
                    Authenticate &amp; Save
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
            <AlertTitle>IFS Authentication Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}