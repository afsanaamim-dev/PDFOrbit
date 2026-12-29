import { loginSchema } from "@/lib/validation";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { signInAndVerifyProfile } from "@/lib/auth/login-flow";
import { SupabaseCookieWriteError } from "@/lib/supabase/cookie-adapter";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);

  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("auth-login", getClientIp(request), 10, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = loginSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const supabase = await createSupabaseServerClient({ failOnCookieWrite: true });
  if (!supabase) return apiError("Authentication is not configured.", 503);

  let result;
  try {
    result = await signInAndVerifyProfile(supabase, parsed.data);
  } catch (cause) {
    if (cause instanceof SupabaseCookieWriteError) {
      return apiError("Login session could not be saved. Please try again.", 500);
    }
    throw cause;
  }

  if (result.kind === "invalid-credentials") {
    return apiError("Email or password is incorrect.", 401);
  }
  if (result.kind === "profile-unavailable") {
    return apiError("Account status could not be verified.", 503);
  }
  if (result.kind === "inactive-account") {
    return apiError("This account is not active.", 403);
  }
  return apiSuccess({ userId: result.userId });
}
