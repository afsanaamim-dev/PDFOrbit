"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Menu, Search, X } from "lucide-react";
import SiteLogo from "@/components/SiteLogo";
import { PDF_TOOLS } from "@/lib/tools";

export default function ToolsHeader({ showSearch = false }: { showSearch?: boolean }) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMessage, setSearchMessage] = useState("");
  const matches = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return PDF_TOOLS
      .filter((tool) =>
        tool.name.toLowerCase().includes(query)
        || tool.description.toLowerCase().includes(query)
        || tool.category.toLowerCase().includes(query),
      )
      .slice(0, 8);
  }, [searchQuery]);

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchQuery.trim();
    if (!query) {
      setSearchMessage("Enter a PDF tool name.");
      return;
    }
    const firstMatch = matches[0];
    if (!firstMatch) {
      setSearchMessage("No PDF tool matched your search.");
      return;
    }
    setSearchMessage("");
    router.push(`/tools/${firstMatch.slug}`);
  }

  const searchControl = (
    <form onSubmit={submitSearch} className="relative w-full">
      <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64746B]" />
      <input
        type="search"
        value={searchQuery}
        onChange={(event) => {
          setSearchQuery(event.currentTarget.value);
          setSearchMessage("");
        }}
        placeholder="Search PDF tools..."
        aria-label="Search PDF tools"
        className="w-full rounded-lg border border-[#D9E3DE] bg-white py-2.5 pl-10 pr-9 text-sm text-[#0B1F18] outline-none focus:border-[#0F4C3A]"
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => {
            setSearchQuery("");
            setSearchMessage("");
          }}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#64746B] hover:bg-[#EAF3EE]"
        >
          <X size={15} />
        </button>
      )}
      {searchQuery && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-[#E1E8E4] bg-white shadow-lg">
          {matches.length > 0 ? (
            matches.map((tool) => (
              <Link
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                onClick={() => setSearchQuery("")}
                className="block border-b border-[#F0F4F2] px-3 py-2.5 text-sm text-[#0B1F18] last:border-b-0 hover:bg-[#EAF3EE]"
              >
                <span className="font-semibold text-[#0F4C3A]">{tool.name}</span>
                <span className="mt-0.5 block text-xs text-[#64746B]">{tool.category}</span>
              </Link>
            ))
          ) : (
            <p className="px-3 py-3 text-sm text-[#64746B]">No PDF tools matched your search.</p>
          )}
        </div>
      )}
      {searchMessage && (
        <p role="alert" className="absolute left-0 top-full mt-1 text-xs text-[#B52F2F]">{searchMessage}</p>
      )}
    </form>
  );

  return (
    <header className="sticky top-0 z-50 border-b border-[#E1E8E4] bg-white">
      <div className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between px-5 lg:px-8">
        <SiteLogo />

        <nav className="hidden items-center gap-8 md:flex">
          <Link href="/tools" className="text-sm font-semibold text-[#0F4C3A]">All Tools</Link>
          <Link href="/#features" className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]">Features</Link>
          <Link href="/#privacy" className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]">Privacy</Link>
          <Link href="/#faq" className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]">FAQ</Link>
          <Link href="/membership" className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]">Membership</Link>
        </nav>

        {showSearch && (
          <div className="hidden w-[220px] lg:block">{searchControl}</div>
        )}

        <div className="hidden items-center gap-3 md:flex">
          <Link href="/login" className="rounded-lg px-4 py-2.5 text-sm font-semibold text-[#0F4C3A] transition hover:bg-[#EAF3EE]">Log In</Link>
          <Link href="/signup" className="rounded-lg bg-[#0F4C3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B3D2E]">Sign Up</Link>
        </div>

        <details className="relative md:hidden">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-lg text-[#0F4C3A] hover:bg-[#EAF3EE]">
            <Menu size={23} />
          </summary>
          <div className="absolute right-0 top-12 w-56 rounded-xl border border-[#E1E8E4] bg-white p-3 shadow-lg">
            <div className="flex flex-col gap-1">
              <Link href="/tools" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-[#0F4C3A]">All Tools</Link>
              <Link href="/#features" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">Features</Link>
              <Link href="/#privacy" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">Privacy</Link>
              <Link href="/#faq" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">FAQ</Link>
              <Link href="/membership" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">Membership</Link>
              <div className="my-1 border-t border-[#E1E8E4]" />
              <Link href="/login" className="rounded-lg px-3 py-2.5 text-sm text-[#0F4C3A] hover:bg-[#EAF3EE]">Log In</Link>
              <Link href="/signup" className="rounded-lg bg-[#0F4C3A] px-3 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#0B3D2E]">Sign Up</Link>
            </div>
          </div>
        </details>
      </div>
      {showSearch && (
        <div className="border-t border-[#E1E8E4] px-5 py-3 lg:hidden">
          {searchControl}
        </div>
      )}
    </header>
  );
}
