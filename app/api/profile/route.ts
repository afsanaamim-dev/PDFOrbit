import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { profileSchema } from "@/lib/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

export async function GET(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("profile-read", getClientIp(request), 60, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return apiError("Authentication required", 401);

  const { data, error } = await supabase
    .from("user_profiles")
    .select("id,full_name,avatar_url,account_status,created_at,updated_at")
    .eq("id", user.id)
    .single();
  if (error) return apiError("Profile could not be loaded.", 500);
  return apiSuccess({ profile: data, email: user.email });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);

  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("profile-update", getClientIp(request), 20, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = profileSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return apiError("Authentication required", 401);

  const { data, error } = await supabase
    .from("user_profiles")
    .update({
      full_name: parsed.data.fullName,
      avatar_url: parsed.data.avatarUrl ?? null,
    })
    .eq("id", user.id)
    .select()
    .single();
  if (error) return apiError("Profile could not be updated.", 500);
  return apiSuccess({ profile: data });
}
