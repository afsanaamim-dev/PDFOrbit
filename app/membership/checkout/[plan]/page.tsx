import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";
import { membershipPlans, type MembershipPlanSlug } from "@/lib/membership-plans";

export const metadata: Metadata = {
  title: "Membership checkout",
  description: "Review your selected PDFOrbit membership plan.",
  robots: { index: false, follow: false },
};

export const instant = false;

export function generateStaticParams() {
  return Object.keys(membershipPlans).map((plan) => ({ plan }));
}

export default async function MembershipCheckoutPage({
  params,
}: {
  params: Promise<{ plan: string }>;
}) {
  const { plan: planSlug } = await params;
  if (!Object.hasOwn(membershipPlans, planSlug)) notFound();

  const plan = membershipPlans[planSlug as MembershipPlanSlug];

  return (
    <main className="bg-[#F8FAF9]">
      <section className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <SiteLogo />
            <div className="flex items-center gap-2 text-sm text-[#64746B]">
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <ChevronRight size={15} />
              <Link href="/membership" className="hover:text-[#0F4C3A]">Membership</Link>
              <ChevronRight size={15} />
              <span className="font-medium text-[#0F4C3A]">Checkout</span>
            </div>
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Membership checkout</p>
          <h1 className="mt-3 text-4xl font-bold text-[#0B1F18]">{plan.name}</h1>
          <p className="mt-3 max-w-2xl leading-7 text-[#64746B]">
            Review the selected plan and its verified setup status. This page does not collect payment, create a checkout session or activate a subscription.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-6 px-5 py-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:px-8">
        <article className="rounded-2xl border border-[#E1E8E4] bg-white p-7">
          <h2 className="text-xl font-bold text-[#0B1F18]">Selected membership</h2>
          <p className="mt-4 text-sm text-[#64746B]">Plan</p>
          <p className="mt-1 text-lg font-bold text-[#0B1F18]">{plan.name}</p>
          <p className="mt-4 text-sm text-[#64746B]">Amount</p>
          <p className="mt-1 text-2xl font-bold text-[#0F4C3A]">{plan.price}</p>
          <h3 className="mt-6 font-bold text-[#0B1F18]">Benefits and features</h3>
          <ul className="mt-3 space-y-3 text-sm leading-6 text-[#64746B]">
            {plan.benefits.map((benefit) => <li key={benefit}>• {benefit}</li>)}
          </ul>
          <h3 className="mt-6 font-bold text-[#0B1F18]">Not currently available</h3>
          <ul className="mt-3 space-y-3 text-sm leading-6 text-[#64746B]">
            {plan.unavailable.map((benefit) => <li key={benefit}>• {benefit}</li>)}
          </ul>
          <p className="mt-4 text-sm leading-6 text-[#64746B]">{plan.setupNotice}</p>
        </article>

        <article className="rounded-2xl border border-[#E1E8E4] bg-white p-7">
          <h2 className="text-xl font-bold text-[#0B1F18]">Payment instructions</h2>
          <div className="mt-4 rounded-xl border border-[#E1E8E4] bg-[#F8FAF9] p-5">
            <p className="font-semibold text-[#0B1F18]">Payment provider not configured</p>
            <p className="mt-2 text-sm leading-6 text-[#64746B]">
              No payment options are available yet. A future integration will require an approved plan price, server-side checkout-session creation, signed webhook verification, idempotency protection, subscription activation/renewal/cancellation/refund handling, and audit logging.
            </p>
          </div>
          <p className="mt-4 text-sm leading-6 text-[#64746B]">
            Nothing will be charged, and this visit will not change your account membership.
          </p>
          <Link
            href="/membership"
            className="mt-6 block rounded-lg border border-[#0F4C3A] px-5 py-3 text-center text-sm font-bold text-[#0F4C3A]"
          >
            Back to Membership
          </Link>
        </article>
      </section>
    </main>
  );
}
