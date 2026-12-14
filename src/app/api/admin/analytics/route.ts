import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getAdminAnalytics } from "@/lib/services/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const days = Number(params.get("days") ?? 30);
  return json(await getAdminAnalytics(params.get("applicationId") ?? undefined, Number.isFinite(days) ? days : 30));
});

export { handler as GET };
