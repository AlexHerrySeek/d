import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { completeCheckpointSession } from "@/lib/services/checkpoints";
import { checkpointCompleteSchema } from "@/lib/validation";
import { effectiveKeyStatus, keyRemainingMs } from "@/lib/key-policy";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 10, 60);
  const body = checkpointCompleteSchema.parse(await readJsonBody(request));
  const identity = await authenticateDevice(request, body.deviceId);
  const token = request.cookies.get("zume_checkpoint")?.value;
  if (!token) throw AppError.unauthorized("The checkpoint session cookie is missing.");
  const result = await completeCheckpointSession({
    sessionId: body.sessionId,
    token,
    device: identity.device,
    requestContext: identity.requestContext,
  });
  const status = effectiveKeyStatus(result.key);
  return json({
    sessionId: result.session.id,
    status,
    keyId: result.key.id,
    keyStatus: status,
    expiresAt: result.key.expires_at,
    remainingMs: keyRemainingMs(result.key),
    completedCheckpoints: result.checkpoints.map((checkpoint) => checkpoint.id),
    redirectUrl: `/key?deviceId=${encodeURIComponent(identity.device.device_id)}`,
  }, { headers: { "set-cookie": "zume_checkpoint=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" } });
});

export { handler as POST };
