"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Copy, KeyRound, Loader2, RefreshCw, ShieldCheck, Smartphone, TimerOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DeviceFacts } from "@/components/public/DeviceFacts";
import { KeyVoucher } from "@/components/public/KeyVoucher";
import { SiteHeader } from "@/components/public/SiteHeader";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/layout/EmptyState";
import { formatDateTime } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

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

type HistoryEntry = { id: string; event: string; success: boolean; created_at: string; metadata: Record<string, unknown> | null };

const STATUS_LABEL: Record<string, string> = { active: "Active", pending: "Pending", expired: "Expired", revoked: "Revoked" };

export function KeyPageClient({ deviceId }: { deviceId: string }) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [device, setDevice] = useState<DeviceSummary | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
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

  const expired = status?.status === "expired" || (status?.status === "active" && Boolean(status.expiresAt) && new Date(status.expiresAt as string).getTime() <= now);
  const revoked = status?.status === "revoked";
  const showKey = Boolean(status?.key) && !expired && !revoked;

  return (
    <div className="relative min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-primary">Key details</p>
            <h1 className="font-display text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">Key issued to this device</h1>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={status?.status === "active" ? "success" : status?.status === "revoked" ? "destructive" : "warning"} className="font-mono uppercase tracking-[0.16em]">
              {status ? STATUS_LABEL[status.status ?? "pending"] ?? status.status : "Loading"}
            </Badge>
            <Button variant="outline" size="sm" asChild>
              <Link href="/getkey">Re-run GetKey</Link>
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="flex items-center gap-4 rounded-3xl border border-border/70 bg-card/60 p-10">
              <span className="h-9 w-9 shrink-0 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
              <p className="text-sm text-muted-foreground">Loading key…</p>
            </div>
          </div>
        ) : error ? (
          <div className="rounded-3xl border border-red-500/25 bg-red-500/[0.06] p-8">
            <p className="text-sm font-semibold text-red-200">Unable to load key</p>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{error}</p>
            <Button variant="outline" className="mt-5" onClick={() => void loadStatus()}>Retry</Button>
          </div>
        ) : status ? (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="space-y-5">
              {showKey ? (
                <KeyVoucher value={status.key ?? ""} onCopy={() => void copyKey()} actions={<VerifyActions verifying={verifying} expired={expired} revoked={revoked} onVerify={() => void verify()} onRefresh={() => void refreshKey()} />} />
              ) : (
                <div className="rounded-2xl border border-dashed border-border/80 bg-card/50 p-8">
                  <div className="flex items-start gap-3">
                    <TimerOff className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-sm font-semibold">{revoked ? "Key revoked" : expired ? "Key expired" : "Key not active yet"}</p>
                      <p className="mt-1 max-w-lg text-sm leading-6 text-muted-foreground">
                        {revoked
                          ? "An administrator revoked this key. It can no longer be verified; run GetKey again to request a new one."
                          : expired
                            ? "The expiry window has elapsed. The server rejects verification; run GetKey again to request a new key."
                            : "This key is still pending. Completing the checkpoint activates it."}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Lifecycle label="Key ID" value={status.keyId ?? "—"} mono />
                <Lifecycle label="Status" value={status.status ?? "—"} />
                <Lifecycle label="Activated" value={status.activatedAt ? formatDateTime(status.activatedAt) : "—"} />
                <Lifecycle label="Expires" value={status.expiresAt ? formatDateTime(status.expiresAt) : "—"} />
                <Lifecycle label="Expiry window" value={status.expirationHours ? `${status.expirationHours} h` : "—"} />
                <Lifecycle label="Application" value={status.appId ?? "—"} mono />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => void loadStatus()}>
                  <RefreshCw className="h-4 w-4" /> Refresh status
                </Button>
                <Button variant="outline" size="sm" onClick={() => void openHistory()}>
                  <Copy className="h-4 w-4" /> History
                </Button>
              </div>

              {verificationMessage ? (
                <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-5 ${verificationMessage.includes("succeeded") ? "border-emerald-400/25 bg-emerald-400/8 text-emerald-200" : "border-red-500/25 bg-red-500/8 text-red-200"}`}>
                  {verificationMessage.includes("succeeded") ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                  <span>{verificationMessage}</span>
                </div>
              ) : null}
            </section>

            <aside className="space-y-5">
              <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Device</p>
                <DeviceFacts
                  facts={[
                    { label: "Platform", value: device?.platform ?? status.platform ?? "WebView / Web" },
                    { label: "Device ID", value: device?.deviceId ?? deviceId, mono: true },
                    { label: "HWID", value: device?.hwidStatus ?? "Bound" },
                    { label: "Device state", value: device?.status ?? "active" },
                    { label: "Registered", value: device?.registeredAt ? formatDateTime(device.registeredAt) : "—" },
                  ]}
                />
              </div>
              <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Security model</p>
                <p className="mt-3 text-xs leading-6 text-muted-foreground">
                  Expiry, revocation and device binding are enforced by the API on every call. The countdown on this page
                  is a display convenience — verification always re-checks the database.
                </p>
                <p className="mt-3 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                  <ShieldCheck className="h-3 w-3 text-primary" /> no client-side trust
                </p>
              </div>
            </aside>
          </div>
        ) : (
          <EmptyState icon={KeyRound} title="No key is bound to this device" description="Run the GetKey flow to issue one." action={<Button asChild><Link href="/getkey">Start GetKey</Link></Button>} />
        )}

        <Dialog open={showHistory} onOpenChange={setShowHistory}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Key history</DialogTitle>
              <DialogDescription>Immutable record of key lifecycle events for this device.</DialogDescription>
            </DialogHeader>
            <div className="max-h-80 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70">
              {history.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No history recorded yet.</p> : history.map((entry) => (
                <div key={entry.id} className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{entry.event.replaceAll("_", " ")}</p>
                    {entry.metadata ? <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">{JSON.stringify(entry.metadata)}</p> : null}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{formatDateTime(entry.created_at)}</span>
                </div>
              ))}
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setShowHistory(false)}>Close</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}

function VerifyActions({ verifying, expired, revoked, onVerify, onRefresh }: { verifying: boolean; expired: boolean; revoked: boolean; onVerify: () => void; onRefresh: () => void }) {
  const hidden = expired || revoked;
  return (
    <>
      {!hidden ? (
        <Button variant="outline" size="sm" onClick={onVerify} disabled={verifying}>
          <ShieldCheck className="h-4 w-4" /> {verifying ? "Verifying…" : "Verify now"}
        </Button>
      ) : null}
      {!hidden ? (
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={verifying}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      ) : null}
    </>
  );
}

function Lifecycle({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/40 px-4 py-3">
      <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-muted-foreground">{label}</p>
      <p className={`mt-1 truncate text-sm font-medium ${mono ? "font-mono text-[11px] tracking-wide" : ""}`} title={value}>
        {value}
      </p>
    </div>
  );
}
