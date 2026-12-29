import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";
import { membershipPlans } from "@/lib/membership-plans";

export const metadata: Metadata = {
  title: "Membership",
  description: "Compare PDFOrbit Pro and Premium membership plans.",
  robots: { index: true, follow: true },
};

const plans = Object.entries(membershipPlans);

export default function MembershipPage() {
  return (
    <main className="bg-[#F8FAF9]">
      <section className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <SiteLogo />
            <div className="flex items-center gap-2 text-sm text-[#64746B]">
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <ChevronRight size={15} />
              <span className="font-medium text-[#0F4C3A]">Membership</span>
            </div>
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Membership</p>
          <h1 className="mt-3 text-4xl font-bold text-[#0B1F18]">Choose the right membership</h1>
          <p className="mt-3 max-w-2xl leading-7 text-[#64746B]">
            Review the available plan information. Neither paid plan is currently active or configurable, and continuing does not charge or activate a membership.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-12 lg:px-8">
        <div className="grid gap-6 md:grid-cols-2">
          {plans.map(([slug, plan]) => (
            <article key={plan.name} className="rounded-2xl border border-[#E1E8E4] bg-white p-7">
              <h2 className="text-xl font-bold text-[#0B1F18]">{plan.name}</h2>
              <p className="mt-3 text-2xl font-bold text-[#0F4C3A]">{plan.price}</p>
              <p className="mt-2 inline-flex rounded-full bg-[#FFF7E8] px-3 py-1 text-xs font-bold text-[#77551D]">{plan.availability}</p>
              <p className="mt-3 text-sm leading-6 text-[#64746B]">{plan.description}</p>
              <ul className="mt-5 space-y-3 text-sm text-[#64746B]">
                {plan.benefits.map((feature) => <li key={feature}>• {feature}</li>)}
              </ul>
              <h3 className="mt-5 text-sm font-bold text-[#0B1F18]">Not currently available</h3>
              <ul className="mt-2 space-y-2 text-sm text-[#64746B]">
                {plan.unavailable.map((feature) => <li key={feature}>• {feature}</li>)}
              </ul>
              <p className="mt-4 text-sm leading-6 text-[#64746B]">{plan.setupNotice}</p>
              <Link
                href={`/membership/checkout/${slug}`}
                className="mt-6 block rounded-lg bg-[#0F4C3A] px-5 py-3 text-center text-sm font-bold text-white"
              >
                Continue
              </Link>
            </article>
          ))}
        </div>

      </section>
    </main>
  );
}
