import { feedbackSchema } from "@/lib/validation";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);

  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("feedback-submit", getClientIp(request), 5, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = feedbackSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Feedback submission is not configured.", 503);
  const { data: { user } } = await supabase.auth.getUser();

  const { error } = await supabase.from("feedback").insert({
    ...parsed.data,
    user_id: user?.id ?? null,
    status: "new",
  });
  if (error) return apiError("Feedback could not be submitted.", 500);
  return apiSuccess({ submitted: true }, 201);
}
