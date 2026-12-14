import "server-only";
import type { NextRequest } from "next/server";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { randomToken } from "../crypto";
import { hashDeviceToken, hashHwid } from "../hwid";
import { getRequestContext } from "../request";
import { platformLabel } from "../hwid";
import type { Application, Device } from "../../types/database";

export type DeviceRegistrationResult = {
  device: Device;
  application: Application;
  token: string;
  isNew: boolean;
};

export function readDeviceToken(request: NextRequest): string | null {
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) return bearer;
  return request.cookies.get("zume_device")?.value ?? null;
}

export async function resolveApplication(appId?: string): Promise<Application> {
  const admin = getAdminSupabase();
  // `maybeSingle()` cannot be combined with `.limit()` in supabase-js, so the
  // "first application" fallback is resolved with a plain limit query.
  const base = admin.from("applications").select("*");
  const result = appId ? await base.eq("id", appId).maybeSingle() : await base.limit(1);
  const { error } = result;
  const data = appId ? result.data : (result.data ?? [])[0] ?? null;
  if (error) throw AppError.internal("Unable to load application configuration.");
  if (!data) throw AppError.notFound("Application not found.");
  const application = data as Application;
  if (application.status !== "active") throw AppError.forbidden("This application is inactive.");
  return application;
}

export async function registerDevice(input: {
  request: NextRequest;
  deviceId: string;
  hwid: string;
  platform: string;
  appId?: string;
  clientVersion?: string;
  userAgent?: string;
}): Promise<DeviceRegistrationResult> {
  const context = getRequestContext(input.request);
  const application = await resolveApplication(input.appId);
  const admin = getAdminSupabase();
  const hwidHash = hashHwid(input.hwid);
  const suppliedToken = readDeviceToken(input.request);

  const { data: existing, error: findError } = await admin
    .from("devices")
    .select("*")
    .eq("device_id", input.deviceId)
    .maybeSingle();

  if (findError) throw AppError.internal("Unable to load device registration state.");
  if (existing) {
    const device = existing as Device;
    if (device.status === "banned") throw AppError.forbidden("This device has been banned.");
    if (device.status === "revoked") throw AppError.forbidden("This device credential has been revoked.");
    if (!suppliedToken || device.device_token_hash !== hashDeviceToken(suppliedToken)) {
      throw AppError.conflict("This device is already registered. Use the existing device credential or ask an administrator to reset the binding.", {
        reason: "DEVICE_ALREADY_REGISTERED",
      });
    }
    if (device.app_id !== application.id) {
      throw AppError.conflict("This device is already bound to a different application.", {
        reason: "APPLICATION_MISMATCH",
      });
    }
    if (device.hwid_hash !== hwidHash) {
      throw AppError.conflict("The HWID changed for this device. An administrator must reset the device binding.", {
        reason: "HWID_CHANGED",
      });
    }
    const { error: updateError } = await admin
      .from("devices")
      .update({
        platform: input.platform as Device["platform"],
        app_id: application.id,
        last_ip: context.ip,
        user_agent: input.userAgent?.slice(0, 512) ?? context.userAgent,
        client_version: input.clientVersion?.slice(0, 32) ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", device.id);
    if (updateError) throw AppError.internal("Unable to update device registration.");
    return { device, application, token: suppliedToken, isNew: false };
  }

  if (application.device_limit > 0) {
    const { count, error: countError } = await admin
      .from("devices")
      .select("*", { count: "exact", head: true })
      .eq("app_id", application.id);
    if (countError) throw AppError.internal("Unable to enforce device limit.");
    if ((count ?? 0) >= application.device_limit) {
      throw AppError.conflict("This application has reached its registered device limit.", {
        reason: "DEVICE_LIMIT_REACHED",
      });
    }
  }
  const token = randomToken(32);
  const tokenHash = hashDeviceToken(token);
  const { data: created, error: insertError } = await admin
    .from("devices")
    .insert({
      device_id: input.deviceId,
      hwid_hash: hwidHash,
      platform: input.platform as Device["platform"],
      app_id: application.id,
      status: "active",
      device_token_hash: tokenHash,
      last_ip: context.ip,
      user_agent: input.userAgent?.slice(0, 512) ?? context.userAgent,
      client_version: input.clientVersion?.slice(0, 32) ?? null,
    })
    .select("*")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      throw AppError.conflict("This device ID is already registered.");
    }
    throw AppError.internal("Unable to create device registration.");
  }
  const device = created as Device;
  return { device, application, token, isNew: true };
}

export async function getDeviceSummary(device: Device) {
  const admin = getAdminSupabase();
  const { data: key, error } = await admin
    .from("keys")
    .select("id, status, expires_at, activated_at")
    .eq("device_id", device.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw AppError.internal("Unable to load key state.");
  return {
    deviceId: device.device_id,
    platform: platformLabel(device.platform),
    hwidStatus: device.status === "active" ? "Verified" : "Restricted",
    status: device.status,
    registeredAt: device.created_at,
    lastVerifiedAt: device.last_verified_at,
    key: key ?? null,
  };
}
