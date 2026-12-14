import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getKeyForAdmin, softDeleteKey } from "@/lib/services/keys";
import { adminKeyDeleteSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = adminKeyDeleteSchema.parse(await readJsonBody(request));
  const key = await getKeyForAdmin(body.keyId, true);
  if (!key) throw AppError.notFound("Key not found.");
  if (body.permanent) {
    const admin = getAdminSupabase();
    await admin.from("key_history").delete().eq("key_id", key.id);
    const { error } = await admin.from("keys").delete().eq("id", key.id);
    if (error) throw AppError.internal("Unable to permanently delete key.");
    await writeAdminLog("admin.keys.delete", { keyId: key.id, permanent: true }, { requestContext, actorUserId: identity.user.id });
    return json({ keyId: key.id, deleted: true, permanent: true });
  }
  const deleted = await softDeleteKey(key);
  await writeAdminLog("admin.keys.delete", { keyId: key.id, permanent: false }, { requestContext, actorUserId: identity.user.id });
  return json({ keyId: deleted.id, deleted: true, permanent: false });
});

export { handler as POST };
