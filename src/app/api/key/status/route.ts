import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { decryptKey, getKeyForDevice } from "@/lib/services/keys";
import { effectiveKeyStatus, keyRemainingMs } from "@/lib/key-policy";
import { getAppId } from "@/lib/config";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 60, 60);
  const deviceId = request.nextUrl.searchParams.get("deviceId");
  if (!deviceId) throw AppError.validation("A deviceId query parameter is required.");
  const identity = await authenticateDevice(request, deviceId);
  const key = await getKeyForDevice(identity.device);
  if (!key) throw AppError.notFound("No key is bound to this device.");
  const status = effectiveKeyStatus(key);
  const appId = request.nextUrl.searchParams.get("appId") ?? getAppId();
  if (appId && appId !== key.app_id) throw AppError.forbidden("The key belongs to a different application.");

  const body: Record<string, unknown> = {
    keyId: key.id,
    status,
    rawStatus: key.status,
    activatedAt: key.activated_at,
    expiresAt: key.expires_at,
    remainingMs: keyRemainingMs(key),
    expirationHours: key.expiration_hours,
    deviceId: identity.device.device_id,
    platform: identity.device.platform,
    appId: key.app_id,
    keyHint: `${key.key_format?.prefix ?? ""}${key.key_length}${key.key_format?.suffix ?? ""}`,
    history: [],
  };
  if (status === "active") {
    body.key = await decryptKey(key);
    body.keyFormatted = body.key;
  }
  return json(body);
});

export { handler as GET };
