export const membershipPlans = {
  pro: {
    name: "Pro Membership",
    price: "Price not configured",
    description: "Pro-specific limits and paid benefits are not currently configured.",
    availability: "Not available",
    benefits: [
      "Personal account and processing history",
      "Access to PDFOrbit's browser-side tool set",
    ],
    unavailable: [
      "Pro-only tool access",
      "Approved Pro pricing",
      "Payment activation",
      "Verified Pro usage limits",
    ],
    setupNotice: "Pro-specific benefits, usage limits, and payment rules still need to be configured.",
  },
  premium: {
    name: "Premium Membership",
    price: "Price not configured",
    description: "Premium has no approved paid benefits or activation state yet.",
    availability: "Not available",
    benefits: [
      "Personal account and processing history",
      "Access to PDFOrbit's browser-side tool set",
    ],
    unavailable: [
      "Verified unlimited usage",
      "Approved Premium pricing",
      "Payment activation",
      "Paid-feature access",
    ],
    setupNotice: "Premium is a placeholder in the database. It must not be activated without an approved server-side entitlement and payment implementation.",
  },
} as const;

export type MembershipPlanSlug = keyof typeof membershipPlans;
