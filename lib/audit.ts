import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function writeTrustedAuditLog(input: {
  actorUserId?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}) {
  const admin = createSupabaseAdminClient();
  if (!admin) return { ok: false, error: "Audit storage is not configured." };

  const { error } = await admin.from("audit_logs").insert({
    actor_user_id: input.actorUserId ?? null,
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    metadata: input.metadata ?? {},
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
