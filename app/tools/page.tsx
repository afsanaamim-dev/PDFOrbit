
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Files,
  Scissors,
  Minimize2,
  Image,
  RotateCw,
  FileImage,
  ShieldCheck,
  Zap,
  Menu,
  ChevronRight,
  MonitorSmartphone,
  Wrench,
  Layers,
  ScanLine,
  Trash2,
  FileOutput,
  FileText,
  Presentation,
  FileSpreadsheet,
  Pencil,
  Droplet,
  Hash,
  Crop,
  ClipboardList,
  PenLine,
  Lock,
  Unlock,
  Languages,
  Search,
  X,
  Globe,
  Shield,
  ScanText,
  Brain,
  GraduationCap,
  GitCompareArrows,
  Workflow,
  BadgeCheck,
  Accessibility,
  SearchCheck,
  Lightbulb,
  FileStack,
  FolderOpen,
  type LucideIcon,
} from "lucide-react";
import { getTool } from "@/lib/tools";
import SiteLogo from "@/components/SiteLogo";

type Category =
  | "Organize PDF"
  | "Optimize PDF"
  | "Convert PDF"
  | "Edit PDF"
  | "PDF Security"
  | "PDF Intelligence"
  | "Smart Tools";

type Tool = {
  name: string;
  description: string;
  category: Category;
  icon: LucideIcon;
  href?: string;
};

const categories = [
  "All",
  "Organize PDF",
  "Optimize PDF",
  "Convert PDF",
  "Edit PDF",
  "PDF Security",
  "PDF Intelligence",
  "Smart Tools",
];

const tools: Tool[] = [
  // ORGANIZE PDF
  {
    name: "Merge PDF",
    description: "Combine multiple PDF files into one document.",
    category: "Organize PDF",
    icon: Files,
  },
  {
    name: "Split PDF",
    description: "Separate one PDF into multiple files.",
    category: "Organize PDF",
    icon: Scissors,
  },
  {
    name: "Organize PDF",
    description: "Rearrange and organize your PDF pages.",
    category: "Organize PDF",
    icon: Layers,
  },
  {
    name: "Scan to PDF",
    description: "Turn scanned documents into PDF files.",
    category: "Organize PDF",
    icon: ScanLine,
  },
  {
    name: "Delete PDF Pages",
    description: "Remove unwanted pages from a PDF.",
    category: "Organize PDF",
    icon: Trash2,
  },
  {
    name: "Extract PDF Pages",
    description: "Extract selected pages from a PDF.",
    category: "Organize PDF",
    icon: FileOutput,
  },

  // OPTIMIZE PDF
  {
    name: "Compress PDF",
    description: "Reduce PDF file size while maintaining quality.",
    category: "Optimize PDF",
    icon: Minimize2,
  },
  {
    name: "Repair PDF",
    description: "Try to fix damaged or corrupted PDF files.",
    category: "Optimize PDF",
    icon: Wrench,
  },

  // CONVERT PDF
  {
    name: "PDF to Word",
    description: "Convert PDF documents into Word files.",
    category: "Convert PDF",
    icon: FileText,
  },
  {
    name: "Word to PDF",
    description: "Convert Word documents into PDF files.",
    category: "Convert PDF",
    icon: FileOutput,
  },
  {
    name: "PDF to PowerPoint",
    description: "Convert PDF pages into PowerPoint slides.",
    category: "Convert PDF",
    icon: Presentation,
  },
  {
    name: "PowerPoint to PDF",
    description: "Convert presentations into PDF files.",
    category: "Convert PDF",
    icon: FileOutput,
  },
  {
    name: "PDF to Excel",
    description: "Convert PDF tables into Excel spreadsheets.",
    category: "Convert PDF",
    icon: FileSpreadsheet,
  },
  {
    name: "Excel to PDF",
    description: "Convert Excel spreadsheets into PDF files.",
    category: "Convert PDF",
    icon: FileOutput,
  },
  {
    name: "PDF to JPG",
    description: "Convert PDF pages into JPG images.",
    category: "Convert PDF",
    icon: Image,
  },
  {
    name: "JPG to PDF",
    description: "Convert JPG images into a PDF document.",
    category: "Convert PDF",
    icon: FileImage,
  },
  {
    name: "HTML to PDF",
    description: "Convert supported static HTML locally; scripts and remote resources are not supported.",
    category: "Convert PDF",
    icon: Globe,
  },

  // EDIT PDF
  {
    name: "Edit PDF",
    description: "Add text and make changes to PDF documents.",
    category: "Edit PDF",
    icon: Pencil,
  },
  {
    name: "Watermark PDF",
    description: "Add a watermark to protect your PDF.",
    category: "Edit PDF",
    icon: Droplet,
  },
  {
    name: "Rotate PDF",
    description: "Rotate PDF pages to the correct direction.",
    category: "Edit PDF",
    icon: RotateCw,
  },
  {
    name: "Page Numbers",
    description: "Add page numbers to your PDF document.",
    category: "Edit PDF",
    icon: Hash,
  },
  {
    name: "Crop PDF",
    description: "Crop PDF pages to remove unwanted margins.",
    category: "Edit PDF",
    icon: Crop,
  },
  {
    name: "PDF Forms",
    description: "Work with forms inside PDF documents.",
    category: "Edit PDF",
    icon: ClipboardList,
  },

  // PDF SECURITY
  {
    name: "Sign PDF",
    description: "Add your signature to a PDF document.",
    category: "PDF Security",
    icon: PenLine,
  },
  {
    name: "Protect PDF",
    description: "Add password protection to your PDF.",
    category: "PDF Security",
    icon: Lock,
  },
  {
    name: "Unlock PDF",
    description: "Remove password protection from a PDF.",
    category: "PDF Security",
    icon: Unlock,
  },

  // PDF INTELLIGENCE
  {
    name: "AI Summarizer",
    description: "Get a shorter summary of long PDF documents.",
    category: "PDF Intelligence",
    icon: Zap,
  },
  {
    name: "Translate PDF",
    description: "Translate PDF document content into another language.",
    category: "PDF Intelligence",
    icon: Languages,
  },
];

const smartFeatures: Tool[] = [
  {
    name: "Privacy & Security Center",
    description: "Inspect metadata and create a sanitized PDF copy.",
    category: "Smart Tools",
    icon: Shield,
    href: "/smart/privacy-security-center",
  },
  {
    name: "Bangla & English OCR",
    description: "Extract scanned text locally with page references.",
    category: "Smart Tools",
    icon: ScanText,
    href: "/smart/bangla-english-ocr",
  },
  {
    name: "Smart AI PDF Assistant",
    description: "Summarize, explain, and generate document questions locally.",
    category: "Smart Tools",
    icon: Brain,
    href: "/smart/ai-pdf-assistant",
  },
  {
    name: "Student Document Workspace",
    description: "Organize files into folders and searchable study tags.",
    category: "Smart Tools",
    icon: GraduationCap,
    href: "/smart/student-workspace",
  },
  {
    name: "Batch PDF Processing",
    description: "Process multiple PDFs and download text results together.",
    category: "Smart Tools",
    icon: FileStack,
    href: "/smart/batch-processing",
  },
  {
    name: "Smart PDF Comparison",
    description: "Compare text, additions, removals, and page locations.",
    category: "Smart Tools",
    icon: GitCompareArrows,
    href: "/smart/pdf-comparison",
  },
  {
    name: "Custom PDF Workflows",
    description: "Save and run ordered PDF operations on your device.",
    category: "Smart Tools",
    icon: Workflow,
    href: "/smart/custom-workflows",
  },
  {
    name: "Smart Quality Checker",
    description: "Find blank, duplicate, rotated, and sparse PDF pages.",
    category: "Smart Tools",
    icon: BadgeCheck,
    href: "/smart/quality-checker",
  },
  {
    name: "PDF Accessibility Checker",
    description: "Review structure, bookmarks, and detectable accessibility risks.",
    category: "Smart Tools",
    icon: Accessibility,
    href: "/smart/accessibility-checker",
  },
  {
    name: "Cross-PDF Knowledge Search",
    description: "Search text across several PDFs with page references.",
    category: "Smart Tools",
    icon: SearchCheck,
    href: "/smart/cross-pdf-search",
  },
  {
    name: "PDF Intelligence & Insights",
    description: "Extract dates, names, emails, headings, and document type.",
    category: "Smart Tools",
    icon: Lightbulb,
    href: "/smart/document-insights",
  },
];

function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-[#E1E8E4] bg-white">
      <div className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between px-5 lg:px-8">
        <SiteLogo />

        <nav className="hidden items-center gap-8 md:flex">
          <Link
            href="/tools"
            className="text-sm font-semibold text-[#0F4C3A]"
          >
            All Tools
          </Link>
          <Link
            href="/#features"
            className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]"
          >
            Features
          </Link>
          <Link
            href="/#privacy"
            className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]"
          >
            Privacy
          </Link>
          <Link
            href="/#faq"
            className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]"
          >
            FAQ
          </Link>
          <Link href="/membership" className="text-sm font-medium text-[#64746B] transition hover:text-[#0F4C3A]">
            Membership
          </Link>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/login"
            className="rounded-lg px-4 py-2.5 text-sm font-semibold text-[#0F4C3A] transition hover:bg-[#EAF3EE]"
          >
            Log In
          </Link>
          <Link
            href="/signup"
            className="rounded-lg bg-[#0F4C3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B3D2E]"
          >
            Sign Up
          </Link>
        </div>

        <details className="relative md:hidden">
          <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-lg text-[#0F4C3A] hover:bg-[#EAF3EE]">
            <Menu size={23} />
          </summary>

          <div className="absolute right-0 top-12 w-56 rounded-xl border border-[#E1E8E4] bg-white p-3 shadow-lg">
            <div className="flex flex-col gap-1">
              <Link href="/tools" className="rounded-lg px-3 py-2.5 text-sm font-semibold text-[#0F4C3A]">
                All Tools
              </Link>
              <Link href="/#features" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">
                Features
              </Link>
              <Link href="/#privacy" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">
                Privacy
              </Link>
              <Link href="/#faq" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">
                FAQ
              </Link>
              <Link href="/membership" className="rounded-lg px-3 py-2.5 text-sm text-[#64746B] hover:bg-[#EAF3EE]">
                Membership
              </Link>
              <div className="my-1 border-t border-[#E1E8E4]" />
              <Link href="/login" className="rounded-lg px-3 py-2.5 text-sm text-[#0F4C3A] hover:bg-[#EAF3EE]">
                Log In
              </Link>
              <Link href="/signup" className="rounded-lg bg-[#0F4C3A] px-3 py-2.5 text-center text-sm font-semibold text-white hover:bg-[#0B3D2E]">
                Sign Up
              </Link>
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}

export default function ToolsPage() {
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const filteredTools = useMemo(() => {
    const allItems = [...tools, ...smartFeatures];
    return allItems.filter((tool) => {
      const matchesCategory =
        activeCategory === "All"
        || (activeCategory === "Smart Tools" && tool.category === "Smart Tools")
        || tool.category === activeCategory;

      const query = searchQuery.trim().toLowerCase();

      const matchesSearch =
        !query ||
        tool.name.toLowerCase().includes(query) ||
        tool.description.toLowerCase().includes(query) ||
        tool.category.toLowerCase().includes(query);

      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, searchQuery]);

  return (
    <main className="bg-white">
      <Navbar />

      {/* PAGE INTRO */}
      <section className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1320px] px-4 py-5 sm:px-5 lg:px-6 lg:py-6">
          <div className="mb-2 flex items-center gap-2 text-sm text-[#64746B]">
            <Link href="/" className="transition hover:text-[#0F4C3A]">
              Home
            </Link>
            <ChevronRight size={15} />
            <span className="font-medium text-[#0F4C3A]">All Tools</span>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-3xl font-bold tracking-tight text-[#0B1F18] sm:text-4xl lg:text-[44px]">
                Every PDF Tool In <span className="text-[#0F4C3A]">One Place.</span>
              </h1>

              <p className="mt-1 text-sm leading-6 text-[#64746B]">
                Find the right tool for your document.
              </p>
            </div>

            <div className="relative w-full lg:w-[320px] lg:shrink-0">
              <Search
                size={18}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64746B]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search PDF tools..."
                className="h-11 w-full rounded-lg border border-[#E1E8E4] bg-white pl-10 pr-10 text-sm text-[#0B1F18] outline-none transition placeholder:text-[#9AA79F] focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64746B] hover:text-[#0F4C3A]"
                >
                  <X size={17} />
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[#64746B]">
            <span className="flex items-center gap-2">
              <ShieldCheck size={17} className="text-[#0F4C3A]" />
              Privacy-focused
            </span>
            <span className="text-[#E1E8E4]">|</span>
            <span className="flex items-center gap-2">
              <Zap size={17} className="text-[#0F4C3A]" />
              Easy to use
            </span>
            <span className="text-[#E1E8E4]">|</span>
            <span className="flex items-center gap-2">
              <MonitorSmartphone size={17} className="text-[#0F4C3A]" />
              Works across devices
            </span>
          </div>
        </div>
      </section>

      {/* TOOLS SECTION */}
      <section className="mx-auto max-w-[1320px] px-4 py-5 sm:px-5 lg:px-6 lg:py-7">
        {/* CATEGORY FILTERS */}
        <div className="mb-5 min-w-0">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.15em] text-[#64746B]">
            Browse by Category
          </p>

          <div className="flex gap-2 overflow-x-auto pb-2">
            {categories.map((category) => (
              <button
                key={category}
                onClick={() => setActiveCategory(category)}
                className={`shrink-0 rounded-lg border px-4 py-2.5 text-sm font-semibold transition ${
                  activeCategory === category
                    ? "border-[#0F4C3A] bg-[#0F4C3A] text-white"
                    : "border-[#E1E8E4] bg-white text-[#64746B] hover:border-[#0F4C3A] hover:text-[#0F4C3A]"
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        {/* UNIFIED TOOL COLLECTION */}
        {filteredTools.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTools.map((tool) => {
              const Icon = tool.icon;
              const slug = tool.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
              const status = "href" in tool ? undefined : getTool(slug)?.status;
              const href: string = "href" in tool && typeof tool.href === "string"
                ? tool.href
                : `/tools/${slug}`;
              return (
                <Link
                  key={tool.name}
                  href={href}
                  className="group rounded-xl border border-[#E1E8E4] bg-white p-5 transition duration-200 hover:-translate-y-1 hover:border-[#0F4C3A]/40 hover:shadow-[0_8px_24px_rgba(15,76,58,0.07)]"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF3EE] text-[#0F4C3A] transition group-hover:bg-[#0F4C3A] group-hover:text-white">
                    <Icon size={23} strokeWidth={1.9} />
                  </div>
                  <h3 className="mt-5 text-base font-bold text-[#0B1F18]">{tool.name}</h3>
                  <p className="mt-2 min-h-[44px] text-sm leading-6 text-[#64746B]">{tool.description}</p>
                  {status === "unsupported" && (
                    <span className="mt-3 inline-flex rounded-full bg-[#FDECEC] px-2.5 py-1 text-[11px] font-bold text-[#B52F2F]">
                      Unavailable
                    </span>
                  )}
                  <div className="mt-5 flex items-center justify-between border-t border-[#E1E8E4] pt-4">
                    <span className="text-xs font-medium text-[#64746B]">{tool.category}</span>
                    <span className="flex items-center gap-1 text-xs font-semibold text-[#0F4C3A]">
                      Explore Tool
                      <ChevronRight size={15} className="transition group-hover:translate-x-1" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#E1E8E4] px-5 py-16 text-center">
            <FolderOpen size={36} className="mx-auto text-[#64746B]" />
            <h3 className="mt-4 text-lg font-bold text-[#0B1F18]">No tools found</h3>
            <p className="mt-2 text-sm text-[#64746B]">Try another search term or select a different category.</p>
            <button type="button" onClick={() => { setSearchQuery(""); setActiveCategory("All"); }} className="mt-5 rounded-lg bg-[#0F4C3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B3D2E]">View All Tools</button>
          </div>
        )}
      </section>
    </main>
  );
}
