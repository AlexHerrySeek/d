import "server-only";
import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { getRequestContext, type RequestContext } from "../request";
import type { ApiClient, Application } from "../../types/database";

export type AuthenticatedApiClient = {
  client: ApiClient;
  application: Application;
  requestContext: RequestContext;
};

const PREFIXES = ["zk_live_", "zk_test_"];

function extractSecret(authorization: string | null, apiKey: string | null): string | null {
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (bearer) {
    if (!PREFIXES.some((prefix) => bearer.startsWith(prefix))) return null;
    return bearer;
  }
  const raw = apiKey?.trim();
  return raw && PREFIXES.some((prefix) => raw.startsWith(prefix)) ? raw : null;
}

export async function authenticateApiClient(
  request: NextRequest,
  options: { requiredPermission?: string } = {},
): Promise<AuthenticatedApiClient> {
  const context = getRequestContext(request);
  const secret = extractSecret(
    request.headers.get("authorization"),
    request.headers.get("x-api-key"),
  );
  if (!secret) throw AppError.unauthorized("A valid API credential is required.");

  const secretHash = createHash("sha256").update(secret).digest("hex");
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("api_clients")
    .select(
      "id, application_id, client_id, secret_prefix, secret_hash, permissions, rate_limit_per_minute, status, expires_at, last_used_at, created_at, revoked_at",
    )
    .eq("secret_hash", secretHash)
    .maybeSingle();

  if (error || !data) throw AppError.unauthorized("A valid API credential is required.");
  const client = data as ApiClient;
  if (client.status !== "active" || (client.expires_at && new Date(client.expires_at) < new Date())) {
    throw AppError.forbidden("This API credential is not active.");
  }
  if (options.requiredPermission && !(client.permissions ?? []).includes(options.requiredPermission)) {
    throw AppError.forbidden(`The API credential is missing the ${options.requiredPermission} permission.`);
  }

  const { data: application, error: applicationError } = await admin
    .from("applications")
    .select("*")
    .eq("id", client.application_id)
    .maybeSingle();
  if (applicationError || !application) {
    throw AppError.forbidden("The application linked to this API credential is unavailable.");
  }

  return { client, application: application as Application, requestContext: context };
}

export function markApiClientUsed(clientId: string) {
  const admin = getAdminSupabase();
  admin
    .from("api_clients")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", clientId)
    .then(undefined, (error) => {
      console.error("[api client usage update failed]", error.message);
    });
}
