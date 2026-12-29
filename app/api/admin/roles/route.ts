import { z } from "zod";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { writeTrustedAuditLog } from "@/lib/audit";

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["user", "premium", "admin"]),
  action: z.enum(["assign", "revoke"]),
});

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const body = await readJsonBody(request);
  if (body.response) return body.response;

  const limit = await checkRateLimit("admin-role-change", getClientIp(request), 20, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const parsed = roleSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const { supabase, reason, status, user } = await requireAdmin();
  if (reason) return apiError(reason, status);
  if (!supabase) return apiError("Database is not configured.", 503);

  const { error } = await supabase.rpc(
    parsed.data.action === "assign" ? "assign_role" : "revoke_role",
    {
      p_user_id: parsed.data.userId,
      p_role_name: parsed.data.role,
    },
  );
  if (error) return apiError("Role change could not be completed.", 500);

  const audit = await writeTrustedAuditLog({
    actorUserId: user?.id,
    action: `role_${parsed.data.action}`,
    targetType: "user",
    targetId: parsed.data.userId,
    metadata: { role: parsed.data.role },
  });
  if (!audit.ok) return apiError("Role changed but audit logging failed.", 500);

  return apiSuccess({ updated: true });
}
