import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { createApplication } from "@/lib/services/admin";
import { applicationCreateSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = applicationCreateSchema.parse(await readJsonBody(request));
  const result = await createApplication({
    application: {
      name: body.name,
      slug: body.slug || body.name,
      description: body.description ?? null,
      status: body.status,
      key_expiration_hours: body.keyExpirationHours,
      checkpoint_required: body.checkpointRequired,
      checkpoint_ids: body.checkpointIds ?? [],
      platform_support: body.platformSupport,
      device_limit: body.deviceLimit,
      created_by: identity.user.id,
    },
    createApiClient: body.createApiClient,
    actorUserId: identity.user.id,
  });
  await writeAdminLog("apps.create", { applicationId: result.application.id }, { requestContext, actorUserId: identity.user.id });
  return json({ application: result.application, apiClient: result.apiClient, apiSecret: result.secret });
});

export { handler as POST };
