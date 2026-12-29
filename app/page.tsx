
"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Files,
  Scissors,
  Minimize2,
  Image,
  RotateCw,
  FileImage,
  ShieldCheck,
  Zap,
  LockKeyhole,
  ArrowRight,
  Check,
  Upload,
  Globe,
  Menu,
  ChevronRight,
  MonitorSmartphone,
  Sparkles,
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
  X,
  Shield,
  ScanText,
  Brain,
  GraduationCap,
  FileStack,
  GitCompareArrows,
  Workflow,
  BadgeCheck,
  Accessibility,
  SearchCheck,
  Lightbulb,
} from "lucide-react";
import { getTool } from "@/lib/tools";
import SiteLogo from "@/components/SiteLogo";
import {
  PDF_FILE_HANDOFF_HASH,
  clearPdfFileHandoffMarker,
  markPdfFileHandoff,
  usePdfFileHandoff,
  usePdfFileHandoffMarker,
} from "@/components/PdfFileHandoffProvider";
import { validateFiles } from "@/lib/pdf-validation";

// NAVBAR
function Navbar() {
  return (
    <nav className="sticky top-0 z-50 border-b border-[#E1E8E4] bg-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        <SiteLogo />

        <div className="hidden items-center gap-8 md:flex">
          <Link href="/tools" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
            All Tools
          </Link>
          <a href="#features" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
            Features
          </a>
          <a href="#privacy" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
            Privacy
          </a>
          <a href="#faq" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
            FAQ
          </a>
          <Link href="/membership" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
            Membership
          </Link>
        </div>

        <div className="hidden items-center gap-5 md:flex">
          <Link href="/login" className="text-sm font-semibold text-[#0F4C3A] transition hover:text-[#0B3D2E]">
            Log In
          </Link>
          <Link href="/signup" className="rounded-lg bg-[#0F4C3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B3D2E]">
            Sign Up
          </Link>
        </div>

        <details className="group relative md:hidden">
          <summary
            aria-label="Toggle navigation menu"
            className="flex cursor-pointer list-none items-center justify-center rounded-lg p-2 text-[#0F4C3A] transition hover:bg-[#EAF3EE] [&::-webkit-details-marker]:hidden"
          >
            <Menu size={25} />
          </summary>

          <div className="absolute right-0 top-14 z-50 w-60 rounded-xl border border-[#E1E8E4] bg-white p-5 shadow-lg">
            <div className="flex flex-col gap-5">
              <Link href="/tools" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
                All Tools
              </Link>
              <a href="#features" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
                Features
              </a>
              <a href="#privacy" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
                Privacy
              </a>
              <a href="#faq" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
                FAQ
              </a>
              <Link href="/membership" className="text-sm font-medium text-[#0B1F18] hover:text-[#0F4C3A]">
                Membership
              </Link>

              <div className="border-t border-[#E1E8E4] pt-4">
                <Link href="/login" className="block text-sm font-semibold text-[#0F4C3A]">
                  Log In
                </Link>
                <Link href="/signup" className="mt-4 block rounded-lg bg-[#0F4C3A] px-5 py-3 text-center text-sm font-semibold text-white hover:bg-[#0B3D2E]">
                  Sign Up
                </Link>
              </div>
            </div>
          </div>
        </details>
      </div>
    </nav>
  );
}

// ALL 28 PDF TOOLS
const tools = [
  // ORGANIZE PDF - 6 TOOLS
  {
    name: "Merge PDF",
    description: "Combine multiple PDF files into one document.",
    icon: Files,
    category: "Organize PDF",
  },
  {
    name: "Split PDF",
    description: "Separate PDF pages into individual files.",
    icon: Scissors,
    category: "Organize PDF",
  },
  {
    name: "Organize PDF",
    description: "Rearrange and organize your PDF pages.",
    icon: Layers,
    category: "Organize PDF",
  },
  {
    name: "Scan to PDF",
    description: "Turn scanned documents into PDF files.",
    icon: ScanLine,
    category: "Organize PDF",
  },
  {
    name: "Delete PDF Pages",
    description: "Remove unwanted pages from your PDF.",
    icon: Trash2,
    category: "Organize PDF",
  },
  {
    name: "Extract PDF Pages",
    description: "Extract selected pages from a PDF document.",
    icon: FileOutput,
    category: "Organize PDF",
  },

  // OPTIMIZE PDF - 2 TOOLS
  {
    name: "Compress PDF",
    description: "Reduce PDF file size while maintaining quality.",
    icon: Minimize2,
    category: "Optimize PDF",
  },
  {
    name: "Repair PDF",
    description: "Try to repair damaged or corrupted PDF files.",
    icon: Wrench,
    category: "Optimize PDF",
  },

  // CONVERT PDF - 9 TOOLS
  {
    name: "PDF to Word",
    description: "Convert PDF documents into editable Word files.",
    icon: FileText,
    category: "Convert PDF",
  },
  {
    name: "Word to PDF",
    description: "Convert Word documents into PDF files.",
    icon: FileText,
    category: "Convert PDF",
  },
  {
    name: "PDF to PowerPoint",
    description: "Convert PDF pages into PowerPoint presentations.",
    icon: Presentation,
    category: "Convert PDF",
  },
  {
    name: "PowerPoint to PDF",
    description: "Convert presentations into PDF documents.",
    icon: Presentation,
    category: "Convert PDF",
  },
  {
    name: "PDF to Excel",
    description: "Extract PDF tables into Excel spreadsheets.",
    icon: FileSpreadsheet,
    category: "Convert PDF",
  },
  {
    name: "Excel to PDF",
    description: "Convert Excel spreadsheets into PDF files.",
    icon: FileSpreadsheet,
    category: "Convert PDF",
  },
  {
    name: "PDF to JPG",
    description: "Convert PDF pages into JPG images.",
    icon: Image,
    category: "Convert PDF",
  },
  {
    name: "JPG to PDF",
    description: "Turn your images into a PDF document.",
    icon: FileImage,
    category: "Convert PDF",
  },
  {
    name: "HTML to PDF",
    description: "Convert supported static HTML locally; scripts and remote resources are not supported.",
    icon: Globe,
    category: "Convert PDF",
  },

  // EDIT PDF - 6 TOOLS
  {
    name: "Edit PDF",
    description: "Make changes and customize your PDF documents.",
    icon: Pencil,
    category: "Edit PDF",
  },
  {
    name: "Watermark PDF",
    description: "Add text or image watermarks to PDF pages.",
    icon: Droplet,
    category: "Edit PDF",
  },
  {
    name: "Rotate PDF",
    description: "Rotate PDF pages to the correct direction.",
    icon: RotateCw,
    category: "Edit PDF",
  },
  {
    name: "Page Numbers",
    description: "Add page numbers to your PDF documents.",
    icon: Hash,
    category: "Edit PDF",
  },
  {
    name: "Crop PDF",
    description: "Crop PDF pages to adjust their visible area.",
    icon: Crop,
    category: "Edit PDF",
  },
  {
    name: "PDF Forms",
    description: "Work with forms and form fields in PDF files.",
    icon: ClipboardList,
    category: "Edit PDF",
  },

  // PDF SECURITY - 3 TOOLS
  {
    name: "Sign PDF",
    description: "Add your signature to PDF documents.",
    icon: PenLine,
    category: "PDF Security",
  },
  {
    name: "Protect PDF",
    description: "Protect your PDF files with a password.",
    icon: Lock,
    category: "PDF Security",
  },
  {
    name: "Unlock PDF",
    description: "Remove password protection from supported PDFs.",
    icon: Unlock,
    category: "PDF Security",
  },

  // PDF INTELLIGENCE - 2 TOOLS
  {
    name: "AI Summarizer",
    description: "Get a quick summary of lengthy PDF documents.",
    icon: Sparkles,
    category: "PDF Intelligence",
  },
  {
    name: "Translate PDF",
    description: "Translate PDF document content into another language.",
    icon: Languages,
    category: "PDF Intelligence",
  },
];

const smartTools = [
  { name: "Privacy & Security Center", description: "Inspect metadata and redact sensitive PDF content.", icon: Shield, category: "Smart Tools", href: "/smart/privacy-security-center" },
  { name: "Bangla & English OCR", description: "Extract text from scanned Bangla and English documents.", icon: ScanText, category: "Smart Tools", href: "/smart/bangla-english-ocr" },
  { name: "Smart AI PDF Assistant", description: "Summarize documents and generate study questions.", icon: Brain, category: "Smart Tools", href: "/smart/ai-pdf-assistant" },
  { name: "Student Document Workspace", description: "Organize documents, folders, and study tags.", icon: GraduationCap, category: "Smart Tools", href: "/smart/student-workspace" },
  { name: "Batch PDF Processing", description: "Process multiple PDFs together and download results.", icon: FileStack, category: "Smart Tools", href: "/smart/batch-processing" },
  { name: "Smart PDF Comparison", description: "Compare document text and track saved versions.", icon: GitCompareArrows, category: "Smart Tools", href: "/smart/pdf-comparison" },
  { name: "Custom PDF Workflows", description: "Create and reuse ordered PDF operations.", icon: Workflow, category: "Smart Tools", href: "/smart/custom-workflows" },
  { name: "Smart Quality Checker", description: "Find blank, duplicate, rotated, and low-quality pages.", icon: BadgeCheck, category: "Smart Tools", href: "/smart/quality-checker" },
  { name: "PDF Accessibility Checker", description: "Review detectable structure and accessibility risks.", icon: Accessibility, category: "Smart Tools", href: "/smart/accessibility-checker" },
  { name: "Cross-PDF Knowledge Search", description: "Search matching text across multiple PDFs.", icon: SearchCheck, category: "Smart Tools", href: "/smart/cross-pdf-search" },
  { name: "PDF Intelligence & Insights", description: "Extract dates, names, emails, headings, and document type.", icon: Lightbulb, category: "Smart Tools", href: "/smart/document-insights" },
];

// HERO SECTION
function Hero() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { stageFiles, clearHandoff } = usePdfFileHandoff();
  const handoffHash = usePdfFileHandoffMarker();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [isNavigating, startNavigation] = useTransition();

  function addFiles(files: File[]) {
    if (files.length === 0 || isNavigating) return;
    const validationError = validateFiles(
      files,
      [".pdf", "application/pdf"],
      true,
    );
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    markPdfFileHandoff();
    clearHandoff();
    setSelectedFiles((current) => [...current, ...files]);
    setUploadError("");
  }

  function openFilePicker() {
    if (!isNavigating) fileInputRef.current?.click();
  }

  function selectTool(slug: string) {
    if (isNavigating || selectedFiles.length === 0) return;
    markPdfFileHandoff();
    stageFiles(selectedFiles, slug);
    startNavigation(() => {
      router.push(`/tools/${slug}${PDF_FILE_HANDOFF_HASH}`);
    });
  }

  const availableTools = selectedFiles.length > 0
    ? tools.filter((tool) => {
      const slug = tool.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const definition = getTool(slug);
      return Boolean(
        definition &&
        definition.status !== "unsupported" &&
        definition.acceptedTypes.some((type) => type === ".pdf" || type === "application/pdf") &&
        (selectedFiles.length === 1 || definition.multiple),
      );
    })
    : [];
  const visibleUploadError = uploadError || (
    handoffHash === PDF_FILE_HANDOFF_HASH && selectedFiles.length === 0
      ? "Your previous PDF selection is no longer available, for example after a refresh. Please choose your PDFs again."
      : ""
  );

  return (
    <section className="bg-white">
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-20 md:grid-cols-2 md:py-28">
        <div>
          <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-[#EAF3EE] px-4 py-2 text-sm font-semibold text-[#0F4C3A]">
            <ShieldCheck size={17} />
            Privacy First PDF Toolkit
          </div>

          <h1 className="text-4xl font-bold leading-tight tracking-tight text-[#0B1F18] md:text-6xl">
            Your PDFs.
            <br />
            Your Device.
            <br />
            <span className="text-[#0F4C3A]">Your Privacy.</span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-[#64746B]">
            A fast, secure and easy-to-use PDF toolkit for everyone.
            Merge, split, convert, compress and more — all in your browser.
          </p>

          <p className="mt-3 text-sm font-medium text-[#0F4C3A]">
            No account required. Your files stay on your device.
          </p>

          <div className="mt-9 flex flex-wrap gap-4">
            <a
              href="#tools"
              className="inline-flex items-center gap-3 rounded-lg bg-[#0F4C3A] px-7 py-4 font-semibold text-white transition hover:bg-[#0B3D2E]"
            >
              Explore PDF Tools
              <ArrowRight size={19} />
            </a>

            <a
              href="#privacy"
              className="inline-flex items-center gap-2 rounded-lg border border-[#E1E8E4] px-7 py-4 font-semibold text-[#0F4C3A] transition hover:bg-[#EAF3EE]"
            >
              <LockKeyhole size={18} />
              Our Privacy
            </a>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-5 text-sm text-[#64746B]">
            <span className="flex items-center gap-2">
              <Check size={17} className="text-[#168653]" />
              Free to use
            </span>
            <span className="flex items-center gap-2">
              <Check size={17} className="text-[#168653]" />
              No mandatory signup
            </span>
          </div>
        </div>

        <div className="flex justify-center">
          <div className="w-full max-w-md rounded-3xl border border-[#E1E8E4] bg-white p-8 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-[#64746B]">
                  PDFOrbit Workspace
                </p>
                <h3 className="mt-1 text-xl font-bold text-[#0B1F18]">
                  Your files, your control.
                </h3>
              </div>

              <div className="rounded-xl bg-[#EAF3EE] p-3">
                <ShieldCheck className="h-7 w-7 text-[#0F4C3A]" />
              </div>
            </div>

            {selectedFiles.length === 0 ? (
              <div
                onClick={openFilePicker}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDraggingFiles(true);
                }}
                onDragLeave={() => setDraggingFiles(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDraggingFiles(false);
                  addFiles(Array.from(event.dataTransfer.files));
                }}
                className={`mt-8 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${draggingFiles ? "border-[#0F4C3A] bg-[#EAF3EE]" : "border-[#B9D2C4] bg-[#F9FBF9] hover:border-[#0F4C3A]"}`}
              >
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EAF3EE]">
                  <Upload className="h-8 w-8 text-[#0F4C3A]" />
                </div>

                <h4 className="mt-5 text-lg font-semibold text-[#0B1F18]">
                  Select your PDF files
                </h4>
                <p className="mt-2 text-sm text-[#64746B]">
                  PDF files only. Files are processed in your browser.
                </p>

                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    openFilePicker();
                  }}
                  className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0F4C3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0B3D2E]"
                >
                  Choose
                  <ChevronRight size={17} />
                </button>
              </div>
            ) : (
              <div className="mt-8">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h4 className="text-sm font-bold text-[#0B1F18]">
                    Selected PDFs ({selectedFiles.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFiles([]);
                      setUploadError("");
                      clearHandoff();
                      clearPdfFileHandoffMarker();
                    }}
                    disabled={isNavigating}
                    className="text-xs font-semibold text-[#64746B] hover:text-[#D64545] disabled:opacity-50"
                  >
                    Clear all
                  </button>
                </div>

                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {selectedFiles.map((file, index) => (
                    <div
                      key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#E1E8E4] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B1F18]">
                          {file.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64746B]">
                          {file.size >= 1024 * 1024
                            ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                            : `${(file.size / 1024).toFixed(1)} KB`}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        disabled={isNavigating}
                        onClick={() => {
                          const remainingFiles = selectedFiles.filter((_, fileIndex) => fileIndex !== index);
                          setSelectedFiles(remainingFiles);
                          setUploadError("");
                          if (remainingFiles.length === 0) {
                            clearHandoff();
                            clearPdfFileHandoffMarker();
                          }
                        }}
                        className="shrink-0 rounded-lg p-2 text-[#64746B] hover:bg-[#FDECEC] hover:text-[#D64545] disabled:opacity-50"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={openFilePicker}
                  disabled={isNavigating}
                  className="mt-3 rounded-lg border border-[#E1E8E4] px-4 py-2 text-sm font-semibold text-[#0F4C3A] hover:bg-[#EAF3EE] disabled:opacity-50"
                >
                  Add PDFs
                </button>

                <div className="mt-5 border-t border-[#E1E8E4] pt-4">
                  <h4 className="text-sm font-bold text-[#0B1F18]">
                    Choose a PDF Tool
                  </h4>
                  {selectedFiles.length > 1 && (
                    <p className="mt-1 text-xs leading-5 text-[#64746B]">
                      Only tools that support multiple PDFs are shown.
                    </p>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {availableTools.map((tool) => {
                      const Icon = tool.icon;
                      const slug = tool.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
                      return (
                        <button
                          key={slug}
                          type="button"
                          onClick={() => selectTool(slug)}
                          disabled={isNavigating}
                          className="flex min-h-11 items-center gap-2 rounded-lg border border-[#E1E8E4] px-2.5 py-2 text-left text-xs font-semibold text-[#0F4C3A] transition hover:border-[#0F4C3A] hover:bg-[#EAF3EE] disabled:cursor-wait disabled:opacity-60"
                        >
                          <Icon size={16} className="shrink-0" />
                          <span>{tool.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                addFiles(files);
              }}
            />

            {visibleUploadError && (
              <div role="alert" className="mt-4 rounded-lg border border-[#F2CACA] bg-[#FFF4F4] px-3 py-2.5 text-sm font-medium text-[#B52F2F]">
                {visibleUploadError}
              </div>
            )}

            <div className="mt-6 flex items-center justify-center gap-2 text-sm text-[#64746B]">
              <LockKeyhole size={15} className="text-[#168653]" />
              Designed for privacy
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// FEATURES
function Features() {
  const features = [
    {
      icon: ShieldCheck,
      title: "Privacy First",
      description: "Your files stay on your device.",
    },
    {
      icon: Zap,
      title: "Fast Processing",
      description: "Process files directly in your browser.",
    },
    {
      icon: Globe,
      title: "Easy Access",
      description: "Use PDFOrbit from your browser.",
    },
    {
      icon: MonitorSmartphone,
      title: "Works Everywhere",
      description: "Designed for different screen sizes.",
    },
  ];

  return (
    <section id="features" className="border-y border-[#E1E8E4] bg-[#F9FBF9]">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 sm:grid-cols-2 lg:grid-cols-4">
        {features.map((feature) => {
          const Icon = feature.icon;

          return (
            <div key={feature.title} className="flex items-center gap-4">
              <div className="rounded-xl bg-[#EAF3EE] p-3">
                <Icon className="h-6 w-6 text-[#0F4C3A]" />
              </div>
              <div>
                <h3 className="font-semibold text-[#0B1F18]">
                  {feature.title}
                </h3>
                <p className="mt-1 text-sm text-[#64746B]">
                  {feature.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// POPULAR TOOLS SECTION WITH CATEGORY FILTERS
function ToolsSection() {
  const [activeCategory, setActiveCategory] = useState("All");

  const filterCategories = [
    "All",
    "Organize PDF",
    "Optimize PDF",
    "Convert PDF",
    "Edit PDF",
    "PDF Security",
    "PDF Intelligence",
    "Smart Tools",
  ];

  const allDiscoverableTools = [...tools, ...smartTools];
  const filteredTools =
    activeCategory === "All"
      ? allDiscoverableTools
      : activeCategory === "Smart Tools"
        ? smartTools
        : tools.filter((tool) => tool.category === activeCategory);

  return (
    <section id="tools" className="bg-white py-12 md:py-14">
      <div className="mx-auto max-w-[1400px] px-4 lg:px-6">

        {/* MAIN HEADING */}
        <h2 className="text-center text-3xl font-bold tracking-tight text-[#0F4C3A] md:text-4xl">
          POPULAR PDF TOOLS
        </h2>

        {/* CATEGORY FILTER TABS */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {filterCategories.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              aria-pressed={activeCategory === category}
              className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                activeCategory === category
                  ? "border-[#0F4C3A] bg-[#0F4C3A] text-white"
                  : "border-[#E1E8E4] bg-white text-[#64746B] hover:border-[#B9D2C4] hover:bg-[#EAF3EE] hover:text-[#0F4C3A]"
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        {/* TOOL CARDS */}
        <div className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredTools.map((tool) => {
            const Icon = tool.icon;
            const slug = tool.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
            const status = getTool(slug)?.status;
            const href: string = "href" in tool && typeof tool.href === "string"
              ? tool.href
              : `/tools/${slug}`;

            return (
              <Link
                key={tool.name}
                href={href}
                className="group rounded-xl border border-[#E1E8E4] bg-white p-4 transition hover:border-[#B9D2C4] hover:shadow-md sm:p-5"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF3EE] transition group-hover:bg-[#0F4C3A]">
                  <Icon className="h-6 w-6 text-[#0F4C3A] group-hover:text-white" />
                </div>

                <h3 className="mt-4 text-lg font-bold text-[#0B1F18]">
                  {tool.name}
                </h3>

                <p className="mt-2 text-sm leading-6 text-[#64746B]">
                  {tool.description}
                </p>
                {status === "unsupported" && (
                  <span className="mt-3 inline-flex rounded-full bg-[#FDECEC] px-2 py-1 text-[10px] font-bold text-[#B52F2F]">
                    Unavailable
                  </span>
                )}

                <div className="mt-4 flex items-center gap-2 text-sm font-semibold text-[#0F4C3A]">
                  Explore Tool
                  <ArrowRight size={16} />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// HOW IT WORKS
function HowItWorks() {
  const steps = [
    {
      number: "01",
      title: "Choose a Tool",
      description: "Select the PDF tool you need from our collection.",
    },
    {
      number: "02",
      title: "Select Your Files",
      description: "Choose the files from your device.",
    },
    {
      number: "03",
      title: "Process & Download",
      description: "Process your files and download the result.",
    },
  ];

  return (
    <section className="bg-white py-20">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-semibold text-[#0F4C3A]">SIMPLE PROCESS</p>
          <h2 className="mt-3 text-3xl font-bold text-[#0B1F18] md:text-4xl">
            How PDFOrbit Works
          </h2>
          <p className="mt-4 text-[#64746B]">
            Manage your documents in just a few simple steps.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {steps.map((step) => (
            <div key={step.number} className="rounded-2xl border border-[#E1E8E4] bg-white p-8">
              <span className="text-4xl font-bold text-[#B9D2C4]">
                {step.number}
              </span>
              <h3 className="mt-5 text-xl font-bold text-[#0B1F18]">
                {step.title}
              </h3>
              <p className="mt-3 leading-7 text-[#64746B]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// PRIVACY SECTION
function PrivacySection() {
  return (
    <section id="privacy" className="bg-[#F9FBF9] py-20">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 md:grid-cols-2">
        <div>
          <p className="font-semibold text-[#0F4C3A]">YOUR PRIVACY MATTERS</p>
          <h2 className="mt-3 text-3xl font-bold leading-tight text-[#0B1F18] md:text-4xl">
            Private by Architecture.
            <br />
            <span className="text-[#0F4C3A]">Simple by Design.</span>
          </h2>
          <p className="mt-6 leading-8 text-[#64746B]">
            PDFOrbit is designed around a privacy-first approach. Our goal is
            to process PDF files directly inside your browser instead of
            uploading them to a PDF processing server.
          </p>

          <ul className="mt-7 space-y-4">
            {[
              "Browser-side PDF processing",
              "No mandatory account required",
              "No PDF processing server upload",
              "You stay in control of your files",
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-[#0B1F18]">
                <Check className="h-5 w-5 text-[#168653]" />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-3xl border border-[#E1E8E4] bg-white p-10">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl bg-[#EAF3EE]">
            <ShieldCheck className="h-12 w-12 text-[#0F4C3A]" />
          </div>
          <h3 className="mt-7 text-center text-2xl font-bold text-[#0B1F18]">
            Your Files. Your Device.
          </h3>
          <p className="mx-auto mt-4 max-w-sm text-center leading-7 text-[#64746B]">
            Our intended processing architecture keeps your PDF files on your
            device while you use supported tools.
          </p>
        </div>
      </div>
    </section>
  );
}

// WHY PDFORBIT
function WhyPDFOrbit() {
  const reasons = [
    "Simple and clean experience",
    "Essential PDF tools in one place",
    "Privacy-focused architecture",
    "No mandatory signup to use tools",
  ];

  return (
    <section className="bg-white py-20">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-semibold text-[#0F4C3A]">WHY PDFORBIT</p>
          <h2 className="mt-3 text-3xl font-bold text-[#0B1F18] md:text-4xl">
            A Better Way to Manage PDFs
          </h2>
          <p className="mt-4 leading-7 text-[#64746B]">
            Useful tools, a simple experience and privacy at the center.
          </p>
        </div>

        <div className="mx-auto mt-12 max-w-3xl rounded-2xl border border-[#E1E8E4] bg-[#F9FBF9] p-8 md:p-10">
          <div className="grid gap-6 sm:grid-cols-2">
            {reasons.map((reason) => (
              <div key={reason} className="flex items-center gap-3">
                <div className="rounded-full bg-[#EAF3EE] p-2">
                  <Check className="h-5 w-5 text-[#0F4C3A]" />
                </div>
                <span className="font-medium text-[#0B1F18]">
                  {reason}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

// FAQ
function FAQ() {
  const questions = [
    {
      question: "Do I need to create an account?",
      answer:
        "No. You can use the available PDF tools without creating an account. Login and signup are optional.",
    },
    {
      question: "Are my PDF files uploaded to a server?",
      answer:
        "PDFOrbit is being built to process supported PDF files directly in your browser, without uploading them to a PDF processing server.",
    },
    {
      question: "Is PDFOrbit free to use?",
      answer:
        "The initial tools are planned to be free to use. Future features may have different plans.",
    },
    {
      question: "Can I use PDFOrbit on my phone?",
      answer:
        "The website is designed to work across desktop, tablet and mobile screen sizes.",
    },
  ];

  return (
    <section id="faq" className="bg-[#F9FBF9] py-20">
      <div className="mx-auto max-w-3xl px-6">
        <div className="text-center">
          <p className="font-semibold text-[#0F4C3A]">HAVE QUESTIONS?</p>
          <h2 className="mt-3 text-3xl font-bold text-[#0B1F18] md:text-4xl">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="mt-12 space-y-4">
          {questions.map((item) => (
            <details key={item.question} className="group rounded-xl border border-[#E1E8E4] bg-white p-6">
              <summary className="cursor-pointer list-none font-semibold text-[#0B1F18]">
                <span className="flex items-center justify-between gap-4">
                  {item.question}
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#0F4C3A] transition group-open:rotate-90" />
                </span>
              </summary>
              <p className="mt-4 leading-7 text-[#64746B]">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// FOOTER
// MAIN HOMEPAGE
export default function Home() {
  return (
    <main className="bg-white">
      <Navbar />
      <Hero />
      <ToolsSection />

      <HowItWorks />
      <PrivacySection />
      <WhyPDFOrbit />
      <FAQ />
      <Features />
    </main>
  );
}
