import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listKeysForAdmin } from "@/lib/services/keys";
import { adminKeysQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 60, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const query = adminKeysQuerySchema.parse({
    page: params.get("page") ?? undefined,
    pageSize: params.get("pageSize") ?? undefined,
    status: params.get("status") ?? undefined,
    applicationId: params.get("applicationId") ?? undefined,
    deviceId: params.get("deviceId") ?? undefined,
    search: params.get("search") ?? undefined,
    includeDeleted: params.get("includeDeleted") ?? undefined,
  });
  return json(await listKeysForAdmin(query));
});

export { handler as GET };
