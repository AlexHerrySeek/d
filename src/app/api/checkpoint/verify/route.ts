import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { getCheckpointSessionByToken, getSessionCheckpoints } from "@/lib/services/checkpoints";
import { checkpointStatusSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const body = checkpointStatusSchema.parse(await readJsonBody(request));
  const identity = await authenticateDevice(request, body.deviceId);
  const token = request.cookies.get("zume_checkpoint")?.value;
  if (!token) throw AppError.unauthorized("The checkpoint session cookie is missing.");
  const session = await getCheckpointSessionByToken(token);
  if (!session || session.id !== body.sessionId) throw AppError.notFound("Checkpoint session not found.");
  if (session.device_id !== identity.device.id) throw AppError.forbidden("Checkpoint session is bound to a different device.");
  const steps = await getSessionCheckpoints(session);
  return json({
    valid: session.status === "completed",
    sessionId: session.id,
    status: session.status,
    expiresAt: session.expires_at,
    completedAt: session.completed_at,
    steps: steps.map((checkpoint) => ({ id: checkpoint.id, name: checkpoint.name, position: checkpoint.position })),
  });
});

export { handler as POST };
