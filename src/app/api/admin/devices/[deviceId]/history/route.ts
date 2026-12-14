import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listDeviceHistory } from "@/lib/services/admin";
import { requireUuidParam } from "@/lib/api/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const deviceId = requireUuidParam(request.nextUrl.searchParams.get("deviceId") ?? undefined, "Device");
  return json(await listDeviceHistory(deviceId));
});

export { handler as GET };
