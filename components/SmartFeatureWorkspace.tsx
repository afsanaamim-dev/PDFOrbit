"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Upload, WandSparkles } from "lucide-react";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import type { SmartFeature } from "@/lib/smart-features";
import { getTool } from "@/lib/tools";
import { processPdfTool } from "@/lib/pdf-tools";
import {
  answerDocumentQuestion,
  extractHybridPages,
  extractSelectablePages,
  lineDiff,
  loadPdfJs,
  parseOcrPages,
  safeTextBlob,
  searchPages,
  extractSummary,
  normalizeSearchText,
  type SearchMatch,
} from "@/lib/smart-pdf";
import {
  completeUsageOperation,
  reserveUsageOperation,
  refundUsageOperation,
} from "@/lib/usage-accounting";

type WorkspaceReference = {
  id: string;
  name: string;
  folder: string;
  tag: string;
  size: number;
  addedAt: string;
};

type SavedWorkflow = {
  id: string;
  name: string;
  steps: string[];
  savedAt: string;
};

type SavedVersion = {
  id: string;
  name: string;
  text: string;
  savedAt: string;
};

type BatchStatus = {
  name: string;
  status: "waiting" | "processing" | "success" | "failed";
  message: string;
};

const WORKFLOW_STEP_TO_TOOL: Record<string, string> = {
  merge: "merge-pdf",
  compress: "compress-pdf",
  "page-numbers": "page-numbers",
  rotate: "rotate-pdf",
  edit: "edit-pdf",
  watermark: "watermark-pdf",
  extract: "extract-pdf-pages",
};

const VALID_WORKFLOW_STEPS = Object.keys(WORKFLOW_STEP_TO_TOOL);

function revokeDownloadOutput(output?: { url?: string; outputs?: Array<{ url: string }> }) {
  if (!output) return;
  if (output.url) URL.revokeObjectURL(output.url);
  output.outputs?.forEach((item) => URL.revokeObjectURL(item.url));
}

function safeBaseName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").trim() || "document";
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function processingLabel(slug: string) {
  const labels: Record<string, string> = {
    "privacy-security-center": "Inspect Privacy",
    "bangla-english-ocr": "Extract Text",
    "ai-pdf-assistant": "Generate Analysis",
    "student-workspace": "Save Document References",
    "batch-processing": "Process Batch",
    "pdf-comparison": "Compare PDFs",
    "custom-workflows": "Execute Workflow",
    "quality-checker": "Analyze Quality",
    "accessibility-checker": "Check Accessibility",
    "cross-pdf-search": "Search PDFs",
    "document-insights": "Analyze Document",
  };
  return labels[slug] ?? "Process";
}

export default function SmartFeatureWorkspace({ feature }: { feature: SmartFeature }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [resultName, setResultName] = useState("smart-result.txt");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [query, setQuery] = useState("");
  const [ocrLanguage, setOcrLanguage] = useState<"eng" | "ben" | "eng+ben">("eng+ben");
  const [ocrPages, setOcrPages] = useState("");
  const [redactionTerms, setRedactionTerms] = useState("");
  const [workspaceFolder, setWorkspaceFolder] = useState("Assignments");
  const [workspaceTag, setWorkspaceTag] = useState("");
  const [workspaceSearch, setWorkspaceSearch] = useState("");
  const [references, setReferences] = useState<WorkspaceReference[]>([]);
  const [workflowName, setWorkflowName] = useState("My PDF Workflow");
  const [workflowSteps, setWorkflowSteps] = useState("merge,compress,page-numbers");
  const [savedWorkflows, setSavedWorkflows] = useState<SavedWorkflow[]>([]);
  const [editingWorkflowId, setEditingWorkflowId] = useState("");
  const [batchOperation, setBatchOperation] = useState("extract-text");
  const [batchStatuses, setBatchStatuses] = useState<BatchStatus[]>([]);
  const [comparisonName, setComparisonName] = useState("Version");
  const [savedVersions, setSavedVersions] = useState<SavedVersion[]>([]);
  const [comparisonDiff, setComparisonDiff] = useState<Array<{ type: "same" | "added" | "removed"; text: string }>>([]);
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [searchFileUrls, setSearchFileUrls] = useState<Record<string, string>>({});
  const [compareVersionA, setCompareVersionA] = useState("");
  const [compareVersionB, setCompareVersionB] = useState("");

  useEffect(() => {
    setReferences(readJson<WorkspaceReference[]>("pdforbit-smart-workspace", []));
    setSavedWorkflows(readJson<SavedWorkflow[]>("pdforbit-custom-workflows", []));
    setSavedVersions(readJson<SavedVersion[]>("pdforbit-smart-versions", []));
  }, []);

  useEffect(() => {
    return () => {
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [resultUrl]);

  useEffect(() => {
    return () => {
      Object.values(searchFileUrls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [searchFileUrls]);

  function addFiles(selected: File[]) {
    if (processingRef.current) return;
    setError("");
    setResult("");
    setBatchStatuses([]);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl("");
    setSearchFileUrls({});
    const valid = selected.filter((file) =>
      (file.type === "application/pdf" || /\.pdf$/i.test(file.name))
      && file.size > 0
      && file.size <= 50 * 1024 * 1024,
    );
    if (valid.length !== selected.length) setError("Only non-empty PDF files within the supported size can be selected.");
    setFiles(feature.multiple ? valid : valid.slice(0, 1));
  }

  function saveText(text: string, name: string) {
    const download = safeTextBlob(text, name);
    setResultUrl(download.url);
    setResultName(download.name);
  }

  async function runPrivacyCenter() {
    const file = files[0];
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength === 0) throw new Error("The selected PDF is empty.");
    const document = await PDFDocument.load(bytes, { ignoreEncryption: false });
    const title = document.getTitle();
    const author = document.getAuthor();
    const subject = document.getSubject();
    const keywords = document.getKeywords();
    const creator = document.getCreator();
    const producer = document.getProducer();
    const metadata = [title, author, subject, keywords, creator, producer].filter(Boolean);

    const terms = redactionTerms
      .split(/[,;\n]/)
      .map((term) => term.trim())
      .filter(Boolean);
    if (terms.some((term) => term.length > 200)) {
      throw new Error("Each redaction term must be 200 characters or fewer.");
    }

    if (terms.length === 0) {
      document.setTitle("");
      document.setAuthor("");
      document.setSubject("");
      document.setKeywords([]);
      document.setCreator("");
      document.setProducer("");
      const cleaned = await document.save();
      const blob = new Blob([new Uint8Array(cleaned)], { type: "application/pdf" });
      setResultUrl(URL.createObjectURL(blob));
      setResultName(`${safeBaseName(file.name)}-sanitized.pdf`);
      setResult([
        `Metadata detected: ${metadata.length ? metadata.join("; ") : "None"}`,
        "",
        "Metadata cleaning is complete. Standard PDF metadata fields were cleared.",
        "No text redaction was requested, so visible document text was not removed.",
      ].join("\n"));
      return;
    }

    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({ data: bytes });
    let source: Awaited<typeof loadingTask.promise>;
    try {
      source = await loadingTask.promise;
    } catch (cause) {
      await loadingTask.destroy();
      throw cause;
    }
    const output = await PDFDocument.create();
    let matchedCount = 0;

    try {
      for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber++) {
        setStatus(`Redacting page ${pageNumber} of ${source.numPages}`);
        setProgress(Math.round((pageNumber / source.numPages) * 100));
        const page = await source.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try {
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas rendering is unavailable.");
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const content = await page.getTextContent();
          for (const item of content.items) {
            if (!("str" in item)) continue;
            const normalizedItem = normalizeSearchText(item.str);
            if (!terms.some((term) => normalizedItem.includes(normalizeSearchText(term)))) continue;
            matchedCount++;
            const point = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
            const fontHeight = Math.max(10, Math.abs(item.transform[3]) * 1.5);
            context.fillStyle = "#000000";
            context.fillRect(
              Math.max(0, point[0] - 3),
              Math.max(0, point[1] - fontHeight - 2),
              Math.max(12, item.width * 1.5 + 6),
              fontHeight + 4,
            );
          }

          const jpeg = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not rasterize a redaction page.")), "image/jpeg", 0.92),
          );
          const image = await output.embedJpg(await jpeg.arrayBuffer());
          const outputPage = output.addPage([viewport.width, viewport.height]);
          outputPage.drawImage(image, { x: 0, y: 0, width: viewport.width, height: viewport.height });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      output.setTitle("");
      output.setAuthor("");
      output.setSubject("");
      output.setKeywords([]);
      output.setCreator("");
      output.setProducer("");
      const redacted = await output.save();
      const blob = new Blob([new Uint8Array(redacted)], { type: "application/pdf" });
      setResultUrl(URL.createObjectURL(blob));
      setResultName(`${safeBaseName(file.name)}-redacted.pdf`);
      setResult([
        `Matched text regions: ${matchedCount}`,
        "The result is rasterized into a new PDF.",
        "Visible matched text is covered, and selectable text content is removed from the regenerated pages.",
        "This visual cover may not remove hidden metadata, embedded text, OCR data, annotations, or underlying objects. It is not certified redaction.",
        "Review the PDF manually before sharing.",
      ].join("\n"));
    } finally {
      await loadingTask.destroy();
    }
  }

  async function runOcr() {
    if (files[0].size === 0) throw new Error("The selected PDF is empty.");
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({ data: await files[0].arrayBuffer() });
    let pageCount = 0;
    try {
      const document = await loadingTask.promise;
      pageCount = document.numPages;
    } finally {
      await loadingTask.destroy();
    }
    const selectedPageNumbers = parseOcrPages(ocrPages, pageCount);
    const pages = await extractHybridPages(
      files[0],
      ocrLanguage,
      (page, total, percent) => {
        setStatus(`OCR page ${page} of ${total}`);
        setProgress(percent);
      },
      {
        forceOcr: ocrLanguage !== "eng",
        pageNumbers: selectedPageNumbers,
      },
    );
    if (!pages.some((page) => page.text.trim())) {
      throw new Error("No readable text was found. The PDF may be blank or OCR may not recognize it.");
    }
    const text = pages.map((page) =>
      `PAGE ${page.page}${page.confidence !== undefined && page.confidence < 100 ? ` (OCR confidence ${Math.round(page.confidence)}%)` : ""}\n${page.text}`,
    ).join("\n\n");
    if (!text.trim()) throw new Error("No readable text was found. The PDF may be blank or OCR may not recognize it.");
    const lowConfidence = pages
      .filter((page) => page.confidence !== undefined && page.confidence < 55)
      .map((page) => page.page);
    const report = lowConfidence.length
      ? `${text}\n\nOCR confidence was low on page${lowConfidence.length === 1 ? "" : "s"}: ${lowConfidence.join(", ")}. Review extracted text against the source.`
      : text;
    setResult(report);
    saveText(report, `${safeBaseName(files[0].name)}-${ocrLanguage}-ocr.txt`);
  }

  async function runAssistant() {
    const pages = await extractHybridPages(files[0], "eng+ben");
    if (!pages.some((page) => page.text.trim())) throw new Error("No readable text was found.");
    const characterCount = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (characterCount > 500_000) {
      throw new Error(`This document exceeds the 500,000-character browser analysis limit (${characterCount.toLocaleString()} characters).`);
    }
    const summary = extractSummary(pages, 8);
    const fullText = pages.map((page) => page.text).join("\n");
    const question = query.trim();
    const answers = answerDocumentQuestion(pages, question);
    const keywords = Array.from(new Set(fullText.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}_]{5,}/gu) ?? [])).slice(0, 20);

    const keyPoints = summary.map((item) => `• ${item.sentence} [Page ${item.page}]`);
    const shortQuestions = summary.slice(0, 5).map((item, index) =>
      `${index + 1}. What document information is described here: "${item.sentence.slice(0, 110)}"?\nAnswer: ${item.sentence} [Page ${item.page}]`,
    );
    const mcqs = summary.slice(0, 5).map((item, index) =>
      `${index + 1}. Based on Page ${item.page}, select the statement supported by the document:\nA) ${item.sentence}\nB) The document provides no evidence for this statement.\nC) The opposite statement is supported.\nAnswer: A`,
    );
    const evidence = answers.length
      ? answers.map((item) => `Page ${item.page}:\n${item.source}`).join("\n\n")
      : "No sufficiently relevant document evidence was found.";

    const report = [
      "LOCAL DOCUMENT SUMMARY",
      keyPoints.join("\n"),
      "",
      "STUDY NOTES",
      summary.map((item) => `- ${item.sentence} [Page ${item.page}]`).join("\n"),
      "",
      "KEYWORDS",
      keywords.join(", "),
      "",
      "QUESTION",
      question || "Not provided",
      "",
      "DOCUMENT-GROUNDED ANSWER",
      evidence,
      "",
      "SHORT QUESTIONS AND ANSWERS",
      shortQuestions.join("\n\n"),
      "",
      "MCQS",
      mcqs.join("\n\n"),
      "",
      "LIMITATION",
      "Generated locally. If no evidence is listed above, the answer is not supported by the uploaded document.",
    ].join("\n");

    setResult(report);
    saveText(report, `${safeBaseName(files[0].name)}-assistant.txt`);
  }

  async function runBatch() {
    const zip = new JSZip();
    setBatchStatuses(files.map((file) => ({ name: file.name, status: "waiting", message: "Waiting" })));
    let successCount = 0;
    let failureCount = 0;
    const failureReport: string[] = [];

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      setBatchStatuses((current) => current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, status: "processing", message: "Processing" } : item,
      ));
      setStatus(`Batch file ${index + 1} of ${files.length}`);
      setProgress(Math.round(((index + 1) / files.length) * 100));

      try {
        if (batchOperation === "extract-text") {
          const pages = await extractSelectablePages(file);
          const text = pages.map((page) => `PAGE ${page.page}\n${page.text}`).join("\n\n");
          zip.file(`${safeBaseName(file.name)}-text.txt`, text);
        } else if (batchOperation === "compress") {
          const tool = getTool("compress-pdf");
          if (!tool) throw new Error("Compress PDF is unavailable.");
          const output = await processPdfTool(tool, [file], { text: "", pages: "", rotation: "90", onProgress: () => undefined });
          try {
            const blob = await fetch(output.url).then((response) => response.blob());
            zip.file(output.name, await blob.arrayBuffer());
          } finally {
            revokeDownloadOutput(output);
          }
        } else if (batchOperation === "jpg") {
          const tool = getTool("pdf-to-jpg");
          if (!tool) throw new Error("PDF to JPG is unavailable.");
          const output = await processPdfTool(tool, [file], { text: "", pages: "", rotation: "90", onProgress: () => undefined });
          try {
            const blob = await fetch(output.url).then((response) => response.blob());
            zip.file(output.name, await blob.arrayBuffer());
          } finally {
            revokeDownloadOutput(output);
          }
        } else {
          throw new Error("Unsupported batch operation.");
        }
        successCount++;
        setBatchStatuses((current) => current.map((item, itemIndex) =>
          itemIndex === index ? { ...item, status: "success", message: "Completed" } : item,
        ));
      } catch (cause) {
        failureCount++;
        const message = cause instanceof Error ? cause.message : "Processing failed";
        failureReport.push(`${file.name}: ${message}`);
        setBatchStatuses((current) => current.map((item, itemIndex) =>
          itemIndex === index ? {
            ...item,
            status: "failed",
            message: cause instanceof Error ? cause.message : "Processing failed",
          } : item,
        ));
      }
    }

    if (successCount === 0) {
      setResult(`Batch failed: 0 succeeded, ${failureCount} failed.\n\n${failureReport.join("\n")}`);
      throw new Error(`Batch processing failed for all ${failureCount} file(s). No output archive was created.`);
    }

    zip.file(
      "batch-status.txt",
      [
        `Batch operation: ${batchOperation}`,
        `Succeeded: ${successCount}`,
        `Failed: ${failureCount}`,
        "",
        failureReport.length ? "Failures:\n" + failureReport.join("\n") : "Failures: none",
      ].join("\n"),
    );
    const finalArchive = await zip.generateAsync({ type: "blob" });
    setResultUrl(URL.createObjectURL(finalArchive));
    setResultName("pdforbit-batch-results.zip");
    setResult(
      failureCount > 0
        ? `Batch partially complete: ${successCount} succeeded, ${failureCount} failed.\n\nFailures:\n${failureReport.join("\n")}`
        : `Batch complete: ${successCount} succeeded, 0 failed.`,
    );
  }

  async function runComparison() {
    if (files.length !== 2) throw new Error("Select exactly two PDF files.");
    const [leftPages, rightPages] = await Promise.all([
      extractHybridPages(files[0], "eng+ben"),
      extractHybridPages(files[1], "eng+ben"),
    ]);
    const leftText = leftPages.map((page) => `PAGE ${page.page}\n${page.text}`).join("\n");
    const rightText = rightPages.map((page) => `PAGE ${page.page}\n${page.text}`).join("\n");
    if (!leftText.trim() || !rightText.trim()) {
      throw new Error("One or both PDFs contain no readable text for comparison.");
    }
    const diff = lineDiff(leftText, rightText);
    setComparisonDiff(diff);
    const addedCount = diff.filter((item) => item.type === "added").length;
    const removedCount = diff.filter((item) => item.type === "removed").length;
    const unchangedCount = diff.filter((item) => item.type === "same").length;

    const report = [
      `Document A: ${files[0].name}`,
      `Document B: ${files[1].name}`,
      `Pages A: ${leftPages.length}`,
      `Pages B: ${rightPages.length}`,
      `Comparison summary: ${addedCount} added, ${removedCount} removed, ${unchangedCount} unchanged lines.`,
      "",
      ...diff.map((item) => `${item.type === "added" ? "[ADDED]" : item.type === "removed" ? "[REMOVED]" : "[UNCHANGED]"} ${item.text}`),
    ].join("\n");
    setResult(report);
    saveText(report, "pdf-comparison.txt");

    const versions = readJson<SavedVersion[]>("pdforbit-smart-versions", []);
    const version: SavedVersion = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: comparisonName.trim() || "Version",
      text: rightText,
      savedAt: new Date().toISOString(),
    };
    const next = [...versions, version].slice(-20);
    localStorage.setItem("pdforbit-smart-versions", JSON.stringify(next));
    setSavedVersions(next);
  }

  async function runQualityChecker() {
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({ data: await files[0].arrayBuffer() });
    let document: Awaited<typeof loadingTask.promise>;
    try {
      document = await loadingTask.promise;
    } catch (cause) {
      await loadingTask.destroy();
      throw cause;
    }
    try {
      if (document.numPages > 200) {
        throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page quality-check limit.`);
      }
      const hybridPages = await extractHybridPages(files[0], "eng+ben");
      const report: string[] = [];
      const hashes = new Set<string>();
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        const hybrid = hybridPages.find((item) => item.page === pageNumber);
        const hash = normalizeSearchText(hybrid?.text || text).slice(0, 600);
        if (!text) report.push(`Page ${pageNumber}: Blank or no selectable text. Recommendation: rescan or run OCR.`);
        else if (hash && hashes.has(hash)) report.push(`Page ${pageNumber}: Possible duplicate page. Recommendation: compare with the earlier matching page.`);
        else if (text.length < 30) report.push(`Page ${pageNumber}: Sparse or unreadable text. Recommendation: run OCR at a higher source resolution.`);
        if (hybrid?.confidence !== undefined && hybrid.confidence < 55) {
          report.push(`Page ${pageNumber}: OCR confidence was low (${Math.round(hybrid.confidence)}%). Recommendation: improve scan contrast and resolution.`);
        }
        if (page.rotate && page.rotate % 180 !== 0) report.push(`Page ${pageNumber}: Odd page rotation (${page.rotate}°). Recommendation: rotate before publishing.`);
        if (hash) hashes.add(hash);
        setProgress(Math.round((pageNumber / document.numPages) * 100));
      }
      const reportText = report.join("\n") || "No blank, duplicate, sparse-text, or rotation risks were detected.";
      setResult(reportText);
      saveText(reportText, `${safeBaseName(files[0].name)}-quality-report.txt`);
    } finally {
      await loadingTask.destroy();
    }
  }

  async function runAccessibilityChecker() {
    const pdfjs = await loadPdfJs();
    const loadingTask = pdfjs.getDocument({ data: await files[0].arrayBuffer() });
    let document: Awaited<typeof loadingTask.promise>;
    try {
      document = await loadingTask.promise;
    } catch (cause) {
      await loadingTask.destroy();
      throw cause;
    }
    try {
      const metadata = await document.getMetadata();
      const source = await PDFDocument.load(await files[0].arrayBuffer()).catch(() => null);
      const report: string[] = [];
      let structuredPages = 0;

      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        if (typeof page.getStructTree === "function") {
          try {
            const tree = await page.getStructTree();
            if (tree?.children?.length) structuredPages++;
          } catch {
            // Structure is unavailable; report it conservatively.
          }
        }
      }

      const info = metadata.info as Record<string, unknown>;
      report.push(`Document language metadata: ${info?.Language ? String(info.Language) : "Not detected"}`);
      report.push(`Document title metadata: ${source?.getTitle() ?? "Not detected"}`);
      report.push(`Pages with detectable structure: ${structuredPages} of ${document.numPages}.`);
      report.push(structuredPages < document.numPages
        ? "Missing or incomplete tagged structure may affect reading order and assistive technology."
        : "Tagged structure was detected on every page.");
      report.push("Alternative text for images can only be checked when image descriptions are present in the tagged structure.");
      report.push("This report is a limited automated check and does not establish PDF/UA or WCAG compliance.");

      const reportText = report.join("\n");
      setResult(reportText);
      saveText(reportText, `${safeBaseName(files[0].name)}-accessibility-report.txt`);
    } finally {
      await loadingTask.destroy();
    }
  }

  async function runCrossSearch() {
    if (!query.trim()) throw new Error("Enter text to search.");
    if (query.trim().length > 200) throw new Error("Search text must be 200 characters or fewer.");
    const matches = [];
    const fileUrls: Record<string, string> = {};
    const failures: string[] = [];
    for (let index = 0; index < files.length; index++) {
      setStatus(`Searching ${index + 1} of ${files.length}: ${files[index].name}`);
      setProgress(Math.round(((index + 1) / files.length) * 100));
      try {
        fileUrls[files[index].name] = URL.createObjectURL(files[index]);
        const pages = await extractHybridPages(files[index], "eng+ben");
        matches.push(...searchPages(pages, files[index].name, query));
      } catch (cause) {
        failures.push(
          `${files[index].name}: ${cause instanceof Error ? cause.message : "Search failed"}`,
        );
      }
    }
    setSearchMatches(matches);
    setSearchFileUrls(fileUrls);
    const report = matches.length
      ? matches.map((match) => `${match.fileName} — Page ${match.page}\n${match.snippet}`).join("\n\n")
      : "No matches were found.";
    const failureReport = failures.length
      ? `\n\nFiles that could not be searched:\n${failures.join("\n")}`
      : "";
    const finalReport = report + failureReport;
    setResult(finalReport);
    saveText(finalReport, "cross-pdf-search-results.txt");
  }

  async function runDocumentInsights() {
    const pages = await extractHybridPages(files[0], "eng+ben");
    if (!pages.some((page) => page.text.trim())) {
      throw new Error("No readable text was found for document insights.");
    }
    const text = pages.map((page) => page.text).join("\n");
    const lower = text.normalize("NFKC").toLowerCase();
    const emails = Array.from(new Set(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []));
    const dates = Array.from(new Set(text.match(/\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/gi) ?? []));
    const names = text.match(/\b[A-Z][a-z]+\s+[A-Z][a-z]+\b/g)?.slice(0, 30) ?? [];
    const headings = pages.flatMap((page) =>
      page.text
        .split(/\n|[.!?।]\s+/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 8 && line.length <= 100)
        .slice(0, 10)
        .map((line) => `${line} [Page ${page.page}]`),
    ).slice(0, 25);

    const hasInvoice = lower.includes("invoice") || lower.includes("tax") || lower.includes("amount due");
    const hasAcademic = lower.includes("abstract") || lower.includes("research") || lower.includes("thesis") || lower.includes("assignment");
    const hasReport = lower.includes("report") || lower.includes("findings") || lower.includes("conclusion");
    const type = hasInvoice ? "Invoice or financial document" : hasAcademic ? "Academic or research document" : hasReport ? "Report" : "General document";

    const tableLikely = /(?:\t|\s{3,}|[|])/u.test(text);
    const report = [
      `Document type: ${type}`,
      `Table-like layout detected: ${tableLikely ? "Possible" : "Not detected"}`,
      "",
      `Dates:\n${dates.join("\n") || "None detected"}`,
      "",
      `Names:\n${Array.from(new Set(names)).join("\n") || "None detected"}`,
      "",
      `Emails:\n${emails.join("\n") || "None detected"}`,
      "",
      `Headings and key lines:\n${headings.join("\n") || "None detected"}`,
      "",
      "The extraction is heuristic. Verify names, dates, tables, and document type against the source PDF.",
    ].join("\n");

    setResult(report);
    saveText(report, `${safeBaseName(files[0].name)}-insights.txt`);
  }

  function saveWorkspaceReference() {
    const additions = files
      .filter((file) => !references.some((reference) =>
        reference.name === file.name
        && reference.size === file.size
      ))
      .map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        folder: workspaceFolder,
        tag: workspaceTag,
        size: file.size,
        addedAt: new Date().toISOString(),
      }));
    if (!additions.length) {
      setResult("These document references are already saved in the local workspace.");
      return;
    }
    const next = [...references, ...additions].slice(-100);
    localStorage.setItem("pdforbit-smart-workspace", JSON.stringify(next));
    setReferences(next);
    setResult(`Saved ${additions.length} document reference(s) in "${workspaceFolder}". PDF files and contents are not stored.`);
  }

  function deleteWorkspaceReference(id: string) {
    const next = references.filter((reference) => reference.id !== id);
    localStorage.setItem("pdforbit-smart-workspace", JSON.stringify(next));
    setReferences(next);
  }

  function saveWorkflow() {
    const steps = workflowSteps
      .split(/[,>]/)
      .map((step) => step.trim())
      .filter(Boolean);
    if (!steps.length) {
      setError("Enter at least one workflow step.");
      return;
    }
    if (steps.length > 10) {
      setError("A workflow can contain at most 10 steps.");
      return;
    }
    if (new Set(steps).size !== steps.length) {
      setError("Duplicate workflow steps are not allowed.");
      return;
    }
    if (!workflowName.trim()) {
      setError("Enter a workflow name.");
      return;
    }
    if (steps.some((step) => !VALID_WORKFLOW_STEPS.includes(step))) {
      setError(`Workflow steps must use: ${VALID_WORKFLOW_STEPS.join(", ")}`);
      return;
    }
    if (editingWorkflowId) {
      const next = savedWorkflows.map((workflow) =>
        workflow.id === editingWorkflowId
          ? { ...workflow, name: workflowName, steps, savedAt: new Date().toISOString() }
          : workflow,
      );
      localStorage.setItem("pdforbit-custom-workflows", JSON.stringify(next));
      setSavedWorkflows(next);
      setEditingWorkflowId("");
    } else {
      const workflow: SavedWorkflow = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: workflowName,
        steps,
        savedAt: new Date().toISOString(),
      };
      const next = [...savedWorkflows, workflow];
      localStorage.setItem("pdforbit-custom-workflows", JSON.stringify(next));
      setSavedWorkflows(next);
    }
  }

  function editWorkflow(workflow: SavedWorkflow) {
    setEditingWorkflowId(workflow.id);
    setWorkflowName(workflow.name);
    setWorkflowSteps(workflow.steps.join(","));
  }

  function deleteWorkflow(id: string) {
    const next = savedWorkflows.filter((workflow) => workflow.id !== id);
    localStorage.setItem("pdforbit-custom-workflows", JSON.stringify(next));
    setSavedWorkflows(next);
  }

  async function executeWorkflow(workflow: SavedWorkflow) {
    if (!workflow.steps.length || workflow.steps.length > 10) {
      throw new Error("The workflow must contain between 1 and 10 valid steps.");
    }
    if (new Set(workflow.steps).size !== workflow.steps.length) {
      throw new Error("The workflow contains duplicate steps.");
    }
    const invalidStep = workflow.steps.find(
      (step) => !Object.hasOwn(WORKFLOW_STEP_TO_TOOL, step),
    );
    if (invalidStep) {
      throw new Error(
        `Invalid workflow step "${invalidStep}". Allowed steps: ${VALID_WORKFLOW_STEPS.join(", ")}`,
      );
    }
    if (workflow.steps.includes("merge") && files.length < 2) {
      throw new Error("This workflow includes Merge and requires at least two PDFs.");
    }
    let currentFiles = [...files];
    let lastUrl = "";
    let lastName = "workflow-output.pdf";

    try {
      for (let index = 0; index < workflow.steps.length; index++) {
        const step = workflow.steps[index];
        setStatus(`Workflow step ${index + 1}/${workflow.steps.length}: ${step}`);
        setProgress(Math.round(((index + 1) / workflow.steps.length) * 100));

        const toolSlug = WORKFLOW_STEP_TO_TOOL[step];
        const tool = toolSlug ? getTool(toolSlug) : undefined;
        if (!tool) throw new Error(`${step} is unavailable.`);
        let stepResult;
        try {
          stepResult = await processPdfTool(tool, currentFiles, {
            text: "",
            pages: step === "extract" ? "1" : "",
            rotation: "90",
            onProgress: () => undefined,
          });
        } catch (cause) {
          throw new Error(
            `Workflow step "${step}" failed at step ${index + 1}: ${cause instanceof Error ? cause.message : "Unknown processing error"}`,
          );
        }

        if (lastUrl) URL.revokeObjectURL(lastUrl);
        stepResult.outputs?.forEach((output) => URL.revokeObjectURL(output.url));
        lastUrl = stepResult.url;
        lastName = stepResult.name;

        if (index < workflow.steps.length - 1) {
          const blob = await fetch(stepResult.url).then((response) => response.blob());
          currentFiles = [new File([blob], lastName, { type: "application/pdf" })];
        }
      }

      setResultUrl(lastUrl);
      setResultName(lastName);
      setResult(`Workflow "${workflow.name}" completed locally.`);
    } catch (cause) {
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      throw cause;
    }
  }

  async function run(overrideWorkflow?: SavedWorkflow) {
    if (processingRef.current) return;
    if (!files.length) {
      setError("Please select at least one PDF.");
      return;
    }
    processingRef.current = true;
    setIsProcessing(true);
    setError("");
    setStatus("Processing locally...");
    setProgress(10);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl("");
    setSearchFileUrls({});

    let usageOperation:
      | Awaited<ReturnType<typeof reserveUsageOperation>>
      | undefined;
    let processingSucceeded = false;
    try {
      if (feature.slug !== "student-workspace") {
        usageOperation = await reserveUsageOperation(
          `smart-${feature.slug}`,
          feature.name,
          files[0]?.name,
        );
      }
      if (feature.slug === "privacy-security-center") await runPrivacyCenter();
      else if (feature.slug === "bangla-english-ocr") await runOcr();
      else if (feature.slug === "ai-pdf-assistant") await runAssistant();
      else if (feature.slug === "batch-processing") await runBatch();
      else if (feature.slug === "pdf-comparison") await runComparison();
      else if (feature.slug === "quality-checker") await runQualityChecker();
      else if (feature.slug === "accessibility-checker") await runAccessibilityChecker();
      else if (feature.slug === "cross-pdf-search") await runCrossSearch();
      else if (feature.slug === "document-insights") await runDocumentInsights();
      else if (feature.slug === "student-workspace") saveWorkspaceReference();
      else if (feature.slug === "custom-workflows") {
        const workflow: SavedWorkflow = overrideWorkflow ?? {
          id: "",
          name: workflowName,
          steps: workflowSteps.split(/[,>]/).map((step) => step.trim()).filter(Boolean),
          savedAt: new Date().toISOString(),
        };
        await executeWorkflow(workflow);
      } else throw new Error("This feature is not implemented.");
      processingSucceeded = true;
      setProgress(100);
      setStatus("Complete");
    } catch (cause) {
      if (!processingSucceeded && usageOperation) {
        const refunded = await refundUsageOperation(
          usageOperation,
          `smart-${feature.slug}`,
          feature.name,
          files[0]?.name,
        );
        if (!refunded) {
          setError(
            `${cause instanceof Error ? cause.message : "The feature could not process the file."} The failed usage reservation could not be refunded or verified.`,
          );
          setProgress(0);
          setOcrPages("");
          setStatus("");
          processingRef.current = false;
          setIsProcessing(false);
          return;
        }
      }
      if (!processingSucceeded) {
        setProgress(0);
        setStatus("");
      }
      setError(cause instanceof Error ? cause.message : "The feature could not process the file.");
    } finally {
      if (processingSucceeded && usageOperation) {
        try {
          await completeUsageOperation(
            usageOperation,
            `smart-${feature.slug}`,
            feature.name,
            files[0]?.name,
          );
        } catch (completionCause) {
          setError(
            completionCause instanceof Error
              ? completionCause.message
              : "Processing finished, but usage completion could not be verified.",
          );
        }
      }
      processingRef.current = false;
      setIsProcessing(false);
    }
  }

  return (
    <main className="bg-[#F8FAF9]">
      <section className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">Smart Feature</p>
          <h1 className="mt-2 text-3xl font-bold text-[#0B1F18] sm:text-4xl">{feature.name}</h1>
          <p className="mt-3 max-w-2xl text-[#64746B]">{feature.description}</p>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
          <div className="rounded-2xl border border-[#E1E8E4] bg-white p-5 sm:p-7">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                addFiles(Array.from(event.dataTransfer.files));
              }}
              className="flex min-h-52 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#B9D2C4] bg-[#F9FBF9] px-6 text-center hover:border-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-8 w-8 text-[#0F4C3A]" />
              <span className="mt-4 text-lg font-bold text-[#0B1F18]">Choose or drop PDF files</span>
              <span className="mt-2 text-sm text-[#64746B]">Files remain on this device and are not uploaded.</span>
            </button>
            <input ref={inputRef} type="file" accept=".pdf,application/pdf" multiple={feature.multiple} disabled={isProcessing} className="hidden" onChange={(event) => addFiles(Array.from(event.currentTarget.files ?? []))} />

            {files.length > 0 && (
              <>
                <div className="mt-4 space-y-2">
                  {files.map((file) => (
                    <div key={`${file.name}-${file.size}`} className="flex justify-between rounded-xl border border-[#E1E8E4] px-4 py-3 text-sm font-semibold text-[#0B1F18]">
                      <span className="truncate">{file.name}</span>
                      <button type="button" disabled={isProcessing} onClick={() => setFiles((current) => current.filter((item) => item !== file))} className="ml-3 text-xs text-[#B52F2F] disabled:opacity-50">Remove</button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    if (processingRef.current) return;
                    if (resultUrl) URL.revokeObjectURL(resultUrl);
                    setResultUrl("");
                    setSearchFileUrls({});
                    setFiles([]);
                    setResult("");
                    setError("");
                    setStatus("");
                    setProgress(0);
                    setOcrPages("");
                    setBatchStatuses([]);
                    setComparisonDiff([]);
                    setSearchMatches([]);
                  }}
                  className="mt-3 text-sm font-semibold text-[#64746B] hover:text-[#B52F2F] disabled:opacity-50"
                >
                  Remove all / Reset
                </button>
              </>
            )}

          </div>

          <aside className="rounded-2xl border border-[#E1E8E4] bg-white p-5 sm:p-7">
            <h2 className="text-lg font-bold text-[#0B1F18]">Options</h2>

            {feature.slug === "privacy-security-center" && (
              <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                Redaction text
                <textarea value={redactionTerms} onChange={(event) => setRedactionTerms(event.currentTarget.value)} rows={4} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" placeholder="Leave blank to remove metadata only. Enter names, numbers, or terms separated by commas." />
              </label>
            )}

            {feature.slug === "bangla-english-ocr" && (
              <>
                <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  OCR language
                  <select value={ocrLanguage} onChange={(event) => setOcrLanguage(event.currentTarget.value as "eng" | "ben" | "eng+ben")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal">
                    <option value="eng">English</option>
                    <option value="ben">Bangla</option>
                    <option value="eng+ben">Mixed Bangla + English</option>
                  </select>
                </label>
                <p className="mt-2 text-xs leading-5 text-[#64746B]">
                  Bangla OCR uses the local Tesseract Bengali model. Complex fonts or layouts may still be imperfect; review extracted text against the source.
                </p>
                <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  Page numbers (optional)
                  <input
                    value={ocrPages}
                    onChange={(event) => setOcrPages(event.currentTarget.value)}
                    placeholder="e.g. 1,3-5"
                    className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal"
                  />
                  <span className="mt-2 block text-xs font-normal leading-5 text-[#64746B]">
                    Leave blank to OCR all pages. Enter page numbers or ranges to OCR selected pages only.
                  </span>
                </label>
              </>
            )}

            {(feature.slug === "ai-pdf-assistant" || feature.slug === "cross-pdf-search") && (
              <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                {feature.slug === "ai-pdf-assistant" ? "Question" : "Search text"}
                <input value={query} onChange={(event) => setQuery(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
              </label>
            )}

            {feature.slug === "batch-processing" && (
              <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                Batch operation
                <select value={batchOperation} onChange={(event) => setBatchOperation(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal">
                  <option value="extract-text">Extract text</option>
                  <option value="compress">Compress PDF</option>
                  <option value="jpg">PDF to JPG archive</option>
                </select>
              </label>
            )}

            {feature.slug === "pdf-comparison" && (
              <label className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                Version name
                <input value={comparisonName} onChange={(event) => setComparisonName(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
              </label>
            )}

            {feature.slug === "student-workspace" && (
              <div className="mt-4 space-y-4">
                <label className="block text-sm font-semibold text-[#0B1F18]">Folder
                  <select value={workspaceFolder} onChange={(event) => setWorkspaceFolder(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal">
                    <option>Assignments</option><option>Lecture Notes</option><option>Research Papers</option><option>Study Materials</option>
                  </select>
                </label>
                <label className="block text-sm font-semibold text-[#0B1F18]">Tag
                  <input value={workspaceTag} onChange={(event) => setWorkspaceTag(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                </label>
                <label className="block text-sm font-semibold text-[#0B1F18]">Search saved references
                  <input value={workspaceSearch} onChange={(event) => setWorkspaceSearch(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                </label>
                {references.filter((reference) =>
                  `${reference.name} ${reference.folder} ${reference.tag}`.toLowerCase().includes(workspaceSearch.toLowerCase()),
                ).map((reference) => (
                  <div key={reference.id} className="flex items-center justify-between rounded-lg border border-[#E1E8E4] px-3 py-2">
                    <div><p className="text-sm font-semibold text-[#0B1F18]">{reference.name}</p><p className="text-xs text-[#64746B]">{reference.folder}{reference.tag ? ` · ${reference.tag}` : ""}</p></div>
                    <button type="button" onClick={() => deleteWorkspaceReference(reference.id)} className="text-xs font-bold text-[#B52F2F]">Delete</button>
                  </div>
                ))}
              </div>
            )}

            {feature.slug === "custom-workflows" && (
              <div className="mt-4 space-y-4">
                <label className="block text-sm font-semibold text-[#0B1F18]">Workflow name
                  <input value={workflowName} onChange={(event) => setWorkflowName(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                </label>
                <label className="block text-sm font-semibold text-[#0B1F18]">Steps
                  <input value={workflowSteps} onChange={(event) => setWorkflowSteps(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-3 font-normal" />
                  <span className="mt-1 block text-xs font-normal text-[#64746B]">merge, compress, page-numbers, rotate, edit, watermark, extract</span>
                </label>
                <button type="button" onClick={saveWorkflow} className="rounded-lg border border-[#0F4C3A] px-4 py-2 text-sm font-bold text-[#0F4C3A]">{editingWorkflowId ? "Save changes" : "Save workflow"}</button>
                {savedWorkflows.map((workflow) => (
                  <div key={workflow.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E1E8E4] px-3 py-2">
                    <span className="text-sm font-semibold text-[#0B1F18]">{workflow.name}</span>
                    <div className="flex gap-3 text-xs font-bold">
                      <button type="button" disabled={isProcessing} onClick={() => editWorkflow(workflow)} className="text-[#0F4C3A] disabled:opacity-50">Edit</button>
                      <button type="button" disabled={isProcessing} onClick={() => void run(workflow)} className="text-[#0F4C3A] disabled:opacity-50">Run</button>
                      <button type="button" disabled={isProcessing} onClick={() => deleteWorkflow(workflow.id)} className="text-[#B52F2F] disabled:opacity-50">Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {feature.slug === "pdf-comparison" && savedVersions.length > 0 && (
              <div className="mt-4 rounded-lg border border-[#E1E8E4] p-3">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#64746B]">Saved versions</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <select value={compareVersionA} onChange={(event) => setCompareVersionA(event.currentTarget.value)} className="rounded-lg border border-[#D9E3DE] px-3 py-2 text-sm">
                    <option value="">Version A</option>
                    {savedVersions.map((version) => <option key={version.id} value={version.id}>{version.name}</option>)}
                  </select>
                  <select value={compareVersionB} onChange={(event) => setCompareVersionB(event.currentTarget.value)} className="rounded-lg border border-[#D9E3DE] px-3 py-2 text-sm">
                    <option value="">Version B</option>
                    {savedVersions.map((version) => <option key={version.id} value={version.id}>{version.name}</option>)}
                  </select>
                </div>
                <button type="button" onClick={() => {
                  const left = savedVersions.find((version) => version.id === compareVersionA);
                  const right = savedVersions.find((version) => version.id === compareVersionB);
                  if (!left || !right) { setError("Select two saved versions."); return; }
                  setComparisonDiff(lineDiff(left.text, right.text));
                  setResult(lineDiff(left.text, right.text).map((item) => `${item.type === "added" ? "[ADDED]" : item.type === "removed" ? "[REMOVED]" : "[UNCHANGED]"} ${item.text}`).join("\n"));
                }} className="mt-3 rounded-lg border border-[#0F4C3A] px-3 py-2 text-xs font-bold text-[#0F4C3A]">
                  Compare saved versions
                </button>
              </div>
            )}

            {feature.slug === "cross-pdf-search" && searchMatches.length > 0 && (
              <div className="mt-4 max-h-56 space-y-2 overflow-auto">
                {searchMatches.slice(0, 50).map((match, index) => (
                  <div key={`${match.fileName}-${match.page}-${index}`} className="rounded-lg border border-[#E1E8E4] p-3">
                    <p className="text-sm font-semibold text-[#0B1F18]">{match.fileName} — Page {match.page}</p>
                    {searchFileUrls[match.fileName] && <a href={`${searchFileUrls[match.fileName]}#page=${match.page}`} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-bold text-[#0F4C3A]">Open PDF at page {match.page}</a>}
                  </div>
                ))}
              </div>
            )}

            {batchStatuses.length > 0 && feature.slug === "batch-processing" && (
              <div className="mt-4 space-y-2">
                {batchStatuses.map((item, index) => (
                  <div key={`${item.name}-${index}`} className="flex justify-between rounded-lg border border-[#E1E8E4] px-3 py-2 text-sm">
                    <span className="truncate font-semibold text-[#0B1F18]">{item.name}</span>
                    <span className={item.status === "failed" ? "text-[#B52F2F]" : item.status === "success" ? "text-[#168653]" : "text-[#64746B]"}>{item.message}</span>
                  </div>
                ))}
              </div>
            )}

            {comparisonDiff.length > 0 && feature.slug === "pdf-comparison" && (
              <div className="mt-4 max-h-48 overflow-auto rounded-lg border border-[#E1E8E4] p-3 text-sm">
                {comparisonDiff.map((item, index) => (
                  <p key={`${item.text}-${index}`} className={item.type === "added" ? "text-[#168653]" : item.type === "removed" ? "text-[#B52F2F]" : "text-[#64746B]"}>{item.type === "added" ? "+ " : item.type === "removed" ? "- " : "  "}{item.text}</p>
                ))}
              </div>
            )}

            {error && <p role="alert" className="mt-4 rounded-xl bg-[#FFF4F4] px-3 py-2 text-sm font-medium text-[#B52F2F]">{error}</p>}
            {status && <p className="mt-4 text-sm font-semibold text-[#0F4C3A]" aria-live="polite">{status} — {progress}%</p>}

            {feature.slug !== "custom-workflows" || files.length > 0 ? (
              <button type="button" disabled={isProcessing} onClick={() => void run()} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">
                <WandSparkles size={17} /> {isProcessing ? "Processing..." : processingLabel(feature.slug)}
              </button>
            ) : null}

            <div className="mt-5 border-t border-[#E1E8E4] pt-5">
              <h3 className="text-sm font-bold text-[#0B1F18]">Result</h3>
            {result ? (
              <pre className="mt-4 max-h-[520px] overflow-auto whitespace-pre-wrap rounded-xl bg-[#F8FAF9] p-4 text-sm leading-6 text-[#64746B]">{result}</pre>
            ) : (
              <p className="mt-4 text-sm leading-6 text-[#64746B]">The processed result will appear here.</p>
            )}
            {resultUrl && (
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={resultUrl} download={resultName} className="inline-flex items-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white">
                  <Download size={17} /> Download {resultName}
                </a>
                {feature.slug === "bangla-english-ocr" && (
                  <button
                    type="button"
                    onClick={() => void navigator.clipboard.writeText(result)}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#0F4C3A] px-5 py-3 text-sm font-bold text-[#0F4C3A]"
                  >
                    Copy text
                  </button>
                )}
              </div>
            )}
            </div>
          </aside>
        </div>
      </section>
    </main>
  );
}
