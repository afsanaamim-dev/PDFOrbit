import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { apiError, apiRateLimit } from "@/lib/api";

type DiagnosticError = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
};

function sanitizeDiagnosticText(value: string) {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:code|token|password|passwd|pwd|cookie|secret|apikey|api_key)\s*[:=]\s*[^\s,&;]+/gi, "$1=[REDACTED]")
    .replace(/\b(?:code|token|password|passwd|pwd|cookie|secret)\s+(?:is|was)\s+[^\s,&;]+/gi, "$1=[REDACTED]")
    .replace(/\b(?:eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_(?:secret|publishable)_[A-Za-z0-9_-]+)\b/gi, "[REDACTED]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "[REDACTED]")
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[REDACTED]");
}

function logCallbackFailure(
  event: string,
  error?: DiagnosticError | null,
  destination?: string,
) {
  const rawMessage = typeof error?.message === "string" ? error.message : "";
  console.error("[auth-callback]", {
    event,
    errorName: typeof error?.name === "string" ? sanitizeDiagnosticText(error.name) : null,
    errorMessage: rawMessage ? sanitizeDiagnosticText(rawMessage) : null,
    errorStatus:
      typeof error?.status === "number" && Number.isFinite(error.status)
        ? error.status
        : null,
    destination: destination ?? null,
  });
}

export async function GET(request: NextRequest) {
  const limit = await checkRateLimit("auth-callback", getClientIp(request), 20, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const code = request.nextUrl.searchParams.get("code");
  const authError = request.nextUrl.searchParams.get("error");
  const authErrorCode = request.nextUrl.searchParams.get("error_code");
  const authErrorDescription = request.nextUrl.searchParams.get("error_description");
  const requestedNext = request.nextUrl.searchParams.get("next") ?? "/dashboard";
  const allowedDestinations = new Set(["/dashboard", "/reset-password"]);
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    && allowedDestinations.has(requestedNext)
    ? requestedNext
    : "/dashboard";
  if (authError || authErrorCode || authErrorDescription) {
    logCallbackFailure(
      "auth-error",
      {
        name: authErrorCode ?? authError ?? "auth-error",
        message: authErrorDescription ?? authError ?? "Authentication callback error",
      },
      next,
    );
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "callback");
    if (authErrorCode) loginUrl.searchParams.set("error_code", authErrorCode);
    return NextResponse.redirect(loginUrl);
  }
  if (!code) {
    logCallbackFailure("missing-code", null, next);
    return NextResponse.redirect(new URL("/login?error=missing-code", request.url));
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    logCallbackFailure("configuration", null, next);
    return NextResponse.redirect(new URL("/login?error=configuration", request.url));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    logCallbackFailure("exchange-code", error, next);
    return NextResponse.redirect(new URL("/login?error=callback", request.url));
  }

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) {
    logCallbackFailure("get-user", userError, next);
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(new URL("/login?error=callback", request.url));
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("account_status")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    logCallbackFailure("profile-status", profileError, next);
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(new URL("/login?error=account-status", request.url));
  }
  if (profile.account_status !== "active") {
    logCallbackFailure("account-inactive", null, next);
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(new URL("/login?error=account-inactive", request.url));
  }

  return NextResponse.redirect(new URL(next, request.url));
}
