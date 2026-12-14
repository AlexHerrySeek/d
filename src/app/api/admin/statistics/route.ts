import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getAdminStats, getCheckpointAnalytics } from "@/lib/services/admin";
import { checkpointStatsQuerySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const query = checkpointStatsQuerySchema.parse({
    applicationId: params.get("applicationId") ?? undefined,
    days: params.get("days") ?? undefined,
  });
  const [stats, checkpointAnalytics] = await Promise.all([
    getAdminStats(query.applicationId),
    query.applicationId ? getCheckpointAnalytics(query.applicationId, query.days) : Promise.resolve(null),
  ]);
  return json({ ...stats, checkpointAnalytics });
});

export { handler as GET };
