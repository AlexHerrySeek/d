import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { deliverTestWebhook, type WebhookDefinition } from "@/lib/services/admin";
import { requireUuidParam } from "@/lib/api/route";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 10, 60);
  await requireAdminRequest(request);
  const webhookId = requireUuidParam(request.nextUrl.pathname.split("/").filter(Boolean).at(-1), "Webhook");
  const admin = getAdminSupabase();
  const { data } = await admin.from("webhooks").select("*").eq("id", webhookId).maybeSingle();
  if (!data) throw AppError.notFound("Webhook not found.");
  const result = await deliverTestWebhook(data as WebhookDefinition);
  return json(result);
});

export { handler as GET };
