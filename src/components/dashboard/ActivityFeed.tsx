import { Activity, Clock3, KeyRound, MonitorSmartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AdminLog } from "@/types/database";

const actionMeta: Record<string, { label: string; icon: typeof Activity }> = {
  "admin.keys.create": { label: "Key created", icon: KeyRound },
  "admin.keys.revoke": { label: "Key revoked", icon: KeyRound },
  "admin.keys.extend": { label: "Key extended", icon: KeyRound },
  "admin.devices.ban": { label: "Device banned", icon: MonitorSmartphone },
  "admin.devices.unban": { label: "Device unbanned", icon: MonitorSmartphone },
  "admin.devices.reset": { label: "Device binding reset", icon: MonitorSmartphone },
  "admin.apps.create": { label: "Application created", icon: Activity },
  "admin.checkpoints.create": { label: "Checkpoint created", icon: Activity },
  "admin.webhooks.create": { label: "Webhook created", icon: Activity },
  "admin.api_clients.create": { label: "API credential created", icon: Activity },
};

export function ActivityFeed({ logs }: { logs: AdminLog[] }) {
  if (logs.length === 0) {
    return <div className="rounded-2xl border border-dashed bg-card/30 p-8 text-center text-sm text-muted-foreground">No administrative activity yet.</div>;
  }
  return (
    <div className="divide-y rounded-2xl border bg-card/60">
      {logs.map((log) => {
        const meta = actionMeta[log.action] ?? { label: log.action, icon: Activity };
        const Icon = meta.icon;
        return (
          <div key={log.id} className="flex items-start gap-3 p-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{meta.label}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{JSON.stringify(log.metadata ?? {})}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge variant="outline">{log.entity_type ?? "system"}</Badge>
              <span className="text-[11px] text-muted-foreground"><Clock3 className="mr-1 inline h-3 w-3" />{new Date(log.created_at).toLocaleString("vi-VN")}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
