import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleKey, getSupabaseUrl } from "../config";

let adminClient: SupabaseClient | undefined;

/**
 * Service-role client. It must only be imported by server-side code.
 * Never expose this module through a "use client" boundary.
 */
export function getAdminSupabase(): SupabaseClient {
  if (!adminClient) {
    adminClient = createClient(getSupabaseUrl(), getServiceRoleKey(), {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}
