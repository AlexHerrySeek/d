"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Ban, History, Loader2, RotateCcw, ShieldAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatDateTime, truncateMiddle } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { Application, Device } from "@/types/database";

type DeviceRow = {
  id: string;
  device_id: string;
  hwid_hash: string;
  platform: string;
  app_id: string;
  key_id: string | null;
  status: string;
  last_verified_at: string | null;
  created_at: string;
  banned_at: string | null;
};

type HistoryEntry = { id: string; event: string; success: boolean; created_at: string; metadata: Record<string, unknown> | null; key_id?: string; device_id?: string };

export function DevicesClient() {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [historyDevice, setHistoryDevice] = useState<DeviceRow | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [resetDevice, setResetDevice] = useState<DeviceRow | null>(null);
  const [revokeDevice, setRevokeDevice] = useState<DeviceRow | null>(null);
  const [banDevice, setBanDevice] = useState<DeviceRow | null>(null);
  const [banReason, setBanReason] = useState("");
  const { toast } = useToast();

  async function loadApplications() {
    const response = await fetch("/api/admin/apps");
    if (response.ok) setApplications(((await response.json()).applications ?? []) as Application[]);
  }

  async function loadDevices(nextPage = page) {
    setLoading(true);
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "20" });
    if (platform) params.set("platform", platform);
    if (status) params.set("status", status);
    if (search) params.set("search", search);
    const response = await fetch(`/api/admin/devices?${params}`);
    if (response.ok) {
      const data = await response.json();
      setDevices(data.devices ?? []);
      setTotal(data.total ?? 0);
    }
    setLoading(false);
  }

  useEffect(() => { loadApplications().catch(() => undefined); }, []);
  useEffect(() => { loadDevices(page).catch(() => undefined); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page, platform, status, search]);

  async function openHistory(device: DeviceRow) {
    setHistoryDevice(device);
    const response = await fetch(`/api/admin/devices/${device.id}/history?deviceId=${encodeURIComponent(device.device_id)}`);
    const data = response.ok ? await response.json() : {};
    setHistory([...(data.authenticationLogs ?? []), ...(data.keyHistory ?? [])] as HistoryEntry[]);
  }

  async function performAction(path: string, body: Record<string, unknown>, successTitle: string) {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      toast({ variant: "destructive", title: "Action failed", description: data?.error?.message ?? "Try again." });
      return false;
    }
    toast({ variant: "success", title: successTitle });
    return true;
  }

  return (
    <div>
      <PageHeader title="Device management" description="Inspect device bindings, ban compromised devices and reset bindings." eyebrow="Devices" />
      <div className="mb-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => loadDevices()}><Undo2 className="h-4 w-4" /> Refresh</Button>
      </div>
      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-1.5"><Label>Platform</Label><Select value={platform || "__all__"} onValueChange={(value) => setPlatform(value === "__all__" ? "" : value)}><SelectTrigger><SelectValue placeholder="All platforms" /></SelectTrigger><SelectContent><SelectItem value="__all__">All platforms</SelectItem><SelectItem value="android">Android</SelectItem><SelectItem value="ios">iOS</SelectItem><SelectItem value="web">WebView / Web</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Status</Label><Select value={status || "__all__"} onValueChange={(value) => setStatus(value === "__all__" ? "" : value)}><SelectTrigger><SelectValue placeholder="All statuses" /></SelectTrigger><SelectContent><SelectItem value="__all__">All statuses</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="banned">Banned</SelectItem><SelectItem value="revoked">Revoked</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5 md:col-span-1"><Label>Search</Label><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Device ID or HWID hash" /></div>
        </div>
      </Card>
      {loading ? <LoadingState rows={6} /> : devices.length === 0 ? <EmptyState icon={ShieldAlert} title="No devices found" description="Devices appear after the first successful registration." /> : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Device ID</TableHead><TableHead>Platform</TableHead><TableHead>Application</TableHead><TableHead>Key</TableHead><TableHead>Status</TableHead><TableHead>Last verified</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{devices.map((device) => {
                const appName = applications.find((app) => app.id === device.app_id)?.name ?? device.app_id;
                return <TableRow key={device.id}>
                  <TableCell className="font-mono text-xs"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-cyan-400" />{truncateMiddle(device.device_id, 6)}</div><p className="mt-1 text-[10px] text-muted-foreground">{truncateMiddle(device.hwid_hash, 10)}</p></TableCell>
                  <TableCell>{device.platform === "android" ? "Android" : device.platform === "ios" ? "iOS" : "WebView / Web"}</TableCell>
                  <TableCell>{appName}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{device.key_id ? truncateMiddle(device.key_id, 6) : "—"}</TableCell>
                  <TableCell><Badge variant={device.status === "active" ? "success" : device.status === "banned" ? "destructive" : "outline"} className="capitalize">{device.status}</Badge></TableCell>
                  <TableCell className="text-xs">{formatDateTime(device.last_verified_at)}</TableCell>
                  <TableCell className="text-right"><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openHistory(device)}><History className="h-3.5 w-3.5" /></Button>
                    {device.status === "active" ? <Button variant="ghost" size="sm" onClick={() => setBanDevice(device)}><Ban className="h-3.5 w-3.5" /></Button> : device.status === "banned" ? <Button variant="ghost" size="sm" onClick={() => performAction("/api/admin/devices/unban", { deviceId: device.device_id }, "Device unbanned")}>Unban</Button> : null}
                    <Button variant="ghost" size="sm" onClick={() => setResetDevice(device)}><RotateCcw className="h-3.5 w-3.5" /></Button>
                    {device.key_id ? <Button variant="ghost" size="sm" onClick={() => setRevokeDevice(device)}><ShieldAlert className="h-3.5 w-3.5" /></Button> : null}
                  </div></TableCell>
                </TableRow>;
              })}</TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground"><span>{total} devices</span><div className="flex gap-1"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="px-2">Page {page}</span><Button variant="outline" size="sm" disabled={devices.length < 20} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </Card>
      )}

      <Dialog open={historyDevice !== null} onOpenChange={(open) => { if (!open) setHistoryDevice(null); }}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Device activity</DialogTitle><DialogDescription>{historyDevice?.device_id}</DialogDescription></DialogHeader><div className="max-h-96 overflow-y-auto divide-y rounded-lg border">{history.map((entry) => <div key={`${entry.id}-${entry.event}`} className="flex items-center justify-between gap-3 p-3 text-sm"><div><p className="font-medium">{entry.event.replaceAll("_", " ")}</p>{entry.metadata ? <p className="text-xs text-muted-foreground">{JSON.stringify(entry.metadata)}</p> : null}</div><span className="text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</span></div>)}</div></DialogContent></Dialog>

      <Dialog open={resetDevice !== null} onOpenChange={(open) => { if (!open) setResetDevice(null); }}><DialogContent><DialogHeader><DialogTitle>Reset device binding</DialogTitle><DialogDescription>Clearing the binding does not change HWID; it detaches the current key and rotates the device credential.</DialogDescription></DialogHeader><div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3"><Badge variant="destructive">Will revoke</Badge><div><p className="text-sm font-medium">Revoke linked key</p><p className="text-xs text-muted-foreground">Recommended when the device is transferred or compromised.</p></div></div><DialogFooter><Button variant="outline" onClick={() => setResetDevice(null)}>Cancel</Button><Button onClick={async () => { if (resetDevice) { const ok = await performAction("/api/admin/devices/reset", { deviceId: resetDevice.device_id, revokeKey: true }, "Device binding reset"); if (ok) setResetDevice(null); }}}>Reset binding</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={revokeDevice !== null} onOpenChange={(open) => { if (!open) setRevokeDevice(null); }}><DialogContent><DialogHeader><DialogTitle>Revoke linked key</DialogTitle></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setRevokeDevice(null)}>Cancel</Button><Button variant="destructive" onClick={async () => { if (revokeDevice) { const ok = await performAction(`/api/admin/devices/${revokeDevice.id}/revoke-key`, { deviceId: revokeDevice.device_id }, "Key revoked"); if (ok) setRevokeDevice(null); }}}>Revoke key</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={banDevice !== null} onOpenChange={(open) => { if (!open) setBanDevice(null); }}><DialogContent><DialogHeader><DialogTitle>Ban device</DialogTitle></DialogHeader><div className="space-y-3"><p className="text-sm text-muted-foreground">All API calls from this device will be rejected immediately.</p><div className="space-y-1.5"><Label htmlFor="ban-reason">Reason (optional)</Label><Input id="ban-reason" value={banReason} onChange={(event) => setBanReason(event.target.value)} /></div></div><DialogFooter><Button variant="outline" onClick={() => setBanDevice(null)}>Cancel</Button><Button variant="destructive" onClick={async () => { if (banDevice) { const ok = await performAction("/api/admin/devices/ban", { deviceId: banDevice.device_id, reason: banReason || undefined }, "Device banned"); if (ok) { setBanDevice(null); setBanReason(""); } }}}>Ban device</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}
