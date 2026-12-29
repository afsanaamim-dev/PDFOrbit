import { signupSchema } from "@/lib/validation";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSafeSiteUrl } from "@/lib/supabase/config";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);

  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("auth-signup", getClientIp(request), 5, 3600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = signupSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Authentication is not configured.", 503);

  const siteUrl = getSafeSiteUrl(request.url);
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${siteUrl}/auth/callback`,
      data: { full_name: parsed.data.name },
    },
  });

  if (error) return apiError("Account could not be created. Please try again.", 400);
  return apiSuccess({ requiresEmailVerification: !data.session }, 201);
}
