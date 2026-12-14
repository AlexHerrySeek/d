import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithTokenValue } from "@/lib/auth/device";
import { getKeyByHash, activateKey, appendKeyHistory } from "@/lib/services/keys";
import { effectiveKeyStatus, keyRemainingMs } from "@/lib/key-policy";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getRequestContext } from "@/lib/request";
import { hashSecret } from "@/lib/crypto";
import { writeAuthenticationLog } from "@/lib/security/audit";
import { keyActivateSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { getApplicationForSession } from "@/lib/services/checkpoints";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const body = keyActivateSchema.parse(await readJsonBody(request));
  const context = getRequestContext(request);
  const identity = body.deviceToken
    ? await authenticateDeviceWithTokenValue(body.deviceToken, body.deviceId, context)
    : await authenticateDevice(request, body.deviceId);
  const key = await getKeyByHash(hashSecret(body.key));
  if (!key) throw AppError.unauthorized("The key is invalid.");
  if (key.device_id && key.device_id !== identity.device.id) {
    throw AppError.forbidden("This key is bound to a different device.");
  }
  const status = effectiveKeyStatus(key);
  if (status !== "pending") throw AppError.conflict(`The key is already ${status}.`);
  const admin = getAdminSupabase();
  const application = await getApplicationForSession(key.app_id);
  const expiresAt = new Date(Date.now() + application.key_expiration_hours * 3_600_000);
  const activated = await activateKey(key, expiresAt, identity.device, context);
  await appendKeyHistory(admin, activated.id, identity.device.id, "activated", true, { via: "key_activate" });
  await writeAuthenticationLog("activate_key", true, {
    app_id: key.app_id,
    device_id: identity.device.id,
    key_id: key.id,
  }, { requestContext: context });
  return json({
    keyId: activated.id,
    status: effectiveKeyStatus(activated),
    activatedAt: activated.activated_at,
    expiresAt: activated.expires_at,
    remainingMs: keyRemainingMs(activated),
  });
});

export { handler as POST };
