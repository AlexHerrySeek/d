import { createRouteHandler, text } from "@/lib/api/route";
import { enforceIpRateLimit } from "@/lib/api/security";
import { requireAdminRequest } from "@/lib/api/admin";
import { exportKeysForAdmin } from "@/lib/services/keys";
import { adminKeysQuerySchema } from "@/lib/validation";

function csvEscape(value: unknown) {
  const stringValue = value === null || value === undefined ? "" : String(value);
  return `"${stringValue.replaceAll('"', '""')}"`;
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRouteHandler(async (request) => {
  enforceIpRateLimit(request, 10, 60);
  await requireAdminRequest(request);
  const params = request.nextUrl.searchParams;
  const query = adminKeysQuerySchema.parse({
    page: "1",
    pageSize: "100",
    status: params.get("status") ?? undefined,
    applicationId: params.get("applicationId") ?? undefined,
    search: params.get("search") ?? undefined,
  });
  const keys = await exportKeysForAdmin(query);
  const rows = [
    ["id", "application_id", "device_id", "status", "activated_at", "expires_at", "revoked_at", "key_length", "created_at"],
    ...keys.map((key) => [
      key.id,
      key.app_id,
      key.device_id ?? "",
      key.status,
      key.activated_at ?? "",
      key.expires_at ?? "",
      key.revoked_at ?? "",
      key.key_length,
      key.created_at,
    ]),
  ];
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
  return text(`\uFEFF${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="zume-keys.csv"',
    },
  });
});

export { handler as GET };
