import "server-only";
import type { User } from "@supabase/supabase-js";
import { AppError } from "../errors";
import { getAdminSupabase } from "../supabase/admin";
import { getServerSupabase } from "../supabase/server";
import type { AdminRole } from "../../types/database";

export type AdminIdentity = {
  user: User;
  role: AdminRole;
};

export async function getCurrentAuthenticatedUser(): Promise<User | null> {
  try {
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function getAdminIdentity(): Promise<AdminIdentity | null> {
  const user = await getCurrentAuthenticatedUser();
  if (!user) return null;
  try {
    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from("admin_roles")
      .select("role")
      .eq("user_id", user.id)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) {
      console.error("[admin_roles lookup failed]", error.message);
      return null;
    }
    if (!data) return null;
    return { user, role: data.role };
  } catch {
    return null;
  }
}

export async function requireAdminIdentity(): Promise<AdminIdentity> {
  const identity = await getAdminIdentity();
  if (!identity) throw AppError.unauthorized();
  if (identity.role !== "owner" && identity.role !== "admin") {
    throw AppError.forbidden("This action requires an administrator role.");
  }
  return identity;
}

export async function requireModeratorIdentity(): Promise<AdminIdentity> {
  const identity = await getAdminIdentity();
  if (!identity) throw AppError.unauthorized();
  return identity;
}

export function canManageAdministrativeResources(role: AdminRole): boolean {
  return role === "owner" || role === "admin";
}
