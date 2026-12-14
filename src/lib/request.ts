import { randomUUID } from "node:crypto";

export type RequestContext = {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
};

export function getRequestContext(request: Request): RequestContext {
  const requestId =
    request.headers.get("x-request-id")?.slice(0, 128) ||
    `req_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip =
    forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null;
  return {
    requestId,
    ip,
    userAgent: request.headers.get("user-agent")?.slice(0, 512) || null,
  };
}

export function createRequestId(): string {
  return `req_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
}
