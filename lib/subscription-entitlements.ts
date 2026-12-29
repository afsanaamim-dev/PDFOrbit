export type SubscriptionEntitlement = {
  slug: "free" | "pro" | "premium";
  status: "free" | "active" | "trialing" | "past_due" | "cancelled";
  entitled: boolean;
  unlimited: boolean;
  monthlyLimit: number | null;
};

export function deriveSubscriptionEntitlement(input: {
  subscriptionStatus?: string | null;
  planSlug?: string | null;
  monthlyLimit?: number | null;
  freeMonthlyLimit?: number | null;
  currentPeriodEnd?: string | null;
  now?: Date;
}): SubscriptionEntitlement {
  const now = input.now ?? new Date();
  const rawStatus = input.subscriptionStatus?.toLowerCase();
  const status =
    rawStatus === "active"
    || rawStatus === "trialing"
    || rawStatus === "past_due"
    || rawStatus === "cancelled"
      ? rawStatus
      : "free";
  const periodExpired = !!input.currentPeriodEnd
    && Number.isFinite(new Date(input.currentPeriodEnd).getTime())
    && new Date(input.currentPeriodEnd).getTime() < now.getTime();
  const planSlug =
    input.planSlug === "premium"
      ? "premium"
      : input.planSlug === "pro"
        ? "pro"
        : "free";
  const paidStatus = (status === "active" || status === "trialing") && !periodExpired;

  if (planSlug === "free" || !paidStatus) {
    const freeLimit = input.freeMonthlyLimit;
    return {
      slug: "free",
      status,
      entitled: false,
      unlimited: false,
      monthlyLimit:
        typeof freeLimit === "number" && Number.isFinite(freeLimit) && freeLimit >= 0
          ? freeLimit
          : 50,
    };
  }

  if (typeof input.monthlyLimit === "number"
    && Number.isFinite(input.monthlyLimit)
    && input.monthlyLimit >= 0) {
    return {
      slug: planSlug,
      status,
      entitled: true,
      unlimited: false,
      monthlyLimit: input.monthlyLimit,
    };
  }

  return {
    slug: planSlug,
    status,
    entitled: true,
    unlimited: true,
    monthlyLimit: null,
  };
}
