import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithHwid } from "@/lib/auth/device";
import { deviceStatusSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const body = deviceStatusSchema.parse(await readJsonBody(request));
  const identity = body.hwid
    ? await authenticateDeviceWithHwid(request, body.deviceId, body.hwid)
    : await authenticateDevice(request, body.deviceId);
  const admin = getAdminSupabase();
  const { error } = await admin
    .from("devices")
    .update({ last_verified_at: new Date().toISOString() })
    .eq("id", identity.device.id);
  if (error) throw AppError.internal("Unable to update verification time.");
  return json({
    deviceId: identity.device.device_id,
    platform: identity.device.platform,
    status: identity.device.status,
    verified: true,
    verifiedAt: new Date().toISOString(),
  });
});

export { handler as POST };
