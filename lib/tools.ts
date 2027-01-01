export type ToolCategory =
  | "Organize PDF"
  | "Optimize PDF"
  | "Convert PDF"
  | "Edit PDF"
  | "PDF Security"
  | "PDF Intelligence";

export type ToolStatus = "implemented" | "limited" | "unsupported";

export type PdfTool = {
  slug: string;
  name: string;
  description: string;
  category: ToolCategory;
  acceptedTypes: string[];
  multiple: boolean;
  status: ToolStatus;
};

export const PDF_TOOLS: PdfTool[] = [
  { slug: "merge-pdf", name: "Merge PDF", description: "Combine multiple PDF files into one document.", category: "Organize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: true, status: "implemented" },
  { slug: "split-pdf", name: "Split PDF", description: "Separate PDF pages into individual files.", category: "Organize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "organize-pdf", name: "Organize PDF", description: "Rearrange and organize your PDF pages.", category: "Organize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "scan-to-pdf", name: "Scan to PDF", description: "Create a PDF from one or more scanned images.", category: "Organize PDF", acceptedTypes: [".jpg", ".jpeg", ".png", "image/jpeg", "image/png"], multiple: true, status: "implemented" },
  { slug: "delete-pdf-pages", name: "Delete PDF Pages", description: "Remove unwanted pages from your PDF.", category: "Organize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "extract-pdf-pages", name: "Extract PDF Pages", description: "Extract selected pages from a PDF.", category: "Organize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "compress-pdf", name: "Compress PDF", description: "Optimize PDF structure with selectable compression levels and quality-controlled raster fallback.", category: "Optimize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "repair-pdf", name: "Repair PDF", description: "Re-save readable PDFs or rasterize recoverable pages as a clean PDF.", category: "Optimize PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "pdf-to-word", name: "PDF to Word", description: "Extract selectable PDF text into a genuine DOCX file. Original layout and images are not preserved.", category: "Convert PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "limited" },
  { slug: "word-to-pdf", name: "Word to PDF", description: "Convert DOCX documents and plain text to PDF in your browser. DOCX paragraphs, headings and basic styling are rendered visually; text is not selectable, and images or advanced layout may not be preserved.", category: "Convert PDF", acceptedTypes: [".txt", "text/plain", ".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], multiple: false, status: "limited" },
  { slug: "pdf-to-powerpoint", name: "PDF to PowerPoint", description: "Create a text-based PPTX with one slide per PDF page. Original layout and images are not preserved, and scanned pages require OCR.", category: "Convert PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "limited" },
  { slug: "powerpoint-to-pdf", name: "PowerPoint to PDF", description: "Convert .pptx slides to a browser-rendered PDF", category: "Convert PDF", acceptedTypes: [".pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"], multiple: false, status: "limited" },
  { slug: "pdf-to-excel", name: "PDF to Excel", description: "Extract tables, lists, code and readable text into a genuine XLSX workbook using local Bangla and English OCR.", category: "Convert PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "limited" },
  { slug: "excel-to-pdf", name: "Excel to PDF", description: "Convert CSV, XLS, and XLSX spreadsheets into paginated PDF tables locally in your browser. Workbook formulas and embedded content are not executed; advanced formatting may be simplified.", category: "Convert PDF", acceptedTypes: [".csv", "text/csv", ".xls", "application/vnd.ms-excel", ".xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], multiple: false, status: "limited" },
  { slug: "pdf-to-jpg", name: "PDF to JPG", description: "Render each PDF page as a JPG image.", category: "Convert PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "jpg-to-pdf", name: "JPG to PDF", description: "Turn JPG or PNG images into a PDF document.", category: "Convert PDF", acceptedTypes: [".jpg", ".jpeg", ".png", "image/jpeg", "image/png"], multiple: true, status: "implemented" },
  { slug: "html-to-pdf", name: "HTML to PDF", description: "Convert static HTML locally. Supports text, headings, lists, tables, and basic inline text styles; scripts, images, forms, and remote resources are not supported.", category: "Convert PDF", acceptedTypes: [".html", ".htm", "text/html"], multiple: false, status: "implemented" },
  { slug: "edit-pdf", name: "Edit PDF", description: "Add text content to PDF pages.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "watermark-pdf", name: "Watermark PDF", description: "Add a diagonal text watermark to PDF pages.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "rotate-pdf", name: "Rotate PDF", description: "Rotate PDF pages by 90-degree increments.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "page-numbers", name: "Page Numbers", description: "Add page numbers to a PDF document.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "crop-pdf", name: "Crop PDF", description: "Set a uniform margin crop for PDF pages.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "pdf-forms", name: "PDF Forms", description: "Inspect or fill text, checkbox, dropdown, option-list and radio fields with JSON.", category: "Edit PDF", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "sign-pdf", name: "Sign PDF", description: "Place a drawn or typed visual signature with page and position controls.", category: "PDF Security", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "protect-pdf", name: "Protect PDF", description: "Encrypt a PDF with an AES-256 password in your browser.", category: "PDF Security", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "unlock-pdf", name: "Unlock PDF", description: "Remove supported PDF password protection in your browser when you know the password.", category: "PDF Security", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "implemented" },
  { slug: "ai-summarizer", name: "AI Summarizer", description: "Create an extractive summary locally without sending text to an API.", category: "PDF Intelligence", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "limited" },
  { slug: "translate-pdf", name: "Translate PDF", description: "Translate extracted PDF text with a privacy-preserving browser Translation API when supported.", category: "PDF Intelligence", acceptedTypes: [".pdf", "application/pdf"], multiple: false, status: "limited" },
];

export function getTool(slug: string) {
  return PDF_TOOLS.find((tool) => tool.slug === slug);
}
