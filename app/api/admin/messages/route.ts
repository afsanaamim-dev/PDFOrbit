import { z } from "zod";
import { apiError, apiSuccess, apiRateLimit, readJsonBody, zodError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { writeTrustedAuditLog } from "@/lib/audit";

export async function GET(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("admin-messages-read", getClientIp(request), 60, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const { reason, status } = await requireAdmin();
  if (reason) return apiError(reason, status);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Admin database access is not configured.", 503);
  const kind = new URL(request.url).searchParams.get("kind") ?? "contact";
  if (kind !== "contact" && kind !== "feedback") {
    return apiError("Unsupported message type.", 400);
  }

  if (kind === "feedback") {
    const { data, error } = await admin
      .from("feedback")
      .select("id,category,subject,message,status,submitted_at")
      .order("submitted_at", { ascending: false })
      .limit(200);
    if (error) return apiError("Feedback messages could not be loaded.", 500);
    return apiSuccess({ messages: data });
  }

  const { data, error } = await admin
    .from("contact_messages")
    .select("id,name,email,subject,message,status,submitted_at")
    .order("submitted_at", { ascending: false })
    .limit(200);
  if (error) return apiError("Contact messages could not be loaded.", 500);
  return apiSuccess({ messages: data });
}

const updateSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(["contact", "feedback"]),
  status: z.enum(["new", "reviewed", "resolved"]),
});

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const limit = await checkRateLimit("admin-messages-update", getClientIp(request), 30, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const { reason, status, user } = await requireAdmin();
  if (reason) return apiError(reason, status);
  const parsed = updateSchema.safeParse(body.value);
  if (!parsed.success) return zodError(parsed.error);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Admin database access is not configured.", 503);
  const table = parsed.data.kind === "feedback" ? "feedback" : "contact_messages";
  const { data, error } = await admin
    .from(table)
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();
  if (error) return apiError("Message status could not be updated.", 500);
  if (!data) return apiError("Message was not found.", 404);

  const audit = await writeTrustedAuditLog({
    actorUserId: user?.id,
    action: "message_status_updated",
    targetType: table,
    targetId: parsed.data.id,
    metadata: { status: parsed.data.status },
  });
  if (!audit.ok) return apiError("Status was changed but audit logging failed.", 500);
  return apiSuccess({ updated: true });
}
