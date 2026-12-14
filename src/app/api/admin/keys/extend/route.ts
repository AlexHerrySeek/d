import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getKeyForAdmin, extendKey } from "@/lib/services/keys";
import { adminKeyExtendSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminKeyExtendSchema.parse(await readJsonBody(request));
  const key = await getKeyForAdmin(body.keyId);
  if (!key) throw AppError.notFound("Key not found.");
  const extended = await extendKey(key, body.hours, body.reason);
  await writeAdminLog("admin.keys.extend", {
    keyId: key.id,
    addedHours: body.hours,
    expiresAt: extended.expires_at,
  }, { requestContext, actorUserId: identity.user.id });
  return json({ keyId: extended.id, status: extended.status, expiresAt: extended.expires_at });
});

export { handler as POST };
