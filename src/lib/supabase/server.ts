import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getAnonKey, getSupabaseUrl } from "../config";

export async function getServerSupabase() {
  const cookieStore = await cookies();
  return createServerClient(getSupabaseUrl(), getAnonKey(), {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const cookie of cookiesToSet) {
            cookieStore.set(cookie.name, cookie.value, cookie.options);
          }
        } catch {
          // The request may be static or the cookie API may be unavailable.
        }
      },
    },
  });
}
