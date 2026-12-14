import Link from "next/link";
import { BrandMark } from "@/components/public/BrandMark";
import { Button } from "@/components/ui/button";
import { LoginForm } from "@/components/public/LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-border/70 lg:block">
        <div className="absolute inset-0" aria-hidden="true">
          <div className="absolute -top-40 left-1/2 h-[560px] w-[760px] -translate-x-1/2 rounded-full bg-primary/10 blur-[140px]" />
          <div className="absolute bottom-0 right-0 h-[420px] w-[520px] rounded-full bg-cyan-500/6 blur-[140px]" />
          <div className="absolute inset-0 opacity-[0.16]" style={{ backgroundImage: "linear-gradient(rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.14) 1px, transparent 1px)", backgroundSize: "64px 64px", maskImage: "linear-gradient(to bottom, black, transparent 82%)" }} />
        </div>
        <div className="relative flex h-full flex-col justify-between p-10 sm:p-14 lg:p-16">
          <BrandMark />
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-primary">Administrator access</p>
            <h1 className="mt-5 max-w-md font-display text-4xl leading-[1.05] tracking-[-0.02em] sm:text-5xl">
              Every key, every device, every decision — on one ledger.
            </h1>
            <p className="mt-6 max-w-sm text-sm leading-7 text-muted-foreground">
              Applications, checkpoints, issued keys, revoked devices and webhook deliveries. Privileged actions are
              written to the audit log as they happen.
            </p>
          </div>
          <div className="mt-14 flex items-center gap-4 border-t border-border/60 pt-6">
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Signed in as</p>
            <div className="h-2 w-32 animate-pulse rounded-full bg-primary/20" />
          </div>
        </div>
      </div>

      <div className="relative flex items-center justify-center px-4 py-16 sm:px-6 lg:py-20">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-center">
            <BrandMark />
          </div>
          <div className="rounded-3xl border border-border/80 bg-card/80 p-6 shadow-glass backdrop-blur-xl sm:p-8">
            <div className="mb-7 flex items-center gap-3 border-b border-border/60 pb-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
                <span className="h-2 w-2 rounded-full bg-primary" />
              </span>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Console</p>
                <h1 className="font-display text-xl tracking-tight">Sign in to continue</h1>
              </div>
            </div>
            <LoginForm />
          </div>
          <p className="mt-6 text-center text-[11px] leading-5 text-muted-foreground">
            Protected area · Admin roles are assigned in the Supabase database, and every privileged action is
            audit-logged.
          </p>
          <p className="mt-2 text-center">
            <Link href="/getkey" className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground transition-colors hover:text-primary">
              Need a key instead? Go to GetKey
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
