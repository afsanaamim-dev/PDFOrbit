import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";
import SmartFeatureWorkspace from "@/components/SmartFeatureWorkspace";
import { getSmartFeature, SMART_FEATURES } from "@/lib/smart-features";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return SMART_FEATURES.map((feature) => ({ slug: feature.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const feature = getSmartFeature(slug);
  if (!feature) return {};
  return {
    title: `${feature.name} - PDFOrbit Smart Feature`,
    description: feature.description,
  };
}

export default async function SmartFeaturePage({ params }: Props) {
  const { slug } = await params;
  const feature = getSmartFeature(slug);
  if (!feature) notFound();

  return (
    <main className="min-h-screen bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-4 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <SiteLogo />
            <div className="flex items-center gap-2 text-sm text-[#64746B]">
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <ChevronRight size={15} />
              <span className="font-medium text-[#0F4C3A]">{feature.name}</span>
            </div>
          </div>
        </div>
      </header>
      <SmartFeatureWorkspace feature={feature} />
    </main>
  );
}
