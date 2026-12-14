import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { createApiClient } from "@/lib/services/admin";
import { apiClientCreateSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = apiClientCreateSchema.parse(await readJsonBody(request));
  const result = await createApiClient({
    applicationId: body.applicationId,
    name: body.name,
    permissions: body.permissions,
    rateLimitPerMinute: body.rateLimitPerMinute,
    expiresInDays: body.expiresInDays,
    actorUserId: identity.user.id,
  });
  await writeAdminLog("admin.api_clients.create", { clientId: result.client.client_id, applicationId: body.applicationId }, { requestContext, actorUserId: identity.user.id });
  return json({ client: result.client, apiSecret: result.secret, secretNotice: "Store this secret now. It will not be shown again." });
});

export { handler as POST };
