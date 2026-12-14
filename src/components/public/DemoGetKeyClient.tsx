"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Cpu, Fingerprint, KeyRound, Loader2, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BrandMark } from "@/components/public/BrandMark";
import { detectBrowserPlatform, getOrCreateClientDeviceId, getOrCreateClientHwid } from "@/lib/browser";
import { getAppId } from "@/lib/config";
import { formatDateTime, truncateMiddle } from "@/lib/utils";

type DemoPlatform = "android" | "ios";

type StatusBody = { status?: string; expiresAt?: string | null; deviceId?: string; platform?: string; appId?: string };

export function DemoGetKeyClient({ platform }: { platform: DemoPlatform }) {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState("");
  const [hwid, setHwid] = useState("");
  const [appName, setAppName] = useState("ZUME");
  const [appId, setAppId] = useState(getAppId());
  const [keyStatus, setKeyStatus] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const appMissing = !appId;

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      setLoading(true);
      setError("");
      try {
        if (appMissing) throw new Error("No application configured. Set NEXT_PUBLIC_APP_ID before opening this demo.");
        const nextDeviceId = getOrCreateClientDeviceId();
        const nextHwid = getOrCreateClientHwid();
        setDeviceId(nextDeviceId);
        setHwid(nextHwid);
        const registration = await fetch("/api/device/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ deviceId: nextDeviceId, hwid: nextHwid, platform, appId, clientVersion: `demo-${platform}-1.0.0` }),
        });
        const body = await registration.json().catch(() => ({}));
        if (!registration.ok) throw new Error(body?.error?.message ?? "Device registration failed.");
        if (!cancelled) setAppName(body.app?.name ?? "ZUME");
        const statusResponse = await fetch(`/api/key/status?deviceId=${encodeURIComponent(nextDeviceId)}`);
        const statusBody = await statusResponse.json().catch(() => ({}));
        if (statusResponse.ok && !cancelled) {
          setKeyStatus(statusBody.status ?? "none");
          setExpiresAt(statusBody.expiresAt ?? null);
        }
        if (!cancelled) setLastChecked(new Date().toISOString());
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Unable to connect.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [appMissing, appId, platform]);

  async function start() {
    if (!deviceId || appMissing) return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/checkpoint/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ deviceId, appId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to start GetKey.");
      if (body.alreadyHasKey) {
        setKeyStatus("active");
        router.push(`/key?deviceId=${encodeURIComponent(deviceId)}`);
        return;
      }
      router.push(`/checkpoint/${body.sessionId}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "GetKey failed.");
    } finally {
      setWorking(false);
    }
  }

  async function refresh() {
    if (!deviceId) return;
    setWorking(true);
    try {
      const response = await fetch(`/api/key/status?deviceId=${encodeURIComponent(deviceId)}`);
      const body = await response.json().catch(() => ({}));
      if (response.status === 404) { setKeyStatus("none"); setExpiresAt(null); }
      else if (response.ok) { setKeyStatus(body.status ?? "none"); setExpiresAt(body.expiresAt ?? null); }
      else throw new Error(body?.error?.message ?? "Refresh failed.");
      setLastChecked(new Date().toISOString());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Refresh failed.");
    } finally {
      setWorking(false);
    }
  }

  const active = keyStatus === "active";
  const restricted = keyStatus === "expired" || keyStatus === "revoked" || keyStatus === "pending";

  return (
    <div className="min-h-screen bg-neutral-950 p-4 sm:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-[430px] flex-col rounded-[2.5rem] border border-white/10 bg-neutral-900/80 shadow-2xl shadow-black/60 backdrop-blur">
        <div className={`flex h-10 items-center justify-between px-5 text-[10px] font-medium ${platform === "android" ? "text-neutral-300" : "text-white"}`}>
          <span>{platform === "android" ? "9:41" : "9:41"}</span>
          <div className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" /><span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" /><span className="h-1.5 w-1.5 rounded-full bg-current opacity-30" /></div>
        </div>
        {platform === "android" ? <div className="h-2 bg-gradient-to-r from-violet-500 via-purple-500 to-cyan-400" /> : null}
        <div className="flex-1 overflow-y-auto px-5 pb-6 pt-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300"><KeyRound className="h-5 w-5" /></div>
              <div><p className="text-sm font-semibold text-white">ZUME KEY</p><p className="text-[10px] text-neutral-400">{appName}</p></div>
            </div>
            <Badge variant="outline" className="text-[10px] text-emerald-300">Secure</Badge>
          </div>
          <div className="mt-7">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Device access</p>
            <h1 className="mt-1 text-3xl font-semibold leading-tight tracking-tight text-white">Get your key</h1>
            <p className="mt-2 text-xs leading-5 text-neutral-400">Connect this {platform === "android" ? "Android" : "iOS"} demo device and complete a server-verified checkpoint.</p>
          </div>
          {loading ? <div className="mt-6 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-4"><Loader2 className="h-5 w-5 animate-spin text-violet-300" /><div><p className="text-sm text-white">Connecting device…</p><p className="text-xs text-neutral-400">Registering and checking key state.</p></div></div> : error ? (
            <div className="mt-6 rounded-2xl border border-red-400/25 bg-red-500/10 p-4">
              <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 text-red-300" /><div><p className="text-sm font-medium text-red-200">Unable to connect</p><p className="mt-1 text-xs leading-5 text-neutral-400">{error}</p></div></div>
              <Button className="mt-3 w-full" variant="outline" onClick={() => window.location.reload()}>Retry</Button>
            </div>
          ) : (
            <>
              <div className="mt-6 space-y-2 rounded-2xl border border-white/10 bg-white/5 p-4">
                <DemoRow icon={Smartphone} label="Device" value={platform === "android" ? "Android · Pixel-class" : "iOS · iPhone-class"} />
                <DemoRow icon={Fingerprint} label="HWID" value={hwid ? truncateMiddle(hwid, 6) : "Pending"} />
                <DemoRow icon={Cpu} label="Device ID" value={deviceId ? truncateMiddle(deviceId, 6) : "Pending"} />
                <DemoRow icon={CheckCircle2} label="Connection" value={active ? "Key active" : keyStatus ? keyStatus.toUpperCase() : "Ready"} />
              </div>
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Key status</p>
                {active ? <div className="mt-3 flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /><span className="text-sm font-medium">Active key</span></div> : restricted ? <div className="mt-3 flex items-center gap-2 text-amber-300"><AlertTriangle className="h-4 w-4" /><span className="text-sm font-medium capitalize">{keyStatus}</span></div> : <p className="mt-3 text-sm text-neutral-400">No key has been issued for this device yet.</p>}
                {active && expiresAt ? <p className="mt-2 text-[11px] text-neutral-400">Expires {formatDateTime(expiresAt)}</p> : null}
              </div>
              <Button className="mt-5 w-full" size="lg" onClick={start} disabled={working}>{working ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}{working ? "Starting…" : active ? "View key" : "Get key"}</Button>
              {active ? <Button className="mt-2 w-full" variant="outline" asChild><Link href={`/key?deviceId=${encodeURIComponent(deviceId)}`}>Open key details</Link></Button> : null}
              <button onClick={refresh} disabled={working} className="mt-2 w-full text-xs text-neutral-400 disabled:opacity-50">Refresh status</button>
              <p className="mt-5 text-[10px] leading-4 text-neutral-500">Demo identifier: {lastChecked ? formatDateTime(lastChecked) : "—"}. This preview uses the live API; no success state is simulated.</p>
            </>
          )}
        </div>
        <div className={`flex items-center justify-around border-t px-5 py-3 text-[10px] ${platform === "android" ? "border-white/10 bg-white/5" : "border-white/10 bg-white/5"}`}>
          <span className="flex flex-col items-center gap-1 text-neutral-400"><Smartphone className="h-4 w-4" />Device</span>
          <span className="flex flex-col items-center gap-1 text-neutral-400"><Fingerprint className="h-4 w-4" />HWID</span>
          <span className="flex flex-col items-center gap-1 text-violet-300"><KeyRound className="h-4 w-4" />Key</span>
        </div>
      </div>
      <div className="mx-auto mt-6 flex max-w-[430px] items-center justify-between text-[11px] text-neutral-500">
        <span><Sparkles className="mr-1 inline h-3 w-3" /> Live API preview</span>
        <span>{platform === "android" ? "Material You demo" : "Apple HIG demo"}</span>
      </div>
    </div>
  );
}

function DemoRow({ icon: Icon, label, value }: { icon: typeof Smartphone; label: string; value: string }) {
  return <div className="flex items-center justify-between gap-4"><div className="flex items-center gap-2 text-neutral-400"><Icon className="h-3.5 w-3.5" /><span className="text-xs">{label}</span></div><span className="truncate text-right text-xs text-white/90">{value}</span></div>;
}
