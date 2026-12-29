"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import SiteLogo from "@/components/SiteLogo";

function HomeFooter() {
  return (
    <footer className="border-t border-[#E1E8E4] bg-white">
      <div className="mx-auto max-w-7xl px-6 py-14">
        <div className="grid gap-10 md:grid-cols-3">
          <div>
            <SiteLogo />
            <p className="mt-4 max-w-sm leading-7 text-[#64746B]">
              Private by Architecture. Simple by Design.
              A privacy-focused PDF toolkit for everyone.
            </p>
          </div>

          <div>
            <h3 className="font-bold text-[#0B1F18]">Quick Links</h3>
            <div className="mt-5 flex flex-col gap-3 text-sm text-[#64746B]">
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <a href="#features" className="hover:text-[#0F4C3A]">Features</a>
              <Link href="/about" className="hover:text-[#0F4C3A]">About</Link>
              <Link href="/privacy" className="hover:text-[#0F4C3A]">Privacy Policy</Link>
              <Link href="/terms" className="hover:text-[#0F4C3A]">Terms</Link>
              <Link href="/faq" className="hover:text-[#0F4C3A]">FAQ</Link>
              <Link href="/contact" className="hover:text-[#0F4C3A]">Contact</Link>
              <Link href="/membership" className="hover:text-[#0F4C3A]">Membership</Link>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-[#0B1F18]">Account</h3>
            <div className="mt-5 flex flex-col gap-3 text-sm text-[#64746B]">
              <Link href="/login" className="hover:text-[#0F4C3A]">Log In</Link>
              <Link href="/signup" className="hover:text-[#0F4C3A]">Sign Up</Link>
            </div>
          </div>
        </div>

        <div className="mt-12 border-t border-[#E1E8E4] pt-7 text-center text-sm text-[#64746B]">
          © 2026 PDFOrbit. All rights reserved.
        </div>
      </div>
    </footer>
  );
}

function ToolsFooter() {
  return (
    <footer className="border-t border-[#E1E8E4] bg-white">
      <div className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <SiteLogo />
            <p className="mt-4 max-w-sm text-sm leading-7 text-[#64746B]">
              Private by Architecture. Simple by Design.
              <br />
              A smarter and more private way to work with PDF files.
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-bold text-[#0B1F18]">
              Quick Links
            </h3>
            <div className="flex flex-col gap-3 text-sm text-[#64746B]">
              <Link href="/" className="hover:text-[#0F4C3A]">Home</Link>
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <Link href="/about" className="hover:text-[#0F4C3A]">About</Link>
              <Link href="/privacy" className="hover:text-[#0F4C3A]">Privacy Policy</Link>
              <Link href="/terms" className="hover:text-[#0F4C3A]">Terms</Link>
              <Link href="/faq" className="hover:text-[#0F4C3A]">FAQ</Link>
              <Link href="/contact" className="hover:text-[#0F4C3A]">Contact</Link>
              <Link href="/membership" className="hover:text-[#0F4C3A]">Membership</Link>
            </div>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-bold text-[#0B1F18]">
              Account
            </h3>
            <div className="flex flex-col gap-3 text-sm text-[#64746B]">
              <Link href="/login" className="hover:text-[#0F4C3A]">Log In</Link>
              <Link href="/signup" className="hover:text-[#0F4C3A]">Sign Up</Link>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-[#E1E8E4] pt-6 text-sm text-[#64746B] sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 PDFOrbit. All rights reserved.</p>
          <p>Private by Architecture. Simple by Design.</p>
        </div>
      </div>
    </footer>
  );
}

export default function SiteFooter() {
  const pathname = usePathname();

  if (pathname === "/") return <HomeFooter />;
  if (pathname === "/tools") return <ToolsFooter />;

  return (
    <footer className="mt-auto border-t border-[#E1E8E4] bg-white">
      <div className="mx-auto max-w-[1240px] px-5 py-6 text-center text-sm text-[#64746B] lg:px-8">
        © 2026 PDFOrbit. All rights reserved.
      </div>
    </footer>
  );
}
