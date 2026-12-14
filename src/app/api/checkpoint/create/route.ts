import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { createCheckpointSession } from "@/lib/services/checkpoints";
import { getAppId } from "@/lib/config";
import { resolveApplication } from "@/lib/services/devices";
import { checkpointCreateSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const body = checkpointCreateSchema.parse(await readJsonBody(request));
  const appId = body.appId || getAppId();
  if (!appId) throw AppError.config("Set NEXT_PUBLIC_APP_ID or pass appId to create a GetKey session.");
  const identity = await authenticateDevice(request, body.deviceId);
  const application = await resolveApplication(appId);
  const result = await createCheckpointSession({ device: identity.device, application, requestContext: identity.requestContext });
  if (result.alreadyHasKey && result.key) {
    return json({
      alreadyHasKey: true,
      key: {
        id: result.key.id,
        status: result.key.status,
        expiresAt: result.key.expires_at,
      },
    });
  }
  if (!result.token || !result.sessionId) throw AppError.conflict("Checkpoint session could not be created.");
  const cookie = `zume_checkpoint=${encodeURIComponent(result.token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900`;
  return json({
    sessionId: result.sessionId,
    steps: result.checkpoints,
    expiresAt: result.expiresAt,
    redirectUrl: `/checkpoint/${result.sessionId}`,
  }, { headers: { "set-cookie": cookie } });
});

export { handler as POST };
