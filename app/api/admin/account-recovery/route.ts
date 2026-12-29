import { z } from "zod";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

const recoverySchema = z.object({ userId: z.string().uuid() });

export async function GET(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("admin-account-recovery-read", getClientIp(request), 30, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const { reason, status } = await requireAdmin();
  if (reason) return apiError(reason, status);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Admin database access is not configured.", 503);

  const { data, error } = await admin
    .from("user_profiles")
    .select("id,updated_at,account_deletion_auth_pending,account_deletion_recovery_required")
    .or("account_deletion_auth_pending.eq.true,account_deletion_recovery_required.eq.true")
    .order("updated_at", { ascending: true })
    .limit(100);
  if (error || !data) return apiError("Account recovery cases could not be loaded.", 500);

  return apiSuccess({
    cases: data.map((item) => ({
      userId: item.id,
      detectedAt: item.updated_at,
      state: item.account_deletion_auth_pending
        ? "auth_outcome_pending"
        : "recovery_ready",
    })),
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("admin-account-recovery", getClientIp(request), 10, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = recoverySchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const { supabase, reason, status } = await requireAdmin();
  if (reason) return apiError(reason, status);
  if (!supabase) return apiError("Database is not configured.", 503);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Admin database access is not configured.", 503);

  const { data: recoveryState, error: recoveryStateError } = await admin
    .from("user_profiles")
    .select("account_deletion_auth_pending,account_deletion_recovery_required")
    .eq("id", parsed.data.userId)
    .maybeSingle();
  if (recoveryStateError) {
    return apiError("Account recovery state could not be verified.", 503);
  }
  if (!recoveryState || !recoveryState.account_deletion_recovery_required) {
    return apiError(
      recoveryState?.account_deletion_auth_pending
        ? "Auth deletion outcome is not confirmed; account was not restored."
        : "No pending account recovery was found.",
      recoveryState?.account_deletion_auth_pending ? 409 : 404,
    );
  }

  const { data: authAccount, error: authLookupError } =
    await admin.auth.admin.getUserById(parsed.data.userId);
  if (authLookupError) return apiError("Account ownership could not be verified.", 503);
  if (!authAccount.user || authAccount.user.id !== parsed.data.userId) {
    return apiError("The Auth account no longer exists; account was not restored.", 409);
  }

  const { data, error } = await supabase.rpc("recover_failed_account_deletion", {
    p_user_id: parsed.data.userId,
  });
  if (error) {
    if (error.message.includes("no recoverable account deletion")) {
      return apiError("No pending account recovery was found.", 404);
    }
    if (error.message.includes("Auth account no longer exists")) {
      return apiError("The Auth account no longer exists; account was not restored.", 409);
    }
    return apiError("Account recovery could not be completed.", 500);
  }

  if (
    typeof data !== "object"
    || data === null
    || Array.isArray(data)
    || data.restored !== true
  ) {
    return apiError("Account recovery could not be verified.", 503);
  }

  return apiSuccess({ restored: true });
}
