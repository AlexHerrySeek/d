import { redirect } from "next/navigation";
import { getAdminIdentity } from "@/lib/auth/admin";
import { AdminShell } from "@/components/layout/AdminShell";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { AdminRole } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const identity = await getAdminIdentity();
  if (!identity) redirect("/login?next=/admin");
  let profile: { full_name: string | null; avatar_url: string | null } | null = null;
  try {
    const admin = getAdminSupabase();
    const { data } = await admin
      .from("profiles")
      .select("full_name, avatar_url")
      .eq("id", identity.user.id)
      .maybeSingle();
    profile = data ?? null;
  } catch {
    profile = null;
  }
  const role: AdminRole = identity.role;
  return (
    <div data-theme="dark" className="min-h-screen">
      <AdminShell user={{ email: identity.user.email ?? "admin@zume.local", full_name: profile?.full_name ?? null, avatar_url: profile?.avatar_url ?? null }}>
        <div className="mb-4 hidden rounded-xl border border-primary/20 bg-primary/6 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-primary lg:flex">
          Role: <span className="ml-1 font-semibold capitalize">{role}</span>
          <span className="ml-2 text-muted-foreground">· Changes are audit-logged.</span>
        </div>
        {children}
      </AdminShell>
    </div>
  );
}
