import type { NextRequest } from "next/server";
import { AppError, toErrorResponse } from "../errors";
import { getRequestContext } from "../request";

const MAX_BODY_BYTES = 1_000_000;

export function json(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  return Response.json(data, { ...init, headers });
}

export function text(data: string, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "no-store");
  return new Response(data, { ...init, headers });
}

export async function readJsonBody(request: NextRequest): Promise<unknown> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw AppError.payloadTooLarge();
  try {
    return await request.json();
  } catch {
    throw AppError.validation("Request body must be valid JSON.");
  }
}

export function routeErrorResponse(error: unknown, request: NextRequest) {
  const context = getRequestContext(request);
  return toErrorResponse(error, context.requestId);
}

export function createRouteHandler(
  handler: (request: NextRequest) => Promise<Response>,
) {
  return async (request: NextRequest): Promise<Response> => {
    try {
      return await handler(request);
    } catch (error) {
      const result = routeErrorResponse(error, request);
      return Response.json(result.body, { status: result.status, headers: result.headers });
    }
  };
}

export function requireUuidParam(value: string | undefined, name: string) {
  if (!value || !/^[0-9a-f-]{36}$/i.test(value)) {
    throw AppError.notFound(`${name} not found.`);
  }
  return value;
}
