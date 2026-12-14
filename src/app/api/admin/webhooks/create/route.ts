import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { createWebhookDefinition } from "@/lib/services/admin";
import { webhookCreateSchema } from "@/lib/validation";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const body = webhookCreateSchema.parse(await readJsonBody(request));
  const webhook = await createWebhookDefinition({
    applicationId: body.applicationId,
    url: body.url,
    events: body.events,
    secret: body.secret ?? null,
    active: body.active,
  });
  await writeAdminLog("admin.webhooks.create", { webhookId: webhook.id, applicationId: body.applicationId }, { requestContext, actorUserId: identity.user.id });
  return json({ webhook });
});

export { handler as POST };
