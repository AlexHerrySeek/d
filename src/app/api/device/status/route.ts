import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { getDeviceSummary } from "@/lib/services/devices";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 60, 60);
  const deviceId = request.nextUrl.searchParams.get("deviceId");
  if (!deviceId) throw AppError.validation("A deviceId query parameter is required.");
  const identity = await authenticateDevice(request, deviceId);
  return json(await getDeviceSummary(identity.device));
});

export { handler as GET };
