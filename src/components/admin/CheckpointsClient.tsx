"use client";

import { useEffect, useState } from "react";
import { ArrowDownUp, CheckCircle2, GripVertical, Pause, Play, Plus, Save, Trash2, ToggleLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { useToast } from "@/components/ui/toast";
import type { Application, Checkpoint } from "@/types/database";

type CheckpointRow = Checkpoint & { completion_count?: number };

export function CheckpointsClient() {
  const [checkpoints, setCheckpoints] = useState<CheckpointRow[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CheckpointRow | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [appId, setAppId] = useState("");
  const [position, setPosition] = useState("0");
  const [required, setRequired] = useState(true);
  const [checkpointType, setCheckpointType] = useState<Checkpoint["checkpoint_type"]>("confirm");
  const [config, setConfig] = useState("{}");
  const [redirectUrl, setRedirectUrl] = useState("");
  const [status, setStatus] = useState<Checkpoint["status"]>("active");
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function load() {
    setLoading(true);
    const [checkpointResponse, appResponse] = await Promise.all([fetch("/api/admin/checkpoints"), fetch("/api/admin/apps")]);
    if (checkpointResponse.ok) setCheckpoints(((await checkpointResponse.json()).checkpoints ?? []) as CheckpointRow[]);
    if (appResponse.ok) setApplications(((await appResponse.json()).applications ?? []) as Application[]);
    setLoading(false);
  }

  useEffect(() => { load().catch(() => setLoading(false)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  function openCreate() {
    setEditing(null);
    setName("");
    setDescription("");
    setAppId(applications[0]?.id ?? "");
    setPosition("0");
    setRequired(true);
    setCheckpointType("confirm");
    setConfig("{}");
    setRedirectUrl("");
    setStatus("active");
    setDialogOpen(true);
  }

  function openEdit(checkpoint: CheckpointRow) {
    setEditing(checkpoint);
    setName(checkpoint.name);
    setDescription(checkpoint.description ?? "");
    setAppId(checkpoint.app_id ?? "");
    setPosition(String(checkpoint.position));
    setRequired(checkpoint.required);
    setCheckpointType(checkpoint.checkpoint_type);
    setConfig(JSON.stringify(checkpoint.config ?? {}, null, 2));
    setRedirectUrl(checkpoint.redirect_url ?? "");
    setStatus(checkpoint.status);
    setDialogOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      JSON.parse(config);
      const payload = {
        name,
        description: description || undefined,
        appId: appId || undefined,
        position: Number(position),
        required,
        checkpointType,
        config: JSON.parse(config),
        redirectUrl: redirectUrl || undefined,
        status,
      };
      if (editing) {
        const response = await fetch(`/api/admin/checkpoints/${editing.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
        if (!response.ok) throw new Error("update");
      } else {
        const response = await fetch("/api/admin/checkpoints/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
        if (!response.ok) throw new Error("create");
      }
      setDialogOpen(false);
      toast({ variant: "success", title: editing ? "Checkpoint updated" : "Checkpoint created" });
      await load();
    } catch {
      toast({ variant: "destructive", title: "Invalid checkpoint configuration", description: "The JSON config or the request was invalid." });
    } finally {
      setSaving(false);
    }
  }

  async function toggle(checkpoint: CheckpointRow) {
    const next = checkpoint.status === "active" ? "disabled" : "active";
    const response = await fetch(`/api/admin/checkpoints/${checkpoint.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: next }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to update checkpoint" }); return; }
    toast({ variant: "success", title: next === "active" ? "Checkpoint enabled" : "Checkpoint disabled" });
    await load();
  }

  async function remove(checkpoint: CheckpointRow) {
    if (!window.confirm(`Delete checkpoint "${checkpoint.name}"? Existing completion records are retained.`)) return;
    const response = await fetch(`/api/admin/checkpoints/${checkpoint.id}`, { method: "DELETE" });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to delete checkpoint" }); return; }
    toast({ variant: "success", title: "Checkpoint deleted" });
    await load();
  }

  async function reorder() {
    const ordered = [...checkpoints].sort((a, b) => a.position - b.position).map((checkpoint) => checkpoint.id);
    const response = await fetch("/api/admin/checkpoints/reorder", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ checkpointIds: ordered }) });
    if (!response.ok) { toast({ variant: "destructive", title: "Unable to reorder" }); return; }
    toast({ variant: "success", title: "Checkpoint order saved" });
    await load();
  }

  return (
    <div>
      <PageHeader title="Checkpoint management" description="Configure server-verified gates and measure completion conversion." eyebrow="Checkpoints" />
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={reorder}><ArrowDownUp className="h-4 w-4" /> Reorder</Button>
        <Button onClick={openCreate}><Plus className="h-4 w-4" /> New checkpoint</Button>
      </div>
      {loading ? <LoadingState rows={5} /> : checkpoints.length === 0 ? <EmptyState icon={CheckCircle2} title="No checkpoints configured" description="Add a checkpoint before issuing keys for applications that require verification." /> : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Order</TableHead><TableHead>Name</TableHead><TableHead>Application</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Required</TableHead><TableHead>Completions</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
              <TableBody>{checkpoints.map((checkpoint) => <TableRow key={checkpoint.id}>
                <TableCell className="flex items-center gap-2 text-muted-foreground"><GripVertical className="h-4 w-4" />{checkpoint.position}</TableCell>
                <TableCell><p className="font-medium">{checkpoint.name}</p>{checkpoint.description ? <p className="max-w-64 truncate text-xs text-muted-foreground">{checkpoint.description}</p> : null}</TableCell>
                <TableCell>{checkpoint.app_id ?? "All applications"}</TableCell>
                <TableCell><Badge variant={checkpoint.checkpoint_type === "wait" ? "warning" : checkpoint.checkpoint_type === "info" ? "info" : "secondary"}>{checkpoint.checkpoint_type}</Badge></TableCell>
                <TableCell><Badge variant={checkpoint.status === "active" ? "success" : "outline"} className="capitalize">{checkpoint.status}</Badge></TableCell>
                <TableCell>{checkpoint.required ? "Yes" : "No"}</TableCell>
                <TableCell className="tabular-nums">{checkpoint.completion_count ?? 0}</TableCell>
                <TableCell className="text-right"><div className="flex justify-end gap-1">
                  <Button variant="ghost" size="sm" onClick={() => toggle(checkpoint)}>{checkpoint.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}</Button>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(checkpoint)}><ToggleLeft className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => remove(checkpoint)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </div></TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Edit checkpoint" : "Create checkpoint"}</DialogTitle><DialogDescription>Checkpoint completion is recorded and verified server-side; client-side progress is never trusted.</DialogDescription></DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Device verification" /></div>
            <div className="space-y-1.5"><Label>Description</Label><Textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Application</Label><Select value={appId || "__global__"} onValueChange={(value) => setAppId(value === "__global__" ? "" : value)}><SelectTrigger><SelectValue placeholder="Global / all applications" /></SelectTrigger><SelectContent><SelectItem value="__global__">Global / all applications</SelectItem>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1.5"><Label>Position</Label><Input type="number" min={0} value={position} onChange={(event) => setPosition(event.target.value)} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Checkpoint type</Label><Select value={checkpointType} onValueChange={(value) => setCheckpointType(value as Checkpoint["checkpoint_type"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="info">Informational</SelectItem><SelectItem value="confirm">Confirmation</SelectItem><SelectItem value="wait">Timed wait</SelectItem><SelectItem value="custom">Custom</SelectItem></SelectContent></Select></div>
              <div className="flex items-center gap-2 rounded-lg border p-3"><Switch checked={required} onCheckedChange={setRequired} /><Label>Required for issuance</Label></div>
            </div>
            <div className="space-y-1.5"><Label>Configuration JSON</Label><Textarea value={config} onChange={(event) => setConfig(event.target.value)} className="min-h-28 font-mono text-xs" /></div>
            <div className="space-y-1.5"><Label>Redirect URL (optional)</Label><Input value={redirectUrl} onChange={(event) => setRedirectUrl(event.target.value)} placeholder="https://app.example.com/complete" /></div>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" disabled={saving}><Save className="h-4 w-4" /> {saving ? "Saving…" : "Save checkpoint"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
