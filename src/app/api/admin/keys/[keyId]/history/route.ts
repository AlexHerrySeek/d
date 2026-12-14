import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { listKeyHistory } from "@/lib/services/keys";
import { requireUuidParam } from "@/lib/api/route";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  await requireAdminRequest(request);
  const keyId = requireUuidParam(request.nextUrl.searchParams.get("keyId") ?? undefined, "Key");
  return json({ history: await listKeyHistory(keyId) });
});

export { handler as GET };
