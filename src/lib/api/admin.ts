import type { NextRequest } from "next/server";
import { requireAdminIdentity, requireModeratorIdentity } from "../auth/admin";
import { getRequestContext } from "../request";

export async function requireAdminRequest(request: NextRequest) {
  const identity = await requireAdminIdentity();
  return { identity, requestContext: getRequestContext(request) };
}

export async function requireModeratorRequest(request: NextRequest) {
  const identity = await requireModeratorIdentity();
  return { identity, requestContext: getRequestContext(request) };
}
