import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { hashDeviceToken, hashHwid } from "../hwid";
import { getRequestContext } from "../request";
import type { Device } from "../../types/database";

export type DeviceIdentity = {
  device: Device;
  token: string | null;
  requestContext: ReturnType<typeof getRequestContext>;
};

export function getDeviceTokenFromRequest(request: NextRequest): string | null {
  const authorization = request.headers.get("authorization");
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) return bearer;
  return request.cookies.get("zume_device")?.value ?? null;
}

export async function authenticateDevice(
  request: NextRequest,
  deviceId: string,
  options: { allowBanned?: boolean } = {},
): Promise<DeviceIdentity> {
  const token = getDeviceTokenFromRequest(request);
  if (!token) throw AppError.unauthorized("Device authentication is required.");
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("devices")
    .select("*")
    .eq("device_id", deviceId)
    .maybeSingle();
  if (error || !data) throw AppError.notFound("Device not found.");
  const device = data as Device;
  const tokenHash = hashDeviceToken(token);
  if (!device.device_token_hash || !constantHashEqual(device.device_token_hash, tokenHash)) {
    throw AppError.unauthorized("Invalid device credential.");
  }
  if (device.status === "banned" && !options.allowBanned) {
    throw AppError.forbidden("This device has been banned.");
  }
  if (device.status === "revoked") {
    throw AppError.forbidden("This device credential has been revoked.");
  }
  return { device, token, requestContext: getRequestContext(request) };
}


export async function authenticateDeviceWithTokenValue(
  token: string,
  deviceId?: string,
  requestContext?: DeviceIdentity["requestContext"],
): Promise<DeviceIdentity> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("devices")
    .select("*")
    .eq("device_token_hash", hashDeviceToken(token))
    .maybeSingle();
  if (error || !data) throw AppError.unauthorized("Invalid device credential.");
  const device = data as Device;
  if (deviceId && device.device_id !== deviceId) {
    throw AppError.forbidden("The device credential does not belong to this device.");
  }
  if (device.status === "banned") throw AppError.forbidden("This device has been banned.");
  return { device, token, requestContext: requestContext ?? { requestId: "req_device_token", ip: null, userAgent: null } };
}

export async function authenticateDeviceByToken(
  request: NextRequest,
  deviceId?: string,
): Promise<DeviceIdentity> {
  const token = getDeviceTokenFromRequest(request);
  if (!token) throw AppError.unauthorized("Device authentication is required.");
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("devices")
    .select("*")
    .eq("device_token_hash", hashDeviceToken(token))
    .maybeSingle();
  if (error || !data) throw AppError.unauthorized("Invalid device credential.");
  const device = data as Device;
  if (deviceId && device.device_id !== deviceId) {
    throw AppError.forbidden("The device credential does not belong to this device.");
  }
  if (device.status === "banned") throw AppError.forbidden("This device has been banned.");
  return { device, token, requestContext: getRequestContext(request) };
}

export async function authenticateDeviceWithHwid(
  request: NextRequest,
  deviceId: string,
  rawHwid: string,
): Promise<DeviceIdentity> {
  const identity = await authenticateDevice(request, deviceId);
  if (!constantHashEqual(identity.device.hwid_hash, hashHwid(rawHwid))) {
    throw AppError.forbidden("The HWID does not match this device binding.");
  }
  return identity;
}

function constantHashEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
