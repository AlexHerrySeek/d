"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, KeyRound, Loader2, RefreshCw, ShieldCheck, Smartphone, TimerOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/layout/EmptyState";
import { formatExpiryCountdown } from "@/lib/format";
import { formatDateTime, truncateMiddle } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { BrandMark } from "@/components/public/BrandMark";

type KeyStatus = {
  keyId?: string;
  status?: string;
  rawStatus?: string;
  key?: string;
  keyFormatted?: string;
  activatedAt?: string | null;
  expiresAt?: string | null;
  remainingMs?: number;
  expirationHours?: number;
  deviceId?: string;
  platform?: string;
  appId?: string;
};

type DeviceSummary = { deviceId: string; platform: string; hwidStatus: string; status: string; registeredAt: string; lastVerifiedAt: string | null };

export function KeyPageClient({ deviceId }: { deviceId: string }) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [device, setDevice] = useState<DeviceSummary | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; event: string; success: boolean; created_at: string; metadata: Record<string, unknown> | null }>>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [now, setNow] = useState(Date.now());
  const { toast } = useToast();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function loadStatus() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/key/status?deviceId=${encodeURIComponent(deviceId)}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to load key status.");
      setStatus(body);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load key.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadStatus().catch(() => undefined); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [deviceId]);

  useEffect(() => {
    let cancelled = false;
    async function loadDevice() {
      const response = await fetch(`/api/device/status?deviceId=${encodeURIComponent(deviceId)}`);
      if (response.ok && !cancelled) setDevice(await response.json());
    }
    void loadDevice();
    return () => { cancelled = true; };
  }, [deviceId]);

  async function copyKey() {
    if (!status?.key) return;
    await navigator.clipboard.writeText(status.key);
    toast({ variant: "success", title: "Key copied" });
  }

  async function verify() {
    if (!status?.key) return;
    setVerifying(true);
    setVerificationMessage("");
    try {
      const response = await fetch("/api/key/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: status.key, deviceId }) });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.valid) {
        setVerificationMessage("Server verification succeeded.");
        toast({ variant: "success", title: "Key verified" });
      } else {
        setVerificationMessage(body?.error?.message ?? "Verification failed.");
        toast({ variant: "destructive", title: "Key verification failed", description: verificationMessage });
      }
    } finally {
      setVerifying(false);
    }
  }

  async function refreshKey() {
    if (!status?.key) return;
    setVerifying(true);
    try {
      const response = await fetch("/api/key/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: status.key, deviceId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to refresh key.");
      await loadStatus();
      toast({ variant: "success", title: "Key refreshed", description: "A new expiry window was applied." });
    } catch (caught) {
      toast({ variant: "destructive", title: "Unable to refresh key", description: caught instanceof Error ? caught.message : "Try again." });
    } finally {
      setVerifying(false);
    }
  }

  async function openHistory() {
    setShowHistory(true);
    const response = await fetch(`/api/key/history?deviceId=${encodeURIComponent(deviceId)}`);
    const body = await response.json().catch(() => ({}));
    setHistory(body.history ?? []);
  }

  const expired = status?.status === "expired" || (status?.status === "active" && status.expiresAt && new Date(status.expiresAt).getTime() <= now);
  const revoked = status?.status === "revoked";

  return (
    <div className="min-h-screen">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[360px] w-[520px] rounded-full bg-cyan-500/8 blur-[140px]" />
      </div>
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between">
          <BrandMark />
          <Button variant="outline" asChild><Link href={`/getkey?deviceId=${encodeURIComponent(deviceId)}`}>Re-run GetKey</Link></Button>
        </div>
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-3xl border bg-card/65 p-6 shadow-glass backdrop-blur sm:p-8">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Key details</p>
            {loading ? <div className="flex items-center gap-3 py-12"><Loader2 className="h-5 w-5 animate-spin" /><span className="text-sm text-muted-foreground">Loading key…</span></div> : error ? <div className="py-12"><p className="text-sm font-semibold text-red-200">Unable to load key</p><p className="mt-1 text-sm text-muted-foreground">{error}</p></div> : status ? (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2"><Badge variant={status.status === "active" ? "success" : status.status === "revoked" ? "destructive" : "warning"} className="text-sm">{status.status === "active" ? "ACTIVE" : status.status === "revoked" ? "REVOKED" : status.status === "expired" ? "EXPIRED" : "PENDING"}</Badge>{status.expiresAt ? <span className="text-xs text-muted-foreground">· Expires {formatDateTime(status.expiresAt)}</span> : null}</div>
                <div className="rounded-2xl border border-cyan-400/15 bg-cyan-400/5 p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Your key</p>
                  {status.key ? <div className="mt-3 flex items-center gap-3"><code className="min-w-0 flex-1 break-all text-2xl font-semibold tracking-[0.06em] sm:text-3xl">{status.key.toUpperCase()}</code><Button variant="outline" size="icon" onClick={copyKey} aria-label="Copy key"><Copy className="h-4 w-4" /></Button></div> : <div className="mt-3 flex items-start gap-2 text-sm text-muted-foreground"><TimerOff className="mt-0.5 h-4 w-4" /><span>{status.status === "expired" ? "This key is no longer valid. Complete GetKey again to request a new one." : status.status === "revoked" ? "This key was revoked and can no longer be used." : "The key is not yet active."}</span></div>}
                  {status.key && !expired && !revoked ? <p className="mt-3 text-[11px] text-muted-foreground">Full values are returned only while active. Do not share this key in screenshots or logs.</p> : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <InfoCard label="Status" value={status.status === "active" ? "Active" : status.status === "revoked" ? "Revoked" : status.status === "expired" ? "Expired" : "Pending"} />
                  <InfoCard label="Activated" value={formatDateTime(status.activatedAt)} />
                  <InfoCard label="Expires" value={formatDateTime(status.expiresAt)} />
                  <InfoCard label="Remaining" value={expired ? "0 giây" : formatExpiryCountdown(status.expiresAt)} />
                  <InfoCard label="Application" value={status.appId ?? "—"} />
                  <InfoCard label="Device" value={status.deviceId ? truncateMiddle(status.deviceId, 6) : "—"} />
                </div>
                <div className="flex flex-wrap gap-2">
                  {!expired && !revoked && status.key ? <Button variant="outline" onClick={verify} disabled={verifying}><ShieldCheck className="h-4 w-4" />{verifying ? "Verifying…" : "Verify now"}</Button> : null}
                  {!expired && !revoked && status.key ? <Button variant="outline" onClick={refreshKey} disabled={verifying}><RefreshCw className="h-4 w-4" /> Refresh</Button> : null}
                  <Button variant="outline" onClick={loadStatus} disabled={loading}><RefreshCw className="h-4 w-4" /> Refresh status</Button>
                  <Button variant="outline" onClick={openHistory}><span className="h-4 w-4">≡</span> History</Button>
                </div>
                {verificationMessage ? <div className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${verificationMessage.includes("succeeded") ? "border-emerald-400/20 bg-emerald-400/8 text-emerald-200" : "border-red-500/20 bg-red-500/8 text-red-200"}`}><CheckCircle2 className="mt-0.5 h-3.5 w-3.5" /><span>{verificationMessage}</span></div> : null}
              </div>
            ) : <EmptyState icon={KeyRound} title="No key" description="Complete the GetKey flow to issue a key for this device." />}
          </section>
          <aside className="space-y-4">
            <Card className="p-5"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Smartphone className="h-5 w-5" /></span><div><h2 className="text-sm font-semibold">Device</h2><p className="text-xs text-muted-foreground">{device ? device.deviceId : truncateMiddle(deviceId, 6)}</p></div></div><dl className="mt-4 space-y-2 text-xs"><div className="flex justify-between gap-3"><dt className="text-muted-foreground">Platform</dt><dd className="text-right">{device?.platform ?? status?.platform ?? "WebView / Web"}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted-foreground">HWID</dt><dd className="text-right">{device?.hwidStatus ?? "Bound"}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted-foreground">Registered</dt><dd className="text-right">{device ? formatDateTime(device.registeredAt) : "—"}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd className="text-right">{device?.status ?? "—"}</dd></div></dl></Card>
            <Card><CardContent className="p-5"><h2 className="text-sm font-semibold">Security model</h2><p className="mt-2 text-xs leading-5 text-muted-foreground">Expiry and revocation are enforced by the server. The countdown on this page is a display convenience; API verification always re-checks the database.</p></CardContent></Card>
          </aside>
        </div>
        <Dialog open={showHistory} onOpenChange={setShowHistory}><DialogContent><DialogHeader><DialogTitle>Key history</DialogTitle><DialogDescription>Immutable record of key lifecycle events.</DialogDescription></DialogHeader><div className="max-h-80 divide-y rounded-lg border">{history.map((entry) => <div key={entry.id} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{entry.event.replaceAll("_", " ")}</p>{entry.metadata ? <p className="text-xs text-muted-foreground">{JSON.stringify(entry.metadata)}</p> : null}</div><span className="text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</span></div>)}</div><DialogFooter><Button variant="outline" onClick={() => setShowHistory(false)}>Close</Button></DialogFooter></DialogContent></Dialog>
      </div>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border bg-background/50 p-3"><p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 truncate text-sm font-medium" title={value}>{value}</p></div>;
}
