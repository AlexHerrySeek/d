import { createRouteHandler, json, readJsonBody } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { updateApiClient } from "@/lib/services/admin";
import { apiClientUpdateSchema } from "@/lib/validation";
import { requireUuidParam } from "@/lib/api/route";
import { writeAdminLog } from "@/lib/security/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const patchHandler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 20, 60);
  const { identity, requestContext } = await requireAdminRequest(request);
  const clientId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "API client");
  const body = apiClientUpdateSchema.parse(await readJsonBody(request));
  const values: Record<string, unknown> = {};
  if (body.name !== undefined) values.name = body.name;
  if (body.permissions !== undefined) values.permissions = body.permissions;
  if (body.rateLimitPerMinute !== undefined) values.rate_limit_per_minute = body.rateLimitPerMinute;
  if (body.status !== undefined) values.status = body.status;
  const client = await updateApiClient(clientId, values);
  await writeAdminLog("admin.api_clients.update", { clientId }, { requestContext, actorUserId: identity.user.id });
  return json({ client });
});

export { patchHandler as PATCH };
