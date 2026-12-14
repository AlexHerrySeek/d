import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { registerDevice } from "@/lib/services/devices";
import { getAppId } from "@/lib/config";
import { deviceRegistrationSchema } from "@/lib/validation";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const body = deviceRegistrationSchema.parse(await readJsonBody(request));
  const appId = body.appId || getAppId();
  if (!appId) {
    throw AppError.config(
      "No application was supplied. Set NEXT_PUBLIC_APP_ID or pass appId after creating an application in Admin → Applications.",
    );
  }
  const result = await registerDevice({
    request,
    deviceId: body.deviceId,
    hwid: body.hwid,
    platform: body.platform,
    appId,
    clientVersion: body.clientVersion,
    userAgent: body.userAgent,
  });
  const cookie = `zume_device=${encodeURIComponent(result.token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;
  const responseBody = {
    deviceId: result.device.device_id,
    platform: result.device.platform,
    status: result.device.status,
    app: {
      id: result.application.id,
      name: result.application.name,
      slug: result.application.slug,
      keyExpirationHours: result.application.key_expiration_hours,
      checkpointRequired: result.application.checkpoint_required,
    },
    isNew: result.isNew,
    registeredAt: result.device.created_at,
    lastVerifiedAt: result.device.last_verified_at,
    ...(result.isNew ? { deviceToken: result.token } : {}),
  };
  return json(responseBody, {
    headers: {
      "set-cookie": cookie,
      "x-device-id": result.device.device_id,
    },
  });
});

export { handler as POST };
