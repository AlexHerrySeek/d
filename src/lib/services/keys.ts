import "server-only";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { decryptSecret, encryptSecret, generateKey, hashSecret, normalizeGeneratedKeyFormat } from "../crypto";
import { getKeyEncryptionKey } from "../config";
import { effectiveKeyStatus } from "../key-policy";
import type { Device, Key, KeyHistory, Application } from "../../types/database";
import type { RequestContext } from "../request";

export type CreateKeyInput = {
  appId: string;
  deviceId?: string | null;
  createdBy?: string | null;
  format?: {
    length?: number;
    groupSize?: number;
    separator?: string;
    prefix?: string;
    suffix?: string;
    uppercase?: boolean;
  };
  expirationHours: number;
  manualKey?: string | null;
  activatedAt?: Date | null;
  expiresAt?: Date | null;
  requestContext?: RequestContext | null;
};

export type CreatedKey = {
  key: Key;
  plaintext: string;
};

export async function createKey(input: CreateKeyInput): Promise<CreatedKey> {
  const admin = getAdminSupabase();
  const format = normalizeGeneratedKeyFormat(input.format);
  const plaintext = input.manualKey?.trim() || generateKey(format);
  const keyHash = hashSecret(plaintext);
  const ciphertext = encryptSecret(plaintext, getKeyEncryptionKey());
  const now = new Date().toISOString();
  const activatedAt = input.activatedAt ? input.activatedAt.toISOString() : null;
  const expiresAt =
    input.expiresAt?.toISOString() ??
    (input.activatedAt ? new Date(input.activatedAt.getTime() + input.expirationHours * 3_600_000).toISOString() : null);
  const status = activatedAt ? "active" : "pending";

  const { data, error } = await admin
    .from("keys")
    .insert({
      app_id: input.appId,
      device_id: input.deviceId ?? null,
      key_hash: keyHash,
      key_ciphertext: ciphertext,
      key_length: format.length,
      key_format: format,
      status,
      expiration_hours: input.expirationHours,
      activated_at: activatedAt,
      expires_at: expiresAt,
      created_by: input.createdBy ?? null,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") throw AppError.conflict("A key with the same value already exists.");
    throw AppError.internal("Unable to create key.");
  }
  return { key: data as Key, plaintext };
}

export async function getKeyByHash(keyHash: string): Promise<Key | null> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("keys")
    .select("*")
    .eq("key_hash", keyHash)
    .maybeSingle();
  if (error) throw AppError.internal("Unable to load key.");
  return (data as Key | null) ?? null;
}

export async function getKeyForDevice(device: Device, options: { includeDeleted?: boolean } = {}) {
  const admin = getAdminSupabase();
  let query = admin
    .from("keys")
    .select("*")
    .eq("device_id", device.id)
    .order("created_at", { ascending: false })
    .limit(1);
  if (!options.includeDeleted) query = query.is("deleted_at", null);
  // `.limit(1)` plus `maybeSingle()` is rejected by supabase-js; read the single
  // row out of the bounded result instead.
  const { data, error } = await query;
  if (error) throw AppError.internal("Unable to load key.");
  return ((data as Key[] | null) ?? [])[0] ?? null;
}

export async function decryptKey(key: Key): Promise<string> {
  return decryptSecret(key.key_ciphertext, getKeyEncryptionKey());
}

export async function activateKey(
  key: Key,
  expiresAt: Date,
  device: Device | null,
  requestContext?: RequestContext | null,
): Promise<Key> {
  const admin = getAdminSupabase();
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("keys")
    .update({
      status: "active",
      activated_at: key.activated_at ?? now,
      expires_at: expiresAt.toISOString(),
      device_id: key.device_id ?? device?.id ?? null,
      updated_at: now,
    })
    .eq("id", key.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to activate key.");
  await appendKeyHistory(admin, key.id, device?.id ?? null, "activated", true, {
    expires_at: expiresAt.toISOString(),
    request_id: requestContext?.requestId,
    ip_address: requestContext?.ip,
  });
  return data as Key;
}

export async function extendKey(key: Key, hours: number, reason?: string) {
  const admin = getAdminSupabase();
  const currentExpiry = key.expires_at ? new Date(key.expires_at).getTime() : Date.now();
  const base = Math.max(currentExpiry, Date.now());
  const expiresAt = new Date(base + hours * 3_600_000).toISOString();
  const { data, error } = await admin
    .from("keys")
    .update({ expires_at: expiresAt, extended_at: expiresAt, updated_at: new Date().toISOString() })
    .eq("id", key.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to extend key.");
  await appendKeyHistory(admin, key.id, key.device_id, "extended", true, {
    added_hours: hours,
    expires_at: expiresAt,
    reason: reason ?? null,
  });
  return data as Key;
}

export async function revokeKey(key: Key, reason?: string, actorUserId?: string | null) {
  const admin = getAdminSupabase();
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("keys")
    .update({ status: "revoked", revoked_at: now, updated_at: now })
    .eq("id", key.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to revoke key.");
  await appendKeyHistory(admin, key.id, key.device_id, "revoked", true, {
    reason: reason ?? null,
    actor_user_id: actorUserId ?? null,
  });
  return data as Key;
}

export async function softDeleteKey(key: Key) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("keys")
    .update({ deleted_at: new Date().toISOString(), status: "revoked", revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", key.id)
    .select("*")
    .single();
  if (error) throw AppError.internal("Unable to delete key.");
  await appendKeyHistory(admin, key.id, key.device_id, "deleted", true, {});
  return data as Key;
}

export async function listKeysForAdmin(options: {
  page: number;
  pageSize: number;
  status?: string;
  applicationId?: string;
  deviceId?: string;
  search?: string;
  includeDeleted?: boolean;
}) {
  const admin = getAdminSupabase();
  let query = admin
    .from("keys")
    .select(
      "id, app_id, device_id, key_length, key_format, status, expiration_hours, activated_at, expires_at, revoked_at, deleted_at, created_at, updated_at",
    )
    .order("created_at", { ascending: false })
    .range((options.page - 1) * options.pageSize, options.page * options.pageSize - 1);
  if (options.status) query = query.eq("status", options.status);
  if (options.applicationId) query = query.eq("app_id", options.applicationId);
  if (options.deviceId) query = query.eq("device_id", options.deviceId);
  if (options.search) query = query.or(`key_format->>'prefix'.ilike.%${options.search}%,key_format->>'suffix'.ilike.%${options.search}%`);
  if (!options.includeDeleted) query = query.is("deleted_at", null);
  const { data, error, count } = await query;
  if (error) throw AppError.internal("Unable to list keys.");
  return { keys: (data as Key[]) ?? [], total: count ?? 0 };
}

export async function getKeyForAdmin(keyId: string, includeDeleted = false) {
  const admin = getAdminSupabase();
  let query = admin.from("keys").select("*").eq("id", keyId);
  if (!includeDeleted) query = query.is("deleted_at", null);
  const { data, error } = await query.maybeSingle();
  if (error) throw AppError.internal("Unable to load key.");
  return (data as Key | null) ?? null;
}

export async function listKeyHistory(keyId: string) {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("key_history")
    .select("*")
    .eq("key_id", keyId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw AppError.internal("Unable to load key history.");
  return (data as KeyHistory[]) ?? [];
}

export async function appendKeyHistory(
  admin: ReturnType<typeof getAdminSupabase>,
  keyId: string,
  deviceId: string | null,
  event: string,
  success: boolean,
  metadata: Record<string, unknown> = {},
) {
  try {
    await admin.from("key_history").insert({
      key_id: keyId,
      device_id: deviceId,
      event,
      success,
      metadata,
    });
  } catch (error) {
    console.error("[key history log failed]", error);
  }
}

export async function findActiveKeyForDevice(device: Device) {
  const key = await getKeyForDevice(device);
  return key && effectiveKeyStatus(key) === "active" ? key : null;
}

export async function exportKeysForAdmin(options: {
  applicationId?: string;
  status?: string;
  search?: string;
}) {
  const admin = getAdminSupabase();
  let query = admin
    .from("keys")
    .select(
      "id, app_id, device_id, key_length, key_format, status, expiration_hours, activated_at, expires_at, revoked_at, created_at",
    )
    .order("created_at", { ascending: false });
  if (options.applicationId) query = query.eq("app_id", options.applicationId);
  if (options.status) query = query.eq("status", options.status);
  if (options.search) query = query.or(`key_format->>'prefix'.ilike.%${options.search}%,key_format->>'suffix'.ilike.%${options.search}%`);
  const { data, error } = await query;
  if (error) throw AppError.internal("Unable to export keys.");
  return (data as Key[]) ?? [];
}

export async function getKeySummaryForDevice(device: Device) {
  const key = await getKeyForDevice(device);
  if (!key) return null;
  return {
    id: key.id,
    status: effectiveKeyStatus(key),
    rawStatus: key.status,
    activatedAt: key.activated_at,
    expiresAt: key.expires_at,
    expirationHours: key.expiration_hours,
  };
}
