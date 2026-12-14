import Link from "next/link";
import { Fingerprint, KeyRound, ShieldCheck, TerminalSquare } from "lucide-react";
import { SiteHeader } from "@/components/public/SiteHeader";
import { Button } from "@/components/ui/button";
import { DeviceFacts } from "@/components/public/DeviceFacts";

const steps = [
  {
    index: "01",
    title: "Register the device",
    description: "The client sends a stable hardware identifier and a per-install device UUID. The server stores only an HMAC-SHA-256 digest of the HWID — never the raw value.",
  },
  {
    index: "02",
    title: "Clear the checkpoint",
    description: "Checkpoints are configured per application and verified server-side. A client that claims “completed” gains nothing: the session token and device binding are re-checked.",
  },
  {
    index: "03",
    title: "Receive a bound key",
    description: "Key material is generated with a 32-character alphabet, encrypted with AES-256-GCM at rest, and returned only while the key is active.",
  },
];

const guarantees = [
  { label: "At rest", value: "AES-256-GCM", hint: "Per-key random IV, authenticated envelope" },
  { label: "In transit", value: "TLS + bearer", hint: "Device credential hashed with SHA-256" },
  { label: "Expiry", value: "Server-authoritative", hint: "24 h default, configurable per application" },
  { label: "Audit", value: "Every attempt", hint: "Authentication and admin actions logged" },
];

const KEY_GROUPS = ["K7Q4", "M9B2", "X6T8", "D5R3", "N7P1", "L4V8"];

export default function HomePage() {
  return (
    <div className="relative min-h-screen">
      <SiteHeader />

      <main className="relative z-10">
        <section className="mx-auto grid max-w-7xl gap-14 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:px-8 lg:pt-24">
          <div>
            <p className="mb-6 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.3em] text-primary">
              <span className="h-5 w-px bg-primary/60" />
              Hardware-bound key issuance
            </p>
            <h1 className="font-display max-w-[14ch] text-[clamp(2.6rem,6vw,4.6rem)] font-semibold leading-[1.02] tracking-[-0.02em]">
              A key that belongs to one device — and to no one else.
            </h1>
            <p className="mt-7 max-w-xl text-[15px] leading-8 text-muted-foreground">
              ZUME issues software licences that are bound to a platform hardware fingerprint, gated by server-verified
              checkpoints and revoked the moment an administrator says so. Expiry is enforced in the database, never in
              the client.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button size="lg" asChild>
                <Link href="/getkey">Start GetKey <span aria-hidden="true">→</span></Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/login">Open admin console</Link>
              </Button>
            </div>
            <dl className="mt-14 grid max-w-xl grid-cols-2 gap-x-10 gap-y-5 border-t border-border/70 pt-8">
              {guarantees.map((item) => (
                <div key={item.label}>
                  <dt className="font-mono text-[9px] uppercase tracking-[0.26em] text-muted-foreground">{item.label}</dt>
                  <dd className="mt-1.5 font-display text-xl">{item.value}</dd>
                  <dd className="mt-0.5 text-[11px] leading-5 text-muted-foreground">{item.hint}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Device-bound key card */}
          <div className="relative">
            <div className="absolute -inset-6 -z-10 rounded-[28px] bg-primary/8 blur-2xl" />
            <div className="rounded-3xl border border-border/80 bg-card/70 p-5 shadow-glass backdrop-blur-xl sm:p-7">
              <div className="flex items-center justify-between border-b border-border/60 pb-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-muted-foreground">Key card</p>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/8 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" />
                  active
                </span>
              </div>
              <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Issued key</p>
              <p className="mt-3 break-all font-mono text-[clamp(1rem,2.4vw,1.55rem)] font-semibold leading-[1.5] tracking-[0.08em] tabular-nums">
                <span className="text-muted-foreground/55">ZM-</span>
                {KEY_GROUPS.map((group, index) => (
                  <span key={group}>
                    {index > 0 ? <span className="text-muted-foreground/35">-</span> : null}
                    {group}
                  </span>
                ))}
              </p>
              <div className="rule mt-6" />
              <DeviceFacts
                facts={[
                  { label: "Device", value: "ZUME-ANDROID · Pixel-class", mono: true },
                  { label: "HWID", value: "android:9f3c…c71a", mono: true, hint: "HMAC-SHA-256, raw value never stored" },
                  { label: "Bound at", value: "2026-12-14 · 09:41 ICT", mono: true },
                  { label: "Expires", value: "2026-12-15 · 09:41 ICT", mono: true, hint: "Server-side enforcement" },
                ]}
              />
            </div>
            <div className="mt-3 flex items-center justify-between px-2 text-[10px] font-mono uppercase tracking-[0.22em] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" /> AES-256-GCM ciphertext
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3" /> verified
              </span>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-7xl px-4 pb-24 sm:px-6 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-[0.55fr_1.45fr]">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-primary">Issuance pipeline</p>
              <h2 className="mt-5 font-display text-3xl leading-tight tracking-[-0.01em] sm:text-4xl">
                Three gates between a request and a licence.
              </h2>
              <p className="mt-5 text-sm leading-7 text-muted-foreground">
                Every gate runs on the server. The browser, the demo WebViews and the native SDKs all speak the same
                contract, so none of them can shortcut the sequence.
              </p>
            </div>
            <ol className="divide-y divide-border/60 border-y border-border/60">
              {steps.map((step) => (
                <li key={step.index} className="grid gap-5 py-7 sm:grid-cols-[auto_1fr] sm:items-start">
                  <span className="font-mono text-sm text-primary/80 tabular-nums">{step.index}</span>
                  <div>
                    <h3 className="font-display text-xl tracking-tight">{step.title}</h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-24 sm:px-6 lg:px-8">
          <div className="grid gap-px overflow-hidden rounded-2xl border border-border/70 bg-border/40 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Stack", value: "Next.js 15 · TypeScript", hint: "Route handlers, server-rendered UI" },
              { label: "Data", value: "Supabase PostgreSQL", hint: "Row-level security, typed rows" },
              { label: "Platforms", value: "Android · iOS · Web", hint: "Kotlin and Swift SDKs" },
              { label: "Verification", value: "Play Integrity · App Attest", hint: "Optional attestation, HWID alone is not proof" },
            ].map((item) => (
              <div key={item.label} className="bg-card/60 p-6">
                <p className="font-mono text-[9px] uppercase tracking-[0.26em] text-muted-foreground">{item.label}</p>
                <p className="mt-2 font-display text-lg">{item.value}</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.hint}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>ZUME HWID Key System — a reference implementation for auditable, device-bound licensing.</p>
          <p className="flex items-center gap-5 font-mono uppercase tracking-[0.16em]">
            <span className="flex items-center gap-1.5"><TerminalSquare className="h-3 w-3" /> Next.js</span>
            <span className="flex items-center gap-1.5"><KeyRound className="h-3 w-3" /> Supabase</span>
            <span className="flex items-center gap-1.5"><Fingerprint className="h-3 w-3" /> HWID-bound</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
