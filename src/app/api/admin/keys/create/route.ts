import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { createKey } from "@/lib/services/keys";
import { adminKeyCreateSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminKeyCreateSchema.parse(await readJsonBody(request));
  const admin = getAdminSupabase();
  const { data: application } = await admin
    .from("applications")
    .select("*")
    .eq("id", body.appId ?? request.nextUrl.searchParams.get("appId") ?? "")
    .maybeSingle();
  if (!application) throw AppError.notFound("Application not found.");
  if (body.deviceId) {
    const { data: device } = await admin
      .from("devices")
      .select("*")
      .eq("device_id", body.deviceId)
      .maybeSingle();
    if (!device) throw AppError.notFound("Device not found.");
    if (device.app_id !== application.id) throw AppError.forbidden("The device belongs to a different application.");
  }

  const created = [];
  for (let index = 0; index < body.count; index += 1) {
    const key = await createKey({
      appId: application.id,
      deviceId: body.deviceId ?? null,
      createdBy: identity.user.id,
      format: {
        length: body.keyLength,
        groupSize: body.groupSize,
        separator: body.separator,
        prefix: body.prefix,
        suffix: body.suffix,
        uppercase: body.uppercase,
      },
      expirationHours: body.expirationHours,
      manualKey: body.mode === "manual" ? body.manualKey : null,
    });
    created.push(key);
  }
  await writeAdminLog("admin.keys.create", {
    count: created.length,
    applicationId: application.id,
    deviceId: body.deviceId ?? null,
    mode: body.mode,
    expirationHours: body.expirationHours,
  }, { requestContext, actorUserId: identity.user.id });
  return json({
    created: created.map((item) => ({
      id: item.key.id,
      key: item.plaintext,
      status: item.key.status,
      activatedAt: item.key.activated_at,
      expiresAt: item.key.expires_at,
      appId: item.key.app_id,
      deviceId: item.key.device_id,
      keyLength: item.key.key_length,
      keyFormat: item.key.key_format,
    })),
  });
});

export { handler as POST };
