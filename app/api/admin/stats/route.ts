import { apiError, apiSuccess, apiRateLimit } from "@/lib/api";
import { requireAdmin } from "@/lib/auth/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";
import { deriveSubscriptionEntitlement } from "@/lib/subscription-entitlements";

export async function GET(request: Request) {
  if (!isAllowedOrigin(request)) return apiError("Invalid request origin", 403);
  const limit = await checkRateLimit("admin-stats", getClientIp(request), 60, 600);
  if (limit.unavailable) return apiError("Rate-limit service unavailable", 503);
  if (!limit.allowed) return apiRateLimit(limit.retryAfter);

  const { reason, status } = await requireAdmin();
  if (reason) return apiError(reason, status);

  const admin = createSupabaseAdminClient();
  if (!admin) return apiError("Admin database access is not configured.", 503);

  let totalUsers = 0;
  for (let page = 1; ; page++) {
    const users = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (users.error || !users.data?.users) {
      return apiError("User statistics could not be loaded.", 500);
    }
    const batch = users.data.users;
    totalUsers += batch.length;
    if (batch.length < 1000) break;
  }

  const subscriptions: Array<{
    status: string;
    current_period_end: string | null;
    plan_id: string | null;
  }> = [];
  for (let from = 0; ; from += 1000) {
    const page = await admin
      .from("subscriptions")
      .select("status,current_period_end,plan_id")
      .range(from, from + 999);
    if (page.error || !page.data) {
      return apiError("Subscription statistics could not be loaded.", 500);
    }
    const batch = page.data;
    subscriptions.push(...batch);
    if (batch.length < 1000) break;
  }

  const plans: Array<{
    id: string;
    slug: string;
    monthly_limit: number | null;
  }> = [];
  for (let from = 0; ; from += 1000) {
    const page = await admin
      .from("subscription_plans")
      .select("id,slug,monthly_limit")
      .range(from, from + 999);
    if (page.error || !page.data) {
      return apiError("Subscription statistics could not be loaded.", 500);
    }
    const batch = page.data;
    plans.push(...batch);
    if (batch.length < 1000) break;
  }

  const [contact, feedback, audit] = await Promise.all([
    admin.from("contact_messages").select("id", { count: "exact", head: true }),
    admin.from("feedback").select("id", { count: "exact", head: true }),
    admin.from("audit_logs").select("id", { count: "exact", head: true }),
  ]);
  if (
    contact.error || contact.count === null
    || feedback.error || feedback.count === null
    || audit.error || audit.count === null
  ) {
    return apiError("Administrative statistics could not be loaded.", 500);
  }

  return apiSuccess({
    totalUsers,
    activeSubscriptions: subscriptions.filter((row) => {
      const plan = plans.find((item) => item.id === row.plan_id);
      const entitlement = deriveSubscriptionEntitlement({
        subscriptionStatus: row.status,
        planSlug: plan?.slug ?? null,
        monthlyLimit: plan?.monthly_limit ?? null,
        currentPeriodEnd: row.current_period_end,
      });
      return entitlement.entitled;
    }).length,
    contactMessages: contact.count,
    feedback: feedback.count,
    auditEvents: audit.count,
  });
}
