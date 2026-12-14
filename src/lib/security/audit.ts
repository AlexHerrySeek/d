import "server-only";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import type { RequestContext } from "../request";

type SafeLogOptions = {
  requestContext: RequestContext;
  actorUserId?: string | null;
};

export async function writeAdminLog(
  action: string,
  metadata: Record<string, unknown> = {},
  options: SafeLogOptions,
) {
  try {
    const admin = getAdminSupabase();
    await admin.from("admin_logs").insert({
      action,
      actor_user_id: options.actorUserId ?? null,
      metadata,
      ip_address: options.requestContext.ip,
      user_agent: options.requestContext.userAgent,
      request_id: options.requestContext.requestId,
    });
  } catch (error) {
    console.error("[admin audit log failed]", error);
  }
}

export async function writeAuthenticationLog(
  event: string,
  success: boolean,
  metadata: Record<string, unknown> = {},
  options: SafeLogOptions,
) {
  try {
    const admin = getAdminSupabase();
    await admin.from("authentication_logs").insert({
      event,
      success,
      app_id: typeof metadata.app_id === "string" ? metadata.app_id : null,
      device_id: typeof metadata.device_id === "string" ? metadata.device_id : null,
      key_id: typeof metadata.key_id === "string" ? metadata.key_id : null,
      failure_reason: typeof metadata.failure_reason === "string" ? metadata.failure_reason : null,
      ip_address: options.requestContext.ip,
      user_agent: options.requestContext.userAgent,
      request_id: options.requestContext.requestId,
    });
  } catch (error) {
    console.error("[authentication audit log failed]", error);
  }
}

export function auditFailureReason(error: unknown): string | null {
  if (error instanceof AppError) return error.message;
  return null;
}
