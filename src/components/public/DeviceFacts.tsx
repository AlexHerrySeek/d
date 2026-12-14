import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Fact = { label: string; value: ReactNode; mono?: boolean; hint?: string };

/**
 * A definition-list of device facts rendered as hairline rows. Used on the
 * GetKey and Key pages so the "passport" reads as one object rather than a
 * stack of cards.
 */
export function DeviceFacts({ facts, className }: { facts: Fact[]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border/60", className)}>
      {facts.map((fact) => (
        <div key={typeof fact.label === "string" ? fact.label : String(fact.value)} className="flex items-start justify-between gap-4 px-1 py-3">
          <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{fact.label}</dt>
          <dd className={cn("min-w-0 text-right text-sm", fact.mono ? "font-mono text-[12px] tracking-wide" : "font-medium")} title={typeof fact.value === "string" ? fact.value : undefined}>
            <span className="break-words">{fact.value}</span>
            {fact.hint ? <span className="mt-0.5 block font-sans text-[11px] font-normal text-muted-foreground">{fact.hint}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
