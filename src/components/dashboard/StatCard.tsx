import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, delta, trend, icon: Icon, hint }: { label: string; value: string | number; delta?: string; trend?: "up" | "down" | "neutral"; icon: LucideIcon; hint?: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-card/65 p-5 shadow-panel backdrop-blur">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-muted-foreground">{label}</p>
          <p className="mt-4 font-display text-3xl leading-none tabular-nums">{typeof value === "number" ? value.toLocaleString("vi-VN") : value}</p>
          {delta ? <p className={cn("mt-3 text-[11px] font-medium", trend === "up" ? "text-emerald-400" : trend === "down" ? "text-red-400" : "text-muted-foreground")}>{delta}</p> : null}
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border/70 bg-primary/8 text-primary"><Icon className="h-5 w-5" /></div>
      </div>
      {hint ? <p className="mt-5 border-t border-border/60 pt-3 text-[11px] leading-5 text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
