import { KeyRound } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Wordmark + mark. The mark is a small brass "vault door" glyph: a ring with a
 * keyhole cut out of it, echoing the product's core promise (a key bound to a
 * specific device).
 */
export function BrandMark({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className={cn(
          "relative flex items-center justify-center rounded-[14px] border border-primary/35 bg-primary/8 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]",
          compact ? "h-10 w-10" : "h-12 w-12",
        )}
        aria-hidden="true"
      >
        <span className="absolute inset-1 rounded-[10px] border border-primary/18" />
        <KeyRound className={compact ? "relative h-5 w-5" : "relative h-6 w-6"} strokeWidth={1.75} />
      </div>
      <div className="min-w-0">
        <p className="font-display text-[20px] leading-none tracking-[0.02em]">ZUME<span className="ml-1 font-mono text-[10px] font-semibold uppercase tracking-[0.32em] text-primary">KEY</span></p>
        {!compact ? (
          <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Device-bound access</p>
        ) : null}
      </div>
    </div>
  );
}
