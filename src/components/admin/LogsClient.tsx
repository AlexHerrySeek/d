"use client";

import { useEffect, useState } from "react";
import { Activity, Filter, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/layout/EmptyState";
import { LoadingState } from "@/components/layout/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatDateTime } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import type { Application } from "@/types/database";

type LogRow = {
  id: string;
  app_id: string | null;
  device_id: string | null;
  key_id: string | null;
  event: string;
  success: boolean;
  failure_reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  created_at: string;
};

const events = ["key.generate", "key.activate", "key.verify", "key.refresh", "key.revoke", "device.register", "device.verify", "checkpoint.start", "checkpoint.complete", "admin.action", "rate_limit", "auth.failure"];

export function LogsClient() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [applicationId, setApplicationId] = useState("");
  const [event, setEvent] = useState("");
  const [result, setResult] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const { toast } = useToast();

  async function load(nextPage = page) {
    setLoading(true);
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "25" });
    if (applicationId) params.set("applicationId", applicationId);
    if (event) params.set("event", event);
    if (result) params.set("status", result);
    if (dateFrom) params.set("dateFrom", new Date(dateFrom).toISOString());
    if (dateTo) params.set("dateTo", new Date(dateTo).toISOString());
    const response = await fetch(`/api/admin/logs?${params}`);
    if (response.ok) {
      const data = await response.json();
      setLogs(data.logs ?? []);
      setTotal(data.total ?? 0);
    } else {
      toast({ variant: "destructive", title: "Unable to load activity" });
    }
    setLoading(false);
  }

  useEffect(() => { loadApplications().catch(() => undefined); }, []);
  useEffect(() => { load(page).catch(() => undefined); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [page, applicationId, event, result, dateFrom, dateTo]);

  async function loadApplications() {
    const response = await fetch("/api/admin/apps");
    if (response.ok) setApplications(((await response.json()).applications ?? []) as Application[]);
  }

  return (
    <div>
      <PageHeader title="Activity logs" description="Search authentication, device and key events across applications." eyebrow="Audit" />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="space-y-1.5"><Label>Application</Label><Select value={applicationId || "__all__"} onValueChange={(value) => setApplicationId(value === "__all__" ? "" : value)}><SelectTrigger><SelectValue placeholder="All applications" /></SelectTrigger><SelectContent><SelectItem value="__all__">All applications</SelectItem>{applications.map((app) => <SelectItem key={app.id} value={app.id}>{app.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Event</Label><Select value={event || "__all__"} onValueChange={(value) => setEvent(value === "__all__" ? "" : value)}><SelectTrigger><SelectValue placeholder="All events" /></SelectTrigger><SelectContent><SelectItem value="__all__">All events</SelectItem>{events.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Result</Label><Select value={result || "__all__"} onValueChange={(value) => setResult(value === "__all__" ? "" : value)}><SelectTrigger><SelectValue placeholder="Success / failure" /></SelectTrigger><SelectContent><SelectItem value="__all__">All results</SelectItem><SelectItem value="success">Success</SelectItem><SelectItem value="failure">Failure</SelectItem></SelectContent></Select></div>
          <div className="flex gap-2"><div className="space-y-1.5"><Label>From</Label><Input type="datetime-local" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></div><Button variant="outline" size="sm" onClick={() => { setDateFrom(""); setDateTo(""); }}><RefreshCw className="h-3.5 w-3.5" /></Button></div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground"><span><Filter className="mr-1 inline h-3 w-3" /> Filters are applied server-side</span><span>{total} events</span></div>
      </Card>
      {loading ? <LoadingState rows={6} /> : logs.length === 0 ? <EmptyState icon={Activity} title="No matching events" description="Adjust the filters or wait for new activity." /> : (
        <Card>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Application</TableHead><TableHead>Event</TableHead><TableHead>Result</TableHead><TableHead>Device / Key</TableHead><TableHead>Request</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
              <TableBody>{logs.map((log) => <TableRow key={log.id}>
                <TableCell className="text-xs">{formatDateTime(log.created_at)}</TableCell>
                <TableCell>{applications.find((app) => app.id === log.app_id)?.name ?? "—"}</TableCell>
                <TableCell className="font-mono text-xs">{log.event}</TableCell>
                <TableCell><Badge variant={log.success ? "success" : "destructive"}>{log.success ? "Success" : "Failure"}</Badge></TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{log.device_id ? log.device_id.slice(0, 8) : log.key_id ? log.key_id.slice(0, 8) : "—"}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">{log.request_id ?? "—"}</TableCell>
                <TableCell className="max-w-56 truncate text-xs" title={log.failure_reason ?? log.user_agent ?? ""}>{log.failure_reason ?? log.ip_address ?? "—"}</TableCell>
              </TableRow>)}</TableBody>
            </Table>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground"><span>{total} events</span><div className="flex gap-1"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button><span className="px-2">Page {page}</span><Button variant="outline" size="sm" disabled={logs.length < 25} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </Card>
      )}
    </div>
  );
}
