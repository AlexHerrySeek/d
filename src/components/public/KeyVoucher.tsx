import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The key itself, presented as a voucher: a perforation line separates the
 * identifier from the actions. Only rendered when the server returned the
 * plaintext (active keys); expired or revoked keys never reach this component.
 */
export function KeyVoucher({ value, onCopy, actions }: { value: string; onCopy?: () => void; actions?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-primary/25 bg-primary/[0.05]">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      <div className="px-5 pb-5 pt-5 sm:px-7">
        <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Key identifier</p>
        <div className="mt-3 flex flex-wrap items-start gap-3">
          <code className="min-w-0 flex-1 break-all font-mono text-[clamp(1.1rem,2.6vw,1.9rem)] font-semibold leading-[1.35] tracking-[0.055em] tabular-nums">
            {value}
          </code>
          {onCopy ? (
            <button
              type="button"
              onClick={onCopy}
              className="shrink-0 rounded-lg border border-border/80 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              Copy
            </button>
          ) : null}
        </div>
        <div className="relative mt-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
          <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.22em] text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full border border-primary/60" />
            server-verified
          </span>
          <span className="h-px flex-1 bg-gradient-to-r from-transparent via-border to-transparent" />
        </div>
        {actions ? <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function KeyValue({ value, className }: { value: string; className?: string }) {
  return (
    <code className={cn("break-all font-mono text-[clamp(1.1rem,2.6vw,1.9rem)] font-semibold leading-[1.35] tracking-[0.055em] tabular-nums", className)}>
      {value}
    </code>
  );
}
