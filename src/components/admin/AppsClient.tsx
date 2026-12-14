"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Copy, KeyRound, Layers3, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatDateTime, slugify } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { ApiClient, Application, Checkpoint } from "@/types/database";

export function AppsClient() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [clients, setClients] = useState<ApiClient[]>([]);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editApp, setEditApp] = useState<Application | null>(null);
  const [credentialApp, setCredentialApp] = useState<Application | null>(null);
  const [generatedSecret, setGeneratedSecret] = useState("");
  const [createName, setCreateName] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const { toast } = useToast();

  async function loadAll() {
    const [appsResponse, clientsResponse, checkpointsResponse] = await Promise.all([
      fetch("/api/admin/apps"),
      fetch("/api/admin/api-clients"),
      fetch("/api/admin/checkpoints"),
    ]);
    if (appsResponse.ok) setApplications(((await appsResponse.json()).applications ?? []) as Application[]);
    if (clientsResponse.ok) setClients(((await clientsResponse.json()).clients ?? []) as ApiClient[]);
    if (checkpointsResponse.ok) setCheckpoints(((await checkpointsResponse.json()).checkpoints ?? []) as Checkpoint[]);
    setLoading(false);
  }

  useEffect(() => { loadAll().catch(() => setLoading(false)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const clientFor = (applicationId: string) => clients.find((client) => client.application_id === applicationId);

  async function createApplication(values: Record<string, unknown>) {
    const response = await fetch("/api/admin/apps/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to create application", description: data?.error?.message ?? "Try again." }); return false; }
    if (data.apiSecret) setGeneratedSecret(data.apiSecret);
    toast({ variant: "success", title: "Application created" });
    setCreateOpen(false);
    setCreateName("");
    setCreateSlug("");
    await loadAll();
    return true;
  }

  async function updateApplication(applicationId: string, values: Record<string, unknown>) {
    const response = await fetch(`/api/admin/apps/${applicationId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to update application" }); return; }
    toast({ variant: "success", title: "Application updated" });
    setEditApp(null);
    await loadAll();
  }

  async function createCredential() {
    if (!credentialApp) return;
    const response = await fetch("/api/admin/api-clients/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ applicationId: credentialApp.id, permissions: ["read", "write"], rateLimitPerMinute: 120 }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to create credential", description: data?.error?.message ?? "Try again." }); return; }
    setGeneratedSecret(data.apiSecret ?? "");
    setCredentialApp(null);
    toast({ variant: "success", title: "API credential created" });
  }

  return (
    <div>
      <PageHeader title="Application management" description="Create isolated applications with their own key policy, checkpoints and API credentials." eyebrow="Applications" />
      <div className="mb-4 flex justify-end"><Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> New application</Button></div>
      {loading ? <LoadingState rows={4} /> : applications.length === 0 ? <EmptyState icon={Layers3} title="No applications yet" description="Create the first application to scope devices, keys and checkpoints." action={<Button onClick={() => setCreateOpen(true)}>Create application</Button>} /> : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Application</TableHead><TableHead>Slug</TableHead><TableHead>Platforms</TableHead><TableHead>Key policy</TableHead><TableHead>Checkpoint</TableHead><TableHead>Device limit</TableHead><TableHead>API client</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{applications.map((app) => {
                const client = clientFor(app.id);
                return <TableRow key={app.id}>
                  <TableCell><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Layers3 className="h-4 w-4" /></span><div><p className="font-medium">{app.name}</p>{app.description ? <p className="max-w-52 truncate text-xs text-muted-foreground">{app.description}</p> : null}</div></div></TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{app.slug}</TableCell>
                  <TableCell className="text-xs">{(app.platform_support ?? []).map((item) => item.toUpperCase()).join(" · ")}</TableCell>
                  <TableCell className="text-xs">{app.key_expiration_hours}h</TableCell>
                  <TableCell><Badge variant={app.checkpoint_required ? "warning" : "secondary"}>{app.checkpoint_required ? "Required" : "Optional"}</Badge></TableCell>
                  <TableCell className="text-xs">{app.device_limit > 0 ? app.device_limit.toLocaleString("vi-VN") : "Unlimited"}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{client?.client_id ?? "—"}</TableCell>
                  <TableCell><Badge variant={app.status === "active" ? "success" : "outline"} className="capitalize">{app.status}</Badge></TableCell>
                  <TableCell className="text-right"><div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setGeneratedSecret(""); setCredentialApp(app); }}><KeyRound className="h-3.5 w-3.5" /> Credential</Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditApp(app)}>Edit</Button>
                  </div></TableCell>
                </TableRow>;
              })}</TableBody>
            </Table>
          </div>
        </Card>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create application</DialogTitle><DialogDescription>Applications isolate devices, keys and API credentials.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void createApplication({
            name: createName,
            slug: createSlug || slugify(createName),
            description: String(data.get("description") ?? ""),
            status: String(data.get("status") ?? "active"),
            keyExpirationHours: Number(data.get("keyExpirationHours") ?? 24),
            checkpointRequired: data.get("checkpointRequired") === "on",
            checkpointIds: String(data.get("checkpointIds") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
            platformSupport: ["android", "ios"].filter((item) => data.get(`platform-${item}`) === "on"),
            deviceLimit: Number(data.get("deviceLimit") ?? 0),
            createApiClient: true,
          }); }}>
            <div className="space-y-1.5"><Label htmlFor="app-name">Application name</Label><Input id="app-name" name="name" required value={createName} onChange={(event) => { setCreateName(event.target.value); setCreateSlug(slugify(event.target.value)); }} placeholder="My Android application" /></div>
            <div className="space-y-1.5"><Label htmlFor="app-slug">Slug</Label><Input id="app-slug" name="slug" required value={createSlug} onChange={(event) => setCreateSlug(slugify(event.target.value))} placeholder="my-app" /></div>
            <div className="space-y-1.5"><Label htmlFor="app-description">Description</Label><Input id="app-description" name="description" placeholder="Optional" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="app-expiration">Default key lifetime (hours)</Label><Input id="app-expiration" name="keyExpirationHours" type="number" min={1} max={87600} defaultValue={24} /></div>
              <div className="space-y-1.5"><Label htmlFor="app-device-limit">Device limit (0 = unlimited)</Label><Input id="app-device-limit" name="deviceLimit" type="number" min={0} defaultValue={0} /></div>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="platform-android" defaultChecked /> Android</label>
              <label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="platform-ios" defaultChecked /> iOS</label>
              <label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="checkpointRequired" defaultChecked /> Checkpoint required</label>
            </div>
            {checkpoints.length > 0 ? <div className="space-y-1.5"><Label>Assigned checkpoints</Label><div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border p-2">{checkpoints.map((checkpoint) => <label key={checkpoint.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="checkpointIds" value={checkpoint.id} /> {checkpoint.name}</label>)}</div></div> : null}
            <DialogFooter><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button><Button type="submit" disabled={!createName || !createSlug}><Plus className="h-4 w-4" /> Create</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editApp !== null} onOpenChange={(open) => { if (!open) setEditApp(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit application</DialogTitle><DialogDescription>{editApp?.name}</DialogDescription></DialogHeader>
          {editApp ? (
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void updateApplication(editApp.id, {
              name: String(data.get("name") ?? editApp.name),
              slug: String(data.get("slug") ?? editApp.slug),
              description: String(data.get("description") ?? ""),
              status: String(data.get("status") ?? editApp.status),
              keyExpirationHours: Number(data.get("keyExpirationHours") ?? editApp.key_expiration_hours),
              checkpointRequired: data.get("checkpointRequired") === "on",
              platformSupport: ["android", "ios"].filter((item) => data.get(`platform-${item}`) === "on"),
              deviceLimit: Number(data.get("deviceLimit") ?? 0),
            }); }}>
              <div className="space-y-1.5"><Label htmlFor="edit-name">Name</Label><Input id="edit-name" name="name" defaultValue={editApp.name} required /></div>
              <div className="space-y-1.5"><Label htmlFor="edit-slug">Slug</Label><Input id="edit-slug" name="slug" defaultValue={editApp.slug} required /></div>
              <div className="space-y-1.5"><Label htmlFor="edit-description">Description</Label><Input id="edit-description" name="description" defaultValue={editApp.description ?? ""} /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5"><Label htmlFor="edit-expiration">Key lifetime (hours)</Label><Input id="edit-expiration" name="keyExpirationHours" type="number" min={1} max={87600} defaultValue={editApp.key_expiration_hours} /></div>
                <div className="space-y-1.5"><Label htmlFor="edit-limit">Device limit</Label><Input id="edit-limit" name="deviceLimit" type="number" min={0} defaultValue={editApp.device_limit} /></div>
              </div>
              <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="platform-android" defaultChecked={editApp.platform_support?.includes("android")} /> Android</label><label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="platform-ios" defaultChecked={editApp.platform_support?.includes("ios")} /> iOS</label><label className="flex items-center gap-2"><input className="h-4 w-4 rounded border-input" type="checkbox" name="checkpointRequired" defaultChecked={editApp.checkpoint_required} /> Checkpoint required</label></div>
              <DialogFooter><Button type="button" variant="outline" onClick={() => setEditApp(null)}>Cancel</Button><Button type="submit">Save changes</Button></DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={credentialApp !== null} onOpenChange={(open) => { if (!open) setCredentialApp(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>New API credential</DialogTitle><DialogDescription>Create a scoped credential for {credentialApp?.name}. The secret is shown once.</DialogDescription></DialogHeader>
          <div className="flex items-center gap-2 rounded-lg border bg-background/60 p-3"><code className="flex-1 break-all font-mono text-xs">{generatedSecret || "Click create to generate a secret."}</code><Button variant="outline" size="sm" disabled={!generatedSecret} onClick={() => navigator.clipboard.writeText(generatedSecret)}><Copy className="h-3.5 w-3.5" /></Button></div>
          <div className="flex items-center gap-2 text-xs text-amber-300"><AlertTriangle className="h-4 w-4" /> Store this secret securely. It cannot be retrieved later.</div>
          <DialogFooter><Button variant="outline" onClick={() => { setCredentialApp(null); setGeneratedSecret(""); }}>Close</Button><Button onClick={createCredential} disabled={!!generatedSecret}><ShieldCheck className="h-4 w-4" /> Generate credential</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={generatedSecret !== ""} onOpenChange={(open) => { if (!open) setGeneratedSecret(""); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Copy API secret</DialogTitle><DialogDescription>This value will not be shown again. Store it in your secrets manager.</DialogDescription></DialogHeader>
          <div className="flex items-center gap-2 rounded-lg border bg-background/60 p-3"><code className="flex-1 break-all font-mono text-xs">{generatedSecret}</code><Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(generatedSecret)}><Copy className="h-3.5 w-3.5" /></Button></div>
          <DialogFooter><Button onClick={() => setGeneratedSecret("")}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
