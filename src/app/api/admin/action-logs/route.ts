import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listAdminActionLogs } from "@/lib/services/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const page = Number(params.get("page") ?? 1);
  const pageSize = Number(params.get("pageSize") ?? 20);
  return json(await listAdminActionLogs({ page, pageSize }));
});

export { handler as GET };
