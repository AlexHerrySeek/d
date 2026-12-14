import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithTokenValue } from "@/lib/auth/device";
import { getKeyByHash, appendKeyHistory } from "@/lib/services/keys";
import { effectiveKeyStatus, keyRemainingMs } from "@/lib/key-policy";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { hashSecret } from "@/lib/crypto";
import { writeAuthenticationLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";
import { keyVerifySchema } from "@/lib/validation";
import { getRequestContext } from "@/lib/request";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const body = keyVerifySchema.parse(await readJsonBody(request));
  const context = getRequestContext(request);
  let identity;
  try {
    identity = body.deviceToken
      ? await authenticateDeviceWithTokenValue(body.deviceToken, body.deviceId, context)
      : await authenticateDevice(request, body.deviceId);
  } catch (error) {
    await writeAuthenticationLog("verify_key", false, {
      app_id: null,
      device_id: body.deviceId,
      failure_reason: error instanceof Error ? error.message : "device_auth_failed",
    }, { requestContext: context });
    throw error;
  }

  const key = await getKeyByHash(hashSecret(body.key));
  if (!key) {
    await writeAuthenticationLog("verify_key", false, {
      app_id: null,
      device_id: identity.device.id,
      failure_reason: "invalid_key",
    }, { requestContext: context });
    throw AppError.unauthorized("The key is invalid.");
  }
  const status = effectiveKeyStatus(key);
  const valid = status === "active" && key.device_id === identity.device.id;
  if (!valid) {
    await writeAuthenticationLog("verify_key", false, {
      app_id: key.app_id,
      device_id: identity.device.id,
      key_id: key.id,
      failure_reason: status !== "active" ? `key_${status}` : "device_binding_mismatch",
    }, { requestContext: context });
    throw AppError.forbidden(
      status === "active"
        ? "This key is bound to a different device."
        : status === "expired"
          ? "This key has expired."
          : "This key has been revoked.",
    );
  }
  await appendKeyHistory(getAdminSupabase(), key.id, identity.device.id, "verified", true, {
    request_id: context.requestId,
  });
  await writeAuthenticationLog("verify_key", true, {
    app_id: key.app_id,
    device_id: identity.device.id,
    key_id: key.id,
  }, { requestContext: context });
  return json({
    valid: true,
    status,
    keyId: key.id,
    expiresAt: key.expires_at,
    remainingMs: keyRemainingMs(key),
    deviceId: identity.device.device_id,
  });
});

export { handler as POST };
