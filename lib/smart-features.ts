export type SmartFeature = {
  slug: string;
  name: string;
  description: string;
  multiple: boolean;
};

export const SMART_FEATURES: SmartFeature[] = [
  { slug: "privacy-security-center", name: "Privacy & Security Center", description: "Inspect PDF metadata, remove document properties, and identify privacy risks.", multiple: false },
  { slug: "bangla-english-ocr", name: "Bangla & English OCR", description: "Extract readable text from scanned pages in your browser.", multiple: false },
  { slug: "ai-pdf-assistant", name: "Smart AI PDF Assistant", description: "Create local summaries, key points, and document-grounded questions.", multiple: false },
  { slug: "student-workspace", name: "Student Document Workspace", description: "Organize PDF references into folders and searchable tags on this device.", multiple: true },
  { slug: "batch-processing", name: "Batch PDF Processing", description: "Process several PDFs together and package text outputs in a ZIP.", multiple: true },
  { slug: "pdf-comparison", name: "Smart PDF Comparison", description: "Compare extracted text and highlight additions and removals.", multiple: true },
  { slug: "custom-workflows", name: "Custom PDF Workflows", description: "Save and run reusable Merge, Compress, or Page Number workflows.", multiple: true },
  { slug: "quality-checker", name: "Smart Quality Checker", description: "Detect blank, duplicate, rotated, or sparse-text PDF pages.", multiple: false },
  { slug: "accessibility-checker", name: "PDF Accessibility Checker", description: "Report detectable structure, bookmark, and metadata risks.", multiple: false },
  { slug: "cross-pdf-search", name: "Cross-PDF Knowledge Search", description: "Search text across several PDFs and show matching pages.", multiple: true },
  { slug: "document-insights", name: "PDF Intelligence & Insights", description: "Extract document type, dates, names, emails, headings, and key text.", multiple: false },
];

export function getSmartFeature(slug: string) {
  return SMART_FEATURES.find((feature) => feature.slug === slug);
}
