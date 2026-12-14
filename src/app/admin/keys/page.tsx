import { PageHeader } from "@/components/layout/PageHeader";
import { KeysClient } from "@/components/admin/KeysClient";

export const dynamic = "force-dynamic";

export default function AdminKeysPage() {
  return (
    <div>
      <PageHeader title="Key management" description="Generate, inspect, extend and revoke device-bound keys." eyebrow="Inventory" />
      <KeysClient />
    </div>
  );
}
