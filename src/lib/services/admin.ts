import "server-only";
import { randomToken, sha256Hex } from "../crypto";
import { getAdminSupabase } from "../supabase/admin";
import { AppError } from "../errors";
import type {
  AdminLog,
  ApiClient,
  ApiUsage,
  Application,
  AuthenticationLog,
  Checkpoint,
  Device,
  Key,
  KeyHistory,
  WebhookEvent,
} from "../../types/database";
import type { RequestContext } from "../request";

export type AdminStats = {
  totalKeys: number;
  activeKeys: number;
  expiredKeys: number;
  revokedKeys: number;
  totalDevices: number;
  activeDevices: number;
  totalCheckpoints: number;
  apiRequests: number;
  authenticationSuccessRate: number;
  recentActivities: AdminLog[];
};

export async function getAdminStats(applicationId?: string) {
  const admin = getAdminSupabase();
  const now = new Date().toISOString();
  let keysQuery = admin
    .from("keys")
    .select("id, status, expires_at, revoked_at", { count: "exact", head: false })
    .is("deleted_at", null);
  if (applicationId) keysQuery = keysQuery.eq("app_id", applicationId);
  let devicesQuery = admin.from("devices").select("id, status", { count: "exact", head: false });
  if (applicationId) devicesQuery = devicesQuery.eq("app_id", applicationId);
  let checkpointsQuery = admin.from("checkpoints").select("id", { count: "exact", head: false }).eq("status", "active");
  if (applicationId) checkpointsQuery = checkpointsQuery.eq("app_id", applicationId);
  let apiUsageQuery = admin
    .from("api_usage")
    .select("id", { count: "exact", head: false })
    .gte("created_at", new Date(Date.now() - 24 * 3_600_000).toISOString());
  if (applicationId) {
    const { data: clients } = await admin
      .from("api_clients")
      .select("id")
      .eq("application_id", applicationId);
    const clientIds = (clients ?? []).map((client) => client.id);
    if (clientIds.length > 0) apiUsageQuery = apiUsageQuery.in("api_client_id", clientIds);
  }
  const authLogsQuery = admin
    .from("authentication_logs")
    .select("id, success", { count: "exact", head: false })
    .gte("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString());
  const [keysResult, devicesResult, checkpointsResult, apiUsageResult, authLogsResult, activitiesResult] = await Promise.all([
    keysQuery,
    devicesQuery,
    checkpointsQuery,
    apiUsageQuery,
    authLogsQuery,
    admin
      .from("admin_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);
  const keys = (keysResult.data as Key[] | null) ?? [];
  const devices = (devicesResult.data as Device[] | null) ?? [];
  const activeKeys = keys.filter((key) => key.status === "active" && (!key.expires_at || new Date(key.expires_at).getTime() > Date.now())).length;
  const expiredKeys = keys.filter((key) => key.status === "expired" || (key.status === "active" && key.expires_at && new Date(key.expires_at).getTime() <= Date.now())).length;
  const revokedKeys = keys.filter((key) => key.status === "revoked").length;
  const activeDevices = devices.filter((device) => device.status === "active").length;
  const authLogs = authLogsResult.data as Array<{ success: boolean }> | null;
  const totalAuth = authLogs?.length ?? 0;
  const successfulAuth = authLogs?.filter((log) => log.success).length ?? 0;
  return {
    totalKeys: keys.length,
    activeKeys,
    expiredKeys,
    revokedKeys,
    totalDevices: devices.length,
    activeDevices,
    totalCheckpoints: checkpointsResult.count ?? 0,
    apiRequests: apiUsageResult.count ?? 0,
    authenticationSuccessRate: totalAuth === 0 ? 0 : (successfulAuth / totalAuth) * 100,
    recentActivities: (activitiesResult.data as AdminLog[] | null) ?? [],
  };
}

export async function listAdminLogs(options: {
  page: number;
  pageSize: number;
  applicationId?: string;
  event?: string;
  status?: "success" | "failure";
  dateFrom?: string;
  dateTo?: string;
}) {
  const admin = getAdminSupabase();
  let query = admin
    .from("authentication_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .range((options.page - 1) * options.pageSize, options.page * options.pageSize - 1);
  if (options.applicationId) query = query.eq("app_id", options.applicationId);
  if (options.event) query = query.eq("event", options.event);
  if (options.status) query = query.eq("success", options.status === "success");
  if (options.dateFrom) query = query.gte("created_at", options.dateFrom);
  if (options.dateTo) query = query.lte("created_at", options.dateTo);
  const { data, error, count } = await query;
  if (error) throw AppError.internal("Unable to list activity logs.");
  return { logs: (data as AuthenticationLog[]) ?? [], total: count ?? 0 };
}

export async function listAdminActionLogs(options: { page: number; pageSize: number; action?: string; actorUserId?: string }) {
  const admin = getAdminSupabase();
  let query = admin
    .from("admin_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .range((options.page - 1) * options.pageSize, options.page * options.pageSize - 1);
  if (options.action) query = query.eq("action", options.action);
  if (options.actorUserId) query = query.eq("actor_user_id", options.actorUserId);
  const { data, error, count } = await query;
  if (error) throw AppError.internal("Unable to list admin activity.");
  return { logs: (data as AdminLog[]) ?? [], total: count ?? 0 };
}

export async function listApplications() {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("applications")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw AppError.internal("Unable to list applications.");
  return (data as Application[]) ?? [];
}

export async function getApplication(applicationId: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("applications")
    .select("*")
    .eq("id", applicationId)
    .maybeSingle();
  if (error) throw AppError.internal("Unable to load application.");
  if (!data) throw AppError.notFound("Application not found.");
  return data as Application;
}

export async function createApplication(input: {
  application: Omit<Application, "id" | "created_at" | "updated_at">;
  createApiClient: boolean;
  actorUserId?: string | null;
}) {
  const admin = getAdminSupabase();
  const { data: application, error } = await admin
    .from("applications")
    .insert(input.application)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") throw AppError.conflict("An application with this slug already exists.");
    throw AppError.internal("Unable to create application.");
  }
  const app = application as Application;

  if (app.checkpoint_required && !(input.application.checkpoint_ids ?? []).length) {
    const { data: checkpoint, error: checkpointError } = await admin
      .from("checkpoints")
      .insert({
        app_id: app.id,
        name: "Device verification",
        description: "Server-verified device and session check before key issuance.",
        position: 0,
        required: true,
        checkpoint_type: "confirm",
        config: { allowContinue: true, min_elapsed_seconds: 0 },
        status: "active",
      })
      .select("*")
      .single();
    if (!checkpointError && checkpoint) {
      const { error: linkError } = await admin
        .from("applications")
        .update({ checkpoint_ids: [checkpoint.id] })
        .eq("id", app.id);
      if (!linkError) app.checkpoint_ids = [checkpoint.id];
    }
  }

  let apiClient: ApiClient | null = null;
  let secret: string | null = null;
  if (input.createApiClient) {
    secret = `zk_live_${randomToken(32)}`;
    const clientId = `client_${randomToken(12)}`;
    const { data, error } = await admin
      .from("api_clients")
      .insert({
        application_id: app.id,
        client_id: clientId,
        secret_hash: sha256Hex(secret),
        secret_prefix: secret.slice(0, 12),
        permissions: ["read", "write"],
        rate_limit_per_minute: 120,
        status: "active",
        created_by: input.actorUserId ?? null,
      })
      .select("*")
      .single();
    if (error) throw AppError.internal("Unable to create API credential.");
    apiClient = data as ApiClient;
  }
  return { application: app, apiClient, secret };
}

export async function updateApplication(applicationId: string, values: Partial<Application>) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("applications")
    .update(values)
    .eq("id", applicationId)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") throw AppError.conflict("An application with this slug already exists.");
    throw AppError.internal("Unable to update application.");
  }
  return data as Application;
}

export async function listApplicationClients(applicationId: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("api_clients")
    .select("*")
    .eq("application_id", applicationId)
    .order("created_at", { ascending: false });
  if (error) throw AppError.internal("Unable to list API clients.");
  return (data as ApiClient[]) ?? [];
}

export async function listCheckpoints() {
  const admin = getAdminSupabase();
  const { data: checkpoints, error } = await admin
    .from("checkpoints")
    .select("*")
    .order("position", { ascending: true });
  if (error) throw AppError.internal("Unable to list checkpoints.");
  const rows = (checkpoints as Checkpoint[]) ?? [];
  if (rows.length === 0) return [];
  const ids = rows.map((checkpoint) => checkpoint.id);
  const { data: completions } = await admin
    .from("checkpoint_completions")
    .select("checkpoint_id, session_id")
    .in("checkpoint_id", ids);
  const counts = new Map<string, number>();
  for (const completion of completions ?? []) {
    counts.set(completion.checkpoint_id, (counts.get(completion.checkpoint_id) ?? 0) + 1);
  }
  return rows.map((checkpoint) => ({ ...checkpoint, completion_count: counts.get(checkpoint.id) ?? 0 }));
}

export async function createCheckpoint(input: Omit<Checkpoint, "id" | "created_at" | "updated_at">) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("checkpoints")
    .insert(input)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to create checkpoint.");
  return data as Checkpoint;
}

export async function updateCheckpoint(checkpointId: string, values: Partial<Checkpoint>) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("checkpoints")
    .update(values)
    .eq("id", checkpointId)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to update checkpoint.");
  return data as Checkpoint;
}

export async function deleteCheckpoint(checkpointId: string) {
  const admin = getAdminSupabase();
  const { error } = await admin.from("checkpoints").delete().eq("id", checkpointId);
  if (error) throw AppError.internal("Unable to delete checkpoint.");
}

export async function reorderCheckpoints(checkpointIds: string[]) {
  const admin = getAdminSupabase();
  for (const [position, checkpointId] of checkpointIds.entries()) {
    await admin.from("checkpoints").update({ position }).eq("id", checkpointId);
  }
}

export async function getCheckpointAnalytics(applicationId: string, days: number) {
  const admin = getAdminSupabase();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data: sessions, error } = await admin
    .from("checkpoint_sessions")
    .select("status, created_at")
    .eq("app_id", applicationId)
    .gte("created_at", since);
  if (error) throw AppError.internal("Unable to load checkpoint analytics.");
  const rows = (sessions as Array<{ status: string; created_at: string }>) ?? [];
  const buckets = new Map<string, { sessions: number; completed: number }>();
  for (let index = 0; index < days; index += 1) {
    const date = new Date(Date.now() - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    buckets.set(date, { sessions: 0, completed: 0 });
  }
  for (const row of rows) {
    const date = row.created_at.slice(0, 10);
    const bucket = buckets.get(date) ?? { sessions: 0, completed: 0 };
    bucket.sessions += 1;
    if (row.status === "completed") bucket.completed += 1;
    buckets.set(date, bucket);
  }
  return {
    series: Array.from(buckets.entries()).map(([date, value]) => ({ date, ...value })),
    totalSessions: rows.length,
    completedSessions: rows.filter((row) => row.status === "completed").length,
  };
}

export async function createApiClient(input: {
  applicationId: string;
  name: string;
  permissions: string[];
  rateLimitPerMinute: number;
  expiresInDays?: number;
  actorUserId?: string | null;
}) {
  const admin = getAdminSupabase();
  const secret = `zk_live_${randomToken(32)}`;
  const { data, error } = await admin
    .from("api_clients")
    .insert({
      application_id: input.applicationId,
      client_id: `client_${randomToken(12)}`,
      secret_hash: sha256Hex(secret),
      secret_prefix: secret.slice(0, 12),
      permissions: input.permissions,
      rate_limit_per_minute: input.rateLimitPerMinute,
      expires_at: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString() : null,
      created_by: input.actorUserId ?? null,
    })
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to create API credential.");
  return { client: data as ApiClient, secret };
}

export async function updateApiClient(clientId: string, values: Partial<ApiClient>) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("api_clients")
    .update(values)
    .eq("id", clientId)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to update API credential.");
  return data as ApiClient;
}

export async function listApiClients() {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("api_clients")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw AppError.internal("Unable to list API credentials.");
  return (data as ApiClient[]) ?? [];
}

export async function listWebhooks() {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("webhook_events")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw AppError.internal("Unable to list webhook events.");
  return (data as WebhookEvent[]) ?? [];
}

export async function createWebhookEvent(input: {
  apiClientId: string | null;
  eventType: string;
  payload: Record<string, unknown>;
}) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("webhook_events")
    .insert({
      api_client_id: input.apiClientId,
      event_type: input.eventType,
      payload: input.payload,
      status: "pending",
    })
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to enqueue webhook event.");
  return data as WebhookEvent;
}

export async function listApiUsage(options: { page: number; pageSize: number; clientId?: string }) {
  const admin = getAdminSupabase();
  let query = admin
    .from("api_usage")
    .select("*")
    .order("created_at", { ascending: false })
    .range((options.page - 1) * options.pageSize, options.page * options.pageSize - 1);
  if (options.clientId) query = query.eq("api_client_id", options.clientId);
  const { data, error, count } = await query;
  if (error) throw AppError.internal("Unable to list API usage.");
  return { usage: (data as ApiUsage[]) ?? [], total: count ?? 0 };
}

export async function getDeviceForAdmin(deviceId: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin.from("devices").select("*").eq("device_id", deviceId).maybeSingle();
  if (error) throw AppError.internal("Unable to load device.");
  if (!data) throw AppError.notFound("Device not found.");
  return data as Device;
}

export async function listDevicesForAdmin(options: {
  page: number;
  pageSize: number;
  platform?: string;
  status?: string;
  applicationId?: string;
  search?: string;
}) {
  const admin = getAdminSupabase();
  let query = admin
    .from("devices")
    .select("id, device_id, hwid_hash, platform, app_id, key_id, status, last_verified_at, created_at, banned_at")
    .order("created_at", { ascending: false })
    .range((options.page - 1) * options.pageSize, options.page * options.pageSize - 1);
  if (options.platform) query = query.eq("platform", options.platform);
  if (options.status) query = query.eq("status", options.status);
  if (options.applicationId) query = query.eq("app_id", options.applicationId);
  if (options.search) query = query.or(`device_id::text.ilike.%${options.search}%,hwid_hash.ilike.%${options.search}%`);
  const { data, error, count } = await query;
  if (error) throw AppError.internal("Unable to list devices.");
  return { devices: (data as Device[]) ?? [], total: count ?? 0 };
}

export async function listDeviceHistory(deviceId: string) {
  const admin = getAdminSupabase();
  const device = await getDeviceForAdmin(deviceId);
  const [{ data: authLogs }, { data: keyHistory }] = await Promise.all([
    admin
      .from("authentication_logs")
      .select("*")
      .eq("device_id", device.id)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("key_history")
      .select("*")
      .eq("device_id", device.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  return {
    authenticationLogs: (authLogs as AuthenticationLog[]) ?? [],
    keyHistory: (keyHistory as KeyHistory[]) ?? [],
  };
}

export async function banDevice(deviceId: string, reason?: string, actorUserId?: string | null) {
  const admin = getAdminSupabase();
  const device = await getDeviceForAdmin(deviceId);
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("devices")
    .update({ status: "banned", banned_at: now, banned_reason: reason ?? null, updated_at: now })
    .eq("id", device.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to ban device.");
  if (device.key_id) {
    await admin.from("key_history").insert({
      key_id: device.key_id,
      device_id: device.id,
      event: "device_banned",
      success: true,
      actor_user_id: actorUserId ?? null,
      metadata: { reason: reason ?? null },
    });
  }
  return data as Device;
}

export async function unbanDevice(deviceId: string, actorUserId?: string | null) {
  const admin = getAdminSupabase();
  const device = await getDeviceForAdmin(deviceId);
  const { data, error } = await admin
    .from("devices")
    .update({ status: "active", banned_at: null, banned_reason: null, updated_at: new Date().toISOString() })
    .eq("id", device.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to unban device.");
  await admin.from("key_history").insert({
    key_id: device.key_id ?? "",
    device_id: device.id,
    event: "device_unbanned",
    success: true,
    actor_user_id: actorUserId ?? null,
  });
  return data as Device;
}

export async function resetDeviceBinding(deviceId: string, revokeKey: boolean) {
  const admin = getAdminSupabase();
  const device = await getDeviceForAdmin(deviceId);
  const updates: Record<string, unknown> = {
    key_id: null,
    updated_at: new Date().toISOString(),
  };
  if (revokeKey && device.key_id) {
    await admin.from("keys").update({ status: "revoked", revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", device.key_id);
    await admin.from("key_history").insert({
      key_id: device.key_id,
      device_id: device.id,
      event: "binding_reset",
      success: true,
    });
  }
  const { data, error } = await admin.from("devices").update(updates).eq("id", device.id).select("*").single();
  if (error) throw AppError.internal("Unable to reset device binding.");
  return data as Device;
}

export type WebhookDefinition = {
  id: string;
  application_id: string;
  url: string;
  secret: string | null;
  events: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
};

export async function listWebhookDefinitions() {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("webhooks")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw AppError.internal("Unable to list webhooks.");
  return (data as WebhookDefinition[]) ?? [];
}

export async function createWebhookDefinition(input: {
  applicationId: string;
  url: string;
  events: string[];
  secret?: string | null;
  active: boolean;
}) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("webhooks")
    .insert({
      application_id: input.applicationId,
      url: input.url,
      events: input.events,
      secret: input.secret ?? null,
      active: input.active,
    })
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to create webhook.");
  return data as WebhookDefinition;
}

export async function updateWebhookDefinition(webhookId: string, values: Partial<WebhookDefinition>) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("webhooks")
    .update(values)
    .eq("id", webhookId)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to update webhook.");
  return data as WebhookDefinition;
}

export async function deleteWebhookDefinition(webhookId: string) {
  const admin = getAdminSupabase();
  const { error } = await admin.from("webhooks").delete().eq("id", webhookId);
  if (error) throw AppError.internal("Unable to delete webhook.");
}

export async function deliverTestWebhook(webhook: WebhookDefinition) {
  const payload = {
    event: "webhook.test",
    delivered_at: new Date().toISOString(),
    application_id: webhook.application_id,
    message: "This is a test delivery from ZUME.",
  };
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "user-agent": "ZUME-Webhooks/1.0",
    "x-zume-event": "webhook.test",
  };
  if (webhook.secret) {
    headers["x-zume-signature"] = `sha256=${sha256Hex(`${webhook.secret}.${JSON.stringify(payload)}`)}`;
  }
  const response = await fetch(webhook.url, { method: "POST", headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000) });
  return { ok: response.ok, status: response.status };
}

export type AdminAnalytics = {
  days: number;
  series: Array<{
    date: string;
    keyGenerated: number;
    keyActivated: number;
    deviceRegistered: number;
    apiRequests: number;
    checkpointStarted: number;
    checkpointCompleted: number;
  }>;
  totals: {
    keyGenerated: number;
    keyActivated: number;
    deviceRegistered: number;
    apiRequests: number;
    checkpointStarted: number;
    checkpointCompleted: number;
  };
};

export async function getAdminAnalytics(applicationId?: string, days = 30): Promise<AdminAnalytics> {
  const admin = getAdminSupabase();
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString();
  const buckets = new Map<string, AdminAnalytics["series"][number]>();
  for (let index = 0; index < days; index += 1) {
    const date = new Date(Date.now() - (days - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    buckets.set(date, {
      date,
      keyGenerated: 0,
      keyActivated: 0,
      deviceRegistered: 0,
      apiRequests: 0,
      checkpointStarted: 0,
      checkpointCompleted: 0,
    });
  }
  const increment = (date: string, field: keyof Omit<AdminAnalytics["series"][number], "date">, amount = 1) => {
    const bucket = buckets.get(date) ?? buckets.values().next().value;
    if (bucket) bucket[field] += amount;
  };

  const [keys, devices, sessions, apiUsage, histories] = await Promise.all([
    admin.from("keys").select("id, created_at, app_id").gte("created_at", since).limit(5000),
    admin.from("devices").select("created_at, app_id").gte("created_at", since).limit(5000),
    admin
      .from("checkpoint_sessions")
      .select("created_at, status, app_id")
      .gte("created_at", since)
      .limit(5000),
    admin.from("api_usage").select("created_at, api_client_id").gte("created_at", since).limit(5000),
    admin.from("key_history").select("created_at, key_id").eq("event", "activated").gte("created_at", since).limit(5000),
  ]);

  const keyRows = ((keys.data as Array<{ created_at: string; app_id: string }>) ?? []).filter((row) => !applicationId || row.app_id === applicationId);
  const deviceRows = ((devices.data as Array<{ created_at: string; app_id: string }>) ?? []).filter((row) => !applicationId || row.app_id === applicationId);
  const sessionRows = ((sessions.data as Array<{ created_at: string; status: string; app_id: string }>) ?? []).filter((row) => !applicationId || row.app_id === applicationId);
  const usageRows = ((apiUsage.data as Array<{ created_at: string; api_client_id: string }>) ?? []);
  let usageClientIds: string[] = [];
  if (applicationId) {
    const { data: clients } = await admin.from("api_clients").select("id").eq("application_id", applicationId);
    usageClientIds = (clients ?? []).map((client) => client.id);
  }
  const filteredUsage = usageRows.filter((row) => !applicationId || usageClientIds.includes(row.api_client_id));
  const historyRows = ((histories.data as Array<{ created_at: string; key_id: string }>) ?? []);

  for (const row of keyRows) increment(row.created_at.slice(0, 10), "keyGenerated");
  for (const row of deviceRows) increment(row.created_at.slice(0, 10), "deviceRegistered");
  for (const row of sessionRows) {
    increment(row.created_at.slice(0, 10), "checkpointStarted");
    if (row.status === "completed") increment(row.created_at.slice(0, 10), "checkpointCompleted");
  }
  for (const row of filteredUsage) increment(row.created_at.slice(0, 10), "apiRequests");
  const keyIds = applicationId ? new Set((keys.data ?? []).map((row) => (row as { id?: string }).id).filter(Boolean) as string[]) : null;
  for (const row of historyRows) {
    if (keyIds && !keyIds.has(row.key_id)) continue;
    increment(row.created_at.slice(0, 10), "keyActivated");
  }

  const series = Array.from(buckets.values());
  return {
    days,
    series,
    totals: {
      keyGenerated: series.reduce((sum, row) => sum + row.keyGenerated, 0),
      keyActivated: series.reduce((sum, row) => sum + row.keyActivated, 0),
      deviceRegistered: series.reduce((sum, row) => sum + row.deviceRegistered, 0),
      apiRequests: series.reduce((sum, row) => sum + row.apiRequests, 0),
      checkpointStarted: series.reduce((sum, row) => sum + row.checkpointStarted, 0),
      checkpointCompleted: series.reduce((sum, row) => sum + row.checkpointCompleted, 0),
    },
  };
}
