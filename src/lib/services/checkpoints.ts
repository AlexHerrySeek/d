import "server-only";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { hashSecret, randomToken } from "../crypto";
import { effectiveKeyStatus } from "../key-policy";
import { getKeyForDevice } from "./keys";
import { activateKey, createKey, decryptKey } from "./keys";
import type { Application, Checkpoint, CheckpointCompletion, CheckpointSession, Device, Key } from "../../types/database";
import type { RequestContext } from "../request";

export type CheckpointStepView = {
  id: string;
  name: string;
  description: string | null;
  position: number;
  required: boolean;
  type: Checkpoint["checkpoint_type"];
  config: Record<string, unknown> | null;
};

export async function getAppCheckpoints(application: Application): Promise<Checkpoint[]> {
  const admin = getAdminSupabase();
  const ids = application.checkpoint_ids ?? [];
  if (ids.length > 0) {
    const { data, error } = await admin
      .from("checkpoints")
      .select("*")
      .in("id", ids)
      .eq("status", "active")
      .order("position", { ascending: true });
    if (error) throw AppError.internal("Unable to load checkpoints.");
    return (data as Checkpoint[]) ?? [];
  }
  const { data, error } = await admin
    .from("checkpoints")
    .select("*")
    .eq("app_id", application.id)
    .eq("status", "active")
    .order("position", { ascending: true });
  if (error) throw AppError.internal("Unable to load checkpoints.");
  return (data as Checkpoint[]) ?? [];
}

export function toCheckpointStepView(checkpoint: Checkpoint): CheckpointStepView {
  return {
    id: checkpoint.id,
    name: checkpoint.name,
    description: checkpoint.description,
    position: checkpoint.position,
    required: checkpoint.required,
    type: checkpoint.checkpoint_type,
    config: checkpoint.config,
  };
}

export async function getDeviceActiveKey(device: Device) {
  const key = await getKeyForDevice(device);
  if (!key) return null;
  return effectiveKeyStatus(key) === "active" ? key : null;
}

export async function createCheckpointSession(input: {
  device: Device;
  application: Application;
  requestContext: RequestContext;
}) {
  const admin = getAdminSupabase();
  const checkpoints = await getAppCheckpoints(input.application);
  if (input.application.checkpoint_required && checkpoints.length === 0) {
    throw AppError.conflict(
      "This application has no active checkpoints. Add a checkpoint in Admin → Checkpoints before issuing keys.",
      { reason: "CHECKPOINTS_REQUIRED" },
    );
  }
  const activeKey = await getDeviceActiveKey(input.device);
  if (activeKey) {
    return { alreadyHasKey: true, key: activeKey, checkpoints: [] };
  }

  const token = randomToken(32);
  const sessionId = randomToken(16);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 15 * 60_000);
  const { data, error } = await admin
    .from("checkpoint_sessions")
    .insert({
      id: sessionId,
      session_token_hash: hashSecret(token),
      app_id: input.application.id,
      device_id: input.device.id,
      status: "pending",
      created_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      last_activity_at: now.toISOString(),
      attempts: 0,
      ip_address: input.requestContext.ip,
      user_agent: input.requestContext.userAgent,
      metadata: {
        checkpoint_ids: checkpoints.map((checkpoint) => checkpoint.id),
        required_checkpoints: checkpoints.filter((checkpoint) => checkpoint.required).length,
      },
    })
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to create checkpoint session.");
  return {
    alreadyHasKey: false,
    sessionId,
    token,
    session: data as CheckpointSession,
    checkpoints: checkpoints.map(toCheckpointStepView),
    expiresAt,
  };
}

export async function getCheckpointSessionByToken(token: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("checkpoint_sessions")
    .select("*")
    .eq("session_token_hash", hashSecret(token))
    .maybeSingle();
  if (error) throw AppError.internal("Unable to load checkpoint session.");
  return (data as CheckpointSession | null) ?? null;
}

export async function getCheckpointSessionByTokenWithDevice(token: string, deviceId: string) {
  const session = await getCheckpointSessionByToken(token);
  if (!session) return null;
  if (session.device_id !== deviceId) return null;
  return session;
}

export async function getSessionCheckpoints(session: CheckpointSession) {
  const checkpointIds = (session.metadata?.checkpoint_ids as string[] | undefined) ?? [];
  if (checkpointIds.length === 0) return [];
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("checkpoints")
    .select("*")
    .in("id", checkpointIds)
    .eq("status", "active")
    .order("position", { ascending: true });
  if (error) throw AppError.internal("Unable to load checkpoints.");
  return (data as Checkpoint[]) ?? [];
}

export async function completeCheckpointSession(input: {
  sessionId: string;
  token: string;
  device: Device;
  requestContext: RequestContext;
}): Promise<{ session: CheckpointSession; key: Key; plaintext: string; checkpoints: Checkpoint[] }> {
  const admin = getAdminSupabase();
  const session = await getCheckpointSessionByToken(input.token);
  if (!session || session.id !== input.sessionId) throw AppError.notFound("Checkpoint session not found.");
  if (session.device_id !== input.device.id) throw AppError.forbidden("Checkpoint session is bound to a different device.");
  if (session.status === "completed") throw AppError.conflict("This checkpoint session has already been completed.");
  if (session.status === "expired" || new Date(session.expires_at).getTime() <= Date.now()) {
    await admin.from("checkpoint_sessions").update({ status: "expired", completed_at: new Date().toISOString() }).eq("id", session.id);
    throw AppError.conflict("This checkpoint session has expired. Start GetKey again.");
  }

  const application = await getApplicationForSession(session.app_id);
  const checkpoints = await getSessionCheckpoints(session);
  const required = checkpoints.filter((checkpoint) => checkpoint.required);
  if (required.length === 0) {
    throw AppError.conflict("This application has no active checkpoints.");
  }

  const existingKey = await getKeyForDevice(input.device);
  let key: Key;
  let plaintext: string;
  if (existingKey && effectiveKeyStatus(existingKey) === "active") {
    key = existingKey;
    plaintext = await decryptKey(existingKey);
  } else if (existingKey && existingKey.status === "pending") {
    const expiresAt = new Date(Date.now() + application.key_expiration_hours * 3_600_000);
    key = await activateKey(existingKey, expiresAt, input.device, input.requestContext);
    plaintext = await decryptKey(key);
  } else {
    const created = await createKey({
      appId: application.id,
      deviceId: input.device.id,
      createdBy: null,
      expirationHours: application.key_expiration_hours,
      activatedAt: new Date(),
      requestContext: input.requestContext,
    });
    key = created.key;
    plaintext = created.plaintext;
  }

  const now = new Date().toISOString();
  const completionToken = randomToken(24);
  const completionRows = required.map((checkpoint) => ({
    id: randomToken(16),
    session_id: session.id,
    checkpoint_id: checkpoint.id,
    completion_token_hash: hashSecret(completionToken),
    completed_at: now,
    verified_at: now,
    request_id: input.requestContext.requestId,
    metadata: { verified_by: "server" },
  }));
  const { error: completionError } = await admin.from("checkpoint_completions").insert(completionRows);
  if (completionError) throw AppError.internal("Unable to record checkpoint completion.");
  const { error: sessionError } = await admin
    .from("checkpoint_sessions")
    .update({
      status: "completed",
      completed_at: now,
      last_activity_at: now,
      attempts: session.attempts + 1,
    })
    .eq("id", session.id);
  if (sessionError) throw AppError.internal("Unable to complete checkpoint session.");

  return { session: { ...session, status: "completed", completed_at: now } as CheckpointSession, key, plaintext, checkpoints: required };
}

export async function getApplicationForSession(applicationId: string): Promise<Application> {
  const admin = getAdminSupabase();
  const { data, error } = await admin.from("applications").select("*").eq("id", applicationId).maybeSingle();
  if (error) throw AppError.internal("Unable to load application.");
  if (!data) throw AppError.notFound("Application not found.");
  return data as Application;
}

export async function listSessionCompletions(sessionId: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("checkpoint_completions")
    .select("*")
    .eq("session_id", sessionId)
    .order("completed_at", { ascending: true });
  if (error) throw AppError.internal("Unable to load completions.");
  return (data as CheckpointCompletion[]) ?? [];
}
