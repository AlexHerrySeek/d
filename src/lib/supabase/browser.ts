"use client";

import { createClient } from "@supabase/supabase-js";
import { getAnonKey, getSupabaseUrl } from "../config";

let browserClient: ReturnType<typeof createClient> | undefined;

export function getBrowserSupabase() {
  if (!browserClient) {
    browserClient = createClient(getSupabaseUrl(), getAnonKey(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return browserClient;
}
