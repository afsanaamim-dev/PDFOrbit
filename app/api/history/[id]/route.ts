import { apiError, apiSuccess, apiRateLimit } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { z } from "zod";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("history-delete", getClientIp(request), 30, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const { id } = await params;
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return apiError("Invalid history ID", 400);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return apiError("Authentication required", 401);

  const { data, error } = await supabase
    .from("processing_history")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return apiError("Processing history could not be deleted.", 500);
  if (!data || data.length === 0) {
    return apiError("Processing history record was not found.", 404);
  }
  return apiSuccess({ deleted: true });
}
