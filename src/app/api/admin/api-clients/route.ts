import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listApiClients } from "@/lib/services/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 60, 60);
  await requireAdminRequest(request);
  return json({ clients: await listApiClients() });
});

export { handler as GET };
