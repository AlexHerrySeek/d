import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getDeviceForAdmin } from "@/lib/services/admin";
import { appendKeyHistory, getKeyForAdmin, revokeKey } from "@/lib/services/keys";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { requireUuidParam } from "@/lib/api/route";

import { writeAdminLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const deviceId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean)[1], "Device");
  const device = await getDeviceForAdmin(deviceId);
  if (!device.key_id) throw AppError.conflict("This device has no linked key.");
  const key = await getKeyForAdmin(device.key_id);
  if (!key) throw AppError.notFound("Linked key not found.");
  const revoked = await revokeKey(key, "Revoked by administrator", identity.user.id);
  await appendKeyHistory(getAdminSupabase(), key.id, device.id, "revoked", true, { actor_user_id: identity.user.id });
  await writeAdminLog("admin.devices.revoke_key", { deviceId: device.device_id, keyId: key.id }, { requestContext, actorUserId: identity.user.id });
  return json({ deviceId: device.device_id, keyId: key.id, status: key.status });
});

export { handler as POST };
