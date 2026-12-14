import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getKeyForAdmin, revokeKey } from "@/lib/services/keys";
import { adminKeyRevokeSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminKeyRevokeSchema.parse(await readJsonBody(request));
  const key = await getKeyForAdmin(body.keyId);
  if (!key) throw AppError.notFound("Key not found.");
  const revoked = await revokeKey(key, body.reason, identity.user.id);
  await writeAdminLog("admin.keys.revoke", { keyId: key.id, reason: body.reason ?? null }, { requestContext, actorUserId: identity.user.id });
  return json({ keyId: revoked.id, status: revoked.status, revokedAt: revoked.revoked_at });
});

export { handler as POST };
