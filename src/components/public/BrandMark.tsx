import { ShieldCheck } from "lucide-react";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`flex items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-purple-500 to-cyan-400 text-white shadow-lg shadow-violet-500/25 ${compact ? "h-10 w-10" : "h-12 w-12"}`}>
        <ShieldCheck className={compact ? "h-5 w-5" : "h-6 w-6"} />
      </div>
      <div>
        <p className="text-sm font-semibold tracking-tight">ZUME <span className="text-cyan-400">KEY</span></p>
        {!compact ? <p className="text-[11px] text-muted-foreground">Device-bound access system</p> : null}
      </div>
    </div>
  );
}
