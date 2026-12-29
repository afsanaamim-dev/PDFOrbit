import Link from "next/link";
import SiteLogo from "@/components/SiteLogo";

type Section = { heading: string; paragraphs: string[] };

export default function InfoPage({
  title,
  eyebrow,
  sections,
}: {
  title: string;
  eyebrow: string;
  sections: Section[];
}) {
  return (
    <main className="bg-[#F8FAF9]">
      <header className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 lg:px-8">
          <SiteLogo />
          <Link href="/tools" className="rounded-lg px-4 py-2 text-sm font-semibold text-[#0F4C3A] hover:bg-[#EAF3EE]">
            All Tools
          </Link>
        </div>
      </header>
      <section className="mx-auto max-w-4xl px-5 py-12 lg:px-8 lg:py-16">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">{eyebrow}</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#0B1F18]">{title}</h1>
        <div className="mt-8 space-y-5">
          {sections.map((section) => (
            <article key={section.heading} className="rounded-2xl border border-[#E1E8E4] bg-white p-6">
              <h2 className="text-lg font-bold text-[#0B1F18]">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="mt-3 leading-7 text-[#64746B]">{paragraph}</p>
              ))}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
