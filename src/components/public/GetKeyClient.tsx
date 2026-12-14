"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Cpu, Fingerprint, KeyRound, Loader2, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DeviceFacts } from "@/components/public/DeviceFacts";
import { SiteHeader } from "@/components/public/SiteHeader";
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

type Stage = "register" | "checkpoint" | "issued";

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
  const stage: Stage = hasActiveKey ? "issued" : checkpointStarted ? "checkpoint" : "register";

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

  const platformLabel = platform === "android" ? "Android" : platform === "ios" ? "iOS" : "WebView / Web";
  const deviceLabel = deviceId ? truncateMiddle(deviceId, 6) : "—";

  return (
    <div className="relative min-h-screen">
      <SiteHeader active="getkey" />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-primary">GetKey · issuance request</p>
            <h1 className="font-display text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">Request a key for this device</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
              The device is registered, its state is read from the server, and a checkpoint session is opened only
              when no active key exists.
            </p>
          </div>
          <Badge variant="outline" className="gap-2 font-mono uppercase tracking-[0.16em]">
            <span className={`h-1.5 w-1.5 rounded-full ${hasActiveKey ? "bg-emerald-400" : "bg-amber-400"}`} />
            {hasActiveKey ? "active key" : keyStatus ? keyStatus : "unprovisioned"}
          </Badge>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-3xl border border-border/80 bg-card/65 p-5 shadow-panel backdrop-blur sm:p-8">
            <ol className="mb-8 grid gap-3 sm:grid-cols-3">
              <Stage current={stage} index={1} label="Register device" />
              <Stage current={stage} index={2} label="Read key state" />
              <Stage current={stage} index={3} label={hasActiveKey ? "Key issued" : "Checkpoint"} />
            </ol>

            {loading ? (
              <div className="flex items-center gap-4 rounded-2xl border border-border/60 bg-background/40 p-6">
                <span className="h-9 w-9 shrink-0 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                <div>
                  <p className="text-sm font-medium">Connecting device…</p>
                  <p className="mt-1 text-xs text-muted-foreground">Registering this browser, then reading its key state.</p>
                </div>
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-red-500/25 bg-red-500/[0.07] p-6">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 text-red-400" />
                  <div>
                    <p className="text-sm font-semibold text-red-200">Unable to connect</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{error}</p>
                  </div>
                </div>
                {appMissing ? (
                  <p className="mt-4 text-xs leading-5 text-muted-foreground">
                    Configure <code className="font-mono">NEXT_PUBLIC_APP_ID</code> in your environment and restart the
                    server.
                  </p>
                ) : (
                  <Button className="mt-4" variant="outline" onClick={() => window.location.reload()}>
                    Retry
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Fact icon={Smartphone} label="Platform" value={platformLabel} hint="Detected from user agent" />
                  <Fact icon={Fingerprint} label="HWID" value="Bound" hint="HMAC-SHA-256 digest stored" />
                  <Fact icon={Cpu} label="Device" value={deviceLabel} mono hint="Registered with this browser" />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {hasActiveKey ? (
                    <Button size="lg" asChild>
                      <Link href={`/key?deviceId=${encodeURIComponent(deviceId)}`}>
                        <ShieldCheck className="h-4 w-4" /> View active key
                      </Link>
                    </Button>
                  ) : (
                    <Button size="lg" onClick={startGetKey} disabled={working}>
                      {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                      {working ? "Preparing…" : "Get key"}
                    </Button>
                  )}
                  <Button variant="outline" onClick={refreshStatus} disabled={working}>
                    <RefreshCw className="h-4 w-4" /> Refresh
                  </Button>
                </div>

                {keyStatus === "pending" ? (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/6 p-3 text-xs leading-5 text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    A pending key already exists for this device. Completing the checkpoint activates it.
                  </p>
                ) : null}
                {hasRestrictedKey ? (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-400/20 bg-amber-400/6 p-3 text-xs leading-5 text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    The current key is <span className="font-mono uppercase">{keyStatus}</span>. Complete a new
                    checkpoint to request a replacement.
                  </p>
                ) : null}
                {hasActiveKey && keyExpiresAt ? (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-400/20 bg-emerald-400/6 px-4 py-3 text-xs">
                    <span className="text-emerald-300">Active key expires</span>
                    <span className="font-mono text-emerald-200">{formatDateTime(keyExpiresAt)}</span>
                  </div>
                ) : null}
                {checkpointStarted ? (
                  <p className="flex items-start gap-2 rounded-lg border border-cyan-400/20 bg-cyan-400/6 p-3 text-xs leading-5 text-cyan-200">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    A checkpoint session was created. Follow the verification steps to continue.
                  </p>
                ) : null}
                <p className="pt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                  Last status check: {lastChecked ? formatDateTime(lastChecked) : "—"}
                  {appName ? ` · ${appName}` : ""}
                </p>
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
              <div className="flex items-center justify-between border-b border-border/60 pb-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Device passport</p>
                <span className="rounded-full border border-border/70 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                  {appName || "ZUME"}
                </span>
              </div>
              <DeviceFacts
                facts={[
                  { label: "Platform", value: platformLabel },
                  { label: "HWID", value: hwid ? truncateMiddle(hwid, 10) : "—", mono: true },
                  { label: "Device ID", value: deviceLabel, mono: true },
                  { label: "Application", value: appId ?? "—", mono: true },
                  { label: "State", value: hasActiveKey ? "Key issued" : keyStatus === "none" ? "No key" : keyStatus ?? "Unknown" },
                ]}
              />
            </div>
            <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
              <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Pipeline</p>
              <ol className="mt-4 space-y-4">
                {["Register", "Read state", "Checkpoint", "Issue or activate"].map((label, index) => (
                  <li key={label} className="flex items-start gap-3">
                    <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[9px] ${index < 2 ? "border-primary/40 bg-primary/12 text-primary" : "border-border text-muted-foreground"}`}>
                      {index + 1}
                    </span>
                    <p className={`text-xs leading-5 ${index < 2 ? "text-foreground" : "text-muted-foreground"}`}>{label}</p>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

const STAGE_ORDER = { register: 1, checkpoint: 2, issued: 3 } as const;

function Stage({ current, index, label }: { current: Stage; index: number; label: string }) {
  const position = STAGE_ORDER[current];
  const done = index < position;
  const active = index === position;
  return (
    <li className="flex items-center gap-3">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ${done ? "border-primary/40 bg-primary/12 text-primary" : active ? "border-primary/60 text-primary" : "border-border text-muted-foreground"}`}>
        {done ? "✓" : index}
      </span>
      <span className={`text-xs ${done || active ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
    </li>
  );
}

function Fact({ icon: Icon, label, value, hint, mono }: { icon: typeof Smartphone; label: string; value: string; hint?: string; mono?: boolean }) {
  return (
    <div className="rounded-2xl border border-border/60 bg-background/40 p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-3.5 w-3.5 text-primary" />
        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-muted-foreground">{label}</p>
      </div>
      <p className={`mt-3 truncate text-sm font-medium ${mono ? "font-mono text-[12px] tracking-wide" : ""}`} title={value}>
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
