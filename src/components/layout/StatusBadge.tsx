import { Badge } from "@/components/ui/badge";
import type { KeyStatus } from "@/types/database";

export function KeyStatusBadge({ status }: { status: KeyStatus }) {
  const map: Record<KeyStatus, { label: string; variant: "success" | "warning" | "destructive" | "outline" }> = {
    active: { label: "Active", variant: "success" },
    pending: { label: "Pending", variant: "warning" },
    expired: { label: "Expired", variant: "destructive" },
    revoked: { label: "Revoked", variant: "outline" },
  };
  const item = map[status];
  return <Badge variant={item.variant}>{item.label}</Badge>;
}
