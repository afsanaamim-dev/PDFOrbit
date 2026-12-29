import { z } from "zod";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupabaseCookieWriteError } from "@/lib/supabase/cookie-adapter";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { getSafeSiteUrl } from "@/lib/supabase/config";

const schema = z.object({ email: z.string().email().max(254) });

function sanitizeDiagnosticText(value: string) {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:code|token|password|passwd|pwd|cookie|secret|apikey|api_key)\s*[:=]\s*[^\s,&;]+/gi, "$1=[REDACTED]")
    .replace(/\b(?:eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|sb_(?:secret|publishable)_[A-Za-z0-9_-]+)\b/gi, "[REDACTED]");
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);

  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("auth-reset", getClientIp(request), 5, 3600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const supabase = await createSupabaseServerClient({ failOnCookieWrite: true });
  if (!supabase) return apiError("Authentication is not configured.", 503);

  const siteUrl = getSafeSiteUrl(request.url);
  let error;
  try {
    ({ error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
    }));
  } catch (cause) {
    if (cause instanceof SupabaseCookieWriteError) {
      console.error("[auth-reset]", {
        event: "pkce-verifier-cookie-write",
        errorName: cause.name,
        errorMessage: cause.message,
        errorStatus: null,
      });
      return apiError("Password reset could not be requested.", 500);
    }
    throw cause;
  }
  if (error) {
    console.error("[auth-reset]", {
      errorName: sanitizeDiagnosticText(error.name),
      errorMessage: sanitizeDiagnosticText(error.message),
      errorStatus:
        typeof error.status === "number" && Number.isFinite(error.status)
          ? error.status
          : null,
    });
    return apiError("Password reset could not be requested.", 500);
  }

  return apiSuccess({ sent: true });
}
