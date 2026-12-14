"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Copy, Download, History, KeyRound, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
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
import { KeyStatusBadge } from "@/components/layout/StatusBadge";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { formatDateTime, truncateMiddle } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { Application } from "@/types/database";

type KeyRow = {
  id: string;
  app_id: string;
  device_id: string | null;
  status: string;
  activated_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  key_length: number;
  key_format: Record<string, unknown> | null;
  created_at: string;
};

export function KeysClient() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [historyKey, setHistoryKey] = useState<KeyRow | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; event: string; success: boolean; created_at: string; metadata: Record<string, unknown> | null }>>([]);
  const [extendKey, setExtendKey] = useState<KeyRow | null>(null);
  const [extendHours, setExtendHours] = useState(24);
  const [revokeKey, setRevokeKey] = useState<KeyRow | null>(null);
  const [deleteKey, setDeleteKey] = useState<KeyRow | null>(null);
  const [generated, setGenerated] = useState<Array<{ id: string; key: string }>>([]);
  const [createAppId, setCreateAppId] = useState("");
  const [createMode, setCreateMode] = useState("auto");
  const { toast } = useToast();

  const appName = useMemo(() => Object.fromEntries(applications.map((app) => [app.id, app.name])), [applications]);

  async function loadApplications() {
    const response = await fetch("/api/admin/apps");
    if (response.ok) setApplications(((await response.json()).applications ?? []) as Application[]);
  }

  async function loadKeys(nextPage = page) {
    setLoading(true);
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "20" });
    if (status) params.set("status", status);
    if (applicationId) params.set("applicationId", applicationId);
    if (search) params.set("search", search);
    const response = await fetch(`/api/admin/keys?${params}`);
    if (response.ok) {
      const data = await response.json();
      setKeys(data.keys ?? []);
      setTotal(data.total ?? 0);
    } else {
      toast({ variant: "destructive", title: "Unable to load keys", description: "Check the API logs for details." });
    }
    setLoading(false);
  }

  useEffect(() => { loadApplications().catch(() => undefined); }, []);
  useEffect(() => { if (!createAppId && applications.length > 0) setCreateAppId(applications[0]?.id ?? ""); }, [applications, createAppId]);
  useEffect(() => { loadKeys(page).catch(() => undefined); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page, status, applicationId, search]);

  async function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const mode = String(data.get("mode") ?? "auto");
    const payload = {
      mode: createMode,
      count: Number(data.get("count") ?? 1),
      keyLength: Number(data.get("keyLength") ?? 16),
      separator: String(data.get("separator") ?? "-"),
      expirationHours: Number(data.get("expirationHours") ?? 24),
      appId: createAppId,
      deviceId: String(data.get("deviceId") ?? ""),
      manualKey: String(data.get("manualKey") ?? ""),
    };
    const response = await fetch("/api/admin/keys/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) {
      toast({ variant: "destructive", title: "Key creation failed", description: result?.error?.message ?? "Try again." });
      return;
    }
    setGenerated(result.created.map((item: { id: string; key: string }) => ({ id: item.id, key: item.key })));
    setCreateOpen(false);
    form.reset();
    setCreateAppId(applications[0]?.id ?? "");
    setPage(1);
    await loadKeys(1);
    toast({ variant: "success", title: `${result.created.length} key${result.created.length === 1 ? "" : "s"} created`, description: "Copy the keys now; full values are only returned at creation." });
  }

  async function openHistory(key: KeyRow) {
    setHistoryKey(key);
    const response = await fetch(`/api/admin/keys/history?keyId=${encodeURIComponent(key.id)}`);
    setHistory(response.ok ? ((await response.json()).history ?? []) : []);
  }

  async function submitExtend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!extendKey) return;
    const response = await fetch("/api/admin/keys/extend", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keyId: extendKey.id, hours: Number(extendHours) }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to extend key" }); return; }
    toast({ variant: "success", title: "Key extended" });
    setExtendKey(null);
    await loadKeys();
  }

  async function confirmRevoke() {
    if (!revokeKey) return;
    const response = await fetch("/api/admin/keys/revoke", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keyId: revokeKey.id }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to revoke key" }); return; }
    toast({ variant: "success", title: "Key revoked" });
    setRevokeKey(null);
    await loadKeys();
  }

  async function confirmDelete(permanent: boolean) {
    if (!deleteKey) return;
    const response = await fetch("/api/admin/keys/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keyId: deleteKey.id, permanent }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to delete key" }); return; }
    toast({ variant: "success", title: permanent ? "Key permanently deleted" : "Key soft-deleted" });
    setDeleteKey(null);
    await loadKeys();
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">Inventory</p>
          <h1 className="text-2xl font-semibold tracking-tight">Key management</h1>
          <p className="mt-1 text-sm text-muted-foreground">Generate, inspect, extend and revoke device-bound keys.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><a href="/api/admin/keys/export"><Download className="h-4 w-4" /> Export CSV</a></Button>
          <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create key</Button>
        </div>
      </div>
      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="status-filter">Status</Label>
            <Select value={status || "__all__"} onValueChange={(value) => setStatus(value === "__all__" ? "" : value)}>
              <SelectTrigger id="status-filter"><SelectValue placeholder="All statuses" /></SelectTrigger>
              <SelectContent><SelectItem value="__all__">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="expired">Expired</SelectItem><SelectItem value="revoked">Revoked</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-filter">Application</Label>
            <Select value={applicationId || "__all__"} onValueChange={(value) => setApplicationId(value === "__all__" ? "" : value)}>
              <SelectTrigger id="app-filter"><SelectValue placeholder="All applications" /></SelectTrigger>
              <SelectContent><SelectItem value="__all__">All applications</SelectItem>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="key-search">Search</Label>
            <Input id="key-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter by key metadata" />
          </div>
        </div>
      </Card>
      {loading ? <LoadingState rows={6} /> : keys.length === 0 ? <EmptyState icon={KeyRound} title="No keys found" description="Create a key or adjust the current filters." action={<Button onClick={() => setCreateOpen(true)}>Create key</Button>} /> : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Key</TableHead><TableHead>Application</TableHead><TableHead>Device</TableHead><TableHead>Status</TableHead><TableHead>Activated</TableHead><TableHead>Expires</TableHead><TableHead className="text-right">Actions</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {keys.map((key) => (
                  <TableRow key={key.id}>
                    <TableCell>
                      <div className="flex items-center gap-2"><span className="rounded-md bg-primary/10 p-1.5 text-primary"><KeyRound className="h-3.5 w-3.5" /></span><code className="font-mono text-xs">{truncateMiddle(`${String(key.key_format?.prefix ?? "").toUpperCase()}${key.key_length}${String(key.key_format?.suffix ?? "").toUpperCase()}`, 4)}</code></div>
                    </TableCell>
                    <TableCell>{appName[key.app_id] ?? key.app_id}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{key.device_id ? truncateMiddle(key.device_id, 6) : "—"}</TableCell>
                    <TableCell><KeyStatusBadge status={key.status as never} /></TableCell>
                    <TableCell className="text-xs">{formatDateTime(key.activated_at)}</TableCell>
                    <TableCell className="text-xs">{formatDateTime(key.expires_at)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openHistory(key)}><History className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => { setExtendKey(key); setExtendHours(24); }}><RefreshCw className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => setRevokeKey(key)}><RotateCcw className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleteKey(key)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
            <span>{total} total</span>
            <div className="flex gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              <span className="px-2">Page {page}</span>
              <Button variant="outline" size="sm" disabled={keys.length < 20} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </div>
          </div>
        </Card>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create key</DialogTitle><DialogDescription>Keys are generated server-side with a cryptographically secure generator.</DialogDescription></DialogHeader>
          <form onSubmit={submitCreate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="create-mode">Mode</Label><Select value={createMode} onValueChange={setCreateMode}><SelectTrigger id="create-mode"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Automatic</SelectItem><SelectItem value="manual">Manual value</SelectItem><SelectItem value="bulk">Bulk</SelectItem></SelectContent></Select></div>
              <div className="space-y-1.5"><Label htmlFor="create-count">Count</Label><Input id="create-count" name="count" type="number" min={1} max={500} defaultValue={1} /></div>
              <div className="space-y-1.5"><Label htmlFor="create-length">Key length</Label><Input id="create-length" name="keyLength" type="number" min={8} max={64} defaultValue={16} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="create-expiration">Expiration (hours)</Label><Input id="create-expiration" name="expirationHours" type="number" min={1} max={87600} defaultValue={24} /></div>
              <div className="space-y-1.5"><Label htmlFor="create-app">Application</Label><Select value={createAppId} onValueChange={setCreateAppId}><SelectTrigger id="create-app"><SelectValue placeholder="Select application" /></SelectTrigger><SelectContent>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <input type="hidden" name="appId" value={createAppId} />
            <input type="hidden" name="mode" value={createMode} />
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="create-separator">Separator</Label><Input id="create-separator" name="separator" defaultValue="-" /></div>
              <div className="space-y-1.5"><Label htmlFor="create-device">Assign device (optional)</Label><Input id="create-device" name="deviceId" placeholder="Device UUID" /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="create-manual">Manual key value</Label><Input id="create-manual" name="manualKey" placeholder="Leave blank to generate" /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={applications.length === 0}><KeyRound className="h-4 w-4" /> Generate</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={generated.length > 0} onOpenChange={(open) => { if (!open) setGenerated([]); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Copy your keys</DialogTitle><DialogDescription>These values will not be shown again after closing this dialog.</DialogDescription></DialogHeader>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {generated.map((item) => <div key={item.id} className="flex items-center gap-2 rounded-lg border bg-background/60 p-2"><code className="flex-1 break-all font-mono text-xs">{item.key}</code><Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(item.key)}><Copy className="h-3.5 w-3.5" /></Button></div>)}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={historyKey !== null} onOpenChange={(open) => { if (!open) setHistoryKey(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Key history</DialogTitle><DialogDescription>{historyKey ? `${historyKey.id} · ${appName[historyKey.app_id] ?? "Application"}` : ""}</DialogDescription></DialogHeader>
          <div className="max-h-80 overflow-y-auto rounded-lg border">
            {history.map((entry) => <div key={entry.id} className="flex items-center justify-between gap-3 border-b p-3 text-sm last:border-0"><div><p className="font-medium">{entry.event.replaceAll("_", " ")}</p>{entry.metadata ? <p className="text-xs text-muted-foreground">{JSON.stringify(entry.metadata)}</p> : null}</div><span className="text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</span></div>)}
            {history.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No history recorded.</p> : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={extendKey !== null} onOpenChange={(open) => { if (!open) setExtendKey(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Extend key</DialogTitle><DialogDescription>Add time to the current expiry window.</DialogDescription></DialogHeader>
          <form onSubmit={submitExtend} className="space-y-3">
            <div className="space-y-1.5"><Label htmlFor="extend-hours">Additional hours</Label><Input id="extend-hours" type="number" min={1} max={87600} value={extendHours} onChange={(event) => setExtendHours(Number(event.target.value))} /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setExtendKey(null)}>Cancel</Button><Button type="submit"><RefreshCw className="h-4 w-4" /> Extend</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={revokeKey !== null} onOpenChange={(open) => { if (!open) setRevokeKey(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Revoke this key?</AlertDialogTitle><AlertDialogDescription>The key will immediately fail verification and cannot be restored.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><Button variant="destructive" onClick={confirmRevoke}>Revoke key</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteKey !== null} onOpenChange={(open) => { if (!open) setDeleteKey(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete this key?</AlertDialogTitle><AlertDialogDescription>Soft deletion revokes the key. Permanent deletion also removes its history.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><div className="flex gap-2"><Button variant="outline" onClick={() => confirmDelete(false)}>Soft delete</Button><Button variant="destructive" onClick={() => confirmDelete(true)}><AlertTriangle className="h-4 w-4" /> Permanent</Button></div></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
