import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseConfig } from "@/lib/supabase/config";

function redirectWithCookies(url: URL, response: NextResponse) {
  const redirectResponse = NextResponse.redirect(url);
  response.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

export async function proxy(request: NextRequest) {
  const config = getSupabaseConfig();

  if (!config) {
    if (request.nextUrl.pathname.startsWith("/dashboard") || request.nextUrl.pathname.startsWith("/admin")) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const protectedRoute =
    request.nextUrl.pathname === "/dashboard"
    || request.nextUrl.pathname.startsWith("/dashboard/")
    || request.nextUrl.pathname === "/admin"
    || request.nextUrl.pathname.startsWith("/admin/");

  if (!user && protectedRoute) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return redirectWithCookies(loginUrl, response);
  }

  if (user) {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("account_status")
      .eq("id", user.id)
      .maybeSingle();
    if (profile?.account_status && profile.account_status !== "active") {
      await supabase.auth.signOut({ scope: "local" });
      return redirectWithCookies(new URL("/login?error=account-inactive", request.url), response);
    }
  }

  if (user && request.nextUrl.pathname === "/admin") {
    const { data: isAdmin, error: roleError } = await supabase.rpc(
      "has_role",
      { role_name: "admin" },
    );
    if (roleError || isAdmin !== true) {
      return redirectWithCookies(new URL("/dashboard", request.url), response);
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/login", "/signup"],
};
