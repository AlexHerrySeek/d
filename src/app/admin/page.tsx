import { StatCard } from "@/components/dashboard/StatCard";
import { OverviewCharts } from "@/components/dashboard/Charts";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";
import { KeyRound, Radio, ShieldCheck, ServerCog, Smartphone, Activity } from "lucide-react";
import { getAdminAnalytics, getAdminStats } from "@/lib/services/admin";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const [stats, analytics] = await Promise.all([getAdminStats(), getAdminAnalytics(undefined, 30)]);
  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.28em] text-primary">Operations overview</p>
          <h1 className="text-2xl font-semibold tracking-tight">System health</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live licensing, device and checkpoint activity across the platform.</p>
        </div>
        <Button variant="outline" className="self-start" asChild><a href="/api/admin/keys/export"><Radio className="h-4 w-4" /> Export keys CSV</a></Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total keys" value={stats.totalKeys} icon={KeyRound} delta="Across all applications" hint="Includes pending, active, expired and revoked keys" />
        <StatCard label="Active keys" value={stats.activeKeys} icon={KeyRound} delta="Currently usable" trend="up" hint="Validated against server-side expiry" />
        <StatCard label="Expired keys" value={stats.expiredKeys} icon={KeyRound} delta="Require renewal" trend="down" hint="Server rejects verification" />
        <StatCard label="Revoked keys" value={stats.revokedKeys} icon={KeyRound} delta="Explicitly disabled" trend="down" hint="Terminal state" />
        <StatCard label="Devices" value={stats.totalDevices} icon={Smartphone} delta={`${stats.activeDevices} active`} hint="HWID-bound registrations" />
        <StatCard label="Checkpoints" value={stats.totalCheckpoints} icon={ServerCog} delta="Active configurations" hint="Server-verified issuance gates" />
        <StatCard label="API requests" value={stats.apiRequests} icon={Radio} delta="Last 24 hours" hint="Authenticated API clients" />
        <StatCard label="Auth success" value={`${stats.authenticationSuccessRate.toFixed(1)}%`} icon={ShieldCheck} delta="Last 7 days" trend={stats.authenticationSuccessRate >= 95 ? "up" : "down"} hint="Successful verifications / attempts" />
      </div>
      {analytics.totals.keyGenerated === 0 && analytics.totals.deviceRegistered === 0 ? (
        <div className="mt-6"><EmptyState icon={Activity} title="No telemetry yet" description="Charts and activity will appear after the first key, device registration or API request." /></div>
      ) : null}
      <div className="mt-6">
        <OverviewCharts data={analytics} />
      </div>
      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <div><h2 className="text-sm font-semibold">Recent administrative activity</h2><p className="text-xs text-muted-foreground">Immutable audit trail for privileged operations.</p></div>
        </div>
        <ActivityFeed logs={stats.recentActivities} />
      </div>
    </div>
  );
}
