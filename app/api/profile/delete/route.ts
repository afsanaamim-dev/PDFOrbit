import { apiError, apiSuccess, apiRateLimit } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { writeTrustedAuditLog } from "@/lib/audit";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("account-delete", getClientIp(request), 3, 3600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const supabase = await createSupabaseServerClient();
  if (!supabase) return apiError("Database is not configured.", 503);
  const userClient = supabase;
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return apiError("Authentication required", 401);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Server account deletion is not configured.", 503);
  const adminClient = admin;
  const userId = user.id;

  const { data: deletionState, error: deletionStateError } = await supabase.rpc(
    "begin_account_deletion",
    { p_user_id: user.id },
  );
  if (deletionStateError) {
    if (deletionStateError.message.includes("last active administrator")) {
      return apiError("The last active administrator account cannot be deleted.", 409);
    }
    return apiError("Account deletion could not be authorized.", 500);
  }

  const state =
    typeof deletionState === "object" && deletionState !== null && !Array.isArray(deletionState)
      ? deletionState as { marked_deleted?: unknown; previous_status?: unknown }
      : null;
  if (
    !state
    || state.marked_deleted !== true
    || (state.previous_status !== "active" && state.previous_status !== "suspended")
  ) {
    return apiError("Account deletion could not be authorized.", 500);
  }

  const previousStatus = state.previous_status as "active" | "suspended";
  async function markAccountDeletionRecoverable() {
    const { data, error } = await adminClient.rpc("mark_account_deletion_recoverable", {
      p_user_id: userId,
    });
    if (error || typeof data !== "object" || data === null || Array.isArray(data)) {
      return false;
    }
    return data.recoverable === true;
  }

  async function restoreAccountStatus() {
    const { data, error } = await userClient.rpc("recover_failed_account_deletion", {
      p_user_id: userId,
    });
    if (error || typeof data !== "object" || data === null || Array.isArray(data)) {
      return false;
    }
    return data.restored === true && data.status === previousStatus;
  }

  async function recordRecoveryNeeded(
    stage: "audit_failed" | "auth_deletion_failed" | "auth_deletion_outcome_unknown" | "recovery_transition_failed",
  ) {
    await writeTrustedAuditLog({
      actorUserId: userId,
      action: "account_deletion_restore_failed",
      targetType: "user",
      targetId: userId,
      metadata: { stage, previous_status: previousStatus },
    });
  }

  const audit = await writeTrustedAuditLog({
    actorUserId: user.id,
    action: "account_deletion_requested",
    targetType: "user",
    targetId: user.id,
  });
  if (!audit.ok) {
    const marked = await markAccountDeletionRecoverable();
    if (!marked) {
      await recordRecoveryNeeded("recovery_transition_failed");
      return apiError("Account deletion was cancelled but recovery could not be prepared.", 500);
    }
    const restored = await restoreAccountStatus();
    if (!restored) {
      await recordRecoveryNeeded("audit_failed");
      return apiError("Account deletion was cancelled but status restoration failed.", 500);
    }
    return apiError("Account deletion could not be audited.", 500);
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
  if (deleteError) {
    if (
      typeof deleteError.status !== "number"
      || deleteError.status < 400
      || deleteError.status >= 600
    ) {
      await recordRecoveryNeeded("auth_deletion_outcome_unknown");
      return apiError("Account deletion outcome could not be verified.", 503);
    }

    const { data: authAccount, error: authLookupError } =
      await adminClient.auth.admin.getUserById(userId);
    if (authLookupError) {
      await recordRecoveryNeeded("auth_deletion_outcome_unknown");
      return apiError("Account deletion outcome could not be verified.", 503);
    }
    if (!authAccount.user || authAccount.user.id !== userId) {
      return apiSuccess({ deleted: true });
    }

    const marked = await markAccountDeletionRecoverable();
    if (!marked) {
      await recordRecoveryNeeded("recovery_transition_failed");
      return apiError("Account deletion failed and recovery could not be prepared.", 500);
    }

    const restored = await restoreAccountStatus();
    if (!restored) {
      await recordRecoveryNeeded("auth_deletion_failed");
      return apiError("Account deletion failed and status restoration failed.", 500);
    }
    return apiError("Account could not be deleted.", 500);
  }

  return apiSuccess({ deleted: true });
}
