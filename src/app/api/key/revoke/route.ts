import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithTokenValue } from "@/lib/auth/device";
import { getKeyByHash, getKeyForDevice, revokeKey, appendKeyHistory } from "@/lib/services/keys";
import { effectiveKeyStatus } from "@/lib/key-policy";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getRequestContext } from "@/lib/request";
import { hashSecret } from "@/lib/crypto";
import { writeAuthenticationLog } from "@/lib/security/audit";
import { keyRevokeSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const body = keyRevokeSchema.parse(await readJsonBody(request));
  const context = getRequestContext(request);
  const identity = body.deviceToken
    ? await authenticateDeviceWithTokenValue(body.deviceToken, body.deviceId, context)
    : await authenticateDevice(request, body.deviceId);
  const key = body.key ? await getKeyByHash(hashSecret(body.key)) : await getKeyForDevice(identity.device);
  if (!key) throw AppError.notFound("No key is bound to this device.");
  if (key.device_id !== identity.device.id) throw AppError.forbidden("This key is bound to a different device.");
  if (effectiveKeyStatus(key) === "revoked") return json({ keyId: key.id, status: "revoked" });
  const revoked = await revokeKey(key, "Revoked by device", null);
  await appendKeyHistory(getAdminSupabase(), key.id, identity.device.id, "revoked", true, {
    request_id: context.requestId,
  });
  await writeAuthenticationLog("revoke_key", true, {
    app_id: key.app_id,
    device_id: identity.device.id,
    key_id: key.id,
  }, { requestContext: context });
  return json({ keyId: key.id, status: effectiveKeyStatus(revoked) });
});

export { handler as POST };
