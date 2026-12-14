import { createRouteHandler, json } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { authenticateDevice } from "@/lib/auth/device";
import { getKeyForDevice } from "@/lib/services/keys";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 30, 60);
  const deviceId = request.nextUrl.searchParams.get("deviceId");
  if (!deviceId) throw AppError.validation("A deviceId query parameter is required.");
  const identity = await authenticateDevice(request, deviceId);
  const key = await getKeyForDevice(identity.device);
  if (!key) throw AppError.notFound("No key is bound to this device.");
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("key_history")
    .select("*")
    .eq("key_id", key.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw AppError.internal("Unable to load key history.");
  return json({ history: (data as never[]) ?? [] });
});

export { handler as GET };
