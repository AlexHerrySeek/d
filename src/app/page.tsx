import Link from "next/link";
import { BrandMark } from "@/components/public/BrandMark";
import { Button } from "@/components/ui/button";
import { Cpu, Fingerprint, KeyRound, ShieldCheck, Sparkles, TerminalSquare } from "lucide-react";

const features = [
  { icon: Fingerprint, title: "Device-bound licensing", description: "Keys are tied to a platform HWID and validated server-side on every use." },
  { icon: KeyRound, title: "Secure key lifecycle", description: "Pending, active, expired and revoked states with auditable history and server-side expiry." },
  { icon: ShieldCheck, title: "Checkpoint enforcement", description: "Multi-step issuance gates cannot be bypassed by client-side state or query parameters." },
  { icon: Cpu, title: "Native-ready platform", description: "Android and iOS SDK contracts, plus WebView-compatible browser flows and demos." },
];

export default function HomePage() {
  return (
    <div className="min-h-screen">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-52 left-1/2 h-[620px] w-[1000px] -translate-x-1/2 rounded-full bg-violet-600/15 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[420px] w-[620px] rounded-full bg-cyan-500/8 blur-[140px]" />
        <div className="absolute inset-0 opacity-[0.18]" style={{ backgroundImage: "linear-gradient(rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.12) 1px, transparent 1px)", backgroundSize: "48px 48px" }} />
      </div>
      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/70 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandMark />
          <div className="flex items-center gap-2">
            <Button variant="ghost" asChild><Link href="/getkey">Get a key</Link></Button>
            <Button asChild><Link href="/login">Admin console</Link></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-20 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/8 px-3 py-1 text-xs text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" /> Hardware-bound key issuance platform
          </div>
          <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">
            Issue keys that stay <span className="bg-gradient-to-r from-violet-400 to-cyan-400 bg-clip-text text-transparent">with the right device.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
            ZUME combines server-verified checkpoints, secure key generation, device binding and audit logging in one production-oriented licensing platform.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" asChild><Link href="/getkey">Get a key</Link></Button>
            <Button size="lg" variant="outline" asChild><Link href="/login">Open admin console</Link></Button>
          </div>
          <div className="mt-10 grid gap-3 sm:grid-cols-2">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="rounded-2xl border bg-card/50 p-5 backdrop-blur">
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
                  <h2 className="text-sm font-semibold">{feature.title}</h2>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{feature.description}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-border/60 pt-6 text-xs text-muted-foreground">
            <span className="flex items-center gap-2"><TerminalSquare className="h-4 w-4" /> Next.js + TypeScript</span>
            <span className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Supabase PostgreSQL</span>
            <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Server-side verification</span>
          </div>
        </div>
      </main>
      <footer className="border-t border-border/50 py-8 text-center text-xs text-muted-foreground">
        ZUME HWID Key System · A reference implementation for secure, auditable device-bound licensing.
      </footer>
    </div>
  );
}
