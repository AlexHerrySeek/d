import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { banDevice } from "@/lib/services/admin";
import { adminDeviceBanSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminDeviceBanSchema.parse(await readJsonBody(request));
  const device = await banDevice(body.deviceId, body.reason, identity.user.id);
  await writeAdminLog("admin.devices.ban", { deviceId: device.device_id, reason: body.reason ?? null }, { requestContext, actorUserId: identity.user.id });
  return json({ deviceId: device.device_id, status: device.status, bannedAt: device.banned_at });
});

export { handler as POST };
