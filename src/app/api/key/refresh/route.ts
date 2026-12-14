import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithTokenValue } from "@/lib/auth/device";
import { getKeyByHash, extendKey, appendKeyHistory } from "@/lib/services/keys";
import { effectiveKeyStatus, keyRemainingMs } from "@/lib/key-policy";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getRequestContext } from "@/lib/request";
import { hashSecret } from "@/lib/crypto";
import { writeAuthenticationLog } from "@/lib/security/audit";
import { keyRefreshSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { getApplicationForSession } from "@/lib/services/checkpoints";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const body = keyRefreshSchema.parse(await readJsonBody(request));
  const context = getRequestContext(request);
  const identity = body.deviceToken
    ? await authenticateDeviceWithTokenValue(body.deviceToken, body.deviceId, context)
    : await authenticateDevice(request, body.deviceId);
  const key = await getKeyByHash(hashSecret(body.key));
  if (!key) throw AppError.unauthorized("The key is invalid.");
  if (key.device_id !== identity.device.id) throw AppError.forbidden("This key is bound to a different device.");
  if (effectiveKeyStatus(key) !== "active") throw AppError.conflict("Only active keys can be refreshed.");
  const application = await getApplicationForSession(key.app_id);
  const refreshed = await extendKey(key, application.key_expiration_hours, "Device refresh");
  await appendKeyHistory(getAdminSupabase(), key.id, identity.device.id, "refreshed", true, {
    expires_at: refreshed.expires_at,
    request_id: context.requestId,
  });
  await writeAuthenticationLog("refresh_key", true, {
    app_id: key.app_id,
    device_id: identity.device.id,
    key_id: key.id,
  }, { requestContext: context });
  return json({
    keyId: key.id,
    status: effectiveKeyStatus(refreshed),
    expiresAt: refreshed.expires_at,
    remainingMs: keyRemainingMs(refreshed),
  });
});

export { handler as POST };
