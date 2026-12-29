import Link from "next/link";
import { BookOpen } from "lucide-react";

export default function SiteLogo() {
  return (
    <Link href="/" className="flex items-center gap-2">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F4C3A]">
        <BookOpen className="relative z-10 h-6 w-6 text-white" />
        <svg
          viewBox="0 0 48 48"
          className="absolute inset-0 h-full w-full"
          fill="none"
          aria-hidden="true"
        >
          <ellipse
            cx="24"
            cy="24"
            rx="21"
            ry="12"
            transform="rotate(-38 24 24)"
            stroke="white"
            strokeWidth="1.5"
            opacity="0.9"
          />
          <circle cx="40" cy="9" r="2.5" fill="white" />
        </svg>
      </div>

      <span className="text-2xl font-bold tracking-tight text-[#0F4C3A]">
        PDFOrbit
      </span>
    </Link>
  );
}
