"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock3, Loader2, LockKeyhole, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SiteHeader } from "@/components/public/SiteHeader";
import { formatExpiryCountdown } from "@/lib/format";
import { formatDateTime } from "@/lib/utils";

type Step = { id: string; name: string; description: string | null; position: number; required: boolean; type: string; config: Record<string, unknown> | null };

export function CheckpointClient({ sessionId, deviceId, steps, status, expiresAt }: { sessionId: string; deviceId: string; steps: Step[]; status: string; expiresAt: string }) {
  const router = useRouter();
  const [current, setCurrent] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(status === "completed");
  const [countdown, setCountdown] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setCountdown(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const step = steps[current];
  const expired = new Date(expiresAt).getTime() <= Date.now();
  const remaining = formatExpiryCountdown(new Date(countdown).toISOString());

  async function complete() {
    if (!step) return;
    setCompleting(true);
    setError("");
    try {
      const response = await fetch("/api/checkpoint/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, deviceId }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Checkpoint completion failed.");
      setCompleted(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Checkpoint completion failed.");
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="relative min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-primary">Checkpoint session</p>
            <h1 className="font-display text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
              {completed ? "Verification complete" : expired ? "Session expired" : "Verification required"}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {!completed && !expired ? (
              <Badge variant="warning" className="gap-2 font-mono uppercase tracking-[0.16em]">
                <Clock3 className="h-3 w-3" /> {remaining}
              </Badge>
            ) : null}
            <span className="rounded-lg border border-border/70 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.12em] text-muted-foreground" title="Checkpoint session id">
              {sessionId}
            </span>
          </div>
        </div>

        {completed ? (
          <section className="rounded-3xl border border-emerald-400/25 bg-emerald-400/[0.06] p-8 text-center sm:p-12">
            <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-emerald-300">Server-side confirmation</p>
            <h2 className="mt-3 font-display text-2xl tracking-tight">Your key is ready</h2>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
              The server recorded the checkpoint completion and issued or activated the key for this device. The
              session can no longer be replayed.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Button asChild>
                <Link href={`/key?deviceId=${encodeURIComponent(deviceId)}`}>View key</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/getkey">Start another request</Link>
              </Button>
            </div>
          </section>
        ) : expired ? (
          <section className="rounded-3xl border border-red-500/25 bg-red-500/[0.06] p-8">
            <h2 className="font-display text-2xl tracking-tight">This session has expired</h2>
            <p className="mt-3 max-w-lg text-sm leading-6 text-muted-foreground">
              Checkpoint sessions are short-lived. Return to GetKey and open a new session; nothing was issued for
              this attempt.
            </p>
            <Button className="mt-6" asChild>
              <Link href="/getkey">Start again</Link>
            </Button>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <section className="rounded-3xl border border-border/80 bg-card/60 p-5 shadow-panel backdrop-blur sm:p-8">
              <div className="mb-8">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
                      Step {current + 1} of {steps.length}
                    </p>
                    <h2 className="mt-1 font-display text-2xl tracking-tight">{step?.name}</h2>
                  </div>
                  {step?.required ? (
                    <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-primary">
                      required
                    </span>
                  ) : null}
                </div>
                <p className="mt-5 max-w-xl text-sm leading-6 text-muted-foreground">
                  {step?.description ?? "Confirm that this device is yours and that you understand the access being granted."}
                </p>
              </div>

              {steps.length > 1 ? (
                <ol className="mb-8 flex items-center gap-2">
                  {steps.map((item, index) => (
                    <li key={item.id} className="flex flex-1 items-center gap-2">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] ${index < current ? "border-primary/40 bg-primary/12 text-primary" : index === current ? "border-primary/60 text-primary" : "border-border text-muted-foreground"}`}>
                        {index < current ? "✓" : index + 1}
                      </span>
                      <span className={`hidden truncate text-[11px] sm:block ${index <= current ? "text-foreground" : "text-muted-foreground"}`}>{item.name}</span>
                      {index < steps.length - 1 ? <span className={`h-px flex-1 ${index < current ? "bg-primary/40" : "bg-border"}`} /> : null}
                    </li>
                  ))}
                </ol>
              ) : null}

              {step?.type === "wait" ? (
                <p className="mb-6 flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-400/6 p-3 text-xs leading-5 text-amber-200">
                  <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  This checkpoint includes a timed wait. The server-side session expiry remains authoritative.
                </p>
              ) : null}

              {error ? (
                <p className="mb-6 flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/8 p-3 text-xs leading-5 text-red-200">
                  <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {error}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {current > 0 ? <Button variant="outline" onClick={() => setCurrent((value) => Math.max(0, value - 1))}>Back</Button> : null}
                <Button onClick={current === steps.length - 1 ? complete : () => setCurrent((value) => Math.min(steps.length - 1, value + 1))} disabled={completing || expired}>
                  {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {completing ? "Completing securely…" : current === steps.length - 1 ? "Complete and issue key" : "Continue"}
                </Button>
              </div>
            </section>

            <aside className="space-y-5">
              <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Server-side guarantees</p>
                <ul className="mt-4 space-y-3.5">
                  {[
                    "Session token and device binding are re-checked on every completion.",
                    "Expired or already-completed sessions cannot be replayed.",
                    "Progress state is never trusted from the client.",
                    "Completion rows are written before the key is issued.",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-3xl border border-border/80 bg-card/55 p-5 backdrop-blur sm:p-6">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Session</p>
                <dl className="mt-4 divide-y divide-border/60">
                  {[
                    ["Device", deviceId],
                    ["Session", sessionId],
                    ["Issued", expiresAt ? formatDateTime(expiresAt) : "—"],
                    ["Status", completed ? "completed" : expired ? "expired" : "pending"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">{label}</dt>
                      <dd className={`truncate text-right font-mono text-[11px] ${label === "Device" || label === "Session" ? "" : "text-muted-foreground"}`} title={String(value)}>
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="flex items-start gap-2 px-1 text-[10px] leading-5 text-muted-foreground">
                <LockKeyhole className="mt-0.5 h-3 w-3 shrink-0" />
                Completing this page issues a key only if the server still considers the session valid for this
                device.
              </p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
