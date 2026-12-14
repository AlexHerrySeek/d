"use client";

import { useEffect, useState } from "react";
import { Copy, Gauge, Globe2, KeyRound, Plus, Radio, Trash2, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatDateTime, truncateMiddle } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { ApiClient, Application, WebhookDefinition } from "@/types/database";

type UsageRow = { id: string; method: string; path: string; status_code: number; created_at: string; latency_ms: number | null };

export function ApiManagementClient() {
  const [clients, setClients] = useState<ApiClient[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookDefinition[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [clientDialog, setClientDialog] = useState(false);
  const [webhookDialog, setWebhookDialog] = useState(false);
  const [generatedSecret, setGeneratedSecret] = useState("");
  const [clientAppId, setClientAppId] = useState("");
  const [webhookAppId, setWebhookAppId] = useState("");
  const [health, setHealth] = useState<{ status?: string } | null>(null);
  const { toast } = useToast();

  async function loadAll() {
    setLoading(true);
    const [clientResponse, appResponse, webhookResponse, usageResponse] = await Promise.all([
      fetch("/api/admin/api-clients"),
      fetch("/api/admin/apps"),
      fetch("/api/admin/webhooks"),
      fetch("/api/admin/api-usage?pageSize=10"),
    ]);
    if (clientResponse.ok) setClients(((await clientResponse.json()).clients ?? []) as ApiClient[]);
    if (appResponse.ok) {
      const nextApplications = ((await appResponse.json()).applications ?? []) as Application[];
      setApplications(nextApplications);
      if (!clientAppId && nextApplications[0]) setClientAppId(nextApplications[0].id);
      if (!webhookAppId && nextApplications[0]) setWebhookAppId(nextApplications[0].id);
    }
    if (webhookResponse.ok) setWebhooks(((await webhookResponse.json()).webhooks ?? []) as WebhookDefinition[]);
    if (usageResponse.ok) setUsage(((await usageResponse.json()).usage ?? []) as UsageRow[]);
    setLoading(false);
  }

  useEffect(() => { loadAll().catch(() => setLoading(false)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  async function createClient(values: Record<string, unknown>) {
    const response = await fetch("/api/admin/api-clients/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to create credential", description: data?.error?.message ?? "Try again." }); return; }
    setGeneratedSecret(data.apiSecret ?? "");
    toast({ variant: "success", title: "API credential created" });
    setClientDialog(false);
    await loadAll();
  }

  async function revoke(client: ApiClient) {
    const response = await fetch(`/api/admin/api-clients/${client.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "revoked" }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to revoke credential" }); return; }
    toast({ variant: "success", title: "Credential revoked" });
    await loadAll();
  }

  async function createWebhook(values: Record<string, unknown>) {
    const response = await fetch("/api/admin/webhooks/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(values) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to create webhook", description: data?.error?.message ?? "Try again." }); return; }
    toast({ variant: "success", title: "Webhook created" });
    setWebhookDialog(false);
    await loadAll();
  }

  async function testWebhook(webhook: WebhookDefinition) {
    const response = await fetch(`/api/admin/webhooks/${webhook.id}/test`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { toast({ variant: "destructive", title: "Webhook test failed", description: data?.error?.message ?? "Check the URL." }); return; }
    toast({ variant: data.ok ? "success" : "warning", title: data.ok ? `Test delivered (${data.status})` : `Endpoint returned ${data.status}` });
  }

  async function removeWebhook(webhook: WebhookDefinition) {
    const response = await fetch(`/api/admin/webhooks/${webhook.id}`, { method: "DELETE" });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to delete webhook" }); return; }
    toast({ variant: "success", title: "Webhook deleted" });
    await loadAll();
  }

  return (
    <div>
      <PageHeader title="API and webhooks" description="Issue scoped credentials, monitor traffic and configure outbound event delivery." eyebrow="Integration" />
      <div className="mb-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={async () => { const response = await fetch("/api/health"); setHealth(response.ok ? await response.json() : null); toast({ variant: response.ok ? "success" : "destructive", title: response.ok ? "API health check passed" : "API health check failed" }); }}><Radio className="h-4 w-4" /> Check API health</Button>
        <Button variant="outline" onClick={() => setWebhookDialog(true)}><Webhook className="h-4 w-4" /> Add webhook</Button>
        <Button onClick={() => { setGeneratedSecret(""); setClientDialog(true); }}><Plus className="h-4 w-4" /> New credential</Button>
      </div>
      {health ? <div className="mb-4 rounded-lg border bg-emerald-500/5 px-3 py-2 text-xs text-emerald-300">Health response: <span className="font-mono">{JSON.stringify(health)}</span></div> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">API clients</h2><p className="text-xs text-muted-foreground">Credentials are hashed at rest; secrets are never re-displayed.</p></div></div>
            {loading ? <LoadingState rows={3} /> : clients.length === 0 ? <EmptyState icon={KeyRound} title="No API clients" description="Create a credential for an application." /> : <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Client ID</TableHead><TableHead>Application</TableHead><TableHead>Permissions</TableHead><TableHead>Rate limit</TableHead><TableHead>Status</TableHead><TableHead>Last used</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{clients.map((client) => <TableRow key={client.id}><TableCell className="font-mono text-xs">{client.client_id}</TableCell><TableCell>{applications.find((app) => app.id === client.application_id)?.name ?? client.application_id}</TableCell><TableCell className="text-xs">{(client.permissions ?? []).join(", ")}</TableCell><TableCell className="text-xs">{client.rate_limit_per_minute}/min</TableCell><TableCell><Badge variant={client.status === "active" ? "success" : "destructive"} className="capitalize">{client.status}</Badge></TableCell><TableCell className="text-xs">{formatDateTime(client.last_used_at)}</TableCell><TableCell className="text-right">{client.status === "active" ? <Button variant="ghost" size="sm" onClick={() => revoke(client)}><Trash2 className="h-3.5 w-3.5" /></Button> : null}</TableCell></TableRow>)}</TableBody></Table></div>}</CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Webhooks</h2><p className="text-xs text-muted-foreground">Signed outbound deliveries with retry queue.</p></div></div>
            {loading ? <LoadingState rows={3} /> : webhooks.length === 0 ? <EmptyState icon={Globe2} title="No webhooks" description="Add an HTTPS endpoint to receive key events." /> : <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>URL</TableHead><TableHead>Events</TableHead><TableHead>Active</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader><TableBody>{webhooks.map((webhook) => <TableRow key={webhook.id}><TableCell className="max-w-56 truncate font-mono text-xs" title={webhook.url}>{webhook.url}</TableCell><TableCell className="text-xs">{(webhook.events ?? []).join(", ")}</TableCell><TableCell><Badge variant={webhook.active ? "success" : "outline"}>{webhook.active ? "Active" : "Inactive"}</Badge></TableCell><TableCell className="text-right"><div className="flex justify-end gap-1"><Button variant="ghost" size="sm" onClick={() => testWebhook(webhook)}><Radio className="h-3.5 w-3.5" /></Button><Button variant="ghost" size="sm" onClick={() => removeWebhook(webhook)}><Trash2 className="h-3.5 w-3.5" /></Button></div></TableCell></TableRow>)}</TableBody></Table></div>}</CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Recent API traffic</h2>
            {usage.length === 0 ? <p className="text-sm text-muted-foreground">No API requests recorded yet.</p> : <div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Method</TableHead><TableHead>Path</TableHead><TableHead>Status</TableHead><TableHead>Latency</TableHead><TableHead>Time</TableHead></TableRow></TableHeader><TableBody>{usage.map((row) => <TableRow key={row.id}><TableCell className="font-mono text-xs">{row.method}</TableCell><TableCell className="max-w-72 truncate font-mono text-xs" title={row.path}>{row.path}</TableCell><TableCell><Badge variant={row.status_code < 400 ? "success" : "destructive"}>{row.status_code}</Badge></TableCell><TableCell className="text-xs">{row.latency_ms ?? "—"} ms</TableCell><TableCell className="text-xs">{formatDateTime(row.created_at)}</TableCell></TableRow>)}</TableBody></Table></div>}</CardContent>
        </Card>
      </div>

      <Dialog open={clientDialog} onOpenChange={setClientDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Create API credential</DialogTitle><DialogDescription>Secrets are returned once and stored only as SHA-256 hashes.</DialogDescription></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void createClient({ applicationId: clientAppId, name: String(data.get("name") ?? "Default client"), permissions: ["read", "write"], rateLimitPerMinute: Number(data.get("rateLimitPerMinute") ?? 120), expiresInDays: data.get("expiresInDays") ? Number(data.get("expiresInDays")) : undefined }); }}>
            <div className="space-y-1.5"><Label>Application</Label><Select value={clientAppId} onValueChange={setClientAppId} required><SelectTrigger><SelectValue placeholder="Select application" /></SelectTrigger><SelectContent>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent></Select></div>
            <input type="hidden" name="applicationId" value={clientAppId} />
            <div className="space-y-1.5"><Label>Name</Label><Input name="name" defaultValue="Default client" /></div>
            <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>Rate limit (requests/minute)</Label><Input name="rateLimitPerMinute" type="number" min={1} max={100000} defaultValue={120} /></div><div className="space-y-1.5"><Label>Expires in days (optional)</Label><Input name="expiresInDays" type="number" min={1} max={3650} placeholder="Never" /></div></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setClientDialog(false)}>Cancel</Button><Button type="submit" disabled={applications.length === 0}><KeyRound className="h-4 w-4" /> Generate secret</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={generatedSecret !== ""} onOpenChange={(open) => { if (!open) setGeneratedSecret(""); }}>
        <DialogContent><DialogHeader><DialogTitle>Copy API secret</DialogTitle><DialogDescription>This value will not be shown again. Store it in your secrets manager.</DialogDescription></DialogHeader><div className="flex items-center gap-2 rounded-lg border bg-background/60 p-3"><code className="flex-1 break-all font-mono text-xs">{generatedSecret}</code><Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(generatedSecret)}><Copy className="h-3.5 w-3.5" /></Button></div><DialogFooter><Button onClick={() => setGeneratedSecret("")}>Done</Button></DialogFooter></DialogContent>
      </Dialog>

      <Dialog open={webhookDialog} onOpenChange={setWebhookDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add webhook</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); void createWebhook({ applicationId: webhookAppId, url: String(data.get("url") ?? ""), events: ["key.activated", "key.revoked"], active: true }); }}>
            <div className="space-y-1.5"><Label>Application</Label><Select value={webhookAppId} onValueChange={setWebhookAppId} required><SelectTrigger><SelectValue placeholder="Select application" /></SelectTrigger><SelectContent>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent></Select></div>
            <input type="hidden" name="applicationId" value={webhookAppId} />
            <div className="space-y-1.5"><Label>HTTPS endpoint</Label><Input name="url" type="url" required placeholder="https://hooks.example.com/zume" /></div>
            <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-3"><Gauge className="h-4 w-4 text-muted-foreground" /><span className="text-xs text-muted-foreground">Deliveries are signed with X-ZUME-Signature when a secret is configured.</span></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setWebhookDialog(false)}>Cancel</Button><Button type="submit" disabled={applications.length === 0}><Webhook className="h-4 w-4" /> Create webhook</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
