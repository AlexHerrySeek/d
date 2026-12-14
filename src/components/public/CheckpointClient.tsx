"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock3, Loader2, LockKeyhole, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/layout/EmptyState";
import { formatExpiryCountdown } from "@/lib/format";
import { BrandMark } from "@/components/public/BrandMark";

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
    <div className="min-h-screen">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-48 left-1/2 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[360px] w-[520px] rounded-full bg-cyan-500/8 blur-[140px]" />
      </div>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between">
          <BrandMark />
          <Badge variant="outline" className="gap-2"><LockKeyhole className="h-3.5 w-3.5" /> Session {sessionId.slice(0, 12)}…</Badge>
        </div>
        {completed ? (
          <Card className="border-emerald-400/25 bg-emerald-400/5 p-8 shadow-glass">
            <CardContent className="flex flex-col items-center text-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-400/15 text-emerald-300"><CheckCircle2 className="h-8 w-8" /></div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Checkpoint verified</p>
              <h1 className="mt-2 text-2xl font-semibold">Your key is ready</h1>
              <p className="mt-2 max-w-md text-sm text-muted-foreground">The server recorded the checkpoint completion and issued or activated the key for this device. You can review the key details now.</p>
              <Button asChild><Link href={`/key?deviceId=${encodeURIComponent(deviceId)}`}>View key</Link></Button>
            </CardContent>
          </Card>
        ) : expired ? (
          <Card className="border-red-500/25 bg-red-500/5 p-8"><CardContent><EmptyState icon={Clock3} title="Session expired" description="This checkpoint session is no longer valid. Return to GetKey and start again." action={<Button asChild><Link href="/getkey">Start again</Link></Button>} /></CardContent></Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1fr_0.7fr]">
            <Card className="p-6 shadow-glass sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Checkpoint session</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Verification required</h1></div>
                <Badge variant="warning"><Clock3 className="mr-1 h-3 w-3" /> {formatExpiryCountdown(new Date(countdown).toISOString())}</Badge>
              </div>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Complete the step below. The server validates the session, device binding and expiration before issuing a key.</p>
              <div className="mt-8">
                {steps.length > 1 ? <div className="mb-8 flex items-center gap-2">{steps.map((item, index) => <div key={item.id} className={`h-1.5 flex-1 rounded-full ${index <= current ? "bg-primary" : "bg-muted"}`} />)}</div> : null}
                <div className="rounded-2xl border bg-background/50 p-5">
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-4 w-4" /></span><div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Step {current + 1} of {steps.length}</p><h2 className="text-lg font-semibold">{step?.name}</h2></div></div>
                  {step?.description ? <p className="mt-4 text-sm leading-6 text-muted-foreground">{step.description}</p> : <p className="mt-4 text-sm leading-6 text-muted-foreground">Confirm that this device is yours and that you understand the access being granted.</p>}
                  {step?.type === "wait" ? <div className="mt-5 rounded-lg border border-amber-400/20 bg-amber-400/6 p-3 text-xs text-amber-200"><Clock3 className="mr-1 inline h-3.5 w-3.5" />This checkpoint includes a timed wait. The server session expiry remains authoritative.</div> : null}
                  {error ? <div className="mt-5 flex items-start gap-2 rounded-lg border border-red-500/20 bg-red-500/8 p-3 text-xs text-red-200"><TriangleAlert className="mt-0.5 h-3.5 w-3.5" />{error}</div> : null}
                  <div className="mt-6 flex items-center gap-2">
                    {current > 0 ? <Button variant="outline" onClick={() => setCurrent((value) => Math.max(0, value - 1))}>Back</Button> : null}
                    <Button onClick={current === steps.length - 1 ? complete : () => setCurrent((value) => Math.min(steps.length - 1, value + 1))} disabled={completing || expired}>
                      {completing ? <Loader2 className="h-4 w-4 animate-spin" /> : current === steps.length - 1 ? <Check className="h-4 w-4" /> : null}
                      {completing ? "Completing securely…" : current === steps.length - 1 ? "Complete and issue key" : "Continue"}
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
            <Card className="p-6">
              <h2 className="text-sm font-semibold">Server-side guarantees</h2>
              <ul className="mt-4 space-y-3 text-xs leading-5 text-muted-foreground">
                <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />Session and device binding are checked on every completion.</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />Expired or already-completed sessions cannot be replayed.</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />Progress state is never trusted from the client.</li>
                <li className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />Completion records are written before key issuance.</li>
              </ul>
              <p className="mt-5 text-[11px] text-muted-foreground">Session expires in {formatExpiryCountdown(new Date(countdown).toISOString())}</p>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
