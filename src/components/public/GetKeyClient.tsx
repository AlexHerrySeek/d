"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Cpu, Fingerprint, KeyRound, Loader2, RefreshCw, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BrandMark } from "@/components/public/BrandMark";
import { detectBrowserPlatform, getOrCreateClientDeviceId, getOrCreateClientHwid } from "@/lib/browser";
import { getAppId } from "@/lib/config";
import { formatDateTime, truncateMiddle } from "@/lib/utils";

type DeviceStatus = {
  keyId?: string;
  status?: string;
  rawStatus?: string;
  activatedAt?: string | null;
  expiresAt?: string | null;
  remainingMs?: number;
  deviceId?: string;
  platform?: string;
  appId?: string;
};

export function GetKeyClient() {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState("");
  const [hwid, setHwid] = useState("");
  const [platform, setPlatform] = useState<"android" | "ios" | "web">("web");
  const [appName, setAppName] = useState("ZUME");
  const [appId, setAppId] = useState(getAppId());
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [keyExpiresAt, setKeyExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [checkpointStarted, setCheckpointStarted] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);

  const appMissing = !appId;

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      setLoading(true);
      setError("");
      try {
        if (appMissing) {
          setError("No application is configured. Set NEXT_PUBLIC_APP_ID after creating an application in Admin → Applications.");
          return;
        }
        const nextDeviceId = getOrCreateClientDeviceId();
        const nextHwid = getOrCreateClientHwid();
        const detectedPlatform = detectBrowserPlatform();
        setDeviceId(nextDeviceId);
        setHwid(nextHwid);
        setPlatform(detectedPlatform);
        const registration = await fetch("/api/device/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deviceId: nextDeviceId, hwid: nextHwid, platform: detectedPlatform, appId, clientVersion: "web-1.0.0" }),
        });
        const registrationBody = await registration.json().catch(() => ({}));
        if (!registration.ok) throw new Error(registrationBody?.error?.message ?? "Device registration failed.");
        if (!cancelled) setAppName(registrationBody.app?.name ?? "ZUME");
        const statusResponse = await fetch(`/api/key/status?deviceId=${encodeURIComponent(nextDeviceId)}`);
        const statusBody = await statusResponse.json().catch(() => ({}));
        if (statusResponse.ok) {
          if (!cancelled) {
            setKeyStatus(statusBody.status ?? "none");
            setKeyExpiresAt(statusBody.expiresAt ?? null);
          }
        } else if (statusResponse.status !== 404) {
          throw new Error(statusBody?.error?.message ?? "Unable to read key status.");
        }
        if (!cancelled) setLastChecked(new Date().toISOString());
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Initialization failed.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [appMissing, appId]);

  const hasActiveKey = useMemo(() => keyStatus === "active", [keyStatus]);
  const hasRestrictedKey = keyStatus === "expired" || keyStatus === "revoked" || keyStatus === "pending";

  async function startGetKey() {
    if (!deviceId || appMissing) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/checkpoint/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ deviceId, appId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to start GetKey.");
      if (body.alreadyHasKey) {
        setKeyStatus("active");
        router.push(`/key?deviceId=${encodeURIComponent(deviceId)}`);
        return;
      }
      setCheckpointStarted(true);
      router.push(`/checkpoint/${body.sessionId}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "GetKey failed.");
    } finally {
      setWorking(false);
    }
  }

  async function refreshStatus() {
    if (!deviceId || appMissing) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(`/api/key/status?deviceId=${encodeURIComponent(deviceId)}`);
      const body = await response.json().catch(() => ({}));
      if (response.status === 404) {
        setKeyStatus("none");
        setKeyExpiresAt(null);
      } else if (response.ok) {
        setKeyStatus(body.status ?? "active");
        setKeyExpiresAt(body.expiresAt ?? null);
      } else {
        throw new Error(body?.error?.message ?? "Unable to refresh status.");
      }
      setLastChecked(new Date().toISOString());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Refresh failed.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="min-h-screen">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[360px] w-[520px] rounded-full bg-cyan-500/8 blur-[140px]" />
      </div>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between">
          <BrandMark />
          <Badge variant="outline" className="gap-2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Secure issuance</Badge>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
          <section className="rounded-3xl border bg-card/65 p-6 shadow-glass backdrop-blur sm:p-8">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">GetKey</p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Device-bound access</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Connect this device, complete a server-verified checkpoint and receive a key bound to this HWID. Keys are never issued merely because a client request succeeded.</p>
            <div className="mt-8">
              {loading ? <div className="flex items-center gap-3 rounded-2xl border bg-background/40 p-5"><Loader2 className="h-5 w-5 animate-spin text-primary" /><div><p className="text-sm font-medium">Connecting device…</p><p className="text-xs text-muted-foreground">Registering this browser and checking its key state.</p></div></div> : error ? (
                <div className="rounded-2xl border border-red-500/25 bg-red-500/8 p-5">
                  <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-4 w-4 text-red-400" /><div><p className="text-sm font-semibold text-red-200">Unable to connect</p><p className="mt-1 text-sm text-muted-foreground">{error}</p></div></div>
                  {appMissing ? <p className="mt-3 text-xs text-muted-foreground">Configure the application ID in your environment, then restart the server.</p> : <Button className="mt-4" variant="outline" onClick={() => window.location.reload()}>Retry</Button>}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <StatusCard icon={Smartphone} label="Platform" value={platform === "android" ? "Android" : platform === "ios" ? "iOS" : "WebView / Web"} detail="Detected from user agent" />
                    <StatusCard icon={Fingerprint} label="HWID" value="Verified" detail="Stable device fingerprint" />
                    <StatusCard icon={Cpu} label="Device" value={deviceId ? truncateMiddle(deviceId, 6) : "—"} detail="Registered with this browser" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {hasActiveKey ? <Button size="lg" asChild><Link href={`/key?deviceId=${encodeURIComponent(deviceId)}`}><KeyRound className="h-4 w-4" /> View active key</Link></Button> : (
                      <Button size="lg" onClick={startGetKey} disabled={working}>{working ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}{working ? "Preparing…" : "Get key"}</Button>
                    )}
                    <Button variant="outline" onClick={refreshStatus} disabled={working}><RefreshCw className="h-4 w-4" /> Refresh</Button>
                  </div>
                  {keyStatus === "pending" ? <div className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/8 p-3 text-xs text-amber-200"><KeyRound className="mt-0.5 h-3.5 w-3.5" />A pending key exists for this device. Completing the checkpoint will activate it.</div> : null}
                  {hasRestrictedKey ? <div className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/8 p-3 text-xs text-amber-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5" />The current key is {keyStatus}. Complete a new checkpoint to request a replacement.</div> : null}
                  {hasActiveKey && keyExpiresAt ? <div className="flex items-center justify-between rounded-lg border bg-emerald-500/6 p-3 text-xs"><span className="text-emerald-300">Active key expires</span><span className="font-mono text-emerald-200">{formatDateTime(keyExpiresAt)}</span></div> : null}
                  {checkpointStarted ? <div className="flex items-start gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/8 p-3 text-xs text-cyan-200"><CheckCircle2 className="h-3.5 w-3.5" />A checkpoint session was created. Follow the verification steps to continue.</div> : null}
                  <p className="text-[11px] text-muted-foreground">Last status check: {lastChecked ? formatDateTime(lastChecked) : "—"}{appName ? ` · ${appName}` : ""}</p>
                </div>
              )}
            </div>
          </section>
          <aside className="space-y-4">
            <Card className="p-5">
              <h2 className="text-sm font-semibold">How issuance works</h2>
              <ol className="mt-4 space-y-4 text-xs text-muted-foreground">
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">1</span><div><p className="font-medium text-foreground">Register</p><p>The device sends a stable identifier and platform HWID.</p></div></li>
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">2</span><div><p className="font-medium text-foreground">Verify</p><p>The server checks device state, application policy and existing keys.</p></div></li>
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">3</span><div><p className="font-medium text-foreground">Checkpoint</p><p>A short-lived session is created; completion is recorded by the server.</p></div></li>
                <li className="flex gap-3"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">4</span><div><p className="font-medium text-foreground">Issue</p><p>Only then is a key generated or activated and bound to this device.</p></div></li>
              </ol>
            </Card>
            <Card className="border-cyan-400/15 bg-cyan-400/5">
              <CardContent className="p-5">
                <div className="flex items-center gap-3"><Sparkles className="h-4 w-4 text-cyan-300" /><h2 className="text-sm font-semibold">Native integration</h2></div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">The Android and iOS SDKs use the same REST contracts. Browser demos use a stable synthetic HWID and must not be treated as proof of hardware identity.</p>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  );
}

function StatusCard({ icon: Icon, label, value, detail }: { icon: typeof Smartphone; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border bg-background/50 p-4">
      <div className="flex items-center gap-2 text-muted-foreground"><Icon className="h-4 w-4" /><span className="text-xs font-medium">{label}</span></div>
      <p className="mt-3 truncate text-sm font-semibold">{value}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{detail}</p>
    </div>
  );
}
