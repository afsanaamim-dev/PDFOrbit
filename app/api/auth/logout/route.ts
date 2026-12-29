import { apiError, apiSuccess, apiRateLimit } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("auth-logout", getClientIp(request), 30, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Authentication is not configured.", 503);
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) return apiError("Logout could not be completed.", 500);
  return apiSuccess({ loggedOut: true });
}
