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
  const steps = session.status === "completed" ? [] : (await getSessionCheckpoints(session)).map((checkpoint) => ({
    id: checkpoint.id,
    name: checkpoint.name,
    position: checkpoint.position,
    required: checkpoint.required,
    type: checkpoint.checkpoint_type,
    config: checkpoint.config,
  }));
  return json({
    sessionId: session.id,
    status: session.status,
    expiresAt: session.expires_at,
    steps,
  });
});

export { handler as POST };
