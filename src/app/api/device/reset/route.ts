import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice, authenticateDeviceWithTokenValue } from "@/lib/auth/device";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { randomToken } from "@/lib/crypto";
import { hashDeviceToken } from "@/lib/hwid";
import { getRequestContext } from "@/lib/request";
import { deviceResetSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const body = deviceResetSchema.parse(await readJsonBody(request));
  const context = getRequestContext(request);
  const identity = body.deviceToken
    ? await authenticateDeviceWithTokenValue(body.deviceToken, body.deviceId, context)
    : await authenticateDevice(request, body.deviceId);
  const admin = getAdminSupabase();
  const newToken = randomToken(32);
  const updates: Record<string, unknown> = {
    key_id: null,
    device_token_hash: hashDeviceToken(newToken),
    last_verified_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (identity.device.key_id) {
    await admin.from("keys").update({ status: "revoked", revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", identity.device.key_id);
  }
  const { data, error } = await admin.from("devices").update(updates).eq("id", identity.device.id).select("*").single();
  if (error) throw AppError.internal("Unable to reset device binding.");
  return json({
    deviceId: (data as { device_id: string }).device_id,
    status: "active",
    reset: true,
    deviceToken: newToken,
  }, { headers: { "set-cookie": `zume_device=${encodeURIComponent(newToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` } });
});

export { handler as POST };
