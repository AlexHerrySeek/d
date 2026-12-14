import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listDevicesForAdmin } from "@/lib/services/admin";
import { adminDevicesQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 60, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const query = adminDevicesQuerySchema.parse({
    page: params.get("page") ?? undefined,
    pageSize: params.get("pageSize") ?? undefined,
    platform: params.get("platform") ?? undefined,
    status: params.get("status") ?? undefined,
    applicationId: params.get("applicationId") ?? undefined,
    search: params.get("search") ?? undefined,
  });
  return json(await listDevicesForAdmin(query));
});

export { handler as GET };
