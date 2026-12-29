import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SiteLogo from "@/components/SiteLogo";
import { deriveSubscriptionEntitlement } from "@/lib/subscription-entitlements";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import DashboardClient from "./DashboardClient";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "PDFOrbit account dashboard status.",
  robots: { index: false, follow: false },
};

export const instant = false;

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return (
      <main className="bg-[#F8FAF9]">
        <header className="border-b border-[#E1E8E4] bg-white">
          <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8"><SiteLogo /><Link href="/tools" className="text-sm font-semibold text-[#0F4C3A]">All Tools</Link></div>
        </header>
        <section className="mx-auto max-w-3xl px-5 py-16"><h1 className="text-3xl font-bold text-[#0B1F18]">Dashboard configuration required</h1><p className="mt-3 text-[#64746B]">Add the Supabase environment variables described in `.env.example` and apply the database migration.</p></section>
      </main>
    );
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return (
      <main className="bg-[#F8FAF9]"><header className="border-b border-[#E1E8E4] bg-white"><div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8"><SiteLogo /><Link href="/login" className="text-sm font-semibold text-[#0F4C3A]">Log In</Link></div></header></main>
    );
  }

  const { data: accountProfile, error: accountProfileError } = await supabase
    .from("user_profiles")
    .select("account_status")
    .eq("id", user.id)
    .maybeSingle();
  if (accountProfileError || !accountProfile) {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?error=account-status");
  }
  if (accountProfile.account_status !== "active") {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?error=account-inactive");
  }

  const [profileResult, historyResult, subscriptionResult, usageResult] = await Promise.all([
    supabase.from("user_profiles").select("full_name,account_status").eq("id", user.id).maybeSingle(),
    supabase.from("processing_history").select("id,tool_name,original_filename,status,processed_at").eq("user_id", user.id).order("processed_at", { ascending: false }).limit(100),
    supabase
      .from("subscriptions")
      .select("status, current_period_end, plan_id")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("usage_records")
      .select("units,status,recorded_at")
      .eq("user_id", user.id),
  ]);

  const subscriptionRow = subscriptionResult.data;
  const usageAvailable = !usageResult.error && Array.isArray(usageResult.data);
  const usageRows = usageAvailable ? usageResult.data : [];
  const planResult = subscriptionRow?.plan_id
    ? await supabase
        .from("subscription_plans")
        .select("slug, monthly_limit")
        .eq("id", subscriptionRow.plan_id)
        .maybeSingle()
    : { data: null, error: null };
  const freePlanResult = await supabase
    .from("subscription_plans")
    .select("monthly_limit")
    .eq("slug", "free")
    .eq("is_active", true)
    .maybeSingle();
  const entitlementAvailable =
    !subscriptionResult.error
    && !planResult.error
    && !freePlanResult.error;
  const historyAvailable = !historyResult.error && Array.isArray(historyResult.data);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const used = usageRows.reduce((total, row) => {
    const recordedAt = new Date(row.recorded_at);
    if (row.status === "completed" && recordedAt >= monthStart) return total + row.units;
    if (row.status === "pending") return total + row.units;
    return total;
  }, 0);
  const entitlement = deriveSubscriptionEntitlement({
    subscriptionStatus: subscriptionRow?.status,
    planSlug: planResult.data?.slug ?? null,
    monthlyLimit: planResult.data?.monthly_limit ?? null,
    freeMonthlyLimit: freePlanResult.data?.monthly_limit ?? null,
    currentPeriodEnd: subscriptionRow?.current_period_end,
  });

  return (
    <main className="bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8">
          <SiteLogo />
          <Link href="/tools" className="text-sm font-semibold text-[#0F4C3A]">All Tools</Link>
        </div>
      </header>
      <DashboardClient
        profile={profileResult.data}
        email={user.email ?? null}
        history={historyResult.data ?? []}
        subscription={subscriptionRow ? {
          status: subscriptionRow.status,
          current_period_end: subscriptionRow.current_period_end,
          plan_slug: planResult.data?.slug ?? null,
          monthly_limit: planResult.data?.monthly_limit ?? null,
        } : null}
        usage={{
          used,
          limit: entitlement.monthlyLimit,
          unlimited: entitlement.unlimited,
          available: usageAvailable,
        }}
        entitlementAvailable={entitlementAvailable}
        profileAvailable={!profileResult.error && !!profileResult.data}
        historyAvailable={historyAvailable}
      />
    </main>
  );
}
