import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { updateWebhookDefinition, deleteWebhookDefinition } from "@/lib/services/admin";
import { webhookUpdateSchema } from "@/lib/validation";
import { requireUuidParam } from "@/lib/api/route";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const patchHandler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const webhookId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "Webhook");
  const body = webhookUpdateSchema.parse(await readJsonBody(request));
  const values: Record<string, unknown> = {};
  if (body.applicationId !== undefined) values.application_id = body.applicationId;
  if (body.url !== undefined) values.url = body.url;
  if (body.events !== undefined) values.events = body.events;
  if (body.secret !== undefined) values.secret = body.secret;
  if (body.active !== undefined) values.active = body.active;
  const webhook = await updateWebhookDefinition(webhookId, values);
  await writeAdminLog("admin.webhooks.update", { webhookId }, { requestContext, actorUserId: identity.user.id });
  return json({ webhook });
});

const deleteHandler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 10, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const webhookId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "Webhook");
  await deleteWebhookDefinition(webhookId);
  await writeAdminLog("admin.webhooks.delete", { webhookId }, { requestContext, actorUserId: identity.user.id });
  return json({ deleted: true });
});

export { patchHandler as PATCH, deleteHandler as DELETE };
