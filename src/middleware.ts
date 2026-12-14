import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAnonKey, getSupabaseUrl } from "@/lib/config";

export const config = {
  matcher: ["/admin/:path*"],
};

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/login" || path === "/getkey" || path.startsWith("/demo/")) {
    return NextResponse.next();
  }
  try {
    const supabase = createServerClient(getSupabaseUrl(), getAnonKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: () => undefined,
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", path);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/login", request.url));
  }
}
