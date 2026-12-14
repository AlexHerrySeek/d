import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { resetDeviceBinding } from "@/lib/services/admin";
import { adminDeviceResetSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminDeviceResetSchema.parse(await readJsonBody(request));
  const device = await resetDeviceBinding(body.deviceId, body.revokeKey);
  await writeAdminLog("admin.devices.reset", { deviceId: device.device_id, revokeKey: body.revokeKey }, { requestContext, actorUserId: identity.user.id });
  return json({ deviceId: device.device_id, status: device.status, bindingReset: true });
});

export { handler as POST };
