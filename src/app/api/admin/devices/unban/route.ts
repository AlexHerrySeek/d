import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { unbanDevice } from "@/lib/services/admin";
import { adminDeviceUnbanSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminDeviceUnbanSchema.parse(await readJsonBody(request));
  const device = await unbanDevice(body.deviceId, identity.user.id);
  await writeAdminLog("admin.devices.unban", { deviceId: device.device_id }, { requestContext, actorUserId: identity.user.id });
  return json({ deviceId: device.device_id, status: device.status });
});

export { handler as POST };
