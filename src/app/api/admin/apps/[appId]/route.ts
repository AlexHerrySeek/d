import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getApplication, updateApplication } from "@/lib/services/admin";
import { applicationUpdateSchema } from "@/lib/validation";
import { requireUuidParam } from "@/lib/api/route";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const getHandler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const appId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "Application");
  return json(await getApplication(appId));
});

const patchHandler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const appId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "Application");
  const body = applicationUpdateSchema.parse(await readJsonBody(request));
  const values: Record<string, unknown> = {};
  if (body.name !== undefined) values.name = body.name;
  if (body.slug !== undefined) values.slug = body.slug;
  if (body.description !== undefined) values.description = body.description;
  if (body.status !== undefined) values.status = body.status;
  if (body.keyExpirationHours !== undefined) values.key_expiration_hours = body.keyExpirationHours;
  if (body.checkpointRequired !== undefined) values.checkpoint_required = body.checkpointRequired;
  if (body.checkpointIds !== undefined) values.checkpoint_ids = body.checkpointIds;
  if (body.platformSupport !== undefined) values.platform_support = body.platformSupport;
  if (body.deviceLimit !== undefined) values.device_limit = body.deviceLimit;
  const application = await updateApplication(appId, values);
  await writeAdminLog("admin.apps.update", { applicationId: appId }, { requestContext, actorUserId: identity.user.id });
  return json({ application });
});

export { getHandler as GET, patchHandler as PATCH };
