"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Analytics = {
  series: Array<{ date: string; keyGenerated: number; keyActivated: number; deviceRegistered: number; apiRequests: number; checkpointStarted: number; checkpointCompleted: number }>;
  totals: Record<string, number>;
};

export function OverviewCharts({ data }: { data: Analytics }) {
  const labels = data.series.map((row) => row.date.slice(5));
  const multiSeries = [
    { key: "keyGenerated", label: "Keys generated", color: "#c8963e" },
    { key: "keyActivated", label: "Keys activated", color: "#7dd3fc" },
    { key: "deviceRegistered", label: "Devices registered", color: "#93c5fd" },
  ] as const;
  const chartData = data.series.map((row) => ({
    date: row.date.slice(5),
    keyGenerated: row.keyGenerated,
    keyActivated: row.keyActivated,
    deviceRegistered: row.deviceRegistered,
  }));
  const apiData = data.series.map((row) => ({ date: row.date.slice(5), requests: row.apiRequests }));
  const checkpointData = data.series.map((row) => ({ date: row.date.slice(5), started: row.checkpointStarted, completed: row.checkpointCompleted }));
  const completionRate = data.totals.checkpointStarted === 0 ? 0 : ((data.totals.checkpointCompleted ?? 0) / Math.max(1, data.totals.checkpointStarted ?? 0)) * 100;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Key lifecycle</CardTitle><CardDescription>Generation and activation volume over the selected period.</CardDescription></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <defs>
                {multiSeries.map((series) => <linearGradient key={series.key} id={`grad-${series.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={series.color} stopOpacity={0.35} /><stop offset="95%" stopColor={series.color} stopOpacity={0} /></linearGradient>)}
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip />
              <Area type="monotone" dataKey="keyGenerated" name="Generated" stroke="#c8963e" fill="url(#grad-keyGenerated)" strokeWidth={2} />
              <Area type="monotone" dataKey="keyActivated" name="Activated" stroke="#7dd3fc" fill="url(#grad-keyActivated)" strokeWidth={2} />
              <Area type="monotone" dataKey="deviceRegistered" name="Device registered" stroke="#93c5fd" fill="url(#grad-deviceRegistered)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Checkpoint conversion</CardTitle><CardDescription>{data.totals.checkpointStarted} sessions started · {data.totals.checkpointCompleted} completed · {completionRate.toFixed(1)}% conversion</CardDescription></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={checkpointData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="started" name="Sessions" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="completed" name="Completed" fill="#22d3ee" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>API requests</CardTitle><CardDescription>Requests recorded by authenticated API clients.</CardDescription></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={apiData} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <defs><linearGradient id="grad-api" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} /><stop offset="95%" stopColor="#22d3ee" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip />
              <Area type="monotone" dataKey="requests" name="Requests" stroke="#7dd3fc" fill="url(#grad-api)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Key status distribution</CardTitle><CardDescription>Current state across all non-deleted keys.</CardDescription></CardHeader>
        <CardContent className="flex h-72 items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={[
                { name: "Active", value: Math.max(1, data.totals.keyActivated ?? 0), color: "#7dd3fc" },
                { name: "Generated", value: Math.max(1, (data.totals.keyGenerated ?? 0) - (data.totals.keyActivated ?? 0)), color: "#8b5cf6" },
              ]} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={4}>
                <Cell fill="#22d3ee" />
                <Cell fill="#8b5cf6" />
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

export function APIUsageChart({ data }: { data: Array<{ date: string; requests: number }> }) {
  return (
    <Card>
      <CardHeader><CardTitle>API traffic</CardTitle><CardDescription>Daily authenticated requests.</CardDescription></CardHeader>
      <CardContent className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="date" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} />
            <Tooltip />
            <Line type="monotone" dataKey="requests" name="Requests" stroke="#c8963e" strokeWidth={2} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
