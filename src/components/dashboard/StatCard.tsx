import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({ label, value, delta, trend, icon: Icon, hint }: { label: string; value: string | number; delta?: string; trend?: "up" | "down" | "neutral"; icon: LucideIcon; hint?: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card/70 p-5 shadow-sm backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{typeof value === "number" ? value.toLocaleString("vi-VN") : value}</p>
          {delta ? <p className={cn("mt-2 text-xs font-medium", trend === "up" ? "text-emerald-400" : trend === "down" ? "text-red-400" : "text-muted-foreground")}>{delta}</p> : null}
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
      </div>
      {hint ? <p className="mt-4 border-t pt-3 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
