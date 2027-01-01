import {
  degrees,
  PDFButton,
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
  rgb,
  StandardFonts,
} from "pdf-lib";
import { jsPDF } from "jspdf";
import JSZip from "jszip";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { PdfTool } from "@/lib/tools";
import { buildOutputFilename } from "@/lib/pdf-validation";
import { renderHtmlToPdf } from "@/lib/html-to-pdf";
import { parseExcelWorkbook } from "@/lib/excel-to-pdf";
import type { ExcelPdfSheet } from "@/lib/excel-to-pdf-types";
import { renderPowerPointPdf } from "@/lib/powerpoint-to-pdf";
import { extractHybridPages } from "@/lib/smart-pdf";
import { createSmartSummary, extractSummary } from "@/lib/smart-pdf";

export type DownloadableOutput = {
  name: string;
  url: string;
  blob: Blob;
};
export type DownloadResult = {
  name: string;
  url: string;
  previewable?: boolean;
  outputs?: DownloadableOutput[];
  previewText?: string;
  previewMessage?: string;
  excelSheets?: ExcelSheetPreview[];
  extractionReport?: PdfExcelExtractionReport;
};
export type ExcelSheetPreview = {
  name: string;
  headers: string[];
  rows: string[][];
  totalRows: number;
};
export type PdfExcelPageReport = {
  pageNumber: number;
  processed: boolean;
  method: string;
  contentTypes: string[];
  tablesDetected: number;
  tableRows: number;
  programmingProblems: number;
  codeBlocks: number;
  textBlocks: number;
  listItems: number;
  lowConfidence: boolean;
  notes: string[];
};
export type PdfExcelExtractionReport = {
  totalPages: number;
  processedPages: number;
  selectableTextPages: number;
  ocrPages: number;
  detectedContentTypes: string[];
  tablesDetected: number;
  tableRows: number;
  programmingProblems: number;
  codeBlocks: number;
  textBlocks: number;
  listItems: number;
  totalRecords: number;
  failedPages: number[];
  lowConfidencePages: number[];
  pages: PdfExcelPageReport[];
};
export type SplitPdfOutput = {
  name: string;
  url: string;
  blob: Blob;
  pageCount: number;
};
export type SplitPdfResult = {
  outputs: SplitPdfOutput[];
  combined: SplitPdfOutput;
  zipName: string;
};

type ProcessOptions = {
  text: string;
  pages: string;
  rotation: string;
  rotatePages?: string;
  pdfToJpgPages?: string;
  pdfToJpgQuality?: "low" | "medium" | "high";
  pdfToJpgDpi?: string;
  jpgToPdfPageSize?: "a4" | "letter" | "legal" | "fit";
  jpgToPdfOrientation?: "portrait" | "landscape" | "auto";
  jpgToPdfMargin?: "none" | "small" | "medium" | "large";
  cropMargin?: string;
  pageNumberFormat?: "plain" | "page" | "total";
  startingPageNumber?: number;
  editPage?: string;
  editX?: string;
  editY?: string;
  editSize?: string;
  editColor?: string;
  editOverlays?: Array<{
    id: string;
    page: number;
    x: number;
    y: number;
    text: string;
    size: number;
    color: string;
    font: "helvetica" | "times" | "courier";
    align: "left" | "center" | "right";
  }>;
  compressionLevel?: "high" | "balanced" | "low";
  sourceLanguage?: string;
  targetLanguage?: string;
  signPage?: string;
  signX?: string;
  signY?: string;
  signScale?: string;
  signColor?: string;
  password?: string;
  confirmPassword?: string;
  onProgress: (progress: number) => void;
  onStatus?: (status: string) => void;
};

function baseName(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F-\u009F]/g, "-")
    .trim()
    .replace(/[ .]+$/g, "") || "document";
}

function splitFilename(value: string, extension: "pdf" | "zip", fallback: string) {
  const stripExtension = new RegExp(`(?:\\s*\\.${extension})+$`, "i");
  const cleanBase = (name: string) => name
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F-\u009F]/g, "-")
    .trim()
    .replace(/[ .]+$/g, "")
    .replace(stripExtension, "")
    .trim()
    .replace(/[ .]+$/g, "");
  const base = cleanBase(value) || cleanBase(fallback) || (extension === "pdf" ? "split-page" : "split-pdfs");
  const safeBase = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base)
    ? `_${base}`
    : base;
  return `${safeBase}.${extension}`;
}

export function buildSplitPdfFilename(value: string, fallback = "split-page") {
  return splitFilename(value, "pdf", fallback);
}

export function buildSplitZipFilename(value: string) {
  return splitFilename(value, "zip", "split-pdfs");
}

function uniquePdfFilename(name: string, used: Set<string>) {
  const base = name.replace(/\.pdf$/i, "");
  let candidate = name;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${suffix}).pdf`;
    suffix++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function uniqueArchiveFilename(name: string, used: Set<string>) {
  const extension = name.match(/\.[^.]+$/)?.[0] ?? "";
  const base = extension ? name.slice(0, -extension.length) : name;
  let candidate = name;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base} (${suffix})${extension}`;
    suffix++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export async function createOutputZip(
  outputs: DownloadableOutput[],
  names: string[],
  zipName: string,
): Promise<DownloadResult> {
  if (outputs.length === 0) throw new Error("There are no output files to include in the ZIP.");

  const zip = new JSZip();
  const usedNames = new Set<string>();
  outputs.forEach((output, index) => {
    const name = buildOutputFilename(names[index] ?? output.name, output.name);
    zip.file(uniqueArchiveFilename(name, usedNames), output.blob);
  });

  try {
    const blob = await zip.generateAsync({ type: "blob" });
    const name = buildOutputFilename(zipName, "output.zip");
    return { name, url: URL.createObjectURL(blob) };
  } catch {
    throw new Error("The output files could not be packaged into a ZIP. Try processing fewer pages at once.");
  }
}

function blobUrl(bytes: Uint8Array, mime: string, name: string): DownloadResult {
  const copy = new Uint8Array(bytes);
  const blob = new Blob([copy], { type: mime });
  return { name, url: URL.createObjectURL(blob) };
}

function textBlob(text: string, name: string, mime = "text/plain;charset=utf-8") {
  return { name, url: URL.createObjectURL(new Blob([text], { type: mime })) };
}

async function loadPdf(file: File) {
  try {
    const bytes = await file.arrayBuffer();
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "The PDF parser could not read this file.";
    if (/encrypt|password/i.test(detail)) {
      throw new Error(`"${file.name}" is password-protected. Unlock it first if you know the password.`);
    }
    throw new Error(`"${file.name}" could not be opened as a valid PDF. It may be damaged, empty, or use unsupported data. ${detail}`);
  }
}

function parsePages(input: string, pageCount: number) {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index);
  const selected = new Set<number>();
  for (const part of input.split(",").map((value) => value.trim())) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end > pageCount || start > end) {
        throw new Error(`Page ranges must be between 1 and ${pageCount}, with the first page no greater than the last.`);
      }

      for (let page = start; page <= end; page++) selected.add(page - 1);
    } else {
      const page = Number(part);
      if (!/^\d+$/.test(part) || !Number.isInteger(page) || page < 1 || page > pageCount) {
        throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 1,3-5.`);
      }
      selected.add(page - 1);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

function parsePdfToJpgPages(input: string, pageCount: number) {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index);
  const selected = new Set<number>();
  for (const part of input.split(",").map((value) => value.trim())) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end > pageCount || start > end) {
        throw new Error(`Page ranges must be between 1 and ${pageCount}, with the first page no greater than the last.`);
      }
      for (let page = start; page <= end; page++) {
        const index = page - 1;
        if (selected.has(index)) {
          throw new Error("Duplicate page numbers or ranges are not supported.");
        }
        selected.add(index);
      }
    } else {
      const page = Number(part);
      if (!/^\d+$/.test(part) || !Number.isInteger(page) || page < 1 || page > pageCount) {
        throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 1,3-5.`);
      }
      const index = page - 1;
      if (selected.has(index)) {
        throw new Error("Duplicate page numbers or ranges are not supported.");
      }
      selected.add(index);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

function parseRotatePages(input: string, pageCount: number) {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index);
  const selected = new Set<number>();
  for (const part of input.split(",").map((value) => value.trim())) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end > pageCount || start > end) {
        throw new Error(`Page ranges must be between 1 and ${pageCount}, with the first page no greater than the last.`);
      }
      for (let page = start; page <= end; page++) {
        const index = page - 1;
        if (selected.has(index)) {
          throw new Error("Duplicate page numbers or ranges are not supported.");
        }
        selected.add(index);
      }
    } else {
      const page = Number(part);
      if (!/^\d+$/.test(part) || !Number.isInteger(page) || page < 1 || page > pageCount) {
        throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 1,3-5.`);
      }
      const index = page - 1;
      if (selected.has(index)) {
        throw new Error("Duplicate page numbers or ranges are not supported.");
      }
      selected.add(index);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

function parseSplitPages(input: string, pageCount: number) {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Enter page numbers or ranges, such as 1,3-5.");
  }
  const selected: number[] = [];
  const seen = new Set<number>();
  for (const part of trimmed.split(",").map((value) => value.trim())) {
    if (!part) {
      throw new Error("Enter valid page numbers or ranges, such as 1,3-5.");
    }
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (
        !Number.isInteger(start)
        || !Number.isInteger(end)
        || start < 1
        || end < 1
        || start > end
        || end > pageCount
      ) {
        throw new Error(`Page ranges must be between 1 and ${pageCount}, with the first page no greater than the last.`);
      }
      for (let page = start; page <= end; page++) {
        const index = page - 1;
        if (!seen.has(index)) {
          seen.add(index);
          selected.push(index);
        }
      }
      continue;
    }
    if (!/^\d+$/.test(part)) {
      throw new Error("Enter valid page numbers or ranges, such as 1,3-5.");
    }
    const page = Number(part);
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 1,3-5.`);
    }
    const index = page - 1;
    if (!seen.has(index)) {
      seen.add(index);
      selected.push(index);
    }
  }
  return selected;
}

function parsePageOrder(input: string, pageCount: number) {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index);
  const ordered: number[] = [];
  for (const part of input.split(",").map((value) => value.trim())) {
    const range = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (start < 1 || end > pageCount || start > end) {
        throw new Error(`Page ranges must be between 1 and ${pageCount}, with the first page no greater than the last.`);
      }
      for (let page = start; page <= end; page++) {
        if (!ordered.includes(page - 1)) ordered.push(page - 1);
      }
    } else {
      const page = Number(part);
      if (!/^\d+$/.test(part) || !Number.isInteger(page) || page < 1 || page > pageCount) {
        throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 3,1-2.`);
      }
      if (!ordered.includes(page - 1)) ordered.push(page - 1);
    }
  }
  return ordered;
}

function parseCsvRows(content: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = content.replace(/^\uFEFF/, "");

  for (let index = 0; index < source.length; index++) {
    const character = source[index]!;
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index++;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      row.push(cell);
      cell = "";
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      if (character === "\r" && source[index + 1] === "\n") index++;
    } else {
      cell += character;
    }
  }

  if (quoted) throw new Error("This CSV file has an unclosed quoted field.");
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
  }
  if (rows.length === 0) throw new Error("This spreadsheet contains no readable rows.");
  return rows;
}

export async function processSplitPdf(
  file: File,
  pages: string,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
): Promise<SplitPdfResult> {
  let source: PDFDocument;
  try {
    source = await loadPdf(file);
  } catch {
    throw new Error(`"${file.name}" could not be read as a valid PDF. It may be damaged, empty, or password-protected.`);
  }
  if (source.getPageCount() === 0) throw new Error("This PDF contains no pages.");

  const indices = parseSplitPages(pages, source.getPageCount());
  const sourceBaseName = file.name.replace(/\.pdf$/i, "");
  const outputs: SplitPdfOutput[] = [];
  let combined: SplitPdfOutput | undefined;

  try {
    const combinedDocument = await PDFDocument.create();
    let combinedPages;
    try {
      combinedPages = await combinedDocument.copyPages(source, indices);
    } catch {
      throw new Error("The selected pages could not be combined into one PDF.");
    }
    combinedPages.forEach((page) => combinedDocument.addPage(page));
    let combinedBytes: Uint8Array;
    try {
      combinedBytes = await combinedDocument.save();
    } catch {
      throw new Error("The combined selected-pages PDF could not be saved.");
    }
    const combinedBlob = new Blob([new Uint8Array(combinedBytes)], { type: "application/pdf" });
    combined = {
      name: splitFilename(`${sourceBaseName} - selected pages`, "pdf", "selected-pages"),
      url: URL.createObjectURL(combinedBlob),
      blob: combinedBlob,
      pageCount: combinedDocument.getPageCount(),
    };

    for (let index = 0; index < indices.length; index++) {
      const pageIndex = indices[index];
      onStatus?.(`Splitting page ${pageIndex + 1} of ${source.getPageCount()}...`);
      const output = await PDFDocument.create();
      let copied;
      try {
        copied = await output.copyPages(source, [pageIndex]);
      } catch {
        throw new Error(`Page ${pageIndex + 1} could not be copied from "${file.name}".`);
      }
      output.addPage(copied[0]);

      let bytes: Uint8Array;
      try {
        bytes = await output.save();
      } catch {
        throw new Error(`Page ${pageIndex + 1} could not be saved as a PDF.`);
      }
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      outputs.push({
        name: splitFilename(`${sourceBaseName} - page ${pageIndex + 1}`, "pdf", `page-${pageIndex + 1}`),
        url: URL.createObjectURL(blob),
        blob,
        pageCount: output.getPageCount(),
      });
      onProgress(20 + Math.round(((index + 1) / indices.length) * 70));
    }
  } catch (cause) {
    outputs.forEach((output) => URL.revokeObjectURL(output.url));
    if (combined) URL.revokeObjectURL(combined.url);
    throw cause;
  }

  if (!combined) throw new Error("The combined selected-pages PDF could not be created.");
  return {
    outputs,
    combined,
    zipName: splitFilename(`${sourceBaseName}-split`, "zip", "split-pdfs"),
  };
}

export async function createSplitPdfZip(
  outputs: Array<{ name: string; blob: Blob }>,
  zipName: string,
): Promise<DownloadResult> {
  if (outputs.length === 0) throw new Error("There are no split PDFs to include in the ZIP.");

  const zip = new JSZip();
  const usedNames = new Set<string>();
  outputs.forEach((output, index) => {
    const safeName = buildSplitPdfFilename(output.name, `page-${index + 1}`);
    zip.file(uniquePdfFilename(safeName, usedNames), output.blob);
  });

  try {
    const blob = await zip.generateAsync({ type: "blob" });
    return {
      name: buildSplitZipFilename(zipName),
      url: URL.createObjectURL(blob),
    };
  } catch {
    throw new Error("The split PDFs could not be packaged into a ZIP. Try splitting fewer pages at once.");
  }
}

async function pdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

async function rasterizePdf(
  file: File,
  scale: number,
  format: "jpeg" | "png",
  quality?: number,
  onProgress?: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const output = await PDFDocument.create();

  try {
    const document = await loadingTask.promise;
    const expectedDimensions: Array<{ width: number; height: number; rotation: number }> = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onStatus?.(`Compressing page ${pageNumber} of ${document.numPages} on your device...`);
      const page = await document.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1, rotation: 0 });
      const viewport = page.getViewport({ scale, rotation: 0 });
      expectedDimensions.push({
        width: baseViewport.width,
        height: baseViewport.height,
        rotation: ((page.rotate % 360) + 360) % 360,
      });
      const canvas = documentCreateCanvas(viewport.width, viewport.height);
      try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The browser canvas is unavailable.");
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const raster = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (blob) => blob ? resolve(blob) : reject(new Error("A page could not be rasterized.")),
            format === "jpeg" ? "image/jpeg" : "image/png",
            format === "jpeg" ? quality : undefined,
          ),
        );
        const rasterBytes = await raster.arrayBuffer();
        const image = format === "jpeg"
          ? await output.embedJpg(rasterBytes)
          : await output.embedPng(rasterBytes);
        const outputPage = output.addPage([baseViewport.width, baseViewport.height]);
        outputPage.setRotation(degrees(expectedDimensions[pageNumber - 1]?.rotation ?? 0));
        outputPage.drawImage(image, {
          x: 0,
          y: 0,
          width: baseViewport.width,
          height: baseViewport.height,
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
      onProgress?.(10 + Math.round((pageNumber / document.numPages) * 80));
    }

    output.setTitle("PDFOrbit compressed document");
    const saved = await output.save({ useObjectStreams: true });
    const verified = await PDFDocument.load(saved);
    if (verified.getPageCount() !== document.numPages) {
      throw new Error("The raster fallback changed the page count.");
    }
    verified.getPages().forEach((page, index) => {
      const expected = expectedDimensions[index];
      if (!expected) throw new Error("A raster fallback page dimension could not be verified.");
      if (
        Math.abs(page.getWidth() - expected.width) > 0.01
        || Math.abs(page.getHeight() - expected.height) > 0.01
        || page.getRotation().angle !== expected.rotation
      ) {
        throw new Error("The raster fallback changed a page dimension or orientation.");
      }
    });
    return saved;
  } finally {
    await loadingTask.destroy();
  }
}

async function repairPdf(
  file: File,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  onStatus?.("Attempting structural PDF recovery...");
  onProgress(10);

  let source: PDFDocument;
  try {
    source = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "";
    if (/encrypt|password/i.test(detail)) {
      throw new Error("This PDF is password-protected. Unlock it before repair.");
    }
    return recoverPdfWithRasterFallback(file, onProgress, onStatus);
  }

  const originalPageCount = source.getPageCount();
  if (originalPageCount === 0) {
    throw new Error("This PDF contains no readable pages.");
  }

  let structuralBytes: Uint8Array;
  try {
    source.setProducer("PDFOrbit");
    source.setCreator("PDFOrbit");
    structuralBytes = await source.save({
      useObjectStreams: true,
      addDefaultPage: false,
      objectsPerTick: 50,
    });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "";
    onStatus?.("Structural re-save failed. Attempting recoverable-page rasterization...");
    return recoverPdfWithRasterFallback(file, onProgress, onStatus, detail);
  }

  try {
    const verification = await PDFDocument.load(structuralBytes);
    if (verification.getPageCount() !== originalPageCount) {
      throw new Error(
        `Structural recovery changed the page count from ${originalPageCount} to ${verification.getPageCount()}.`,
      );
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The structurally repaired PDF could not be validated: ${cause.message}`
        : "The structurally repaired PDF could not be validated.",
    );
  }

  onProgress(90);
  return {
    ...blobUrl(
      structuralBytes,
      "application/pdf",
      `${baseName(file.name)}-repaired.pdf`,
    ),
    previewMessage:
      `Structural recovery completed: ${originalPageCount} page${originalPageCount === 1 ? "" : "s"} preserved. `
      + "Selectable text, links, images, vectors, and page structure are retained where supported.",
  };
}

async function recoverPdfWithRasterFallback(
  file: File,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
  structuralFailureDetail = "",
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let document: PDFDocumentProxy;
  try {
    document = await loadingTask.promise;
  } catch (cause) {
    await loadingTask.destroy();
    const detail = cause instanceof Error ? cause.message : "PDF.js could not open the damaged document.";
    throw new Error(
      `This PDF could not be repaired. No recoverable document structure or pages were found.${structuralFailureDetail ? ` ${structuralFailureDetail}` : ""} ${detail}`,
    );
  }

  const output = await PDFDocument.create();
  const unrecoverablePages: number[] = [];
  let recoverablePages = 0;

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onStatus?.(`Recovering page ${pageNumber} of ${document.numPages} with browser rendering...`);
      let page: PDFPageProxy;
      try {
        page = await document.getPage(pageNumber);
      } catch {
        unrecoverablePages.push(pageNumber);
        continue;
      }

      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(
          1.5,
          Math.sqrt(12_000_000 / Math.max(1, baseViewport.width * baseViewport.height)),
        );
        const viewport = page.getViewport({ scale: Math.max(0.75, scale) });
        const canvas = documentCreateCanvas(viewport.width, viewport.height);
        try {
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas rendering is unavailable.");
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const jpeg = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
              (blob) => blob
                ? resolve(blob)
                : reject(new Error("The recoverable page image could not be created.")),
              "image/jpeg",
              0.92,
            ),
          );
          const image = await output.embedJpg(await jpeg.arrayBuffer());
          const outputPage = output.addPage([viewport.width, viewport.height]);
          outputPage.drawImage(image, {
            x: 0,
            y: 0,
            width: viewport.width,
            height: viewport.height,
          });
          recoverablePages++;
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      } catch {
        unrecoverablePages.push(pageNumber);
      }

      onProgress(10 + Math.round((pageNumber / document.numPages) * 80));
    }
  } finally {
    await loadingTask.destroy();
  }

  if (recoverablePages === 0) {
    throw new Error(
      "This PDF could not be repaired because no pages could be rendered or recovered.",
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = await output.save({ useObjectStreams: true });
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The partial repaired PDF could not be written: ${cause.message}`
        : "The partial repaired PDF could not be written.",
    );
  }

  try {
    const verification = await PDFDocument.load(bytes);
    if (verification.getPageCount() !== recoverablePages) {
      throw new Error(
        `Recovered page count changed from ${recoverablePages} to ${verification.getPageCount()}.`,
      );
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The partial repaired PDF could not be validated: ${cause.message}`
        : "The partial repaired PDF could not be validated.",
    );
  }

  const missingMessage = unrecoverablePages.length
    ? ` Unrecoverable pages: ${unrecoverablePages.join(", ")}.`
    : "";
  onProgress(95);
  return {
    ...blobUrl(
      bytes,
      "application/pdf",
      `${baseName(file.name)}-partially-repaired.pdf`,
    ),
    previewMessage:
      `Partial recovery: ${recoverablePages} of ${document.numPages} pages were rendered into a valid PDF. `
      + "Text, links, and vectors are not preserved by raster recovery."
      + missingMessage,
  };
}

function formatPdfSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 bytes";
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function compressPdf(
  file: File,
  level: "high" | "balanced" | "low",
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  onStatus?.("Applying browser-side structural optimization while preserving text and vectors...");
  onProgress(10);

  let source: PDFDocument;
  try {
    source = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false });
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : "";
    if (/encrypt|password/i.test(detail)) {
      throw new Error("This PDF is password-protected. Unlock it before compressing.");
    }
    throw new Error("This PDF is malformed or could not be opened for compression.");
  }

  const originalPageCount = source.getPageCount();
  if (originalPageCount === 0) throw new Error("This PDF contains no pages.");

  let structuralBytes: Uint8Array;
  try {
    source.setProducer("PDFOrbit");
    source.setCreator("PDFOrbit");
    structuralBytes = await source.save({
      useObjectStreams: true,
      addDefaultPage: false,
      objectsPerTick: 50,
    });
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `Structural compression failed: ${cause.message}`
        : "Structural compression failed.",
    );
  }

  try {
    const verified = await PDFDocument.load(structuralBytes);
    if (verified.getPageCount() !== originalPageCount) {
      throw new Error(
        `Structural compression changed the page count from ${originalPageCount} to ${verified.getPageCount()}.`,
      );
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The structurally compressed PDF could not be verified: ${cause.message}`
        : "The structurally compressed PDF could not be verified.",
    );
  }

  onProgress(55);
  let outputBytes = structuralBytes;
  let method = "Structural optimization";
  let jpegFallbackFailed = false;
  let pngFallbackFailed = false;

  if (level !== "low") {
    const settings = level === "high"
      ? { quality: 0.42, scale: 1.05 }
      : { quality: 0.62, scale: 1.2 };
    onStatus?.("Trying JPEG raster fallback for the selected compression level...");
    try {
      const rasterBytes = await rasterizePdf(
        file,
        settings.scale,
        "jpeg",
        settings.quality,
        onProgress,
        onStatus,
      );
      const rasterVerified = await PDFDocument.load(rasterBytes);
      if (rasterVerified.getPageCount() !== originalPageCount) {
        throw new Error("The raster fallback changed the page count.");
      }
      if (rasterBytes.length < structuralBytes.length) {
        outputBytes = rasterBytes;
        method = "JPEG raster fallback";
      }
    } catch {
      jpegFallbackFailed = true;
    }

    onStatus?.("Trying PNG raster fallback for text and fine-detail preservation...");
    try {
      const pngBytes = await rasterizePdf(
        file,
        settings.scale,
        "png",
        undefined,
        onProgress,
        onStatus,
      );
      const pngVerified = await PDFDocument.load(pngBytes);
      if (pngVerified.getPageCount() !== originalPageCount) {
        throw new Error("The PNG raster fallback changed the page count.");
      }
      if (pngBytes.length < structuralBytes.length && pngBytes.length < outputBytes.length) {
        outputBytes = pngBytes;
        method = "PNG raster fallback";
      }
    } catch {
      pngFallbackFailed = true;
    }
  }

  if (outputBytes.length >= file.size) {
    throw new Error(
      `No size reduction was achieved. Original: ${formatPdfSize(file.size)}; optimized result: ${formatPdfSize(outputBytes.length)}. The original PDF was not replaced.`,
    );
  }

  onProgress(95);
  const reduction = Math.max(0, ((file.size - outputBytes.length) / file.size) * 100);
  const levelLabel = level === "high" ? "High" : level === "balanced" ? "Balanced" : "Low";
  const fallbackNote = method === "JPEG raster fallback" || method === "PNG raster fallback"
    ? ` ${levelLabel} compression used a ${method === "JPEG raster fallback" ? "JPEG" : "PNG"} raster fallback. Text, links, and vectors may no longer be selectable.`
    : level === "low"
      ? " Low compression used structural optimization. Text, links, vectors, and page structure were preserved."
      : jpegFallbackFailed && pngFallbackFailed
        ? ` ${levelLabel} compression JPEG and PNG raster fallbacks could not be completed safely, so structural optimization was used. The selected level could not produce a different output for this PDF; text, links, vectors, and page structure were preserved.`
        : jpegFallbackFailed
          ? ` ${levelLabel} compression JPEG raster fallback could not be completed safely, but PNG did not produce a smaller output, so structural optimization was used. The selected level could not produce a different output for this PDF; text, links, vectors, and page structure were preserved.`
          : pngFallbackFailed
            ? ` ${levelLabel} compression PNG raster fallback could not be completed safely, but JPEG did not produce a smaller output, so structural optimization was used. The selected level could not produce a different output for this PDF; text, links, vectors, and page structure were preserved.`
            : ` ${levelLabel} compression could not produce a smaller JPEG or PNG raster fallback, so structural optimization was used. The selected level could not produce a different output for this PDF; text, links, vectors, and page structure were preserved.`;
  return {
    ...blobUrl(
      outputBytes,
      "application/pdf",
      `${baseName(file.name)}-compressed.pdf`,
    ),
    previewMessage:
      `Compression complete: ${formatPdfSize(file.size)} original → ${formatPdfSize(outputBytes.length)} compressed (${reduction.toFixed(1)}% smaller). `
      + `Method: ${method}.${fallbackNote}`,
  };
}

function orderedWordPageLines(
  items: PositionedPdfText[],
  pageWidth: number,
): PositionedLine[] {
  if (!items.length) return [];
  const minX = items.reduce((minimum, item) => Math.min(minimum, item.x), Infinity);
  const maxX = items.reduce((maximum, item) => Math.max(maximum, item.x + item.width), 0);
  const medianFontSize = [...items]
    .map((item) => item.fontSize)
    .sort((a, b) => a - b)[Math.floor(items.length / 2)] ?? 10;
  const starts = Array.from(new Set(items.map((item) => Math.round(item.x / 2) * 2)))
    .sort((a, b) => a - b);
  const gaps = starts.slice(1).map((start, index) => ({
    position: (starts[index]! + start) / 2,
    width: start - starts[index]!,
  })).filter((gap) =>
    gap.width >= Math.max(24, medianFontSize * 3)
    && gap.position > pageWidth * 0.15
    && gap.position < pageWidth * 0.85
  ).sort((a, b) => b.width - a.width);
  const split = gaps[0]?.position;

  if (!split || starts.length < 4 || maxX - minX < pageWidth * 0.55) {
    return positionedTextLines(items, Number.isFinite(minX) ? minX : 0);
  }

  const leftItems = items.filter((item) => item.x + item.width / 2 <= split);
  const rightItems = items.filter((item) => item.x + item.width / 2 > split);
  const leftMin = leftItems.reduce((minimum, item) => Math.min(minimum, item.x), minX);
  const rightMin = rightItems.reduce((minimum, item) => Math.min(minimum, item.x), split);
  return [
    ...positionedTextLines(leftItems, leftMin),
    ...positionedTextLines(rightItems, rightMin),
  ];
}

async function extractPdfWordPages(
  file: File,
  onProgress?: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let document: PDFDocumentProxy;
  try {
    document = await loadingTask.promise;
  } catch (cause) {
    await loadingTask.destroy();
    throw cause;
  }
  const pages: Array<{ page: number; text: string; confidence: number }> = [];
  let worker: Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>> | undefined;

  try {
    if (document.numPages > 200) {
      throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page browser conversion limit.`);
    }
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onStatus?.(`Reading PDF structure and text on page ${pageNumber}...`);
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const viewport = page.getViewport({ scale: 1 });
      const selectableItems: PositionedPdfText[] = [];
      let selectableLength = 0;
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const transform = item.transform;
        const fontSize = Math.hypot(transform[0] ?? 0, transform[1] ?? 0) || item.height || 10;
        selectableLength += item.str.trim().length;
        selectableItems.push({
          text: item.str,
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          width: Math.max(0, item.width),
          fontSize,
          endOfLine: item.hasEOL,
        });
      }

      let lines = orderedWordPageLines(selectableItems, viewport.width);
      let confidence = selectableLength >= 24 ? 100 : 0;

      if (selectableLength < 24) {
        if (!worker) {
          const { createWorker, PSM } = await import("tesseract.js");
          const assetRoot = new URL("/tesseract/", window.location.origin);
          worker = await createWorker("eng+ben", 1, {
            workerPath: new URL("worker.min.js", assetRoot).href,
            corePath: new URL("core/tesseract-core-lstm.wasm.js", assetRoot).href,
            langPath: new URL("lang", assetRoot).href.replace(/\/$/, ""),
            gzip: true,
            workerBlobURL: false,
          });
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        }
        onStatus?.(`Running local OCR on page ${pageNumber} of ${document.numPages}...`);
        const scale = Math.min(3, Math.sqrt(16_000_000 / (viewport.width * viewport.height)));
        const ocrScale = Math.max(1, scale);
        const ocrViewport = page.getViewport({ scale: ocrScale });
        const canvas = documentCreateCanvas(ocrViewport.width, ocrViewport.height);
        try {
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Canvas rendering is unavailable.");
          await page.render({ canvas, canvasContext: context, viewport: ocrViewport }).promise;
          const { data } = await worker.recognize(canvas, {}, { blocks: true });
          const ocrWords = (data.blocks ?? [])
            .flatMap((block) => block.paragraphs)
            .flatMap((paragraph) => paragraph.lines)
            .flatMap((line) => line.words)
            .filter((word) => word.text.trim());
          const ocrItems = ocrWords.map((word): PositionedPdfText => ({
            text: word.text,
            x: word.bbox.x0 / ocrScale,
            y: viewport.height - (word.bbox.y1 / ocrScale),
            width: (word.bbox.x1 - word.bbox.x0) / ocrScale,
            fontSize: (word.bbox.y1 - word.bbox.y0) / ocrScale,
          }));
          const ocrLines = orderedWordPageLines(ocrItems, viewport.width);
          const selectableLines = lines;
          const merged = mergeOcrLines(selectableLines, ocrLines);
          lines = merged;
          confidence = ocrWords.length
            ? Math.round(ocrWords.reduce((sum, word) => sum + word.confidence, 0) / ocrWords.length)
            : 0;
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      const text = lines.map((line) => line.text.trim()).filter(Boolean).join("\n");
      if (text.length > 500_000) {
        throw new Error(`Page ${pageNumber} exceeds the browser text-conversion limit. The output was stopped rather than silently truncated.`);
      }
      pages.push({ page: pageNumber, text, confidence });
      onProgress?.(10 + Math.round((pageNumber / document.numPages) * 35));
    }
  } finally {
    if (worker) await worker.terminate();
    await loadingTask.destroy();
  }
  return pages;
}

async function extractPdfStructuredPages(
  file: File,
  onProgress?: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let document: PDFDocumentProxy;
  try {
    document = await loadingTask.promise;
  } catch (cause) {
    await loadingTask.destroy();
    throw cause;
  }
  const pages: Array<{ page: number; text: string; confidence: number }> = [];

  try {
    if (document.numPages > 200) {
      throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page browser conversion limit.`);
    }
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onStatus?.(`Reading page structure ${pageNumber} of ${document.numPages}...`);
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: PositionedPdfText[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const transform = item.transform;
        const fontSize = Math.hypot(transform[0] ?? 0, transform[1] ?? 0) || item.height || 10;
        items.push({
          text: item.str,
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          width: Math.max(0, item.width),
          fontSize,
          endOfLine: item.hasEOL,
        });
      }
      const viewport = page.getViewport({ scale: 1 });
      const lines = items.length
        ? orderedWordPageLines(items, viewport.width)
        : [];
      const text = lines
        .map((line) => line.text.trim())
        .filter(Boolean)
        .join("\n");
      pages.push({
        page: pageNumber,
        text: text || "",
        confidence: text.length >= 24 ? 100 : 0,
      });
      onProgress?.(10 + Math.round((pageNumber / document.numPages) * 35));
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages;
}

type PositionedPdfText = {
  text: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  endOfLine?: boolean;
};

type PositionedCell = {
  x: number;
  text: string;
};
type PositionedLine = {
  y: number;
  fontSize: number;
  cells: PositionedCell[];
  text: string;
  codeText: string;
  indent: number;
  gapBefore: number;
};
type DetectedTable = {
  lines: number[];
  rows: string[][];
  columnStarts: number[];
  startY: number;
  endY: number;
  lowConfidence: boolean;
  hasVectorBoundaries: boolean;
};
type PdfDrawingSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};
type ExcelUnstructuredRecord = {
  page: number;
  position: string;
  reason: string;
  text: string;
};
type WorkbookSheetData = {
  name: string;
  headers: string[];
  rows: string[][];
  columnWidths?: number[];
  rowHeights?: number[];
  mergedRanges?: Array<{ startRow: number; endRow: number; startColumn: number; endColumn: number }>;
  hidden?: boolean;
};
type ExtractedContentRecord = {
  page: number;
  type: string;
  section: string;
  text: string;
};
type ExtractedListRecord = {
  page: number;
  number: string;
  text: string;
};
type ExtractedCodeRecord = {
  page: number;
  problemNumber: string;
  title: string;
  description: string;
  language: string;
  source: string;
  output: string;
  review: string;
};
type PageExtraction = {
  pageNumber: number;
  page: PDFPageProxy | null;
  view: number[];
  textItems: PositionedPdfText[];
  drawingSegments: PdfDrawingSegment[];
  drawingError: string;
  textLength: number;
  textError: string;
  hasImages: boolean;
  imageDetectionFailed: boolean;
  method: string;
  notes: string[];
  failed: boolean;
  lowConfidence: boolean;
};

function positionedTextLines(items: PositionedPdfText[], minimumX: number) {
  const sortedItems = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groupedLines: Array<{ y: number; fontSize: number; items: PositionedPdfText[] }> = [];
  for (const item of sortedItems) {
    const line = groupedLines[groupedLines.length - 1];
    const lastItem = line?.items[line.items.length - 1];
    const sameLine = line
      && !lastItem?.endOfLine
      && Math.abs(line.y - item.y) <= Math.max(4, Math.max(line.fontSize, item.fontSize) * 1.2);
    if (sameLine && line) {
      line.items.push(item);
    } else {
      groupedLines.push({ y: item.y, fontSize: item.fontSize || 10, items: [item] });
    }
  }

  const lines: PositionedLine[] = [];
  for (const groupedLine of groupedLines) {
    const lineItems = [...groupedLine.items].sort((a, b) => a.x - b.x);
    const threshold = Math.max(20, groupedLine.fontSize * 2.2);
    const cellGroups: PositionedPdfText[][] = [];
    for (const item of lineItems) {
      const currentCell = cellGroups[cellGroups.length - 1];
      const previous = currentCell?.[currentCell.length - 1];
      const gap = previous ? item.x - previous.x - previous.width : 0;
      if (!previous || gap > threshold) {
        cellGroups.push([item]);
      } else {
        currentCell.push(item);
      }
    }

    const cells = cellGroups.map((cellItems) => ({
      x: cellItems[0]?.x ?? 0,
      text: cellItems.map((item) => item.text).join(" ").trim(),
    }));
    const lineText = cells.map((cell) => cell.text).join(cells.length > 1 ? "\t" : "");
    const firstX = lineItems[0]?.x ?? minimumX;
    const indent = Math.max(0, Math.min(32, Math.round((firstX - minimumX) / Math.max(3, groupedLine.fontSize * 0.42))));
    const previousLine = lines[lines.length - 1];
    lines.push({
      y: groupedLine.y,
      fontSize: groupedLine.fontSize,
      cells,
      text: lineText,
      codeText: `${" ".repeat(indent)}${lineText}`,
      indent,
      gapBefore: previousLine ? Math.max(0, previousLine.y - groupedLine.y) : 0,
    });
  }
  return lines;
}

type PdfTransform = [number, number, number, number, number, number];

function multiplyPdfTransforms(current: PdfTransform, next: number[]): PdfTransform {
  return [
    current[0] * next[0]! + current[2] * next[1]!,
    current[1] * next[0]! + current[3] * next[1]!,
    current[0] * next[2]! + current[2] * next[3]!,
    current[1] * next[2]! + current[3] * next[3]!,
    current[0] * next[4]! + current[2] * next[5]! + current[4],
    current[1] * next[4]! + current[3] * next[5]! + current[5],
  ];
}

function transformPdfPoint(
  transform: PdfTransform,
  x: number,
  y: number,
): [number, number] {
  return [
    transform[0] * x + transform[2] * y + transform[4],
    transform[1] * x + transform[3] * y + transform[5],
  ];
}

async function extractPdfDrawingSegments(
  page: PDFPageProxy,
  pdfjs: Awaited<ReturnType<typeof pdfJs>>,
) {
  const operatorList = await page.getOperatorList();
  const ops = pdfjs.OPS;
  const segments: PdfDrawingSegment[] = [];
  const transformStack: PdfTransform[] = [];
  let transform: PdfTransform = [1, 0, 0, 1, 0, 0];
  const strokeOperations = new Set([
    ops.stroke,
    ops.closeStroke,
    ops.fillStroke,
    ops.eoFillStroke,
    ops.closeFillStroke,
    ops.closeEOFillStroke,
  ]);
  const fillOperations = new Set([
    ops.fill,
    ops.eoFill,
    ops.fillStroke,
    ops.eoFillStroke,
    ops.closeFillStroke,
    ops.closeEOFillStroke,
  ]);

  for (let index = 0; index < operatorList.fnArray.length; index++) {
    const operation = operatorList.fnArray[index];
    const args = operatorList.argsArray[index] ?? [];
    if (operation === ops.save || operation === ops.paintFormXObjectBegin || operation === ops.beginGroup) {
      transformStack.push([...transform]);
      if (operation === ops.paintFormXObjectBegin) {
        const matrixArg = args[0];
        const matrix = Array.isArray(matrixArg)
          ? matrixArg
          : matrixArg instanceof Float32Array
            ? Array.from(matrixArg)
            : null;
        if (matrix?.length === 6 && matrix.every(Number.isFinite)) {
          transform = multiplyPdfTransforms(transform, matrix);
        }
      }
      continue;
    }
    if (operation === ops.restore || operation === ops.paintFormXObjectEnd || operation === ops.endGroup) {
      transform = transformStack.pop() ?? transform;
      continue;
    }
    if (operation === ops.transform) {
      const matrixArg = args[0];
      const matrix = Array.isArray(matrixArg)
        ? matrixArg
        : matrixArg instanceof Float32Array
          ? Array.from(matrixArg)
          : null;
      if (matrix?.length === 6 && matrix.every(Number.isFinite)) {
        transform = multiplyPdfTransforms(transform, matrix);
      }
      continue;
    }
    if (operation !== ops.constructPath) continue;

    const paintOperation = args[0];
    const pathArgs = args[1];
    const path = Array.isArray(pathArgs) ? pathArgs[0] : null;
    if (
      typeof paintOperation !== "number"
      || (!(path instanceof Float32Array))
      || (!strokeOperations.has(paintOperation) && !fillOperations.has(paintOperation))
    ) {
      continue;
    }

    let cursor = 0;
    let currentPoint: [number, number] | null = null;
    let subpathStart: [number, number] | null = null;
    const pathSegments: PdfDrawingSegment[] = [];
    const addSegment = (from: [number, number] | null, to: [number, number]) => {
      if (!from) return;
      const start = transformPdfPoint(transform, from[0], from[1]);
      const end = transformPdfPoint(transform, to[0], to[1]);
      if (![...start, ...end].every(Number.isFinite)) return;
      pathSegments.push({ x1: start[0], y1: start[1], x2: end[0], y2: end[1] });
    };

    while (cursor < path.length) {
      const command = path[cursor++]!;
      if (command === 0 || command === 1) {
        if (cursor + 1 >= path.length) break;
        const nextPoint: [number, number] = [path[cursor++]!, path[cursor++]!];
        if (command === 0) {
          currentPoint = nextPoint;
          subpathStart = nextPoint;
        } else {
          addSegment(currentPoint, nextPoint);
          currentPoint = nextPoint;
        }
      } else if (command === 2) {
        if (cursor + 5 >= path.length) break;
        currentPoint = [path[cursor + 4]!, path[cursor + 5]!];
        cursor += 6;
      } else if (command === 3) {
        if (cursor + 3 >= path.length) break;
        currentPoint = [path[cursor + 2]!, path[cursor + 3]!];
        cursor += 4;
      } else if (command === 4) {
        if (currentPoint && subpathStart) addSegment(currentPoint, subpathStart);
        currentPoint = subpathStart;
      }
    }

    const isRectangleFill = fillOperations.has(paintOperation)
      && !strokeOperations.has(paintOperation)
      && pathSegments.length === 4;
    if (!strokeOperations.has(paintOperation) && !isRectangleFill) continue;
    for (const segment of pathSegments) {
      const width = Math.abs(segment.x2 - segment.x1);
      const height = Math.abs(segment.y2 - segment.y1);
      if ((width <= 1.5 && height >= 8) || (height <= 1.5 && width >= 8)) {
        segments.push(segment);
      }
    }
  }
  return segments;
}

function positionedExcelTextLines(
  items: PositionedPdfText[],
  minimumX: number,
  drawingSegments: PdfDrawingSegment[],
) {
  const sortedItems = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groupedLines: Array<{ y: number; fontSize: number; items: PositionedPdfText[] }> = [];
  for (const item of sortedItems) {
    const line = groupedLines[groupedLines.length - 1];
    const lastItem = line?.items[line.items.length - 1];
    const sameLine = line
      && !lastItem?.endOfLine
      && Math.abs(line.y - item.y) <= Math.max(4, Math.max(line.fontSize, item.fontSize) * 1.2);
    if (sameLine && line) {
      line.items.push(item);
    } else {
      groupedLines.push({ y: item.y, fontSize: item.fontSize || 10, items: [item] });
    }
  }

  const lines: PositionedLine[] = [];
  for (const groupedLine of groupedLines) {
    const lineItems = [...groupedLine.items].sort((a, b) => a.x - b.x);
    const threshold = Math.max(12, groupedLine.fontSize * 1.4);
    const cellGroups: PositionedPdfText[][] = [];
    for (const item of lineItems) {
      const currentCell = cellGroups[cellGroups.length - 1];
      const previous = currentCell?.[currentCell.length - 1];
      const gap = previous ? item.x - previous.x - previous.width : 0;
      const crossesDrawingBoundary = !!previous && drawingSegments.some((segment) => {
        const isVertical = Math.abs(segment.x2 - segment.x1) <= 1.5;
        const minY = Math.min(segment.y1, segment.y2);
        const maxY = Math.max(segment.y1, segment.y2);
        return isVertical
          && segment.x1 >= previous.x + previous.width - 2
          && segment.x1 <= item.x + 2
          && groupedLine.y >= minY - groupedLine.fontSize
          && groupedLine.y <= maxY + groupedLine.fontSize;
      });
      if (!previous || gap > threshold || crossesDrawingBoundary) {
        cellGroups.push([item]);
      } else {
        currentCell.push(item);
      }
    }

    const cells = cellGroups.map((cellItems) => ({
      x: cellItems[0]?.x ?? 0,
      text: cellItems.map((item) => item.text).join(" ").trim(),
    }));
    const lineText = cells.map((cell) => cell.text).join(cells.length > 1 ? "\t" : "");
    const firstX = lineItems[0]?.x ?? minimumX;
    const indent = Math.max(0, Math.min(32, Math.round((firstX - minimumX) / Math.max(3, groupedLine.fontSize * 0.42))));
    const previousLine = lines[lines.length - 1];
    lines.push({
      y: groupedLine.y,
      fontSize: groupedLine.fontSize,
      cells,
      text: lineText,
      codeText: `${" ".repeat(indent)}${lineText}`,
      indent,
      gapBefore: previousLine ? Math.max(0, previousLine.y - groupedLine.y) : 0,
    });
  }
  return lines;
}

function mergeOcrLines(
  selectableLines: PositionedLine[],
  ocrLines: PositionedLine[],
): PositionedLine[] {
  const merged = [...selectableLines];
  for (const ocrLine of ocrLines) {
    const normalized = ocrLine.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    if (!normalized) continue;
    const duplicate = selectableLines.some((line) => {
      const selectable = line.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      const sameLine = Math.abs(line.y - ocrLine.y) <= Math.max(4, line.fontSize * 0.7);
      return sameLine && selectable === normalized;
    });
    if (!duplicate) merged.push(ocrLine);
  }

  merged.sort((a, b) => b.y - a.y || (a.cells[0]?.x ?? 0) - (b.cells[0]?.x ?? 0));
  return merged.map((line, index) => ({
    ...line,
    gapBefore: index > 0 ? Math.max(0, merged[index - 1]!.y - line.y) : 0,
  }));
}

function tableAnchors(rows: PositionedLine[], requireRepeated = false) {
  const anchors: Array<{ x: number; count: number; rowIndexes: Set<number> }> = [];
  const tolerance = rows.reduce((maximum, row) => Math.max(maximum, row.fontSize * 1.7), 12);
  for (const [rowIndex, row] of rows.entries()) {
    for (const cell of row.cells) {
      const closest = anchors
        .map((anchor, index) => ({ anchor, index, distance: Math.abs(anchor.x - cell.x) }))
        .filter((entry) => entry.distance <= tolerance)
        .sort((a, b) => a.distance - b.distance)[0];
      if (closest) {
        const anchor = anchors[closest.index]!;
        if (!anchor.rowIndexes.has(rowIndex)) {
          anchor.x = ((anchor.x * anchor.count) + cell.x) / (anchor.count + 1);
          anchor.count++;
          anchor.rowIndexes.add(rowIndex);
        }
      } else {
        anchors.push({ x: cell.x, count: 1, rowIndexes: new Set([rowIndex]) });
      }
    }
  }
  return anchors
    .filter((anchor) => !requireRepeated || anchor.count >= 2)
    .map((anchor) => anchor.x)
    .sort((a, b) => a - b);
}

function tableRowsAligned(row: PositionedLine, anchors: number[]) {
  if (row.cells.length < 2) return false;
  const tolerance = Math.max(24, row.fontSize * 2.5);
  const aligned = row.cells.filter((cell) => anchors.some((anchor) => Math.abs(anchor - cell.x) <= tolerance));
  return aligned.length >= Math.min(2, row.cells.length);
}

function mapTableRow(row: PositionedLine, anchors: number[]) {
  const values = Array.from({ length: anchors.length }, () => "");
  const tolerance = Math.max(18, row.fontSize * 2.5);
  for (const cell of row.cells) {
    const columnIndex = anchors
      .map((anchor, index) => ({ index, distance: Math.abs(anchor - cell.x) }))
      .sort((a, b) => a.distance - b.distance)[0]?.index;
    if (columnIndex === undefined) continue;
    if (Math.abs(anchors[columnIndex]! - cell.x) > tolerance && values[columnIndex]) {
      values[columnIndex] += ` ${cell.text}`;
      continue;
    }
    values[columnIndex] = values[columnIndex]
      ? `${values[columnIndex]} ${cell.text}`
      : cell.text;
  }
  return values;
}

function hasVectorTableBoundaries(
  row: PositionedLine,
  drawingSegments: PdfDrawingSegment[],
) {
  if (row.cells.length < 2) return false;
  const firstCell = row.cells[0];
  const lastCell = row.cells[row.cells.length - 1];
  if (!firstCell || !lastCell) return false;
  const estimatedRight = lastCell.x + Math.max(
    row.fontSize * 2,
    [...lastCell.text].length * row.fontSize * 0.45,
  );
  const left = firstCell.x - row.fontSize * 1.5;
  const right = estimatedRight + row.fontSize * 1.5;
  const verticals = new Set<number>();
  const horizontals = new Set<number>();
  for (const segment of drawingSegments) {
    const minX = Math.min(segment.x1, segment.x2);
    const maxX = Math.max(segment.x1, segment.x2);
    const minY = Math.min(segment.y1, segment.y2);
    const maxY = Math.max(segment.y1, segment.y2);
    if (
      Math.abs(segment.x2 - segment.x1) <= 1.5
      && segment.x1 >= left
      && segment.x1 <= right
      && row.y >= minY - row.fontSize * 1.5
      && row.y <= maxY + row.fontSize * 1.5
    ) {
      verticals.add(Math.round(segment.x1 / 2) * 2);
    }
    if (
      Math.abs(segment.y2 - segment.y1) <= 1.5
      && maxX - minX >= (right - left) * 0.55
      && minX <= left + row.fontSize * 2
      && maxX >= right - row.fontSize * 2
      && Math.abs(segment.y1 - row.y) <= row.fontSize * 3
    ) {
      horizontals.add(Math.round(segment.y1 / 2) * 2);
    }
  }
  return verticals.size >= row.cells.length - 1 && horizontals.size >= 2;
}

function detectTables(lines: PositionedLine[], drawingSegments: PdfDrawingSegment[]) {
  const tables: DetectedTable[] = [];
  let index = 0;
  while (index < lines.length) {
    const first = lines[index]!;
    if (
      (first.cells.length < 2 && !hasVectorTableBoundaries(first, drawingSegments))
      || isBulletLine(first.text)
    ) {
      index++;
      continue;
    }

    const tableLines = [index];
    const rows = [first];
    let vectorBoundaryRows = hasVectorTableBoundaries(first, drawingSegments) ? 1 : 0;
    let next = index + 1;
    while (next < lines.length) {
      const candidate = lines[next]!;
      const previous = rows[rows.length - 1]!;
      const verticalGap = previous.y - candidate.y;
      const hasVectorBoundaries = hasVectorTableBoundaries(candidate, drawingSegments);
      if (
        candidate.cells.length < 2
        || isBulletLine(candidate.text)
        || verticalGap > Math.max(64, candidate.fontSize * 5)
        || (!tableRowsAligned(candidate, tableAnchors(rows)) && !hasVectorBoundaries)
      ) {
        break;
      }
      tableLines.push(next);
      rows.push(candidate);
      if (hasVectorBoundaries) vectorBoundaryRows++;
      next++;
    }

    const allAnchors = tableAnchors(rows);
    const repeatedAnchors = tableAnchors(rows, true);
    const anchors = repeatedAnchors.length >= 2
      ? repeatedAnchors
      : allAnchors;
    const mappedRows = rows.map((row) => mapTableRow(row, anchors));
    let lastY = rows[rows.length - 1]!.y;
    let continuation = next;
    let hasWrappedLines = false;
    while (continuation < lines.length) {
      const candidate = lines[continuation]!;
      const verticalGap = lastY - candidate.y;
      const tolerance = Math.max(12, candidate.fontSize * 1.25);
      const columnIndex = anchors
        .map((anchor, column) => ({ column, distance: Math.abs(anchor - (candidate.cells[0]?.x ?? Infinity)) }))
        .sort((a, b) => a.distance - b.distance)[0];
      if (
        candidate.cells.length !== 1
        || verticalGap > Math.max(18, candidate.fontSize * 1.7)
        || !columnIndex
        || columnIndex.distance > tolerance
      ) {
        break;
      }
      const currentRow = mappedRows[mappedRows.length - 1]!;
      currentRow[columnIndex.column] = currentRow[columnIndex.column]
        ? `${currentRow[columnIndex.column]}\n${candidate.cells[0]?.text ?? ""}`
        : candidate.cells[0]?.text ?? "";
      tableLines.push(continuation);
      hasWrappedLines = true;
      lastY = candidate.y;
      continuation++;
    }

    const hasVectorBoundaries = vectorBoundaryRows >= Math.min(2, rows.length);
    if (rows.length >= 2 || hasVectorBoundaries) {
      tables.push({
        lines: tableLines,
        rows: mappedRows,
        columnStarts: anchors,
        startY: first.y,
        endY: lastY,
        hasVectorBoundaries,
        lowConfidence: anchors.length < 2
          || (!hasVectorBoundaries && (hasWrappedLines || allAnchors.length > anchors.length))
          || mappedRows.some((row) => row.some((cell) => !cell.trim())),
      });
    }
    index = Math.max(next, continuation);
  }
  return tables;
}

function isBulletLine(text: string) {
  return /^\s*[•●▪◦*+-]\s+\S/.test(text);
}

function isListLine(text: string) {
  return /^\s*(?:(?:\d+(?:\.\d+)*[.)]?)|[•●▪◦*+-])\s+\S/.test(text);
}

function listParts(text: string) {
  const match = text.match(/^\s*((?:\d+(?:\.\d+)*[.)]?)|[•●▪◦*+-])\s+(.*)$/);
  return match ? { number: match[1] ?? "", text: match[2] ?? "" } : { number: "", text };
}

function problemParts(text: string) {
  const match = text.match(/^\s*(?:question|problem)\s*(?:no\.?\s*)?#?\s*([\dA-Z][\w.-]*)\s*[:.)-]?\s*(.*)$/i);
  return match
    ? { number: match[1] ?? "", title: (match[2] ?? "").trim() }
    : null;
}

function isOutputLine(text: string) {
  return /^\s*(?:(?:sample|expected)\s+)?output\s*:?/i.test(text);
}

function outputText(text: string) {
  return text.replace(/^\s*(?:(?:sample|expected)\s+)?output\s*:?/i, "").trim();
}

function looksLikeCode(text: string, indent = 0) {
  const trimmed = text.trim();
  return /^(?:#include\b|#define\b|import\s+[\w.*{]|from\s+[\w.]+\s+import\b|package\s+[\w.]+|(?:public|private|protected|static|void|class|function|def|const|let|var|print|printf|scanf|console\.log|System\.out)\b)/i.test(trimmed)
    || /^(?:(?:int|float|double|char)\s+[A-Za-z_]\w*\s*(?:[=(;{]|$)|(?:if|while|switch)\s*\(|for\s*\(|for\s+\w+\s+in\b|else\s*:)/i.test(trimmed)
    || /(?:=>|:=|==|!=|[{};])/.test(trimmed)
    || (indent > 0 && /^[A-Za-z_$][\w$.[\]]*\s*=\s*[^=]/.test(trimmed));
}

function programmingLanguage(source: string) {
  if (/#include\b|\b(?:printf|scanf)\s*\(|\bint\s+main\s*\(/i.test(source)) return "C/C++";
  if (/\b(?:System\.out|public\s+class)\b/.test(source)) return "Java";
  if (/\b(?:def|from\s+\w+\s+import|print\s*\()/i.test(source)) return "Python";
  if (/\b(?:console\.log|const|let|function)\b|=>/.test(source)) return "JavaScript";
  return "";
}

function isHeading(line: PositionedLine, medianFontSize: number) {
  const text = line.text.trim();
  return text.length > 0 && text.length < 100 && (
    line.fontSize >= medianFontSize * 1.25
    || /^[A-Z0-9][A-Z0-9\s:&/-]{2,}$/.test(text)
    || (text.endsWith(":") && !/[.!?]$/.test(text))
  );
}

function tableHeaderMatches(first: string[], second: string[]) {
  const normalize = (cells: string[]) => cells
    .map((cell) => cell.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "").trim());
  const left = normalize(first);
  const right = normalize(second);
  return left.length >= 2
    && left.length === right.length
    && left.every((cell, index) => cell.length > 0 && cell === right[index]);
}

function tableContinuation(
  previous: DetectedTable & { pageWidth: number; header: string[] },
  current: DetectedTable,
  pageView: number[],
) {
  if (!previous || previous.endY === undefined) return false;
  const pageHeight = pageView[3]! - pageView[1]!;
  const minY = pageView[1]!;
  const beginsNearTop = current.startY - minY > pageHeight * 0.68;
  const previousNearBottom = previous.endY - minY < pageHeight * 0.32;
  const currentWidth = pageView[2]! - pageView[0]!;
  const columnsMatch = previous.columnStarts.length === current.columnStarts.length
    && previous.columnStarts.every((anchor, index) => (
      Math.abs(
        anchor / Math.max(1, previous.pageWidth)
        - current.columnStarts[index]! / Math.max(1, currentWidth),
      ) <= 0.035
    ));
  const repeatedHeader = tableHeaderMatches(previous.header, current.rows[0] ?? []);
  return beginsNearTop && previousNearBottom && (columnsMatch || repeatedHeader);
}

async function extractPdfContent(
  file: File,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let document: PDFDocumentProxy;
  try {
    document = await loadingTask.promise;
  } catch {
    await loadingTask.destroy();
    throw new Error("This PDF could not be opened. It may be invalid, damaged, or password-protected.");
  }

  const pages: PageExtraction[] = [];
  const pageCount = document.numPages;
  let totalSelectableItems = 0;
  const contentRecords: ExtractedContentRecord[] = [];
  const listRecords: ExtractedListRecord[] = [];
  const codeRecords: ExtractedCodeRecord[] = [];
  const unstructuredRecords: ExcelUnstructuredRecord[] = [];
  const tableSheetRows: string[][] = [];
  const pageReports: PdfExcelPageReport[] = [];
  const programmingProblemKeys = new Set<string>();
  let tableSequence = 0;
  let activeTable: (DetectedTable & {
    tableNumber: number;
    nextRow: number;
    pageNumber: number;
    pageWidth: number;
    header: string[];
  }) | undefined;
  try {
    if (pageCount > 200) {
      throw new Error(`This PDF has ${pageCount} pages, exceeding the 200-page browser extraction limit.`);
    }
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      onStatus?.(`Reading selectable text from page ${pageNumber} of ${pageCount} on your device...`);
      let page: PDFPageProxy | null = null;
      let view: number[] = [];
      const textItems: PositionedPdfText[] = [];
      const drawingSegments: PdfDrawingSegment[] = [];
      let drawingError = "";
      let textLength = 0;
      let textError = "";
      let hasImages = false;
      let imageDetectionFailed = false;
      try {
        page = await document.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        view = [0, 0, viewport.width, viewport.height];
        try {
          drawingSegments.push(...await extractPdfDrawingSegments(page, pdfjs));
        } catch (cause) {
          drawingError = cause instanceof Error ? cause.message : "PDF drawing boundaries could not be read.";
        }
        const content = await page.getTextContent();
        for (const item of content.items) {
          if (!("str" in item) || !item.str) continue;
          const transform = item.transform;
          const fontSize = Math.hypot(transform[0] ?? 0, transform[1] ?? 0) || item.height || 10;
          const segments = item.str.replace(/\r/g, "").split("\n");
          const segmentWidth = item.width / Math.max(1, item.str.length);
          segments.forEach((segment, segmentIndex) => {
            if (!segment.trim()) return;
            textLength += segment.trim().length;
            textItems.push({
              text: segment,
              x: (transform[4] ?? 0),
              y: (transform[5] ?? 0) - (segmentIndex * fontSize),
              width: Math.max(0, segment.length * segmentWidth),
              fontSize,
              endOfLine: segmentIndex === segments.length - 1 && item.hasEOL,
            });
          });
        }
        if (textLength < 120) {
          try {
            const operators = await page.getOperatorList();
            const imageOperations = [
              pdfjs.OPS.paintImageXObject,
              pdfjs.OPS.paintInlineImageXObject,
              pdfjs.OPS.paintImageMaskXObject,
              pdfjs.OPS.paintImageXObjectRepeat,
              pdfjs.OPS.paintInlineImageXObjectGroup,
            ];
            hasImages = operators.fnArray.some((operation) => imageOperations.includes(operation));
          } catch {
            imageDetectionFailed = true;
          }
        }
      } catch (cause) {
        textError = cause instanceof Error ? cause.message : "Selectable text could not be read.";
      }

      totalSelectableItems += textItems.length;
      pages.push({
        pageNumber,
        page,
        view,
        textItems,
        drawingSegments,
        drawingError,
        textLength,
        textError,
        hasImages,
        imageDetectionFailed,
        method: textLength >= 24 && !(hasImages && textLength < 120) ? "Selectable text" : "OCR",
        notes: [
          ...(textError ? [`Selectable text extraction failed: ${textError}`] : []),
          ...(drawingError ? [`Drawing boundary extraction was incomplete: ${drawingError}`] : []),
          ...(imageDetectionFailed ? ["Embedded-image detection failed; OCR was selected only when selectable text was sparse."] : []),
        ],
        failed: !page,
        lowConfidence: false,
      });
      onProgress(5 + Math.round((pageNumber / pageCount) * 12));
    }

    const ocrPages = pages.filter((page) => (
      page.page && (page.textLength < 24 || (page.hasImages && page.textLength < 120))
    ));
    let ocrWorker: Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>> | undefined;
    let currentOcrPage = 0;
    let currentOcrIndex = 0;
    let lastReportedPercent = -1;
    const pageLines = new Map<number, PositionedLine[]>();
    for (const page of pages) {
      if (!page.page) continue;
      const minimumX = page.textItems.reduce((minimum, item) => Math.min(minimum, item.x), Infinity);
      pageLines.set(
        page.pageNumber,
        positionedExcelTextLines(page.textItems, Number.isFinite(minimumX) ? minimumX : 0, page.drawingSegments),
      );
    }

    if (ocrPages.length) {
      onStatus?.("Scanned or sparse-text pages detected. Loading Bangla and English OCR on your device...");
      try {
        const { createWorker, PSM } = await import("tesseract.js");
        const assetRoot = new URL("/tesseract/", window.location.origin);
        ocrWorker = await createWorker("eng+ben", 1, {
          workerPath: new URL("worker.min.js", assetRoot).href,
          corePath: new URL("core/tesseract-core-lstm.wasm.js", assetRoot).href,
          langPath: new URL("lang", assetRoot).href.replace(/\/$/, ""),
          gzip: true,
          workerBlobURL: false,
          logger: ({ status, progress }) => {
            if (!currentOcrPage || status !== "recognizing text" || !Number.isFinite(progress)) return;
            const percent = Math.floor(progress * 10) * 10;
            if (percent === lastReportedPercent) return;
            lastReportedPercent = percent;
            onStatus?.(`OCR processing page ${currentOcrPage} of ${pageCount} (${percent}%) on your device...`);
            onProgress(20 + Math.round(((currentOcrIndex + progress) / ocrPages.length) * 60));
          },
        });
        await ocrWorker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      } catch (cause) {
        const details = cause instanceof Error ? ` ${cause.message}` : "";
        for (const page of ocrPages) {
          page.failed = true;
          page.notes.push(`Bangla and English OCR could not be initialized.${details}`);
        }
      }
    }

    try {
      if (ocrWorker) {
        for (let index = 0; index < ocrPages.length; index++) {
          const pageData = ocrPages[index]!;
          const page = pageData.page!;
          currentOcrPage = pageData.pageNumber;
          currentOcrIndex = index;
          lastReportedPercent = -1;
          onStatus?.(`OCR processing page ${currentOcrPage} of ${pageCount} on your device...`);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = Math.min(4, Math.sqrt(16_000_000 / (baseViewport.width * baseViewport.height)));
          if (!Number.isFinite(scale) || scale < 0.25) {
            pageData.failed = true;
            pageData.notes.push("This page is too large to process safely with browser OCR.");
            continue;
          }

          const viewport = page.getViewport({ scale });
          const canvas = documentCreateCanvas(viewport.width, viewport.height);
          try {
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Canvas rendering is unavailable.");
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            const { data } = await ocrWorker.recognize(canvas, {}, { blocks: true });
            const words = (data.blocks ?? [])
              .flatMap((block) => block.paragraphs)
              .flatMap((paragraph) => paragraph.lines)
              .flatMap((line) => line.words)
              .filter((word) => word.text.trim());
            const ocrItems = words.map((word): PositionedPdfText => ({
              text: word.text,
              x: word.bbox.x0 / scale,
              y: baseViewport.height - (word.bbox.y1 / scale),
              width: (word.bbox.x1 - word.bbox.x0) / scale,
              fontSize: (word.bbox.y1 - word.bbox.y0) / scale,
            }));
            const existingLines = pageLines.get(pageData.pageNumber) ?? [];
            const minimumX = pageData.textItems.length
              ? pageData.textItems.reduce((minimum, item) => Math.min(minimum, item.x), Infinity)
              : ocrItems.reduce((minimum, item) => Math.min(minimum, item.x), Infinity);
            const recognizedLines = positionedExcelTextLines(
              ocrItems,
              Number.isFinite(minimumX) ? minimumX : 0,
              pageData.drawingSegments,
            );
            pageLines.set(pageData.pageNumber, mergeOcrLines(existingLines, recognizedLines));
            const averageConfidence = words.length
              ? words.reduce((sum, word) => sum + word.confidence, 0) / words.length
              : 0;
            pageData.method = pageData.textLength >= 24 ? "Selectable text + OCR" : "OCR";
            if (words.length === 0 || averageConfidence < 55) {
              pageData.lowConfidence = true;
              pageData.notes.push(words.length === 0
                ? "OCR did not recognize text on this page."
                : `OCR confidence was low (${Math.round(averageConfidence)}%).`);
              if (ocrItems.length) {
                unstructuredRecords.push({
                  page: pageData.pageNumber,
                  position: "OCR coordinates",
                  reason: `Low-confidence OCR (${Math.round(averageConfidence)}%).`,
                  text: ocrItems.map((item) => item.text).join(" "),
                });
              }
            }
          } catch (cause) {
            pageData.failed = true;
            const details = cause instanceof Error ? ` ${cause.message}` : "";
            pageData.notes.push(`English OCR failed on page ${pageData.pageNumber}.${details}`);
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
          onProgress(20 + Math.round(((index + 1) / ocrPages.length) * 60));
        }
      }
    } finally {
      if (ocrWorker) await ocrWorker.terminate();
    }

    for (const pageData of pages) {
      const page = pageData.page;
      const lines = pageLines.get(pageData.pageNumber) ?? [];
      if (!page) {
        pageReports.push({
          pageNumber: pageData.pageNumber,
          processed: false,
          method: "Failed",
          contentTypes: [],
          tablesDetected: 0,
          tableRows: 0,
          programmingProblems: 0,
          codeBlocks: 0,
          textBlocks: 0,
          listItems: 0,
          lowConfidence: true,
          notes: [...pageData.notes, "The PDF page could not be opened."],
        });
        activeTable = undefined;
        continue;
      }

      const tables = detectTables(lines, pageData.drawingSegments);
      const tableLineIndexes = new Set<number>();
      let pageTableRows = 0;
      let pageTableGroups = 0;
      let pageTableConfidenceIssue = false;
      for (let tableIndex = 0; tableIndex < tables.length; tableIndex++) {
        const table = tables[tableIndex]!;
        const continues = tableIndex === 0
          && activeTable?.pageNumber === pageData.pageNumber - 1
          && tableContinuation(
              activeTable,
              table,
              [0, 0, pageData.view[2]!, pageData.view[3]!],
            );
        const tableNumber = continues ? activeTable!.tableNumber : ++tableSequence;
        let rowNumber = continues ? activeTable!.nextRow : 1;
        pageTableGroups++;
        pageTableConfidenceIssue ||= table.lowConfidence;
        for (const lineIndex of table.lines) tableLineIndexes.add(lineIndex);
        const repeatedHeader = continues
          && tableHeaderMatches(activeTable!.header, table.rows[0] ?? []);
        const rowsToWrite = repeatedHeader ? table.rows.slice(1) : table.rows;
        pageTableRows += rowsToWrite.length;
        if (table.lowConfidence) {
          table.rows.forEach((cells, rowIndex) => {
            unstructuredRecords.push({
              page: pageData.pageNumber,
              position: `Table ${tableNumber}, row ${rowIndex + 1}`,
              reason: "Detected table has uncertain column or row boundaries.",
              text: cells.join("\t"),
            });
          });
        }
        rowsToWrite.forEach((cells) => {
          tableSheetRows.push([
            String(pageData.pageNumber),
            String(tableNumber),
            String(rowNumber++),
            ...cells,
          ]);
        });
        if (tableIndex === tables.length - 1) {
          const pageBottom = pageData.view[1]!;
          const pageHeight = pageData.view[3]! - pageBottom;
          const nearBottom = table.endY - pageBottom < pageHeight * 0.32;
          activeTable = nearBottom
            ? {
                ...table,
                pageWidth: pageData.view[2]! - pageData.view[0]!,
                header: table.rows[0] ?? [],
                tableNumber,
                nextRow: rowNumber,
                pageNumber: pageData.pageNumber,
              }
            : undefined;
        }
      }
      const unstructuredColumnLines = lines.some((line, lineIndex) =>
        line.cells.length >= 2
        && !tableLineIndexes.has(lineIndex)
        && !isBulletLine(line.text));
      if (unstructuredColumnLines) {
        for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
          const line = lines[lineIndex]!;
          if (
            line.cells.length >= 2
            && !tableLineIndexes.has(lineIndex)
            && !isBulletLine(line.text)
          ) {
            unstructuredRecords.push({
              page: pageData.pageNumber,
              position: `Line ${lineIndex + 1}, approximate Y ${Math.round(line.y)}`,
              reason: "Column-like text was not assigned to a confident table structure.",
              text: line.text,
            });
          }
        }
      }
      pageTableConfidenceIssue ||= unstructuredColumnLines;
      if (tables.length === 0) activeTable = undefined;

      const pageContentStart = contentRecords.length;
      const pageListStart = listRecords.length;
      const pageCodeStart = codeRecords.length;
      const fontSizes = lines.map((line) => line.fontSize).sort((a, b) => a - b);
      const medianFontSize = fontSizes[Math.floor(fontSizes.length / 2)] || 10;
      let section = "";
      let problemNumber = "";
      let problemTitle = "";
      let problemDescription: string[] = [];

      for (let index = 0; index < lines.length;) {
        const line = lines[index]!;
        const lineText = line.text.trim();
        if (!lineText) {
          index++;
          continue;
        }

        if (tableLineIndexes.has(index)) {
          contentRecords.push({
            page: pageData.pageNumber,
            type: "Table",
            section,
            text: line.text,
          });
          index++;
          continue;
        }

        const problem = problemParts(lineText);
        if (problem) {
          problemNumber = problem.number;
          problemTitle = problem.title;
          problemDescription = [];
          section = lineText;
          contentRecords.push({ page: pageData.pageNumber, type: "Problem", section, text: lineText });
          index++;
          continue;
        }

        if (isListLine(lineText)) {
          const item = listParts(lineText);
          let text = item.text;
          let next = index + 1;
          while (
            next < lines.length
            && !tableLineIndexes.has(next)
            && !isListLine(lines[next]!.text.trim())
            && !looksLikeCode(lines[next]!.text.trim(), lines[next]!.indent)
            && lines[next]!.gapBefore <= Math.max(18, line.fontSize * 1.6)
            && lines[next]!.indent > line.indent
          ) {
            text += `\n${lines[next]!.text.trim()}`;
            next++;
          }
          listRecords.push({ page: pageData.pageNumber, number: item.number, text });
          contentRecords.push({
            page: pageData.pageNumber,
            type: "List",
            section,
            text: item.number ? `${item.number} ${text}` : text,
          });
          index = next;
          continue;
        }

        if (looksLikeCode(lineText, line.indent)) {
          const codeLines = [line.codeText];
          let next = index + 1;
          while (
            next < lines.length
            && !tableLineIndexes.has(next)
            && !problemParts(lines[next]!.text.trim())
            && !isListLine(lines[next]!.text.trim())
            && lines[next]!.gapBefore <= Math.max(28, line.fontSize * 2.8)
            && (looksLikeCode(lines[next]!.text.trim(), lines[next]!.indent) || lines[next]!.indent > 0)
          ) {
            codeLines.push(lines[next]!.codeText);
            next++;
          }
          const source = codeLines.join("\n");
          const nextLine = lines[next]?.text.trim() ?? "";
          const output = isOutputLine(nextLine) ? outputText(nextLine) : "";
          const language = programmingLanguage(source);
          const review = language
            ? "Code boundaries and formatting are inferred from PDF text positions; review against the source."
            : "Code-like text was detected, but its language or boundaries are uncertain; review against the source.";
          codeRecords.push({
            page: pageData.pageNumber,
            problemNumber,
            title: problemTitle,
            description: problemDescription.join("\n"),
            language,
            source,
            output,
            review,
          });
          contentRecords.push({ page: pageData.pageNumber, type: "Code", section, text: source });
          if (problemNumber) {
            programmingProblemKeys.add(`${problemNumber}:${problemTitle}`.toLowerCase());
          }
          pageData.lowConfidence = true;
          pageData.notes.push("Programming code boundaries and formatting are heuristic; review against the source.");
          problemDescription = [];
          index = next;
          continue;
        }

        if (isOutputLine(lineText)) {
          contentRecords.push({
            page: pageData.pageNumber,
            type: "Output",
            section,
            text: outputText(lineText),
          });
          index++;
          continue;
        }

        if (isHeading(line, medianFontSize)) {
          section = lineText;
          contentRecords.push({ page: pageData.pageNumber, type: "Heading", section, text: lineText });
          index++;
          continue;
        }

        const paragraphLines = [lineText];
        let next = index + 1;
        while (
          next < lines.length
          && !tableLineIndexes.has(next)
          && !problemParts(lines[next]!.text.trim())
          && !isListLine(lines[next]!.text.trim())
          && !looksLikeCode(lines[next]!.text.trim(), lines[next]!.indent)
          && !isHeading(lines[next]!, medianFontSize)
          && lines[next]!.gapBefore <= Math.max(22, line.fontSize * 1.8)
        ) {
          paragraphLines.push(lines[next]!.text.trim());
          next++;
        }
        const text = paragraphLines.join("\n");
        contentRecords.push({ page: pageData.pageNumber, type: "Text", section, text });
        if (problemNumber) problemDescription.push(text);
        index = next;
      }

      const pageTypes = Array.from(new Set(contentRecords
        .slice(pageContentStart)
        .map((record) => record.type)));
      const pageListItems = listRecords.length - pageListStart;
      const pageCodeBlocks = codeRecords.length - pageCodeStart;
      const pageProgrammingProblems = new Set(codeRecords
        .slice(pageCodeStart)
        .filter((record) => record.problemNumber)
        .map((record) => `${record.problemNumber}:${record.title}`.toLowerCase())).size;
      const pageTextBlocks = contentRecords
        .slice(pageContentStart)
        .filter((record) => ["Text", "Heading", "Problem", "Output"].includes(record.type))
        .length;
      const hasExtremeSparseText = pageData.textLength > 0 && pageData.textLength < 24;
      const lowConfidence = pageData.lowConfidence
        || pageData.failed
        || pageTableConfidenceIssue
        || hasExtremeSparseText
        || lines.length === 0
        || (lines.length > 0 && pageTypes.length === 0);
      pageReports.push({
        pageNumber: pageData.pageNumber,
        processed: !pageData.failed,
        method: pageData.method,
        contentTypes: pageTypes,
        tablesDetected: pageTableGroups,
        tableRows: pageTableRows,
        programmingProblems: pageProgrammingProblems,
        codeBlocks: pageCodeBlocks,
        textBlocks: pageTextBlocks,
        listItems: pageListItems,
        lowConfidence,
        notes: [
          ...pageData.notes,
          ...(unstructuredColumnLines
            ? ["Some column-like text was kept in Extracted Content because a repeated table structure was not clear."]
            : []),
          ...(tables.some((table) => table.lowConfidence)
            ? ["At least one detected table has uncertain row or column boundaries."]
            : []),
          ...(hasExtremeSparseText ? ["Very little selectable text was found; OCR was also attempted."] : []),
        ],
      });
      onProgress(80 + Math.round((pageData.pageNumber / pageCount) * 8));
    }
  } finally {
    await loadingTask.destroy();
  }

  if (totalSelectableItems === 0 && !pages.some((page) => page.method === "OCR" && !page.failed)) {
    throw new Error("No readable PDF text was extracted. Scanned pages require browser OCR, and the OCR pass did not succeed.");
  }
  if (contentRecords.length === 0) {
    const failureNotes = pages.flatMap((page) => page.notes).filter(Boolean).join(" ");
    const details = failureNotes ? ` ${failureNotes}` : "";
    throw new Error(`No readable text or table content was recognized. No workbook was created.${details}`);
  }

  const maxTableColumns = tableSheetRows.reduce((maximum, row) => Math.max(maximum, row.length - 3), 0);
  const detectedContentTypes = Array.from(new Set(pageReports.flatMap((page) => page.contentTypes)));
  const allTableIds = new Set(tableSheetRows.map((row) => row[1]).filter(Boolean));
  const lowConfidencePages = pageReports.filter((page) => page.lowConfidence).map((page) => page.pageNumber);
  const failedPages = pageReports.filter((page) => !page.processed).map((page) => page.pageNumber);
  const report: PdfExcelExtractionReport = {
    totalPages: pageCount,
    processedPages: pageReports.filter((page) => page.processed).length,
    selectableTextPages: pages.filter((page) => page.textLength > 0).length,
    ocrPages: pageReports.filter((page) => page.method === "OCR" || page.method === "Selectable text + OCR").length,
    detectedContentTypes,
    tablesDetected: allTableIds.size,
    tableRows: tableSheetRows.length,
    programmingProblems: programmingProblemKeys.size,
    codeBlocks: codeRecords.length,
    textBlocks: pageReports.reduce((sum, page) => sum + page.textBlocks, 0),
    listItems: listRecords.length,
    totalRecords: contentRecords.length,
    failedPages,
    lowConfidencePages,
    pages: pageReports,
  };
  const sheets: WorkbookSheetData[] = [
    {
      name: "Page Summary",
      headers: ["Page", "Processing", "Source", "Content Types", "Tables", "Table Rows", "Programming Problems", "Code Blocks", "Text Blocks", "List Items", "Review Notes"],
      rows: pageReports.map((page) => [
        String(page.pageNumber),
        page.processed ? "Processed" : "Failed",
        page.method,
        page.contentTypes.join(", "),
        String(page.tablesDetected),
        String(page.tableRows),
        String(page.programmingProblems),
        String(page.codeBlocks),
        String(page.textBlocks),
        String(page.listItems),
        page.notes.join(" "),
      ]),
    },
    {
      name: "Extracted Content",
      headers: ["Page", "Content Type", "Section or Problem", "Extracted Text"],
      rows: contentRecords.map((record) => [
        String(record.page),
        record.type,
        record.section,
        record.text,
      ]),
    },
  ];
  if (tableSheetRows.length) {
    sheets.push({
      name: "Tables",
      headers: ["Page", "Table", "Row", ...Array.from({ length: maxTableColumns }, (_, index) => `Column ${index + 1}`)],
      rows: tableSheetRows,
    });
  }
  if (unstructuredRecords.length) {
    sheets.push({
      name: "Unstructured Data",
      headers: ["Page", "Position", "Confidence / Review Reason", "Preserved Text"],
      rows: unstructuredRecords.map((record) => [
        String(record.page),
        record.position,
        record.reason,
        record.text,
      ]),
    });
  }
  if (listRecords.length) {
    sheets.push({
      name: "Lists",
      headers: ["Item Number", "Item Text", "Page"],
      rows: listRecords.map((record) => [record.number, record.text, String(record.page)]),
    });
  }
  if (codeRecords.length) {
    sheets.push({
      name: "Programming",
      headers: ["Problem Number", "Problem Title", "Question / Description", "Programming Language", "Source Code", "Output", "Page", "Review"],
      rows: codeRecords.map((record) => [
        record.problemNumber,
        record.title,
        record.description,
        record.language,
        record.source,
        record.output,
        String(record.page),
        record.review,
      ]),
    });
  }
  onProgress(90);
  return { sheets, report };
}

function excelColumnName(index: number) {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    value--;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
}

function confidentNumericValue(value: string): number | null {
  const compact = value.trim();
  if (!compact) return null;
  const latinized = compact.replace(/[০-৯]/g, (digit) => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
  if (!/^[-+]?(?:\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)%?$/.test(latinized)) {
    return null;
  }
  const numeric = Number(latinized.replace(/,/g, "").replace(/%$/, ""));
  return Number.isFinite(numeric) ? numeric : null;
}

async function createSpreadsheetPdf(
  sheets: WorkbookSheetData[],
  name: string,
  options: {
    preserveLongText?: boolean;
    approximateLayout?: boolean;
    maximumPages?: number;
    maximumOutputBytes?: number;
    maximumRenderTimeMs?: number;
  } = {},
): Promise<DownloadResult> {
  const startedAt = performance.now();
  let rowsSinceYield = 0;
  const maximumColumnCount = Math.max(1, ...sheets.map((sheet) => Math.max(
    sheet.headers.length,
    ...sheet.rows.map((row) => row.length),
  )));
  const orientation = maximumColumnCount > 8 ? "landscape" : "portrait";
  const document = new jsPDF({ orientation, unit: "pt", format: "a4", compress: true });
  const margin = 30;
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const lineHeight = 10;
  const bottom = pageHeight - margin;
  let pageCreated = false;
  let y = margin;
  let unsupportedFeatures = options.approximateLayout ?? false;
  const addPage = () => {
    if (options.maximumPages && document.getNumberOfPages() >= options.maximumPages) {
      throw new Error("This workbook would create too many PDF pages to process safely.");
    }
    document.addPage();
  };
  const checkRenderTime = () => {
    if (
      options.maximumRenderTimeMs
      && performance.now() - startedAt > options.maximumRenderTimeMs
    ) throw new Error("Spreadsheet rendering took too long. Try a smaller or simpler workbook.");
  };

  for (const sheet of sheets) {
    const sheetColumnCount = Math.max(
      sheet.headers.length,
      ...sheet.rows.map((row) => row.length),
      1,
    );
    if (sheet.hidden) unsupportedFeatures = true;
    const sourceWidths = sheet.columnWidths ?? [];
    const naturalWidths = Array.from({ length: sheetColumnCount }, (_, columnIndex) => {
      const sourceWidth = sourceWidths[columnIndex];
      if (typeof sourceWidth === "number" && sourceWidth > 0) return Math.max(42, sourceWidth * 7);
      const longest = [sheet.headers[columnIndex] ?? "", ...sheet.rows.map((row) => row[columnIndex] ?? "")]
        .reduce((maximum, value) => Math.max(maximum, [...value].length), 1);
      return Math.max(42, Math.min(150, longest * 5.2 + 12));
    });
    const availableWidth = pageWidth - margin * 2;
    const maximumColumns = Math.max(1, Math.floor(availableWidth / 42));
    const columnsPerPage = Math.min(
      8,
      maximumColumns,
      sheetColumnCount,
    );
    for (let startColumn = 0; startColumn < sheetColumnCount; startColumn += columnsPerPage) {
      const endColumn = Math.min(sheetColumnCount, startColumn + columnsPerPage);
      const widths = naturalWidths.slice(startColumn, endColumn);
      const widthsTotal = widths.reduce((sum, width) => sum + width, 0);
      const scale = availableWidth / Math.max(1, widthsTotal);
      const pageWidths = widths.map((width) => Math.max(42, width * Math.min(scale, 1)));

      if (pageCreated) addPage();
      pageCreated = true;
      y = margin;
      document.setFont("helvetica", "bold");
      document.setFontSize(14);
      document.setTextColor(15, 76, 58);
      document.text(
        `${baseName(name)} — ${sheet.name}${sheet.hidden ? " (Hidden sheet)" : ""}`,
        margin,
        y + 14,
      );
      y += 32;

      const drawHeaderRow = () => {
        let rowHeight = 24;
        const values = Array.from({ length: endColumn - startColumn }, (_, index) =>
          sheet.headers[startColumn + index] ?? "",
        );
        const wrappedValues = values.map((value, index) =>
          document.splitTextToSize(value || " ", pageWidths[index]! - 8),
        );
        for (let index = 0; index < values.length; index++) {
          rowHeight = options.preserveLongText
            ? Math.max(rowHeight, wrappedValues[index]!.length * lineHeight + 8)
            : Math.max(rowHeight, Math.min(48, wrappedValues[index]!.length * lineHeight + 8));
        }
        if (rowHeight > pageHeight - margin * 2 - 40) {
          throw new Error("A spreadsheet heading is too long to render safely.");
        }
        let x = margin;
        for (let index = 0; index < values.length; index++) {
          const absoluteColumn = startColumn + index;
          const continuationMerge = sheet.mergedRanges?.find((range) =>
            range.startRow === 0
            && absoluteColumn > range.startColumn
            && absoluteColumn <= range.endColumn,
          );
          if (continuationMerge) continue;
          const merge = sheet.mergedRanges?.find((range) =>
            range.startRow === 0
            && range.startColumn === absoluteColumn,
          );
          let renderedWidth = pageWidths[index]!;
          if (merge) {
            renderedWidth = pageWidths
              .slice(index, Math.max(index + 1, merge.endColumn - startColumn + 1))
              .reduce((sum, width) => sum + width, 0);
          }
          document.setFillColor(15, 76, 58);
          document.setDrawColor(225, 232, 228);
          document.setTextColor(255, 255, 255);
          document.rect(x, y, renderedWidth, rowHeight, "FD");
          document.setFont("helvetica", "bold");
          document.setFontSize(8);
          const headerLines = document.splitTextToSize(values[index] || " ", renderedWidth - 8);
          document.text(
            options.preserveLongText ? headerLines : headerLines.slice(0, 3),
            x + 4,
            y + 10,
          );
          x += renderedWidth;
        }
        y += rowHeight;
      };

      const addContinuationPage = () => {
        addPage();
        y = margin;
        document.setFont("helvetica", "bold");
        document.setFontSize(14);
        document.setTextColor(15, 76, 58);
        document.text(`${baseName(name)} — ${sheet.name} (continued)`, margin, y + 14);
        y += 32;
        drawHeaderRow();
      };

      drawHeaderRow();
      const allRows = sheet.rows.length ? sheet.rows : [];
      for (let sourceRowIndex = 0; sourceRowIndex < allRows.length; sourceRowIndex++) {
        checkRenderTime();
        if (y + 24 > bottom) {
          addContinuationPage();
        }

        const sourceRow = allRows[sourceRowIndex]!;
        const sourceRowHeight = sheet.rowHeights?.[sourceRowIndex + 1];
        const baseRowHeight = typeof sourceRowHeight === "number" && sourceRowHeight > 0
          ? Math.max(18, Math.min(72, sourceRowHeight * 0.75))
          : 18;
        let rowHeight = baseRowHeight;
        const values = Array.from({ length: endColumn - startColumn }, (_, index) =>
          sourceRow[startColumn + index] ?? "",
        );
        for (let index = 0; index < values.length; index++) {
          const lines = document.splitTextToSize(values[index] || " ", pageWidths[index]! - 8);
          rowHeight = options.preserveLongText
            ? Math.max(rowHeight, lines.length * lineHeight + 8)
            : Math.max(rowHeight, Math.min(72, lines.length * lineHeight + 8));
        }

        if (options.preserveLongText) {
          const wrappedValues = values.map((value, index) =>
            document.splitTextToSize(value || " ", pageWidths[index]! - 8),
          );
          const totalLines = Math.max(1, ...wrappedValues.map((lines) => lines.length));
          let lineOffset = 0;
          while (lineOffset < totalLines) {
            checkRenderTime();
            if (y + rowHeight > bottom && lineOffset === 0) addContinuationPage();
            const availableLines = Math.floor((bottom - y - 8) / lineHeight);
            if (availableLines < 1) {
              addContinuationPage();
              continue;
            }
            const lineCount = Math.min(availableLines, totalLines - lineOffset);
            const segmentHeight = Math.max(
              Math.min(baseRowHeight, bottom - y),
              lineCount * lineHeight + 8,
            );
            let x = margin;
            for (let index = 0; index < values.length; index++) {
              const absoluteColumn = startColumn + index;
              const continuationMerge = sheet.mergedRanges?.find((range) =>
                range.startRow === sourceRowIndex + 1
                && absoluteColumn > range.startColumn
                && absoluteColumn <= range.endColumn,
              );
              if (continuationMerge) continue;
              const merge = sheet.mergedRanges?.find((range) =>
                range.startRow === sourceRowIndex + 1
                && range.startColumn === absoluteColumn,
              );
              let renderedWidth = pageWidths[index]!;
              if (merge) {
                renderedWidth = pageWidths
                  .slice(index, Math.max(index + 1, merge.endColumn - startColumn + 1))
                  .reduce((sum, width) => sum + width, 0);
                unsupportedFeatures = true;
              }
              document.setFillColor(255, 255, 255);
              document.setDrawColor(225, 232, 228);
              document.setTextColor(25, 35, 30);
              document.rect(x, y, renderedWidth, segmentHeight, "FD");
              document.setFont("helvetica", "normal");
              document.setFontSize(8);
              const lines = wrappedValues[index]!.slice(lineOffset, lineOffset + lineCount);
              if (lines.length > 0) document.text(lines, x + 4, y + 10);
              x += merge ? renderedWidth : pageWidths[index]!;
            }
            y += segmentHeight;
            lineOffset += lineCount;
            if (lineOffset < totalLines) addContinuationPage();
          }
          rowsSinceYield++;
          if (rowsSinceYield >= 64) {
            rowsSinceYield = 0;
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
            checkRenderTime();
          }
          continue;
        }

        let x = margin;
        for (let index = 0; index < values.length; index++) {
          const absoluteColumn = startColumn + index;
          const continuationMerge = sheet.mergedRanges?.find((range) =>
            range.startRow === sourceRowIndex + 1
            && absoluteColumn > range.startColumn
            && absoluteColumn <= range.endColumn,
          );
          if (continuationMerge) continue;
          const merge = sheet.mergedRanges?.find((range) =>
            range.startRow === sourceRowIndex + 1
            && range.startColumn === absoluteColumn,
          );
          let renderedWidth = pageWidths[index]!;
          if (merge) {
            renderedWidth = pageWidths
              .slice(index, Math.max(index + 1, merge.endColumn - startColumn + 1))
              .reduce((sum, width) => sum + width, 0);
            unsupportedFeatures = true;
          }
          document.setFillColor(255, 255, 255);
          document.setDrawColor(225, 232, 228);
          document.setTextColor(25, 35, 30);
          document.rect(x, y, renderedWidth, rowHeight, "FD");
          document.setFont("helvetica", "normal");
          document.setFontSize(8);
          const lines = document.splitTextToSize(values[index] || " ", renderedWidth - 8);
          document.text(lines.slice(0, 6), x + 4, y + 10);
          x += merge
            ? renderedWidth
            : pageWidths[index]!;
        }
        y += rowHeight;
      }
      if (!allRows.length) {
        document.setFillColor(255, 255, 255);
        document.setDrawColor(225, 232, 228);
        document.rect(margin, y, availableWidth, 18, "FD");
        document.setFont("helvetica", "italic");
        document.setFontSize(8);
        document.setTextColor(100, 116, 107);
        document.text("Empty worksheet", margin + 4, y + 12);
      }
    }
  }

  if (!pageCreated) throw new Error("This spreadsheet contains no readable rows.");
  const bytes = new Uint8Array(document.output("arraybuffer"));
  checkRenderTime();
  if (options.maximumPages && document.getNumberOfPages() > options.maximumPages) {
    throw new Error("The generated spreadsheet PDF contains too many pages.");
  }
  if (options.maximumOutputBytes && bytes.byteLength > options.maximumOutputBytes) {
    throw new Error("The generated spreadsheet PDF is too large to download safely.");
  }
  try {
    const verification = await PDFDocument.load(bytes);
    if (verification.getPageCount() < 1) {
      throw new Error("The generated Excel PDF contains no pages.");
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The generated Excel PDF could not be validated: ${cause.message}`
        : "The generated Excel PDF could not be validated.",
    );
  }
  return {
    ...blobUrl(
      bytes,
    "application/pdf",
    `${baseName(name)}.pdf`,
    ),
    previewMessage: unsupportedFeatures
      ? "Spreadsheet converted with approximate layout. Hidden sheets, merged cells, charts, formulas, images, advanced formatting, and embedded objects may require review."
      : "Spreadsheet converted to PDF. Multiple sheets and long tables are rendered in sheet order.",
  };
}

async function createExcelWorkbook(
  sheets: WorkbookSheetData[],
  extractionReport: PdfExcelExtractionReport,
  name: string,
): Promise<DownloadResult> {
  const zip = new JSZip();
  const worksheetXml = sheets.map((sheet) => {
    const rows = [sheet.headers, ...sheet.rows];
    const columnCount = Math.max(sheet.headers.length, ...sheet.rows.map((row) => row.length));
    const columnWidths = Array.from({ length: columnCount }, (_, columnIndex) => {
      const longest = rows.reduce((maximum, row) => Math.max(maximum, (row[columnIndex] ?? "").length), 0);
      return Math.max(12, Math.min(48, longest + 2));
    }).map((width, columnIndex) => `<col min="${columnIndex + 1}" max="${columnIndex + 1}" width="${width}" customWidth="1"/>`).join("");
    const worksheetRows = rows.map((row, rowIndex) => (
      `<row r="${rowIndex + 1}">${row.map((cell, columnIndex) => {
        const reference = `${excelColumnName(columnIndex)}${rowIndex + 1}`;
        const compact = cell.trim();
        const numeric = confidentNumericValue(compact);
        if (numeric !== null && Number.isFinite(numeric)) {
          return `<c r="${reference}" t="n"><v>${numeric}</v></c>`;
        }
        return compact
          ? `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(compact)}</t></is></c>`
          : `<c r="${reference}"/>`;
      }).join("")}</row>`
    )).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
  <cols>${columnWidths}</cols>
  <sheetData>${worksheetRows}</sheetData>
  <autoFilter ref="A1:${excelColumnName(columnCount - 1)}${rows.length}"/>
</worksheet>`;
  });
  const contentTypeOverrides = sheets.map((_, index) => (
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  )).join("");
  const workbookSheets = sheets.map((sheet, index) => (
    `<sheet name="${escapeXmlText(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  )).join("");
  const workbookRelationships = sheets.map((_, index) => (
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
  )).join("");

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${contentTypeOverrides}
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheets}</sheets>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${workbookRelationships}
</Relationships>`);
  worksheetXml.forEach((xml, index) => zip.file(`xl/worksheets/sheet${index + 1}.xml`, xml));

  let blob: Blob;
  try {
    blob = await zip.generateAsync({
      type: "blob",
      compression: "DEFLATE",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  } catch {
    throw new Error("The Excel workbook could not be generated in your browser.");
  }
  return {
    name,
    url: URL.createObjectURL(blob),
    excelSheets: sheets.map((sheet) => ({
      name: sheet.name,
      headers: sheet.headers,
      rows: sheet.rows.slice(0, 25),
      totalRows: sheet.rows.length,
    })),
    extractionReport,
  };
}

function escapeXmlText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const powerPointSlideWidth = 12192000;
const powerPointSlideHeight = 6858000;
const powerPointHorizontalMargin = 594360;

function isPowerPointCode(text: string) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return false;
  const codeLines = lines.filter((line) => (
    /^\s{2,}\S/.test(line)
    || /[{};=<>]|=>|::/.test(line)
    || /\b(?:public|private|protected|static|void|return|class|interface|import|package|function|const|let|var)\b/.test(line)
  )).length;
  return codeLines >= 2 && codeLines / lines.length >= 0.3
    || lines.some((line) => /\b(?:public|private|protected|static|void|class|interface|function)\b/.test(line) && /[{}();=<>]/.test(line));
}

function powerPointTextShape(
  id: number,
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  isTitle = false,
  isCode = false,
  isFooter = false,
) {
  const fontSize = isTitle ? 2200 : isCode ? 1200 : isFooter ? 900 : 1400;
  const color = isTitle ? "0F4C3A" : isFooter ? "64746B" : "17201C";
  const fontFace = isCode && !isTitle ? "Consolas" : "Arial";
  const paragraphs = text.split(/\r?\n/).map((line) => (
    `<a:p><a:pPr algn="${isFooter ? "r" : "l"}" marL="0" indent="0"><a:lnSpc><a:spcPct val="100000"/></a:lnSpc><a:spcAft><a:spcPts val="0"/></a:spcAft><a:buNone/><a:defRPr sz="${fontSize}"${isTitle ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${fontFace}"/></a:defRPr></a:pPr>${line ? `<a:r><a:rPr lang="en-US" sz="${fontSize}"${isTitle ? ' b="1"' : ""}><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${fontFace}"/></a:rPr><a:t xml:space="preserve">${escapeXmlText(line)}</a:t></a:r>` : ""}<a:endParaRPr lang="en-US" sz="${fontSize}"/></a:p>`
  )).join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" anchor="${isFooter ? "ctr" : "t"}" lIns="0" rIns="0" tIns="0" bIns="0"><a:normAutofit fontScale="100000" lnSpcReduction="0"/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

function powerPointSlideXml(
  text: string,
  isCode: boolean,
  pageNumber: number,
  hasImage = false,
  slideWidth = powerPointSlideWidth,
  slideHeight = powerPointSlideHeight,
  pageWidth = slideWidth,
  pageHeight = slideHeight,
) {
  const margin = Math.min(powerPointHorizontalMargin, Math.round(slideWidth * 0.055));
  const bodyWidth = slideWidth - margin * 2;
  const bodyTop = Math.round(slideHeight * 0.08);
  const footerHeight = Math.round(slideHeight * 0.045);
  const bodyHeight = slideHeight - bodyTop - footerHeight - margin;
  const contentShape = powerPointTextShape(2, "PDF text", margin, bodyTop, bodyWidth, bodyHeight, text, false, isCode);
  const fittedScale = hasImage
    ? Math.min(slideWidth / Math.max(1, pageWidth), slideHeight / Math.max(1, pageHeight))
    : 0;
  const fittedWidth = Math.max(1, Math.round(pageWidth * fittedScale));
  const fittedHeight = Math.max(1, Math.round(pageHeight * fittedScale));
  const fittedX = Math.round((slideWidth - fittedWidth) / 2);
  const fittedY = Math.round((slideHeight - fittedHeight) / 2);
  const imageShape = hasImage
    ? `<p:pic><p:nvPicPr><p:cNvPr id="4" name="Rendered PDF page ${pageNumber}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${fittedX}" y="${fittedY}"/><a:ext cx="${fittedWidth}" cy="${fittedHeight}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    : "";
  const pageNumberShape = powerPointTextShape(
    3,
    "Page number",
    margin,
    slideHeight - footerHeight,
    bodyWidth,
    footerHeight,
    `Page ${pageNumber}`,
    false,
    false,
    true,
  );
  const footerShape = hasImage ? "" : pageNumberShape;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld name="PDF text">
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${contentShape}
      ${imageShape}
      ${footerShape}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

async function createPowerPoint(
  slides: Array<{
    text: string;
    isCode: boolean;
    imageBytes?: Uint8Array;
    slideWidth?: number;
    slideHeight?: number;
  }>,
  name: string,
  slideWidth = powerPointSlideWidth,
  slideHeight = powerPointSlideHeight,
) {
  const zip = new JSZip();
  const presentationWidth = slides[0]?.slideWidth ?? slideWidth;
  const presentationHeight = slides[0]?.slideHeight ?? slideHeight;
  const presentationRelationships = [
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>',
    ...slides.map((_, index) => `<Relationship Id="rId${index + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${index + 1}.xml"/>`),
  ].join("");
  const slideIds = slides
    .map((_, index) => `<p:sldId id="${256 + index}" r:id="rId${index + 3}"/>`)
    .join("");
  const slideOverrides = slides
    .map((_, index) => `<Override PartName="/ppt/slides/slide${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`)
    .join("");

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  ${slideOverrides}
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`);
  zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>${slideIds}</p:sldIdLst>
  <p:sldSz cx="${presentationWidth}" cy="${presentationHeight}"/>
  <p:notesSz cx="6858000" cy="9144000"/>
  <p:defaultTextStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:defaultTextStyle>
</p:presentation>`);
  zip.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${presentationRelationships}</Relationships>`);
  zip.file("ppt/slideMasters/slideMaster1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld name="PDFOrbit Master"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="2800" b="1"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles>
</p:sldMaster>`);
  zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`);
  zip.file("ppt/slideLayouts/slideLayout1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`);
  zip.file("ppt/slideLayouts/_rels/slideLayout1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`);
  zip.file("ppt/theme/theme1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="PDFOrbit">
  <a:themeElements>
    <a:clrScheme name="PDFOrbit"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="0F4C3A"/></a:accent1><a:accent2><a:srgbClr val="168653"/></a:accent2><a:accent3><a:srgbClr val="4472C4"/></a:accent3><a:accent4><a:srgbClr val="ED7D31"/></a:accent4><a:accent5><a:srgbClr val="A5A5A5"/></a:accent5><a:accent6><a:srgbClr val="FFC000"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>
    <a:fontScheme name="PDFOrbit"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="PDFOrbit"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`);

  if (slides.length === 0) {
    throw new Error("No PDF pages were available to create PowerPoint slides.");
  }

    slides.forEach((slide, index) => {
      zip.file(
        `ppt/slides/slide${index + 1}.xml`,
        powerPointSlideXml(
          slide.text,
          slide.isCode,
          index + 1,
          !!slide.imageBytes,
          presentationWidth,
          presentationHeight,
          slide.slideWidth ?? presentationWidth,
          slide.slideHeight ?? presentationHeight,
        ),
      );
      if (slide.imageBytes) {
        zip.file(`ppt/media/page${index + 1}.png`, slide.imageBytes);
      }
    zip.file(`ppt/slides/_rels/slide${index + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  ${slide.imageBytes ? `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/page${index + 1}.png"/>` : ""}
</Relationships>`);
  });

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  const verificationArchive = await JSZip.loadAsync(await blob.arrayBuffer());
  const slideParts = verificationArchive.file(/^ppt\/slides\/slide\d+\.xml$/);
  if (slideParts.length !== slides.length) {
    throw new Error(
      `PowerPoint validation failed: expected ${slides.length} slide${slides.length === 1 ? "" : "s"}, but generated ${slideParts.length}.`,
    );
  }
  const presentationText = await verificationArchive.file("ppt/presentation.xml")?.async("text");
  if (!presentationText) {
    throw new Error("PowerPoint validation failed: presentation metadata is missing.");
  }
  const slideIdCount = (presentationText.match(/<p:sldId(?:\s|>)/g) ?? []).length;
  if (slideIdCount !== slides.length) {
    throw new Error(
      `PowerPoint validation failed: expected ${slides.length} slide entries, but found ${slideIdCount}.`,
    );
  }
  return {
    name,
    url: URL.createObjectURL(blob),
  };
}

async function createTextDocx(
  text: string,
  name: string,
  pages?: Array<{ page: number; text: string; confidence?: number }>,
  sourceFile?: File,
): Promise<DownloadResult> {
  const zip = new JSZip();
  const paragraphParts: string[] = [];
  const relationships: string[] = [];
  const pageImageParagraphs = new Map<number, string>();

  if (sourceFile) {
    try {
      const pdfjs = await pdfJs();
      const loadingTask = pdfjs.getDocument({ data: await sourceFile.arrayBuffer() });
      try {
        const pdfDocument = await loadingTask.promise;
          const visualReferencePages = new Set(
            (pages ?? [])
              .filter((page) => page.confidence !== undefined && page.confidence < 100)
              .map((page) => page.page),
          );
          for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
            if (!visualReferencePages.has(pageNumber)) continue;
            const page = await pdfDocument.getPage(pageNumber);
            const viewport = page.getViewport({ scale: 1 });
            const canvas = documentCreateCanvas(viewport.width, viewport.height);
            try {
              const context = canvas.getContext("2d");
              if (!context) throw new Error("Canvas rendering is unavailable.");
              await page.render({ canvas, canvasContext: context, viewport }).promise;
              const blob = await new Promise<Blob>((resolve, reject) =>
                canvas.toBlob((value) => value ? resolve(value) : reject(new Error("A page image could not be created.")), "image/jpeg", 0.82),
              );
              const relationshipId = `rId${pageNumber + 10}`;
              zip.file(`word/media/page-${pageNumber}.jpg`, await blob.arrayBuffer());
              relationships.push(
                `<Relationship Id="${relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page-${pageNumber}.jpg"/>`,
              );
              const cx = 5486400;
              const cy = Math.max(1, Math.round(cx * viewport.height / viewport.width));
              pageImageParagraphs.set(pageNumber,
                `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${pageNumber}" name="Page ${pageNumber} visual reference"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`,
              );
            } finally {
              canvas.width = 0;
              canvas.height = 0;
            }
          }
      } finally {
        await loadingTask.destroy();
      }
    } catch {
      // Text remains available even if page image embedding is unavailable.
    }
  }

  if (pages?.length) {
    for (const page of pages) {
      if (page.page > 1) {
        paragraphParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      }
      paragraphParts.push(
        `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="0F4C3A"/></w:rPr><w:t>Page ${page.page}</w:t></w:r></w:p>`,
      );
      const lines = page.text.replace(/\r\n?/g, "\n").split("\n");
      let tableRun: string[][] = [];
      const flushTable = () => {
        if (tableRun.length < 2) {
          for (const row of tableRun) {
            paragraphParts.push(
              `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(row.join(" "))}</w:t></w:r></w:p>`,
            );
          }
        } else {
          const columnCount = Math.max(...tableRun.map((row) => row.length));
          paragraphParts.push(
            `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="B9C7BF"/><w:left w:val="single" w:sz="4" w:color="B9C7BF"/><w:bottom w:val="single" w:sz="4" w:color="B9C7BF"/><w:right w:val="single" w:sz="4" w:color="B9C7BF"/><w:insideH w:val="single" w:sz="4" w:color="B9C7BF"/><w:insideV w:val="single" w:sz="4" w:color="B9C7BF"/></w:tblBorders></w:tblPr>${tableRun.map((row) =>
              `<w:tr>${Array.from({ length: columnCount }, (_, columnIndex) =>
                `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9000 / columnCount)}" w:type="dxa"/></w:tcPr><w:p><w:r><w:t xml:space="preserve">${escapeXmlText(row[columnIndex] ?? "")}</w:t></w:r></w:p></w:tc>`,
              ).join("")}</w:tr>`,
            ).join("")}</w:tbl>`,
          );
        }
        tableRun = [];
      };
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex]!;
        const trimmed = line.trim();
        if (!trimmed) {
          flushTable();
          paragraphParts.push("<w:p/>");
          continue;
        }
        const numberedList = /^(\d+)[.)]\s+(.+)$/.exec(trimmed);
        const isBulletList = /^[-*•]\s+/.test(trimmed);
        const isList = isBulletList || !!numberedList;
        const isHeading = trimmed.length <= 100
          && (
            /^(?:chapter|section|abstract|introduction|conclusion|method(?:ology)?|results?|discussion|references?|পরিচ্ছেদ|ভূমিকা|উপসংহার)\b/i.test(trimmed)
            || /^[A-Z][A-Z0-9\s:&-]{5,}$/.test(trimmed)
            || /^\d+(?:\.\d+)*\s+[^\n]{3,}$/u.test(trimmed)
            || /^(?:অধ্যায়|অনুচ্ছেদ|সারসংক্ষেপ|ভূমিকা|উপসংহার|পদ্ধতি|ফলাফল|আলোচনা|তথ্যসূত্র)\b/u.test(trimmed)
          );
        const tableCells = trimmed.includes("\t")
          ? trimmed.split("\t").map((cell) => cell.trim()).filter(Boolean)
          : trimmed.split(/\s{2,}/).map((cell) => cell.trim()).filter((cell) => cell.length > 0);
        if (tableCells.length >= 2 && !isList && !isHeading) {
          tableRun.push(tableCells);
          const next = lines[lineIndex + 1]?.trim() ?? "";
          const nextCells = next.includes("\t")
            ? next.split("\t").map((cell) => cell.trim()).filter(Boolean)
            : next.split(/\s{2,}/).map((cell) => cell.trim()).filter(Boolean);
          if (!next || nextCells.length !== tableCells.length) flushTable();
        } else {
          flushTable();
          paragraphParts.push(
            `<w:p>${isHeading ? '<w:pPr><w:pStyle w:val="Heading2"/><w:spacing w:before="160" w:after="100"/></w:pPr>' : isList ? '<w:pPr><w:ind w:left="720" w:hanging="360"/><w:spacing w:after="60"/></w:pPr>' : '<w:pPr><w:spacing w:after="100"/></w:pPr>'}<w:r>${isHeading ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${escapeXmlText(isBulletList ? `• ${trimmed.replace(/^[-*•]\s+/, "")}` : numberedList ? `${numberedList[1]}. ${numberedList[2]}` : trimmed)}</w:t></w:r></w:p>`,
          );
        }
      }
      flushTable();
      const imageParagraph = pageImageParagraphs.get(page.page);
      if (imageParagraph) {
        paragraphParts.push(
          '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Visual page reference</w:t></w:r></w:p>',
          imageParagraph,
        );
      }
    }
  } else {
    paragraphParts.push(
      ...text.replace(/\r\n?/g, "\n").split("\n").map((line) =>
        line.length === 0
          ? "<w:p/>"
          : `<w:p><w:r><w:t xml:space="preserve">${escapeXmlText(line)}</w:t></w:r></w:p>`,
      ),
    );
  }

  const paragraphs = paragraphParts.join("");

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${relationships.length ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ""}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  if (relationships.length) {
    zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join("")}</Relationships>`);
  }
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body>
</w:document>`);

  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  try {
    const verification = await JSZip.loadAsync(bytes);
    const documentPart = verification.file("word/document.xml");
    const contentTypesPart = verification.file("[Content_Types].xml");
    if (!documentPart || !contentTypesPart) {
      throw new Error("The Word document package is missing required document parts.");
    }
    const documentXml = await documentPart.async("text");
    if (!/<w:(?:document|body)\b/.test(documentXml)) {
      throw new Error("The Word document body is invalid.");
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The DOCX package could not be validated: ${cause.message}`
        : "The DOCX package could not be validated.",
    );
  }
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  return {
    name,
    url: URL.createObjectURL(blob),
    previewText: text,
  };
}

const wordNamespace = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function wordAttribute(element: Element | null, name: string) {
  return element?.getAttributeNS(wordNamespace, name)
    ?? element?.getAttribute(`w:${name}`)
    ?? undefined;
}

function wordChild(parent: Element, name: string) {
  return Array.from(parent.children).find(
    (child) => child.namespaceURI === wordNamespace && child.localName === name,
  );
}

function wordChildren(parent: Element, name: string) {
  return Array.from(parent.children).filter(
    (child) => child.namespaceURI === wordNamespace && child.localName === name,
  );
}

function readDocxStyles(xml: string | undefined) {
  const styles = new Map<string, string>();
  if (!xml) return styles;
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) return styles;
  for (const style of Array.from(document.getElementsByTagNameNS(wordNamespace, "style"))) {
    const id = wordAttribute(style, "styleId");
    const name = wordChild(style, "name");
    const value = name && wordAttribute(name, "val");
    if (id && value) styles.set(id, value);
  }
  return styles;
}

function readDocxNumbering(xml: string | undefined) {
  const numbering = new Map<string, { format: string; text: string }>();
  if (!xml) return numbering;
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) return numbering;
  const levelByAbstractId = new Map<string, { format: string; text: string }>();
  for (const abstract of Array.from(document.getElementsByTagNameNS(wordNamespace, "abstractNum"))) {
    const id = wordAttribute(abstract, "abstractNumId");
    const level = wordChildren(abstract, "lvl").find((item) => wordAttribute(item, "ilvl") === "0");
    const format = level && wordChild(level, "numFmt");
    const text = level && wordChild(level, "lvlText");
    if (id && format && text) {
      levelByAbstractId.set(id, {
        format: wordAttribute(format, "val") ?? "decimal",
        text: wordAttribute(text, "val") ?? "%1.",
      });
    }
  }
  for (const number of Array.from(document.getElementsByTagNameNS(wordNamespace, "num"))) {
    const id = wordAttribute(number, "numId");
    const abstractId = wordChild(number, "abstractNumId");
    const definition = abstractId && levelByAbstractId.get(wordAttribute(abstractId, "val") ?? "");
    if (id && definition) numbering.set(id, definition);
  }
  return numbering;
}

function appendDocxRunContent(
  parent: HTMLElement,
  element: Element,
  imageUrls: Map<string, string> = new Map(),
) {
  if (element.namespaceURI !== wordNamespace) return;
  if (element.localName === "t") {
    parent.append(document.createTextNode(element.textContent ?? ""));
    return;
  }
  if (element.localName === "tab") {
    parent.append(document.createTextNode("\u00a0\u00a0\u00a0\u00a0"));
    return;
  }
  if (element.localName === "br" || element.localName === "cr") {
    const lineBreak = document.createElement("br");
    if (element.localName === "br"
      && (element.getAttribute("w:type") === "page" || element.getAttribute("type") === "page")) {
      parent.style.breakBefore = "page";
    }
    parent.append(lineBreak);
    return;
  }
  if (element.localName === "drawing") {
    const blip = element.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/drawingml/2006/main",
      "blip",
    )[0];
    const relationshipId = blip?.getAttributeNS(
      "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "embed",
    ) ?? blip?.getAttribute("r:embed");
    const imageUrl = relationshipId ? imageUrls.get(relationshipId) : undefined;
    if (imageUrl) {
      const image = document.createElement("img");
      image.src = imageUrl;
      const drawingExtent = element
        .getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent")
        .item(0)
        ?? element
          .getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "ext")
          .item(0);
      const cx = Number(drawingExtent?.getAttribute("cx"));
      const cy = Number(drawingExtent?.getAttribute("cy"));
      if (Number.isFinite(cx) && cx > 0) {
        image.style.width = `${Math.round(cx / 9525)}px`;
      }
      if (Number.isFinite(cy) && cy > 0) {
        image.style.height = `${Math.round(cy / 9525)}px`;
      }
      image.style.maxWidth = "100%";
      image.style.objectFit = "contain";
      image.style.display = "block";
      image.style.margin = "0.35em auto";
      parent.append(image);
    }
    return;
  }
  if (element.localName === "r") {
    const run = document.createElement("span");
    const properties = wordChild(element, "rPr");
    if (properties) {
      for (const [property, style, value] of [
        ["b", "fontWeight", "bold"],
        ["i", "fontStyle", "italic"],
        ["u", "textDecoration", "underline"],
        ["strike", "textDecoration", "line-through"],
      ]) {
        const format = wordChild(properties, property);
        const enabled = format && !["0", "false", "off"].includes(
          (wordAttribute(format, "val") ?? "1").toLowerCase(),
        );
        if (enabled) run.style[style as "fontWeight" | "fontStyle" | "textDecoration"] = value;
      }
      const size = wordChild(properties, "sz");
      const points = size && Number(wordAttribute(size, "val")) / 2;
      if (points && Number.isFinite(points)) run.style.fontSize = `${points}pt`;
      const color = wordChild(properties, "color");
      const colorValue = color && wordAttribute(color, "val");
      if (colorValue && /^[0-9a-f]{6}$/i.test(colorValue)) run.style.color = `#${colorValue}`;
    }
    for (const child of Array.from(element.children)) {
      if (child !== properties) appendDocxRunContent(run, child, imageUrls);
    }
    parent.append(run);
    return;
  }
  for (const child of Array.from(element.children)) appendDocxRunContent(parent, child, imageUrls);
}

function appendDocxBlock(
  parent: HTMLElement,
  element: Element,
  styles: Map<string, string>,
  numbering: Map<string, { format: string; text: string }>,
  listCounters: Map<string, number>,
  imageUrls: Map<string, string> = new Map(),
) {
  if (element.namespaceURI !== wordNamespace) return;
  if (element.localName === "p") {
    const properties = wordChild(element, "pPr");
    const styleId = properties && wordChild(properties, "pStyle");
    const styleName = styleId
      ? styles.get(wordAttribute(styleId, "val") ?? "") ?? wordAttribute(styleId, "val") ?? ""
      : "";
    const heading = styleName.match(/heading\s*([1-6])/i);
    const isTitle = /^title$/i.test(styleName);
    const level = heading ? Number(heading[1]) : isTitle ? 1 : 0;
    const paragraph = document.createElement(level ? `h${level}` : "p");
    paragraph.style.margin = level ? "0 0 0.7em" : "0 0 0.8em";
    paragraph.style.lineHeight = "1.45";
    paragraph.style.whiteSpace = "pre-wrap";
    if (level) {
      paragraph.style.fontWeight = "700";
      paragraph.style.fontSize = `${Math.max(1.05, 2 - (level - 1) * 0.15)}em`;
    }
    const spacing = properties && wordChild(properties, "spacing");
    if (spacing) {
      const before = Number(wordAttribute(spacing, "before"));
      const after = Number(wordAttribute(spacing, "after"));
      const line = Number(wordAttribute(spacing, "line"));
      const lineRule = wordAttribute(spacing, "lineRule");
      if (Number.isFinite(before) && before > 0) paragraph.style.marginTop = `${before / 20}pt`;
      if (Number.isFinite(after) && after >= 0) paragraph.style.marginBottom = `${after / 20}pt`;
      if (Number.isFinite(line) && line > 0) {
        paragraph.style.lineHeight = lineRule === "exact"
          ? `${line / 20}pt`
          : lineRule === "atLeast"
            ? `max(1.45, ${line / 240})`
            : String(line / 240);
      }
    }
    const indentation = properties && wordChild(properties, "ind");
    if (indentation) {
      const left = Number(wordAttribute(indentation, "left"));
      const right = Number(wordAttribute(indentation, "right"));
      const hanging = Number(wordAttribute(indentation, "hanging"));
      const firstLine = Number(wordAttribute(indentation, "firstLine"));
      if (Number.isFinite(left) && left !== 0) paragraph.style.marginLeft = `${left / 20}pt`;
      if (Number.isFinite(right) && right !== 0) paragraph.style.marginRight = `${right / 20}pt`;
      if (Number.isFinite(hanging) && hanging > 0) paragraph.style.textIndent = `-${hanging / 20}pt`;
      else if (Number.isFinite(firstLine) && firstLine !== 0) paragraph.style.textIndent = `${firstLine / 20}pt`;
    }
    if (properties && wordChild(properties, "pageBreakBefore")) {
      paragraph.style.breakBefore = "page";
    }
    const alignment = properties && wordChild(properties, "jc");
    const alignmentValue = alignment && wordAttribute(alignment, "val");
    if (alignmentValue === "center" || alignmentValue === "right") {
      paragraph.style.textAlign = alignmentValue;
    } else if (alignmentValue === "both" || alignmentValue === "distribute") {
      paragraph.style.textAlign = "justify";
    }
    const numberingProperties = properties && wordChild(properties, "numPr");
    const numberId = numberingProperties && wordChild(numberingProperties, "numId");
    const id = numberId && wordAttribute(numberId, "val");
    if (id && id !== "0") {
      const definition = numbering.get(id);
      const next = (listCounters.get(id) ?? 0) + 1;
      listCounters.set(id, next);
      const marker = definition?.format === "bullet"
        ? `${definition.text.replace(/[\uF000-\uF8FF]/g, "•")} `
        : `${(definition?.text ?? "%1.").replace("%1", String(next))} `;
      const listMarker = document.createElement("span");
      listMarker.textContent = marker;
      listMarker.style.marginRight = "0.35em";
      paragraph.append(listMarker);
    }
    for (const child of Array.from(element.children)) {
      if (child !== properties) appendDocxRunContent(paragraph, child, imageUrls);
    }
    parent.append(paragraph);
    return;
  }
  if (element.localName === "tbl") {
    const table = document.createElement("table");
    table.style.width = "100%";
    table.style.borderCollapse = "collapse";
    table.style.margin = "0 0 1em";
    table.style.breakInside = "auto";
    const tableProperties = wordChild(element, "tblPr");
    const tableWidth = tableProperties && wordChild(tableProperties, "tblW");
    const tableWidthValue = tableWidth ? Number(wordAttribute(tableWidth, "w")) : 0;
    const tableWidthType = tableWidth && wordAttribute(tableWidth, "type");
    if (Number.isFinite(tableWidthValue) && tableWidthValue > 0) {
      table.style.width = tableWidthType === "pct"
        ? `${Math.min(100, tableWidthValue / 50)}%`
        : `${tableWidthValue / 20}pt`;
    }
    const tableBorders = tableProperties && wordChild(tableProperties, "tblBorders");
    const insideBorder = tableBorders ? wordChild(tableBorders, "insideH") : undefined;
    const borderColor = insideBorder
      ? (wordAttribute(insideBorder, "color") ?? "777777")
      : "777777";
    for (const row of wordChildren(element, "tr")) {
      const tableRow = document.createElement("tr");
      tableRow.style.breakInside = "avoid";
      tableRow.style.pageBreakInside = "avoid";
      const rowProperties = wordChild(row, "trPr");
      if (rowProperties && wordChild(rowProperties, "cantSplit")) {
        tableRow.style.breakInside = "avoid";
      }
      for (const cell of wordChildren(row, "tc")) {
        const tableCell = document.createElement("td");
        tableCell.style.border = `1px solid #${borderColor.replace(/^#/, "")}`;
        tableCell.style.padding = "4px";
        tableCell.style.verticalAlign = "top";
        tableCell.style.whiteSpace = "pre-wrap";
        const cellProperties = wordChild(cell, "tcPr");
        const cellWidth = cellProperties && wordChild(cellProperties, "tcW");
        const cellWidthValue = cellWidth ? Number(wordAttribute(cellWidth, "w")) : 0;
        const cellWidthType = cellWidth && wordAttribute(cellWidth, "type");
        if (Number.isFinite(cellWidthValue) && cellWidthValue > 0) {
          tableCell.style.width = cellWidthType === "pct"
            ? `${Math.min(100, cellWidthValue / 50)}%`
            : `${cellWidthValue / 20}pt`;
        }
        const verticalAlignment = cellProperties && wordChild(cellProperties, "vAlign");
        const verticalValue = verticalAlignment && wordAttribute(verticalAlignment, "val");
        if (verticalValue === "center" || verticalValue === "bottom") {
          tableCell.style.verticalAlign = verticalValue;
        }
        const cellBorders = cellProperties && wordChild(cellProperties, "tcBorders");
        if (cellBorders) {
          const bottom = wordChild(cellBorders, "bottom");
          if (bottom && wordAttribute(bottom, "val") === "nil") {
            tableCell.style.borderBottom = "0";
          }
          const top = wordChild(cellBorders, "top");
          if (top && wordAttribute(top, "val") === "nil") {
            tableCell.style.borderTop = "0";
          }
        }
        for (const child of Array.from(cell.children)) {
          appendDocxBlock(tableCell, child, styles, numbering, listCounters, imageUrls);
        }
        tableRow.append(tableCell);
      }
      table.append(tableRow);
    }
    parent.append(table);
    return;
  }
  for (const child of Array.from(element.children)) {
    appendDocxBlock(parent, child, styles, numbering, listCounters, imageUrls);
  }
}

type BrowserTranslator = {
  translate: (text: string) => Promise<string>;
};

type BrowserTranslatorFactory = {
  availability?: (options: { sourceLanguage: string; targetLanguage: string }) => Promise<"available" | "downloadable" | "downloading" | "unavailable">;
  create: (
    options: { sourceLanguage: string; targetLanguage: string },
    creationOptions?: {
      monitor?: (monitor: EventTarget & {
        addEventListener: (
          type: "downloadprogress",
          listener: (event: Event & { loaded?: number }) => void,
        ) => void;
      }) => void;
    },
  ) => Promise<BrowserTranslator>;
};

type TranslationBlock = {
  kind: "heading" | "paragraph" | "question" | "answer" | "list";
  text: string;
  fontSize: number;
  bold: boolean;
  indent: number;
  numbered: boolean;
};

type TranslationLine = {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontName: string;
  width: number;
  endOfLine: boolean;
};

function inferTranslationBlockKind(
  text: string,
  fontSize: number,
  baselineFontSize: number,
  previousKind: TranslationBlock["kind"] | undefined,
) {
  if (/^(?:\d+[.)]|[IVXLCDM]+[.)]|[A-Z][.)])\s+/.test(text) || /^[•●▪◦*-]\s+/.test(text)) {
    return "list" as const;
  }
  if (fontSize >= baselineFontSize + 2 || /^(\d+[.)]|[IVXLCDM]+[.)])\s+/.test(text)) {
    return "heading" as const;
  }
  if (text.trimEnd().endsWith("?")) return "question" as const;
  if (previousKind === "question") return "answer" as const;
  return "paragraph" as const;
}

function isBoldFont(fontName: string) {
  return /(?:bold|black|heavy|semibold|demibold)/i.test(fontName);
}

async function extractStructuredTranslationBlocks(
  file: File,
  onStatus?: (status: string) => void,
) {
  const pdfjs = await pdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  let document: PDFDocumentProxy;
  try {
    document = await loadingTask.promise;
  } catch (cause) {
    await loadingTask.destroy();
    throw cause;
  }
  const result: TranslationBlock[][] = [];
  try {
    if (document.numPages > 200) {
      throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page browser conversion limit.`);
    }
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      onStatus?.(`Reading PDF structure and text on page ${pageNumber}...`);
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items: TranslationLine[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const transform = item.transform;
        const fontSize = Math.hypot(transform[0] ?? 0, transform[1] ?? 0) || item.height || 10;
        items.push({
          text: item.str,
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
          fontSize,
          fontName: item.fontName,
          width: Math.max(0, item.width),
          endOfLine: item.hasEOL,
        });
      }
      const sorted = [...items].sort((left, right) =>
        Math.abs(left.y - right.y) > 2
          ? right.y - left.y
          : left.x - right.x,
      );
      const lines: TranslationLine[][] = [];
      for (const item of sorted) {
        const line = lines.at(-1);
        if (!line || Math.abs((line[0]?.y ?? item.y) - item.y) > 2) {
          lines.push([item]);
        } else {
          line.push(item);
        }
      }
      const baselineFontSize = items.length
        ? items.reduce((sum, item) => sum + item.fontSize, 0) / items.length
        : 10;
      const pageBlocks: TranslationBlock[] = [];
      let previousKind: TranslationBlock["kind"] | undefined;
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const lineItems = lines[lineIndex]!;
        const ordered = lineItems.sort((left, right) => left.x - right.x);
        const text = ordered.map((item) => item.text).join(" ").replace(/\s+/g, " ").trim();
        if (!text) continue;
        const fontSize = Math.max(...ordered.map((item) => item.fontSize));
        const kind = inferTranslationBlockKind(
          text,
          fontSize,
          baselineFontSize,
          previousKind,
        );
        const numbered = /^(\d+[.)]|[IVXLCDM]+[.)]|[A-Z][.)])\s+/.test(text);
        const block: TranslationBlock = {
          kind,
          text,
          fontSize,
          bold: ordered.some((item) => isBoldFont(item.fontName)),
          indent: Math.max(0, Math.round((ordered[0]?.x ?? 0) / 12)),
          numbered,
        };
        if (
          kind === "paragraph"
          && pageBlocks.at(-1)?.kind === "paragraph"
          && Math.abs((pageBlocks.at(-1)?.fontSize ?? fontSize) - fontSize) < 0.5
          && Math.abs((lines[lineIndex - 1]?.[0]?.y ?? ordered[0]?.y ?? 0) - (ordered[0]?.y ?? 0)) <= 18
        ) {
          const previous = pageBlocks.at(-1)!;
          previous.text = `${previous.text} ${text}`.replace(/\s+/g, " ").trim();
        } else {
          pageBlocks.push(block);
        }
        previousKind = kind;
      }
      result.push(pageBlocks);
    }
  } finally {
    await loadingTask.destroy();
  }
  return result;
}

function languageName(code: string) {
  return code === "bn" ? "Bangla" : "English";
}

function languagePairLabel(sourceLanguage: string, targetLanguage: string) {
  return `${languageName(sourceLanguage)} ↔ ${languageName(targetLanguage)}`;
}

export async function checkBrowserTranslationAvailability(
  sourceLanguage: string,
  targetLanguage: string,
): Promise<"available" | "downloadable" | "downloading" | "unavailable" | "unknown"> {
  const browserWindow = window as typeof window & {
    Translator?: BrowserTranslatorFactory;
    ai?: { translator?: BrowserTranslatorFactory };
  };
  const factory = browserWindow.Translator ?? browserWindow.ai?.translator;
  if (!factory) return "unavailable";
  if (!factory.availability) return "unknown";
  try {
    return await Promise.race([
      factory.availability({ sourceLanguage, targetLanguage }),
      new Promise<"unavailable">((resolve) =>
        window.setTimeout(() => resolve("unavailable"), 5000),
      ),
    ]);
  } catch {
    return "unavailable";
  }
}

async function createBrowserTranslator(
  sourceLanguage: string,
  targetLanguage: string,
  onStatus?: (status: string) => void,
) {
  if (sourceLanguage === targetLanguage) {
    throw new Error("Choose two different source and target languages.");
  }
  const browserWindow = window as typeof window & {
    Translator?: BrowserTranslatorFactory;
    ai?: { translator?: BrowserTranslatorFactory };
  };
  const factory = browserWindow.Translator ?? browserWindow.ai?.translator;
  if (!factory) {
    throw new Error(
      "On-device translation is unavailable in this browser. No PDF content was uploaded. Use a supported Chrome browser with the built-in Translation API enabled.",
    );
  }
  if (factory.availability) {
    let availability: "available" | "downloadable" | "downloading" | "unavailable";
    try {
      availability = await Promise.race([
        factory.availability({ sourceLanguage, targetLanguage }),
        new Promise<"unavailable">((resolve) =>
          window.setTimeout(() => resolve("unavailable"), 5000),
        ),
      ]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (
        /Unable to create translator for the given source and target language/i.test(message)
        || /language pair/i.test(message)
        || /unsupported language/i.test(message)
      ) {
        const pairLabel = languagePairLabel(sourceLanguage, targetLanguage);
        throw new Error(
          `${pairLabel} translation is unavailable in this browser for this language pair. Try a supported browser such as Chrome and confirm the ${pairLabel} pair is enabled.`,
        );
      }
      throw new Error(
        cause instanceof Error
          ? `The browser could not check translation availability: ${cause.message}`
          : "The browser could not check translation availability.",
      );
    }
    if (availability === "unavailable") {
      throw new Error(
        `Browser translation from ${sourceLanguage === "en" ? "English" : "Bangla"} to ${targetLanguage === "en" ? "English" : "Bangla"} is unavailable on this device or browser.`,
      );
    }
    if (availability === "downloadable") {
      onStatus?.("The on-device translation model is downloading. This requires an internet connection and may take several minutes...");
    } else if (availability === "downloading") {
      onStatus?.("The on-device translation model is already downloading. Waiting for it to become available...");
    } else {
      onStatus?.("The on-device translation model is available. Creating the translator...");
    }
  }
  try {
    const translatorPromise = factory.create(
      { sourceLanguage, targetLanguage },
      {
        monitor: (monitor) => {
          monitor.addEventListener("downloadprogress", (event) => {
            if (!Number.isFinite(event.loaded)) return;
            const percent = Math.max(0, Math.min(100, Math.round(event.loaded! * 100)));
            onStatus?.(`Downloading the on-device translation model: ${percent}%`);
          });
        },
      },
    );
    return await Promise.race([
      translatorPromise,
      new Promise<BrowserTranslator>((_, reject) =>
        window.setTimeout(
          () => reject(new Error("The on-device translator did not become ready. The browser model download may have failed or been blocked.")),
          120000,
        ),
      ),
    ]);
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The browser could not create the ${sourceLanguage === "en" ? "English" : "Bangla"} to ${targetLanguage === "en" ? "English" : "Bangla"} translator: ${cause.message}`
        : "The browser could not create the on-device translator.",
    );
  }
}

async function translatePdfToPdf(
  file: File,
  sourceLanguage: string,
  targetLanguage: string,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const translator = await createBrowserTranslator(sourceLanguage, targetLanguage, onStatus);
  const pages = await extractPdfWordPages(file, onProgress, onStatus);
  if (!pages.some((page) => page.text.trim())) {
    throw new Error("No selectable or OCR text was found to translate. The scanned page may be unreadable or OCR may have failed.");
  }

  const sourceName = sourceLanguage === "bn" ? "Bangla" : "English";
  const targetName = targetLanguage === "bn" ? "Bangla" : "English";
  if (targetLanguage === "bn") {
    const structuredPages = await extractStructuredTranslationBlocks(file, onStatus);
    if (structuredPages.some((page) => page.length > 0)) {
      const translatedBlockPages: TranslationBlock[][] = [];
      for (let pageIndex = 0; pageIndex < structuredPages.length; pageIndex++) {
        const sourceBlocks = structuredPages[pageIndex] ?? [];
        const translatedBlocks: TranslationBlock[] = [];
        if (sourceBlocks.length === 0 && pages[pageIndex]?.text.trim()) {
          const fallbackText = pages[pageIndex]?.text.trim() ?? "";
          let translated = fallbackText;
          try {
            translated = await translator.translate(fallbackText);
          } catch (cause) {
            throw new Error(
              cause instanceof Error
                ? `Page ${pageIndex + 1} could not be translated: ${cause.message}`
                : `Page ${pageIndex + 1} could not be translated.`,
            );
          }
          translatedBlocks.push({
            kind: "paragraph",
            text: translated,
            fontSize: 10,
            bold: false,
            indent: 0,
            numbered: false,
          });
          translatedBlockPages.push(translatedBlocks);
          continue;
        }
        for (let blockIndex = 0; blockIndex < sourceBlocks.length; blockIndex++) {
          const block = sourceBlocks[blockIndex]!;
          onStatus?.(`Translating page ${pageIndex + 1}, block ${blockIndex + 1} of ${sourceBlocks.length} (${sourceName} to ${targetName}) on your device...`);
          let translated = block.text;
          if (block.text.trim()) {
            try {
              translated = await translator.translate(block.text);
            } catch (cause) {
              throw new Error(
                cause instanceof Error
                  ? `Page ${pageIndex + 1}, block ${blockIndex + 1} could not be translated: ${cause.message}`
                  : `Page ${pageIndex + 1}, block ${blockIndex + 1} could not be translated.`,
              );
            }
          }
          if (!translated.trim()) {
            throw new Error(`Page ${pageIndex + 1}, block ${blockIndex + 1} returned no translated text. Translation was stopped to avoid generating an incomplete PDF.`);
          }
          translatedBlocks.push({ ...block, text: translated });
          onProgress(15 + Math.round((((pageIndex + 1) / structuredPages.length) * 80)));
        }
        translatedBlockPages.push(translatedBlocks);
      }
      return renderStructuredBengaliTranslatedPdf(
        translatedBlockPages,
        sourceName,
        targetName,
        onProgress,
        `${baseName(file.name)}-${sourceLanguage}-to-${targetLanguage}.pdf`,
      );
    }
  }
  const translatedPages: string[] = [];
  for (let index = 0; index < pages.length; index++) {
    onStatus?.(`Translating page ${index + 1} of ${pages.length} (${sourceName} to ${targetName}) on your device...`);
    const sourceText = pages[index]?.text.trim() ?? "";
    let translated = sourceText;
    if (sourceText) {
      try {
        translated = await translator.translate(sourceText);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `Page ${index + 1} could not be translated: ${cause.message}`
            : `Page ${index + 1} could not be translated.`,
        );
      }
    }
    if (!translated.trim()) {
      throw new Error(`Page ${index + 1} returned no translated text. Translation was stopped to avoid generating an incomplete PDF.`);
    }
    translatedPages.push(translated);
    onProgress(15 + Math.round(((index + 1) / pages.length) * 80));
  }
  if (targetLanguage === "bn") {
    return renderBengaliTranslatedPdf(
      translatedPages,
      sourceName,
      targetName,
      onProgress,
      `${baseName(file.name)}-${sourceLanguage}-to-${targetLanguage}.pdf`,
    );
  }

  const pdf = new jsPDF();
  let unicodeFont = "helvetica";
  if (targetLanguage === "bn" || sourceLanguage === "bn") {
    try {
      const fontResponse = await fetch("/fonts/NotoSansBengali-Regular.ttf");
      if (!fontResponse.ok) throw new Error(`Font asset returned HTTP ${fontResponse.status}.`);
      const fontBytes = await fontResponse.arrayBuffer();
      let binary = "";
      const fontData = new Uint8Array(fontBytes);
      for (let index = 0; index < fontData.length; index += 0x8000) {
        binary += String.fromCharCode(...fontData.subarray(index, index + 0x8000));
      }
      pdf.addFileToVFS("NotoSansBengali-Regular.ttf", btoa(binary));
      pdf.addFont("NotoSansBengali-Regular.ttf", "NotoSansBengali", "normal");
      unicodeFont = "NotoSansBengali";
    } catch (cause) {
      throw new Error(
        cause instanceof Error
          ? `A Unicode Bangla font could not be loaded: ${cause.message}`
          : "A Unicode Bangla font could not be loaded.",
      );
    }
  }
  let hasPage = false;
  for (let index = 0; index < translatedPages.length; index++) {
    const translated = translatedPages[index] ?? "";
    if (hasPage) pdf.addPage();
    hasPage = true;
    pdf.setFont(unicodeFont);
    pdf.setFontSize(11);
    pdf.setTextColor(30, 45, 38);
    let y = 16;
    pdf.setFontSize(9);
    pdf.setTextColor(70, 95, 85);
    pdf.text(
      `Translated PDF — ${sourceName} to ${targetName} — reflowed text`,
      15,
      y,
    );
    y += 7;
    pdf.text(`Source page ${index + 1}`, 15, y);
    y += 8;
    pdf.setFontSize(11);
    pdf.setTextColor(30, 45, 38);
    const lines = pdf.splitTextToSize(translated, 180);
    for (const line of lines) {
      if (y > pdf.internal.pageSize.getHeight() - 18) {
        pdf.addPage();
        y = 16;
        pdf.setFont(unicodeFont);
        pdf.setFontSize(9);
        pdf.setTextColor(70, 95, 85);
        pdf.text(
          `Translated PDF — ${sourceName} to ${targetName} — continued from source page ${index + 1}`,
          15,
          y,
        );
        y += 10;
        pdf.setFontSize(11);
        pdf.setTextColor(30, 45, 38);
      }
      pdf.text(String(line), 15, y);
      y += 6;
    }
    onProgress(15 + Math.round(((index + 1) / pages.length) * 80));
  }
  pdf.setProperties({
    title: `Translated PDF — ${sourceName} to ${targetName}`,
    subject: "Browser-side translated and reflowed text. Original PDF layout is not preserved.",
  });
  if (pdf.getNumberOfPages() < 1) {
    throw new Error("The translated PDF could not be validated because no output pages were created.");
  }
  const bytes = new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);
  return blobUrl(bytes, "application/pdf", `${baseName(file.name)}-${sourceLanguage}-to-${targetLanguage}.pdf`);
}

function graphemeSegments(text: string) {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("bn", { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

function createBengaliPdfPage(
  sourcePage: number,
  sourceName: string,
  targetName: string,
  continuation: boolean,
) {
  const page = document.createElement("div");
  page.setAttribute("aria-hidden", "true");
  page.style.cssText =
    "position:fixed;left:0;top:0;z-index:-1;pointer-events:none;width:794px;height:1123px;box-sizing:border-box;padding:68px;background:#fff;color:#111;font-family:'Noto Sans Bengali','Arial Unicode MS',Arial,sans-serif;";
  const content = document.createElement("div");
  content.style.cssText =
    "height:987px;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;";
  const header = document.createElement("div");
  header.style.cssText =
    "margin-bottom:22px;font-size:14px;line-height:1.4;color:#64746B;";
  header.textContent = continuation
    ? `Translated PDF — ${sourceName} to ${targetName} — continued from source page ${sourcePage}`
    : `Translated PDF — ${sourceName} to ${targetName} — reflowed text`;
  const source = document.createElement("div");
  source.style.cssText =
    "margin-bottom:28px;font-size:14px;line-height:1.4;color:#64746B;";
  source.textContent = `Source page ${sourcePage}`;
  const text = document.createElement("div");
  text.style.cssText =
    "font-size:18px;line-height:1.65;color:#1E2D26;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;";
  content.append(header, source, text);
  page.append(content);
  document.body.append(page);
  return { page, content, text };
}

function findBengaliTextBoundary(text: string, graphemeCount: number) {
  const prefix = graphemeSegments(text).slice(0, graphemeCount).join("");
  let boundary = -1;
  for (let index = 0; index < prefix.length; index++) {
    if (/[\s]/u.test(prefix[index]!)) boundary = index + 1;
  }
  return boundary > 0 && boundary < prefix.length ? boundary : prefix.length;
}

async function renderBengaliTranslatedPdf(
  translatedPages: string[],
  sourceName: string,
  targetName: string,
  onProgress: (progress: number) => void,
  outputName: string,
) {
  const font = new FontFace(
    "Noto Sans Bengali",
    "url(/fonts/NotoSansBengali-Regular.ttf)",
  );
  try {
    await font.load();
  } catch {
    throw new Error("A Unicode Bangla font could not be loaded.");
  }
  document.fonts.add(font);
  await document.fonts.ready;
  const { default: html2canvas } = await import("html2canvas");
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: [595.28, 841.89],
    compress: true,
  });
  let outputPage = 0;
  const capture = async (
    page: HTMLDivElement,
  ) => {
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await html2canvas(page, {
        backgroundColor: "#ffffff",
        height: 1123,
        logging: false,
        scale: 2,
        width: 794,
        windowHeight: 1123,
        windowWidth: 794,
      });
      if (outputPage > 0) pdf.addPage([595.28, 841.89], "portrait");
      pdf.addImage(
        canvas.toDataURL("image/png"),
        "PNG",
        0,
        0,
        595.28,
        841.89,
        undefined,
        "FAST",
      );
      outputPage++;
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      page.remove();
    }
    onProgress(85 + Math.round((outputPage / Math.max(1, translatedPages.length)) * 15));
  };

  for (let sourcePage = 1; sourcePage <= translatedPages.length; sourcePage++) {
    let remainder = translatedPages[sourcePage - 1] ?? "";
    let continuation = false;
    while (remainder) {
      const { page, content, text } = createBengaliPdfPage(
        sourcePage,
        sourceName,
        targetName,
        continuation,
      );
      text.textContent = remainder;
      if (content.scrollHeight <= content.clientHeight) {
        await capture(page);
        remainder = "";
        continuation = true;
        continue;
      }
      const graphemes = graphemeSegments(remainder);
      let low = 1;
      let high = graphemes.length;
      let fitCount = 0;
      while (low <= high) {
        const middle = Math.floor((low + high) / 2);
        text.textContent = graphemes.slice(0, middle).join("");
        if (content.scrollHeight <= content.clientHeight) {
          fitCount = middle;
          low = middle + 1;
        } else {
          high = middle - 1;
        }
      }
      if (fitCount < 1) {
        page.remove();
        throw new Error("A Bengali text segment was too large to fit on a PDF page.");
      }
      const fitPrefix = graphemes.slice(0, fitCount).join("");
      const boundary = findBengaliTextBoundary(remainder, fitCount);
      const prefix = fitPrefix.slice(0, boundary);
      text.textContent = prefix;
      await capture(page);
      remainder = remainder.slice(prefix.length);
      continuation = true;
    }
  }
  pdf.setProperties({
    title: `Translated PDF — ${sourceName} to ${targetName}`,
    subject: "Browser-side translated and rasterized Bengali text. Original PDF layout is not preserved.",
  });
  if (outputPage < 1) {
    throw new Error("The translated PDF could not be validated because no output pages were created.");
  }
  const bytes = new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);
  return blobUrl(bytes, "application/pdf", outputName);
}

function createStructuredBengaliPdfPage(
  sourcePage: number,
  sourceName: string,
  targetName: string,
  continuation: boolean,
) {
  const page = document.createElement("div");
  page.setAttribute("aria-hidden", "true");
  page.style.cssText =
    "position:fixed;left:0;top:0;z-index:-1;pointer-events:none;width:794px;height:1123px;box-sizing:border-box;padding:68px;background:#fff;color:#111;font-family:'Noto Sans Bengali','Arial Unicode MS',Arial,sans-serif;";
  const content = document.createElement("div");
  content.style.cssText =
    "height:987px;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;";
  const header = document.createElement("div");
  header.style.cssText =
    "margin-bottom:22px;font-size:14px;line-height:1.4;color:#64746B;";
  header.textContent = continuation
    ? `Translated PDF — ${sourceName} to ${targetName} — continued from source page ${sourcePage}`
    : `Translated PDF — ${sourceName} to ${targetName} — reflowed text`;
  const source = document.createElement("div");
  source.style.cssText =
    "margin-bottom:28px;font-size:14px;line-height:1.4;color:#64746B;";
  source.textContent = `Source page ${sourcePage}`;
  content.append(header, source);
  page.append(content);
  document.body.append(page);
  return { page, content };
}

function createStructuredBengaliBlock(block: TranslationBlock) {
  const element = document.createElement(
    block.kind === "heading" ? "h2" : block.kind === "list" ? "div" : "p",
  );
  const fontSize = block.kind === "heading"
    ? Math.max(24, Math.min(30, block.fontSize * 1.45))
    : block.kind === "question"
      ? 18
      : 18;
  const marginBottom = block.kind === "heading"
    ? 24
    : block.kind === "question"
      ? 12
      : block.kind === "answer"
        ? 20
        : block.kind === "list"
          ? 10
          : 20;
  const marginLeft = block.kind === "answer"
    ? 28
    : block.kind === "list"
      ? 28 + block.indent * 12
      : block.indent * 12;
  element.style.cssText =
    `margin:${block.kind === "heading" ? "26px" : "0"} 0 ${marginBottom}px ${marginLeft}px;`
    + `font-size:${fontSize}px;line-height:${block.kind === "heading" ? "1.35" : "1.65"};`
    + `font-weight:${block.bold || block.kind === "heading" || block.kind === "question" ? "700" : "400"};`
    + `color:#1E2D26;white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;`
    + `${block.kind === "list" ? "padding-left:0;" : ""}`;
  element.textContent = block.text;
  return element;
}

async function renderStructuredBengaliTranslatedPdf(
  translatedBlockPages: TranslationBlock[][],
  sourceName: string,
  targetName: string,
  onProgress: (progress: number) => void,
  outputName: string,
) {
  const font = new FontFace(
    "Noto Sans Bengali",
    "url(/fonts/NotoSansBengali-Regular.ttf)",
  );
  try {
    await font.load();
  } catch {
    throw new Error("A Unicode Bangla font could not be loaded.");
  }
  document.fonts.add(font);
  await document.fonts.ready;
  const { default: html2canvas } = await import("html2canvas");
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: [595.28, 841.89],
    compress: true,
  });
  let outputPage = 0;
  const capture = async (page: HTMLDivElement) => {
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await html2canvas(page, {
        backgroundColor: "#ffffff",
        height: 1123,
        logging: false,
        scale: 2,
        width: 794,
        windowHeight: 1123,
        windowWidth: 794,
      });
      if (outputPage > 0) pdf.addPage([595.28, 841.89], "portrait");
      pdf.addImage(
        canvas.toDataURL("image/png"),
        "PNG",
        0,
        0,
        595.28,
        841.89,
        undefined,
        "FAST",
      );
      outputPage++;
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      page.remove();
    }
    onProgress(85 + Math.round((outputPage / Math.max(1, translatedBlockPages.length)) * 15));
  };

  for (let sourcePage = 1; sourcePage <= translatedBlockPages.length; sourcePage++) {
    const blocks = translatedBlockPages[sourcePage - 1] ?? [];
    let current = createStructuredBengaliPdfPage(
      sourcePage,
      sourceName,
      targetName,
      false,
    );
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
      const block = blocks[blockIndex]!;
      let remainder = block.text;
      while (remainder) {
        const element = createStructuredBengaliBlock({ ...block, text: remainder });
        current.content.append(element);
        if (current.content.scrollHeight <= current.content.clientHeight) {
          remainder = "";
          continue;
        }
        current.content.removeChild(element);
        if (current.content.childElementCount > 2) {
          await capture(current.page);
          current = createStructuredBengaliPdfPage(
            sourcePage,
            sourceName,
            targetName,
            true,
          );
          current.content.append(element);
          if (current.content.scrollHeight <= current.content.clientHeight) {
            remainder = "";
            continue;
          }
        }
        const graphemes = graphemeSegments(remainder);
        let low = 1;
        let high = graphemes.length;
        let fitCount = 0;
        while (low <= high) {
          const middle = Math.floor((low + high) / 2);
          element.textContent = graphemes.slice(0, middle).join("");
          current.content.append(element);
          if (current.content.scrollHeight <= current.content.clientHeight) {
            fitCount = middle;
            low = middle + 1;
          } else {
            high = middle - 1;
          }
          current.content.removeChild(element);
        }
        if (fitCount < 1) {
          current.page.remove();
          throw new Error("A Bengali text block was too large to fit on a PDF page.");
        }
        const fitPrefix = graphemes.slice(0, fitCount).join("");
        const boundary = findBengaliTextBoundary(remainder, fitCount);
        const prefix = fitPrefix.slice(0, boundary);
        element.textContent = prefix;
        current.content.append(element);
        await capture(current.page);
        remainder = remainder.slice(prefix.length);
        current = createStructuredBengaliPdfPage(
          sourcePage,
          sourceName,
          targetName,
          true,
        );
      }
    }
    if (current.content.childElementCount > 2) {
      await capture(current.page);
    } else {
      current.page.remove();
    }
  }
  pdf.setProperties({
    title: `Translated PDF — ${sourceName} to ${targetName}`,
    subject: "Browser-side translated and rasterized Bengali text. Original PDF layout is not preserved.",
  });
  if (outputPage < 1) {
    throw new Error("The translated PDF could not be validated because no output pages were created.");
  }
  const bytes = new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);
  return blobUrl(bytes, "application/pdf", outputName);
}

async function convertDocxToPdf(file: File): Promise<DownloadResult> {
  let archive: JSZip;
  try {
    archive = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error("This DOCX file is invalid or could not be opened.");
  }
  const documentFile = archive.file("word/document.xml");
  if (!documentFile) throw new Error("This DOCX file does not contain a readable Word document.");
  const xml = await documentFile.async("string");
  const wordDocument = new DOMParser().parseFromString(xml, "application/xml");
  if (wordDocument.querySelector("parsererror")) {
    throw new Error("The DOCX document content could not be read.");
  }
  const body = wordDocument.getElementsByTagNameNS(wordNamespace, "body")[0];
  if (!body) throw new Error("This DOCX file does not contain a readable Word document.");

  const sectionProperties = wordChild(body, "sectPr");
  const pageSize = sectionProperties ? (wordChild(sectionProperties, "pgSz") ?? null) : null;
  const pageMargins = sectionProperties ? (wordChild(sectionProperties, "pgMar") ?? null) : null;
  const pageWidthTwips = Number(wordAttribute(pageSize, "w")) || 12240;
  const pageHeightTwips = Number(wordAttribute(pageSize, "h")) || 15840;
  const pageWidthPx = Math.max(300, pageWidthTwips / 15);
  const pageHeightPx = Math.max(400, pageHeightTwips / 15);
  const marginTopTwips = Number(wordAttribute(pageMargins, "top")) || 1440;
  const marginRightTwips = Number(wordAttribute(pageMargins, "right")) || 1440;
  const marginBottomTwips = Number(wordAttribute(pageMargins, "bottom")) || 1440;
  const marginLeftTwips = Number(wordAttribute(pageMargins, "left")) || 1440;

  const stylesFile = archive.file("word/styles.xml");
  const numberingFile = archive.file("word/numbering.xml");
  const [stylesXml, numberingXml] = await Promise.all([
    stylesFile?.async("string"),
    numberingFile?.async("string"),
  ]);
  const styles = readDocxStyles(stylesXml);
  const numbering = readDocxNumbering(numberingXml);
  const listCounters = new Map<string, number>();
  const imageUrls = new Map<string, string>();
  const relationshipsFile = archive.file("word/_rels/document.xml.rels");
  if (relationshipsFile) {
    const relationships = new DOMParser().parseFromString(
      await relationshipsFile.async("string"),
      "application/xml",
    );
    for (const relationship of Array.from(relationships.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/package/2006/relationships",
      "Relationship",
    ))) {
      const id = relationship.getAttribute("Id");
      const target = relationship.getAttribute("Target");
      if (!id || !target || relationship.getAttribute("TargetMode") === "External") continue;
      const sourceParts = ["word", "document.xml"];
      const targetParts = target.replace(/\\/g, "/").replace(/^\/+/, "").split("/");
      const resolvedParts = target.startsWith("/")
        ? targetParts
        : sourceParts.slice(0, -1);
      for (const targetPart of targetParts) {
        if (!targetPart || targetPart === ".") continue;
        if (targetPart === "..") resolvedParts.pop();
        else resolvedParts.push(targetPart);
      }
      const imagePath = resolvedParts.join("/");
      const imageFile = archive.file(imagePath);
      if (!imageFile) continue;
      const bytes = await imageFile.async("arraybuffer");
      const extension = target.split(".").pop()?.toLowerCase();
      const mime = extension === "png" ? "image/png"
        : extension === "gif" ? "image/gif"
          : extension === "webp" ? "image/webp"
            : "image/jpeg";
      imageUrls.set(id, URL.createObjectURL(new Blob([bytes], { type: mime })));
    }
  }
  const blocks: HTMLDivElement[] = [];
  for (const child of Array.from(body.children)) {
    if (child.localName === "sectPr") continue;
    const block = document.createElement("div");
    appendDocxBlock(block, child, styles, numbering, listCounters, imageUrls);
    if (block.childElementCount > 0 || block.textContent?.trim()) blocks.push(block);
  }
  const splitTableBlocks: HTMLDivElement[] = [];
  for (const block of blocks) {
    const table = block.querySelector("table");
    if (!table) {
      splitTableBlocks.push(block);
      continue;
    }
    const rows = Array.from(table.rows);
    if (rows.length <= 1) {
      splitTableBlocks.push(block);
      continue;
    }
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 6) {
      const tableChunk = table.cloneNode(false) as HTMLTableElement;
      if (rowIndex > 0 && rows[0]) tableChunk.append(rows[0].cloneNode(true));
      rows.slice(rowIndex, rowIndex + 6).forEach((row) => {
        if (rowIndex === 0 || row !== rows[0]) tableChunk.append(row.cloneNode(true));
      });
      const blockChunk = block.cloneNode(false) as HTMLDivElement;
      blockChunk.append(tableChunk);
      splitTableBlocks.push(blockChunk);
    }
  }
  const blocksForPagination = splitTableBlocks;
  let headerText = "";
  let footerText = "";
  for (const partName of Object.keys(archive.files)) {
    if (!/^word\/(?:header|footer)\d+\.xml$/i.test(partName)) continue;
    const partFile = archive.file(partName);
    if (!partFile) continue;
    const xml = await partFile.async("string");
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    const text = Array.from(parsed.getElementsByTagNameNS(wordNamespace, "t"))
      .map((node) => node.textContent ?? "")
      .join(" ")
      .trim();
    if (/\/header/i.test(partName) && text) headerText ||= text;
    if (/\/footer/i.test(partName) && text) footerText ||= text;
  }
  if (!blocks.some((block) => block.textContent?.trim() || block.querySelector("img"))) {
    throw new Error("This DOCX file contains no readable text or supported images to convert.");
  }

  const { default: html2canvas } = await import("html2canvas");
  try {
    const font = new FontFace(
      "Noto Sans Bengali",
      "url(/fonts/NotoSansBengali-Regular.ttf)",
    );
    await font.load();
    document.fonts.add(font);
  } catch {
    // The PDF remains usable with the browser fallback Unicode font.
  }
  const doc = new jsPDF({
    orientation: pageWidthPx > pageHeightPx ? "landscape" : "portrait",
    unit: "pt",
    format: [pageWidthPx * 0.75, pageHeightPx * 0.75],
  });
  let pageNumber = 0;
  const oversizedBlockMessage = "A DOCX paragraph or table is too long to fit on one page. Split it into smaller blocks and try again.";
  const createPage = () => {
    const page = document.createElement("div");
    const paddingTop = marginTopTwips / 15;
    const paddingRight = marginRightTwips / 15;
    const paddingBottom = marginBottomTwips / 15;
    const paddingLeft = marginLeftTwips / 15;
    page.style.cssText = `position:fixed;left:0;top:0;z-index:-1;pointer-events:none;width:${pageWidthPx}px;height:${pageHeightPx}px;box-sizing:border-box;padding:${paddingTop}px ${paddingRight}px ${paddingBottom}px ${paddingLeft}px;overflow:hidden;background:#fff;color:#111;font-family:'Noto Sans Bengali','Arial Unicode MS',Arial,sans-serif;font-size:16px;line-height:1.45;`;
    page.setAttribute("aria-hidden", "true");
    const content = document.createElement("div");
    content.style.cssText = "height:100%;overflow:hidden;";
    page.append(content);
    if (headerText) {
      const header = document.createElement("div");
      header.style.cssText = "position:absolute;top:18px;left:0;right:0;text-align:center;font-size:10pt;color:#64746B;";
      header.textContent = headerText;
      page.append(header);
    }
    if (footerText) {
      const footer = document.createElement("div");
      footer.style.cssText = "position:absolute;bottom:18px;left:0;right:0;text-align:center;font-size:10pt;color:#64746B;";
      footer.textContent = footerText;
      page.append(footer);
    }
    document.body.append(page);
    return { page, content };
  };
  const renderPage = async (page: HTMLDivElement) => {
    const pageNumberElement = document.createElement("div");
    pageNumberElement.style.cssText = "position:absolute;right:18px;bottom:18px;font-size:10pt;color:#64746B;";
    pageNumberElement.textContent = String(pageNumber + 1);
    page.append(pageNumberElement);
    const canvas = await html2canvas(page, {
      backgroundColor: "#ffffff",
      height: Math.ceil(pageHeightPx),
      scale: 2,
      width: Math.ceil(pageWidthPx),
      windowHeight: Math.ceil(pageHeightPx),
      windowWidth: Math.ceil(pageWidthPx),
    });
    if (pageNumber > 0) doc.addPage();
    doc.addImage(
      canvas.toDataURL("image/png"),
      "PNG",
      0,
      0,
      pageWidthPx * 0.75,
      pageHeightPx * 0.75,
    );
    pageNumber++;
    canvas.width = 0;
    canvas.height = 0;
    page.remove();
  };

  let currentPage = createPage();
  try {
    await document.fonts.ready;
    for (const block of blocksForPagination) {
      const pageBreakBefore = block.style.breakBefore === "page"
        || Array.from(block.querySelectorAll<HTMLElement>("*")).some((element) =>
          element.style.breakBefore === "page",
        );
      if (pageBreakBefore && currentPage.content.childElementCount > 0) {
        await renderPage(currentPage.page);
        currentPage = createPage();
      }
      currentPage.content.append(block);
      if (currentPage.content.scrollHeight > currentPage.content.clientHeight) {
        if (currentPage.content.childElementCount === 1) {
          throw new Error(oversizedBlockMessage);
        }
        currentPage.content.removeChild(block);
        await renderPage(currentPage.page);
        currentPage = createPage();
        currentPage.content.append(block);
        if (currentPage.content.scrollHeight > currentPage.content.clientHeight) {
          throw new Error(oversizedBlockMessage);
        }
      }
    }
    await renderPage(currentPage.page);
    const outputBytes = new Uint8Array(doc.output("arraybuffer"));
    try {
      const verification = await PDFDocument.load(outputBytes);
      if (verification.getPageCount() < 1) {
        throw new Error("The generated PDF contains no pages.");
      }
    } catch (cause) {
      throw new Error(
        cause instanceof Error
          ? `The generated PDF could not be validated: ${cause.message}`
          : "The generated PDF could not be validated.",
      );
    }
    return blobUrl(
      outputBytes,
      "application/pdf",
      `${baseName(file.name)}.pdf`,
    );
  } catch (cause) {
    if (cause instanceof Error && cause.message === oversizedBlockMessage) throw cause;
    throw new Error("The DOCX content could not be rendered as a PDF in your browser.");
  } finally {
    currentPage.page.remove();
    imageUrls.forEach((url) => URL.revokeObjectURL(url));
  }
}

export async function processPdfTool(
  tool: PdfTool,
  files: File[],
  options: ProcessOptions,
): Promise<DownloadResult> {
  const file = files[0];
  if (!file) throw new Error("Please select a file.");

  switch (tool.slug) {
    case "merge-pdf": {
      if (files.length < 2) {
        throw new Error("Select at least two PDF files to merge.");
      }
      const output = await PDFDocument.create();
      for (let index = 0; index < files.length; index++) {
        const currentFile = files[index];
        options.onStatus?.(`Reading PDF ${index + 1} of ${files.length}...`);
        let source: PDFDocument;
        try {
          source = await loadPdf(currentFile);
          if (source.getPageCount() === 0) throw new Error("PDF contains no pages.");
        } catch {
          throw new Error(`"${currentFile.name}" could not be read as a valid PDF. It may be damaged, empty, or password-protected.`);
        }
        try {
          const copied = await output.copyPages(source, source.getPageIndices());
          copied.forEach((page) => output.addPage(page));
        } catch {
          throw new Error(`Pages from "${currentFile.name}" could not be added to the merged PDF.`);
        }
        options.onProgress(10 + Math.round(((index + 1) / files.length) * 75));
      }
      options.onStatus?.("Writing merged PDF...");
      options.onProgress(90);
      let bytes: Uint8Array;
      try {
        bytes = await output.save();
      } catch {
        throw new Error("The merged PDF could not be written. Try smaller or less complex PDF files.");
      }
      return blobUrl(bytes, "application/pdf", "merged.pdf");
    }
    case "extract-pdf-pages": {
      const source = await loadPdf(file);
      const indices = parsePages(options.pages, source.getPageCount());
      const output = await PDFDocument.create();
      const copied = await output.copyPages(source, indices);
      copied.forEach((page) => output.addPage(page));
      return blobUrl(await output.save(), "application/pdf", `${baseName(file.name)}-extracted.pdf`);
    }
    case "delete-pdf-pages":
    case "organize-pdf": {
      const source = await loadPdf(file);
      const total = source.getPageCount();
      const indices = tool.slug === "organize-pdf"
        ? parsePageOrder(options.pages, total)
        : parsePages(options.pages, total);
      const output = await PDFDocument.create();
      const keep = tool.slug === "delete-pdf-pages"
        ? Array.from({ length: total }, (_, index) => index).filter((index) => !indices.includes(index))
        : indices;
      if (keep.length === 0) throw new Error("The operation would leave no pages.");
      const copied = await output.copyPages(source, keep);
      copied.forEach((page) => output.addPage(page));
      return blobUrl(await output.save(), "application/pdf", `${baseName(file.name)}-${tool.slug}.pdf`);
    }
    case "rotate-pdf": {
      const source = await loadPdf(file);
      const amount = Number(options.rotation) || 90;
      const selected = new Set(parseRotatePages(options.rotatePages ?? "", source.getPageCount()));
      source.getPages().forEach((page, index) => {
        if (!selected.has(index)) return;
        const current = page.getRotation().angle;
        page.setRotation(degrees(((current + amount) % 360 + 360) % 360));
      });
      return blobUrl(await source.save(), "application/pdf", `${baseName(file.name)}-rotated.pdf`);
    }
    case "watermark-pdf": {
      const source = await loadPdf(file);
      const pages = source.getPages();
      if (pages.length === 0) throw new Error("This PDF contains no pages.");
      const text = options.text.trim();
      if (!text) throw new Error("Enter watermark text.");
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(text)) {
        throw new Error("Watermark text contains unsupported control characters.");
      }
      if ([...text].length > 500) {
        throw new Error("Watermark text must be 500 characters or fewer.");
      }
      if (/^data:image\//i.test(options.text)) {
        throw new Error("Image watermarks are unsupported in the current workflow. Use text watermark mode.");
      }
      const font = await source.embedFont(StandardFonts.Helvetica);
      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const { width, height } = page.getSize();
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
          throw new Error(`Page ${index + 1} has invalid dimensions.`);
        }
        const shortestEdge = Math.min(width, height);
        let size = Math.max(12, Math.min(44, shortestEdge * 0.055));
        let textWidth = font.widthOfTextAtSize(text, size);
        if (textWidth > width - 24) {
          size = Math.max(8, size * ((width - 24) / textWidth));
          textWidth = font.widthOfTextAtSize(text, size);
        }
        if (textWidth > width - 24) {
          throw new Error(`Watermark text is too wide for page ${index + 1}.`);
        }
        const x = Math.max(12, (width - textWidth) / 2);
        const y = Math.max(12, Math.min(height - size - 12, height / 2));
        page.drawText(text, {
          x,
          y,
          size,
          font,
          color: rgb(0.55, 0.55, 0.55),
          rotate: degrees(-45),
          opacity: 0.35,
          maxWidth: width - x - 12,
        });
        options.onProgress(20 + Math.round(((index + 1) / pages.length) * 70));
      }
      const saved = await source.save({ useObjectStreams: true });
      let verified;
      try {
        verified = await PDFDocument.load(saved);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The watermarked PDF could not be validated: ${cause.message}`
            : "The watermarked PDF could not be validated.",
        );
      }
      if (verified.getPageCount() !== pages.length) {
        throw new Error(
          `Watermarking changed the PDF page count from ${pages.length} to ${verified.getPageCount()}.`,
        );
      }
      return {
        ...blobUrl(saved, "application/pdf", `${baseName(file.name)}-watermarked.pdf`),
        previewMessage:
          "Text watermark applied to every page at 35% opacity and a -45-degree rotation. "
          + "Original text, images, links, vectors, and page structure remain in the PDF.",
      };
    }
    case "page-numbers": {
      const source = await loadPdf(file);
      const font = await source.embedFont(StandardFonts.Helvetica);
      const pages = source.getPages();
      if (pages.length === 0) throw new Error("This PDF contains no pages.");
      const format = options.pageNumberFormat ?? "total";
      if (!["plain", "page", "total"].includes(format)) {
        throw new Error("Unsupported page-number format.");
      }
      const rawStart = options.startingPageNumber;
      const startingNumber = typeof rawStart === "number"
        ? rawStart
        : 1;
      if (!Number.isInteger(startingNumber) || startingNumber < 1 || startingNumber > 1_000_000) {
        throw new Error("Starting page number must be a whole number between 1 and 1,000,000.");
      }
      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const { width, height } = page.getSize();
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
          throw new Error(`Page ${index + 1} has invalid dimensions.`);
        }
        const numberedValue = startingNumber + index;
        const finalValue = startingNumber + pages.length - 1;
        const text = format === "plain"
          ? String(numberedValue)
          : format === "page"
            ? `Page ${numberedValue}`
            : `${numberedValue} / ${finalValue}`;
        const shortestEdge = Math.min(width, height);
        let size = Math.max(6, Math.min(12, shortestEdge * 0.015));
        let textWidth = font.widthOfTextAtSize(text, size);
        if (textWidth > width - 24) {
          size = Math.max(6, size * ((width - 24) / textWidth));
          textWidth = font.widthOfTextAtSize(text, size);
        }
        if (textWidth > width - 24) {
          throw new Error(`Page number text is too wide for page ${index + 1}.`);
        }
        const margin = Math.max(12, size * 1.5);
        const x = Math.max(12, Math.min(width - textWidth - margin, width - textWidth - 24));
        const y = Math.max(12, Math.min(height - margin, 24));
        page.drawText(text, {
          x,
          y,
          size,
          font,
          color: rgb(0.08, 0.12, 0.1),
          rotate: degrees(0),
          opacity: 1,
        });
        options.onProgress(20 + Math.round(((index + 1) / pages.length) * 70));
      }
      const saved = await source.save({ useObjectStreams: true });
      let verification;
      try {
        verification = await PDFDocument.load(saved);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The numbered PDF could not be validated: ${cause.message}`
            : "The numbered PDF could not be validated.",
        );
      }
      if (verification.getPageCount() !== pages.length) {
        throw new Error(
          `Page numbering changed the PDF page count from ${pages.length} to ${verification.getPageCount()}.`,
        );
      }
      return {
        ...blobUrl(saved, "application/pdf", `${baseName(file.name)}-page-numbers.pdf`),
        previewMessage:
          `Page numbering added to ${pages.length} page${pages.length === 1 ? "" : "s"} using ${format === "plain" ? "1, 2, 3" : format === "page" ? "Page 1" : "1 / N"} formatting. `
          + "Existing page content remains in place.",
      };
    }
    case "crop-pdf": {
      const source = await loadPdf(file);
      const pages = source.getPages();
      if (pages.length === 0) throw new Error("This PDF contains no pages.");

      const rawMargin = options.cropMargin?.trim();
      if (!rawMargin) throw new Error("Enter a crop margin in points.");
      const margin = Number(rawMargin);
      if (!/^\d+(?:\.\d+)?$/.test(rawMargin) || !Number.isFinite(margin)) {
        throw new Error("Enter a valid non-negative crop margin.");
      }
      if (margin > 300) {
        throw new Error("Enter a crop margin between 0 and 300 points.");
      }

      for (let index = 0; index < pages.length; index++) {
        const page = pages[index];
        const cropBox = page.getCropBox();
        if (
          !Number.isFinite(cropBox.x)
          || !Number.isFinite(cropBox.y)
          || !Number.isFinite(cropBox.width)
          || !Number.isFinite(cropBox.height)
          || cropBox.width <= 0
          || cropBox.height <= 0
        ) {
          throw new Error(`Page ${index + 1} has an invalid crop or media box.`);
        }
        if (margin * 2 >= cropBox.width || margin * 2 >= cropBox.height) {
          throw new Error(
            `The crop margin is too large for page ${index + 1}. The remaining crop region would have zero width or height.`,
          );
        }
        page.setCropBox(
          cropBox.x + margin,
          cropBox.y + margin,
          cropBox.width - (margin * 2),
          cropBox.height - (margin * 2),
        );
        options.onProgress(20 + Math.round(((index + 1) / pages.length) * 70));
      }

      const saved = await source.save({ useObjectStreams: true });
      let verification;
      try {
        verification = await PDFDocument.load(saved);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The cropped PDF could not be validated: ${cause.message}`
            : "The cropped PDF could not be validated.",
        );
      }
      if (verification.getPageCount() !== pages.length) {
        throw new Error(
          `Cropping changed the PDF page count from ${pages.length} to ${verification.getPageCount()}.`,
        );
      }
      verification.getPages().forEach((page, index) => {
        const cropBox = page.getCropBox();
        if (
          !Number.isFinite(cropBox.width)
          || !Number.isFinite(cropBox.height)
          || cropBox.width <= 0
          || cropBox.height <= 0
        ) {
          throw new Error(`The cropped output has an invalid crop box on page ${index + 1}.`);
        }
      });
      return {
        ...blobUrl(saved, "application/pdf", `${baseName(file.name)}-cropped.pdf`),
        previewMessage:
          `Crop applied uniformly to all ${pages.length} page${pages.length === 1 ? "" : "s"} using ${margin} points per side. `
          + "Original text, images, links, vectors, and page structure remain in the PDF; independent or visual per-page cropping is not available.",
      };
    }
    case "edit-pdf": {
      const source = await loadPdf(file);
      const pages = source.getPages();
      if (pages.length === 0) throw new Error("This PDF contains no pages.");
      const text = options.text.trim();
      const overlays = options.editOverlays ?? [];
      if (!overlays.length && !text) {
        throw new Error("Enter text to add to the PDF.");
      }
      const fonts = {
        helvetica: await source.embedFont(StandardFonts.Helvetica),
        times: await source.embedFont(StandardFonts.TimesRoman),
        courier: await source.embedFont(StandardFonts.Courier),
      };
      const fallbackOverlay = overlays.length
        ? null
        : {
          id: "fallback",
          page: Number(options.editPage) || 1,
          x: Number(options.editX) || 36,
          y: Number(options.editY) || 36,
          text,
          size: Number(options.editSize) || 12,
          color: options.editColor ?? "17201C",
          font: "helvetica" as const,
          align: "left" as const,
        };
      const pendingOverlays = overlays.length ? overlays : [fallbackOverlay!];
      for (const overlay of pendingOverlays) {
        const pageIndex = Math.max(0, Math.min(pages.length - 1, overlay.page - 1));
        const targetPage = pages[pageIndex];
        if (!targetPage) throw new Error("The requested edit page could not be found.");
        const { width, height } = targetPage.getSize();
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
          throw new Error("The target PDF page has invalid dimensions.");
        }
        const fontSize = Math.max(6, Math.min(72, overlay.size || 12));
        const font = fonts[overlay.font ?? "helvetica"];
        const lines = overlay.text.replace(/\r\n?/g, "\n").split("\n");
        const lineHeight = fontSize * 1.25;
        const hex = (overlay.color ?? "17201C").replace(/^#/, "");
        const colorValue = /^[0-9a-f]{6}$/i.test(hex) ? hex : "17201C";
        const red = parseInt(colorValue.slice(0, 2), 16) / 255;
        const green = parseInt(colorValue.slice(2, 4), 16) / 255;
        const blue = parseInt(colorValue.slice(4, 6), 16) / 255;
        lines.forEach((line, lineIndex) => {
          const lineWidth = font.widthOfTextAtSize(line, fontSize);
          let x = Math.max(12, Math.min(width - 12, overlay.x));
          if (overlay.align === "center") x -= lineWidth / 2;
          if (overlay.align === "right") x -= lineWidth;
          x = Math.max(12, Math.min(width - 12, x));
          const y = Math.max(
            12,
            Math.min(
              height - 12,
              overlay.y + (lines.length - lineIndex - 1) * lineHeight,
            ),
          );
          targetPage.drawText(line, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(red, green, blue),
            maxWidth: width - x - 12,
          });
        });
      }

      const saved = await source.save({ useObjectStreams: true });
      let verification;
      try {
        verification = await PDFDocument.load(saved);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The edited PDF could not be validated: ${cause.message}`
            : "The edited PDF could not be validated.",
        );
      }
      if (verification.getPageCount() !== pages.length) {
        throw new Error(
          `Editing changed the PDF page count from ${pages.length} to ${verification.getPageCount()}.`,
        );
      }
      return {
        ...blobUrl(saved, "application/pdf", `${baseName(file.name)}-edited.pdf`),
        previewMessage:
          "This PDF contains added text overlays only. Original PDF objects remain unchanged; existing text, images, links, and vectors are not reconstructed or deleted.",
      };
    }
    case "jpg-to-pdf":
    case "scan-to-pdf": {
      const output = await PDFDocument.create();
      const pageSizes = {
        a4: [595.28, 841.89],
        letter: [612, 792],
        legal: [612, 1008],
      } as const;
      const marginPoints = {
        none: 0,
        small: 18,
        medium: 36,
        large: 72,
      };
      for (let index = 0; index < files.length; index++) {
        const bytes = await files[index].arrayBuffer();
        const image = files[index].type === "image/png"
          ? await output.embedPng(bytes)
          : await output.embedJpg(bytes);
        if (tool.slug === "scan-to-pdf") {
          const size = image.scale(0.75);
          const page = output.addPage([size.width, size.height]);
          page.drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
          options.onProgress(20 + Math.round(((index + 1) / files.length) * 70));
          continue;
        }
        const imageWidth = image.width;
        const imageHeight = image.height;
        const pageSize = options.jpgToPdfPageSize ?? "a4";
        const orientation = options.jpgToPdfOrientation ?? "portrait";
        let pageWidth: number;
        let pageHeight: number;
        if (pageSize === "fit") {
          pageWidth = imageWidth;
          pageHeight = imageHeight;
        } else {
          const base = pageSizes[pageSize];
          const useLandscape = orientation === "landscape"
            || (orientation === "auto" && imageWidth > imageHeight);
          pageWidth = useLandscape ? base[1] : base[0];
          pageHeight = useLandscape ? base[0] : base[1];
        }
        const margin = marginPoints[options.jpgToPdfMargin ?? "small"];
        const availableWidth = Math.max(1, pageWidth - margin * 2);
        const availableHeight = Math.max(1, pageHeight - margin * 2);
        const fittedScale = Math.min(
          availableWidth / imageWidth,
          availableHeight / imageHeight,
        );
        const renderedWidth = imageWidth * fittedScale;
        const renderedHeight = imageHeight * fittedScale;
        const page = output.addPage([pageWidth, pageHeight]);
        page.drawImage(image, {
          x: (pageWidth - renderedWidth) / 2,
          y: (pageHeight - renderedHeight) / 2,
          width: renderedWidth,
          height: renderedHeight,
        });
        options.onProgress(20 + Math.round(((index + 1) / files.length) * 70));
      }
      return blobUrl(await output.save(), "application/pdf", `${baseName(files[0].name)}-images.pdf`);
    }
    case "pdf-to-jpg": {
      const pdfjs = await pdfJs();
      const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
      const zip = new JSZip();
      const outputFiles: Array<Omit<DownloadableOutput, "url">> = [];
      try {
        const document = await loadingTask.promise;
        const indices = parsePdfToJpgPages(options.pdfToJpgPages ?? "", document.numPages);
        const quality = options.pdfToJpgQuality === "low"
          ? 0.6
          : options.pdfToJpgQuality === "high"
            ? 0.95
            : 0.82;
        const dpi = Number(options.pdfToJpgDpi ?? "150");
        if (![72, 150, 200, 300].includes(dpi)) {
          throw new Error("Resolution must be 72, 150, 200, or 300 DPI.");
        }
        const scale = dpi / 72;
        for (let index = 0; index < indices.length; index++) {
          const pageIndex = indices[index];
          const pageNumber = pageIndex + 1;
          const page = await document.getPage(pageNumber);
          const viewport = page.getViewport({ scale });
          const canvas = documentCreateCanvas(viewport.width, viewport.height);
          let blob: Blob;
          try {
            const context = canvas.getContext("2d");
            if (!context) throw new Error("The browser canvas is unavailable.");
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            blob = await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob(
                (value) => value ? resolve(value) : reject(new Error("Could not render the page.")),
                "image/jpeg",
                quality,
              ),
            );
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
          const outputName = `${baseName(file.name)} - page ${pageNumber}.jpg`;
          zip.file(outputName, await blob.arrayBuffer());
          outputFiles.push({
            name: outputName,
            blob,
          });
          options.onProgress(20 + Math.round(((index + 1) / indices.length) * 70));
        }
        const zipBlob = await zip.generateAsync({ type: "blob" });
        return {
          name: `${baseName(file.name)}-pages.zip`,
          url: URL.createObjectURL(zipBlob),
          outputs: outputFiles.map((output) => ({
            ...output,
            url: URL.createObjectURL(output.blob),
          })),
        };
      } finally {
        await loadingTask.destroy();
      }
    }
    case "compress-pdf": {
      const level = options.compressionLevel ?? "balanced";
      return compressPdf(file, level, options.onProgress, options.onStatus);
    }
    case "repair-pdf": {
      return repairPdf(file, options.onProgress, options.onStatus);
    }
    case "pdf-to-powerpoint": {
      const structuredPages = await extractPdfStructuredPages(file, options.onProgress, options.onStatus);
      let pageTexts = structuredPages.map((page) => page.text);
      if (structuredPages.some((page) => page.confidence < 100)) {
        const hybrid = await extractHybridPages(file, "eng+ben", (page, total, percent) => {
          options.onStatus?.(`OCR page ${page} of ${total}...`);
          options.onProgress(20 + Math.round(percent * 0.6));
        });
        pageTexts = structuredPages.map((page, index) =>
          page.text.trim()
            ? page.text
            : hybrid[index]?.text ?? page.text,
        );
      }
      if (!pageTexts.some((text) => text.trim())) {
        pageTexts = structuredPages.map((_, index) => `Page ${index + 1}`);
      }
      const pdfjs = await pdfJs();
      const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
      let pdfDocument: PDFDocumentProxy;
      try {
        pdfDocument = await loadingTask.promise;
      } catch (cause) {
        await loadingTask.destroy();
        throw new Error(
          cause instanceof Error
            ? `This PDF could not be opened for PowerPoint conversion: ${cause.message}`
            : "This PDF could not be opened for PowerPoint conversion.",
        );
      }
      if (pdfDocument.numPages > 200) {
        await loadingTask.destroy();
        throw new Error(
          `This PDF has ${pdfDocument.numPages} pages, exceeding the 200-slide browser PowerPoint conversion limit.`,
        );
      }

      const slides: Array<{
        text: string;
        isCode: boolean;
        imageBytes?: Uint8Array;
        slideWidth: number;
        slideHeight: number;
      }> = [];
      try {
        for (let index = 0; index < pdfDocument.numPages; index++) {
          const pageNumber = index + 1;
          options.onStatus?.(`Rendering PDF page ${pageNumber} of ${pdfDocument.numPages} for PowerPoint...`);
          let page: PDFPageProxy;
          let baseViewport;
          try {
            page = await pdfDocument.getPage(pageNumber);
            baseViewport = page.getViewport({ scale: 1 });
          } catch (cause) {
            throw new Error(
              `PDF page ${pageNumber} could not be rendered: ${cause instanceof Error ? cause.message : "The page could not be opened."}`,
            );
          }

          const baseWidth = Math.max(1, baseViewport.width);
          const baseHeight = Math.max(1, baseViewport.height);
          const fittedScale = Math.min(3, Math.sqrt(16_000_000 / (baseWidth * baseHeight)));
          const scale = Math.max(1, Math.min(3, fittedScale));
          const viewport = page.getViewport({ scale });
          const slideWidth = Math.max(1, Math.round(baseWidth * 12700));
          const slideHeight = Math.max(1, Math.round(baseHeight * 12700));
          const canvas = documentCreateCanvas(viewport.width, viewport.height);
          try {
            const context = canvas.getContext("2d");
            if (!context) throw new Error("Canvas rendering is unavailable.");
            await page.render({ canvas, canvasContext: context, viewport }).promise;
            const imageBlob = await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob(
                (blob) => blob
                  ? resolve(blob)
                  : reject(new Error("The rendered PDF page could not be encoded.")),
                "image/png",
              ),
            );
            const imageBytes = new Uint8Array(await imageBlob.arrayBuffer());
            slides.push({
              text: pageTexts[index] ?? "",
              isCode: isPowerPointCode(pageTexts[index] ?? ""),
              imageBytes,
              slideWidth,
              slideHeight,
            });
          } catch (cause) {
            throw new Error(
              `PDF page ${pageNumber} could not be rendered: ${cause instanceof Error ? cause.message : "The page image could not be created."}`,
            );
          } finally {
            canvas.width = 0;
            canvas.height = 0;
          }
          options.onProgress(45 + Math.round(((index + 1) / pdfDocument.numPages) * 35));
        }
      } finally {
        await loadingTask.destroy();
      }

      if (slides.length !== pdfDocument.numPages) {
        throw new Error(
          `PowerPoint validation failed: expected ${pdfDocument.numPages} slide${pdfDocument.numPages === 1 ? "" : "s"}, but only ${slides.length} page${slides.length === 1 ? " was" : "s were"} rendered.`,
        );
      }
      return createPowerPoint(
        slides,
        `${baseName(file.name)}-slides.pptx`,
        slides[0]?.slideWidth ?? powerPointSlideWidth,
        slides[0]?.slideHeight ?? powerPointSlideHeight,
      );
    }
    case "powerpoint-to-pdf": {
      const bytes = await renderPowerPointPdf(file, options.onProgress, options.onStatus);
      try {
        const verified = await PDFDocument.load(bytes);
        if (verified.getPageCount() === 0) throw new Error("No slide pages were generated.");
        options.onStatus?.(`Verified ${verified.getPageCount()} generated PDF page${verified.getPageCount() === 1 ? "" : "s"}.`);
      } catch (cause) {
        throw new Error(cause instanceof Error ? `The generated PowerPoint PDF could not be verified: ${cause.message}` : "The generated PowerPoint PDF could not be verified.");
      }
      return blobUrl(bytes, "application/pdf", `${baseName(file.name)}.pdf`);
    }
    case "pdf-to-excel": {
      const { sheets, report } = await extractPdfContent(file, options.onProgress, options.onStatus);
      options.onStatus?.("Creating the Excel workbook on your device...");
      options.onProgress(90);
      return createExcelWorkbook(sheets, report, `${baseName(file.name)}-extracted.xlsx`);
    }
    case "pdf-to-word": {
      const hybrid = await extractPdfWordPages(file, options.onProgress, options.onStatus);
      const text = hybrid.map((item) => `PAGE ${item.page}\n${item.text}`).join("\n\n");
      const characterCount = hybrid.reduce((sum, page) => sum + page.text.length, 0);
      if (characterCount > 500_000) {
        throw new Error(
          `This PDF contains ${characterCount.toLocaleString()} extracted characters, exceeding the 500,000-character browser DOCX conversion limit.`,
        );
      }
      if (!text.trim()) {
        throw new Error("No readable text was found. This PDF may be scanned or image-only and OCR could not recognize it.");
      }
      return createTextDocx(text, `${baseName(file.name)}-extracted.docx`, hybrid, file);
    }
    case "ai-summarizer": {
      const structured = await extractPdfStructuredPages(file, options.onProgress, options.onStatus);
      if (structured.length > 200) {
        throw new Error(
          `This PDF has ${structured.length} pages, exceeding the 200-page browser summarization limit.`,
        );
      }
      let hybrid = structured.map((page) => ({
        page: page.page,
        text: page.text,
        confidence: page.confidence,
      }));
      if (structured.some((page) => page.confidence < 100)) {
        const ocr = await extractHybridPages(file, "eng+ben", (page, total, percent) => {
          options.onStatus?.(`OCR or reading page ${page} of ${total}...`);
          options.onProgress(20 + Math.round(percent * 0.6));
        });
        hybrid = structured.map((page, index) => ({
          page: page.page,
          text: page.text.trim() ? page.text : ocr[index]?.text ?? page.text,
          confidence: page.text.trim() ? page.confidence : ocr[index]?.confidence ?? 0,
        }));
      }
      const text = hybrid.map((item) => `PAGE ${item.page}\n${item.text}`).join("\n\n");
      if (!text.trim()) throw new Error("No selectable text was found in this PDF.");
      const characterCount = hybrid.reduce((sum, page) => sum + page.text.length, 0);
      if (characterCount > 500_000) {
        throw new Error(
          `This PDF contains ${characterCount.toLocaleString()} characters, exceeding the 500,000-character browser summarization limit. Summarization was stopped rather than silently truncating the document.`,
        );
      }
      if (options.text.trim() === "smart") {
        const smart = createSmartSummary(hybrid);
        if (!smart) {
          throw new Error("The document did not contain enough meaningful text to create a Smart Summary.");
        }
        return textBlob(
          smart,
          `${baseName(file.name)}-smart-summary.txt`,
        );
      }
      const rawCount = options.text.trim();
      const count = Number(rawCount);
      if (
        !/^\d+$/.test(rawCount)
        || !Number.isInteger(count)
        || count < 1
        || count > 20
      ) {
        throw new Error("Enter a whole summary sentence count from 1 to 20.");
      }
      const ranked = extractSummary(hybrid, count, false, true);
      if (ranked.length === 0) {
        throw new Error("The document contained readable text, but no reliable summary sentences could be extracted.");
      }
      const summary = [
        "DOCUMENT-GROUNDED EXTRACTIVE SUMMARY",
        `Processed ${hybrid.length} pages and ${characterCount.toLocaleString()} extracted characters.`,
        `OCR-assisted pages: ${hybrid.filter((page) => page.confidence < 100).map((page) => page.page).join(", ") || "none"}.`,
        "",
        ...ranked.map((item) => `• ${item.sentence} [Page ${item.page}]`),
        "",
        "LIMITATION",
        "This summary is extracted from the uploaded document locally. It does not use generative AI or external services.",
      ].join("\n");
      return textBlob(summary, `${baseName(file.name)}-summary.txt`);
    }
    case "excel-to-pdf": {
      const extension = file.name.match(/\.(csv|xls|xlsx)$/i)?.[1]?.toLowerCase();
      const isCsv = extension === "csv" || (!extension && file.type === "text/csv");
      if (isCsv) {
        const rows = parseCsvRows(await file.text());
        const sheets: WorkbookSheetData[] = [
          { name: "Data", headers: rows[0] ?? [], rows: rows.slice(1) },
        ];
        return createSpreadsheetPdf(sheets, file.name);
      }
      if (extension !== "xls" && extension !== "xlsx") {
        throw new Error("Choose a CSV, XLS, or XLSX file.");
      }
      options.onProgress(15);
      const sheets: ExcelPdfSheet[] = await parseExcelWorkbook(file, options.onStatus);
      options.onStatus?.("Creating a paginated PDF on your device...");
      options.onProgress(55);
      return createSpreadsheetPdf(sheets, file.name, {
        preserveLongText: true,
        approximateLayout: true,
        maximumPages: 200,
        maximumOutputBytes: 20 * 1024 * 1024,
        maximumRenderTimeMs: 15000,
      });
    }
    case "html-to-pdf": {
      const output = await renderHtmlToPdf(file, options.onProgress, options.onStatus);
      return blobUrl(output, "application/pdf", `${baseName(file.name)}.pdf`);
    }
    case "word-to-pdf": {
      if (
        /\.docx$/i.test(file.name)
        || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      ) {
        return convertDocxToPdf(file);
      }
      const content = await file.text();
      const plain = content;
      const doc = new jsPDF();
      const lines = doc.splitTextToSize(plain, 180);
      const pageHeight = doc.internal.pageSize.getHeight();
      let y = 20;
      for (const line of lines) {
        if (y > pageHeight - 18) {
          doc.addPage();
          y = 20;
        }
        doc.text(line, 15, y);
        y += 6;
      }
      return blobUrl(new Uint8Array(doc.output("arraybuffer") as ArrayBuffer), "application/pdf", `${baseName(file.name)}.pdf`);
    }
    case "translate-pdf": {
      return translatePdfToPdf(
        file,
        options.sourceLanguage ?? "en",
        options.targetLanguage ?? "bn",
        options.onProgress,
        options.onStatus,
      );
    }
    case "protect-pdf": {
      const password = options.password ?? "";
      if (password.length < 8) {
        throw new Error("Use a password with at least 8 characters.");
      }
      if (password !== options.confirmPassword) {
        throw new Error("The password and confirmation do not match.");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        const source = await PDFDocument.load(bytes);
        if (source.getPageCount() === 0) throw new Error("This PDF contains no pages.");
      } catch {
        throw new Error("This PDF could not be opened. It may already be password-protected or damaged; unlock it first if you know its password.");
      }
      const { encryptPDF } = await import("@pdfsmaller/pdf-encrypt");
      try {
        const encrypted = await encryptPDF(bytes, password);
        return {
          ...blobUrl(encrypted, "application/pdf", `${baseName(file.name)}-protected.pdf`),
          previewable: false,
          previewMessage: "This PDF is password-protected and cannot be previewed here. Download it and open it with the password you set.",
        };
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "";
        if (message.includes("already password-protected")) {
          throw new Error("This PDF is already password-protected. Unlock it first before changing its password.");
        }
        throw new Error("The PDF could not be encrypted in this browser. Check the file and try again in a secure browser context.");
      }
    }
    case "unlock-pdf": {
      const password = (options.password ?? "").trim();
      if (!password) throw new Error("Enter the authorized PDF password. Empty passwords are not supported by this unlock workflow.");
      if (/[\u0000-\u001F]/u.test(password)) {
        throw new Error("The PDF password contains unsupported control characters.");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { decryptPDF, isEncrypted } = await import("@pdfsmaller/pdf-decrypt");
      let encrypted: Awaited<ReturnType<typeof isEncrypted>>;
      try {
        encrypted = await isEncrypted(bytes);
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "The PDF parser could not read the file.";
        if (/Unsupported encryption/i.test(detail)) {
          throw new Error("This PDF uses an encryption format unsupported by the local decryption library.");
        }
        throw new Error(`This PDF could not be inspected safely: ${detail}`);
      }
      if (!encrypted.encrypted) throw new Error("This PDF is not password-protected.");
      if (encrypted.algorithm !== "AES-256" && encrypted.algorithm !== "RC4") {
        throw new Error(
          `This PDF uses an unsupported encryption format${encrypted.algorithm ? ` (${encrypted.algorithm})` : ""}. Only AES-256 and RC4 are supported by the existing local library.`,
        );
      }

      let encryptedPageCount: number;
      try {
        const encryptedStructure = await PDFDocument.load(bytes, { ignoreEncryption: true });
        encryptedPageCount = encryptedStructure.getPageCount();
        if (encryptedPageCount === 0) throw new Error("This encrypted PDF contains no pages.");
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The encrypted PDF structure could not be inspected: ${cause.message}`
            : "The encrypted PDF structure could not be inspected.",
        );
      }

      let decrypted: Uint8Array;
      try {
        options.onStatus?.(
          `Validating the password and decrypting this ${encrypted.algorithm}${encrypted.keyLength ? ` ${encrypted.keyLength}-bit` : ""} PDF locally...`,
        );
        decrypted = await decryptPDF(bytes, password);
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "";
        if (/Incorrect password|does not match/i.test(message)) {
          throw new Error("The PDF password is incorrect. Check the authorized user or owner password and try again.");
        }
        if (message.includes("Unsupported encryption")) {
          throw new Error("This PDF uses an encryption format that is not supported by the existing local decryption library.");
        }
        if (/not encrypted|No \/Encrypt/i.test(message)) {
          throw new Error("The PDF is not encrypted or its encryption dictionary is missing.");
        }
        if (/corrupt|damaged|Failed to decrypt PDF|invalid/i.test(message)) {
          throw new Error(`The PDF could not be decrypted safely. It may be corrupted or use unsupported encryption: ${message}`);
        }
        throw new Error("The PDF could not be unlocked. Verify the password and try again.");
      }
      let pageCount: number;
      try {
        const verified = await PDFDocument.load(decrypted, { ignoreEncryption: false });
        pageCount = verified.getPageCount();
        if (pageCount === 0) throw new Error("The decrypted PDF contains no pages.");
        const remainingEncryption = await isEncrypted(decrypted);
        if (remainingEncryption.encrypted) throw new Error("Password protection could not be removed.");
        if (pageCount !== encryptedPageCount) {
          throw new Error(
            `Decryption changed the PDF page count from ${encryptedPageCount} to ${pageCount}.`,
          );
        }
      } catch {
        throw new Error("The decrypted output could not be verified as a usable PDF.");
      }
      return {
        ...blobUrl(decrypted, "application/pdf", `${baseName(file.name)}-unlocked.pdf`),
        previewMessage:
          `Password protection removed locally. ${pageCount} page${pageCount === 1 ? "" : "s"} preserved; encryption entry is no longer present. `
          + "Text, images, links, vectors, and page structure were retained structurally.",
      };
    }
    case "pdf-forms": {
      const source = await loadPdf(file);
      if (tool.slug === "pdf-forms") {
        let values: Record<string, unknown> = {};
        if (options.text.trim()) {
          try {
            values = JSON.parse(options.text) as Record<string, unknown>;
            if (!values || Array.isArray(values) || typeof values !== "object") throw new Error();
          } catch {
            throw new Error('Enter field values as JSON, for example {"Name":"Afsana","Email":"..."}.');
          }
        }
        const fields = source.getForm().getFields();
        if (fields.length === 0) throw new Error("This PDF contains no fillable form fields.");
        const unsupportedFields = fields.filter((field) =>
          field instanceof PDFButton
          || field instanceof PDFSignature
          || (!(
            field instanceof PDFTextField
            || field instanceof PDFCheckBox
            || field instanceof PDFDropdown
            || field instanceof PDFOptionList
            || field instanceof PDFRadioGroup
          )),
        );
        const textFields = fields.filter(
          (field): field is PDFTextField => field instanceof PDFTextField,
        );
        let filled = 0;
        const invalidValueMessages: string[] = [];
        const suppliedNames = new Set(Object.keys(values));
        const fieldNames = new Set(fields.map((field) => field.getName()));
        const unknownNames = Array.from(suppliedNames).filter((name) => !fieldNames.has(name));
        if (unknownNames.length) {
          throw new Error(
            `Unknown PDF form field name${unknownNames.length === 1 ? "" : "s"}: ${unknownNames.join(", ")}.`,
          );
        }
        textFields.forEach((field) => {
          const value = values[field.getName()];
          if (typeof value === "string") {
            if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(value)) {
              invalidValueMessages.push(`"${field.getName()}": text contains unsupported control characters.`);
            } else {
              const maxLength = field.getMaxLength();
              if (typeof maxLength === "number" && [...value].length > maxLength) {
                invalidValueMessages.push(
                  `"${field.getName()}": text exceeds the field limit of ${maxLength} characters.`,
                );
              } else {
                try {
                  field.setText(value);
                  filled++;
                } catch (cause) {
                  invalidValueMessages.push(
                    `"${field.getName()}": text could not be encoded (${cause instanceof Error ? cause.message : "unsupported text"}).`,
                  );
                }
              }
            }
          } else if (typeof value !== "undefined") {
            invalidValueMessages.push(`"${field.getName()}": expected a text string.`);
          }
        });
        fields.forEach((field) => {
          const raw = values[field.getName()];
          if (typeof raw === "undefined") return;
          if (field instanceof PDFCheckBox) {
            if (typeof raw !== "boolean" && !["true", "false", "yes", "no", "on", "off", "1", "0", "checked", "unchecked"].includes(
              String(raw).toLowerCase(),
            )) {
              invalidValueMessages.push(`"${field.getName()}": checkbox value must be boolean or a supported on/off label.`);
            } else {
              const shouldCheck = typeof raw === "boolean"
                ? raw
                : /^(true|yes|on|1|checked)$/i.test(String(raw));
              if (shouldCheck) field.check();
              else field.uncheck();
              filled++;
            }
          } else if (field instanceof PDFDropdown) {
            const options = field.getOptions();
            if (typeof raw !== "string") {
              invalidValueMessages.push(`"${field.getName()}": dropdown value must be a string.`);
            } else if (options.includes(raw)) {
              field.select(raw);
              filled++;
            } else {
              invalidValueMessages.push(
                `"${field.getName()}": "${raw}" is not one of the available dropdown options: ${options.join(", ") || "none"}.`,
              );
            }
          } else if (field instanceof PDFOptionList) {
            const options = field.getOptions();
            const selected = Array.isArray(raw)
              ? raw.filter((value): value is string => typeof value === "string")
              : typeof raw === "string" && options.includes(raw)
                ? [raw]
                : [];
            const invalidSelections = Array.isArray(raw)
              ? raw.filter((value) => typeof value !== "string" || !options.includes(value))
              : typeof raw !== "string"
                ? [raw]
                : !options.includes(raw)
                  ? [raw]
                  : [];
            if (invalidSelections.length) {
              invalidValueMessages.push(
                `"${field.getName()}": unsupported option selection(s): ${invalidSelections.map(String).join(", ")}.`,
              );
            } else if (selected.length) {
              field.select(selected);
              filled++;
            }
          } else if (field instanceof PDFRadioGroup) {
            const options = field.getOptions();
            if (typeof raw !== "string") {
              invalidValueMessages.push(`"${field.getName()}": radio value must be a string.`);
            } else if (options.includes(raw)) {
              field.select(raw);
              filled++;
            } else {
              invalidValueMessages.push(
                `"${field.getName()}": "${raw}" is not one of the available radio options: ${options.join(", ") || "none"}.`,
              );
            }
          }
        });
        if (invalidValueMessages.length) {
          throw new Error(`Invalid PDF form values:\n${invalidValueMessages.join("\n")}`);
        }
        if (Object.keys(values).length > 0 && filled === 0) {
          throw new Error("No JSON field names matched the PDF's fillable fields.");
        }
        const names = fields.map((field) => {
          const type = field instanceof PDFTextField ? "Text field"
            : field instanceof PDFCheckBox ? "Checkbox"
              : field instanceof PDFDropdown ? "Dropdown"
                : field instanceof PDFOptionList ? "Option list"
                  : field instanceof PDFRadioGroup ? "Radio group"
                    : field instanceof PDFButton ? "Button"
                      : field instanceof PDFSignature ? "Signature"
                        : "Unknown field type";
          let currentValue = "";
          if (field instanceof PDFTextField) currentValue = field.getText() ?? "";
          else if (field instanceof PDFCheckBox) currentValue = field.isChecked() ? "checked" : "unchecked";
          else if (field instanceof PDFDropdown) currentValue = field.getSelected()[0] ?? "";
          else if (field instanceof PDFOptionList) currentValue = field.getSelected().join(", ");
          else if (field instanceof PDFRadioGroup) currentValue = field.getSelected() ?? "";
          return `${field.getName()}: ${type}${currentValue ? ` (current: ${currentValue})` : ""}`;
        }).join("\n");
        if (Object.keys(values).length === 0) {
          const unsupportedNotice = unsupportedFields.length
            ? `\nUnsupported or advanced field types: ${unsupportedFields.map((field) =>
              field.getName() || "Unnamed field",
            ).join(", ")}. XFA and unsupported signature/button fields are not filled.`
            : "";
          return textBlob(
            `${names}${unsupportedNotice}`,
            `${baseName(file.name)}-form-fields.txt`,
          );
        }
        let saved: Uint8Array;
        try {
          saved = await source.save({
            useObjectStreams: true,
            updateFieldAppearances: true,
          });
        } catch (cause) {
          throw new Error(
            cause instanceof Error
              ? `The updated PDF form could not be saved: ${cause.message}`
              : "The updated PDF form could not be saved.",
          );
        }
        try {
          const verified = await PDFDocument.load(saved);
          const verifiedFields = verified.getForm().getFields();
          if (verifiedFields.length === 0) {
            throw new Error("No fields remained after saving.");
          }
          for (const fieldName of suppliedNames) {
            const verifiedField = verifiedFields.find((field) => field.getName() === fieldName);
            if (!verifiedField) {
              throw new Error(`Field "${fieldName}" disappeared after saving.`);
            }
            const suppliedValue = values[fieldName];
            if (verifiedField instanceof PDFTextField) {
              if (typeof suppliedValue === "string" && verifiedField.getText() !== suppliedValue) {
                throw new Error(`Text field "${fieldName}" did not retain the supplied value.`);
              }
            } else if (verifiedField instanceof PDFCheckBox) {
              const expected = typeof suppliedValue === "boolean"
                ? suppliedValue
                : /^(true|yes|on|1|checked)$/i.test(String(suppliedValue));
              if (verifiedField.isChecked() !== expected) {
                throw new Error(`Checkbox "${fieldName}" did not retain the supplied state.`);
              }
            } else if (verifiedField instanceof PDFDropdown) {
              if (typeof suppliedValue === "string"
                && verifiedField.getSelected()[0] !== suppliedValue) {
                throw new Error(`Dropdown "${fieldName}" did not retain the supplied option.`);
              }
            } else if (verifiedField instanceof PDFOptionList) {
              if (Array.isArray(suppliedValue)) {
                const expected = suppliedValue.filter((value): value is string => typeof value === "string");
                if (verifiedField.getSelected().join("\u001F") !== expected.join("\u001F")) {
                  throw new Error(`Option list "${fieldName}" did not retain the supplied selections.`);
                }
              } else if (typeof suppliedValue === "string"
                && verifiedField.getSelected().join("\u001F") !== suppliedValue) {
                throw new Error(`Option list "${fieldName}" did not retain the supplied selection.`);
              }
            } else if (verifiedField instanceof PDFRadioGroup) {
              if (typeof suppliedValue === "string"
                && verifiedField.getSelected() !== suppliedValue) {
                throw new Error(`Radio field "${fieldName}" did not retain the supplied option.`);
              }
            }
          }
        } catch (cause) {
          throw new Error(cause instanceof Error ? `The completed form could not be verified: ${cause.message}` : "The completed form could not be verified.");
        }
        return blobUrl(saved, "application/pdf", `${baseName(file.name)}-filled.pdf`);
      }
    }
    case "sign-pdf": {
      const source = await loadPdf(file);
      const pages = source.getPages();
      if (pages.length === 0) throw new Error("This PDF contains no pages.");

      const requestedPage = Number(options.signPage);
      if (options.signPage?.trim() && (
        !Number.isInteger(requestedPage)
        || requestedPage < 1
        || requestedPage > pages.length
      )) {
        throw new Error(`Enter a target page between 1 and ${pages.length}.`);
      }
      const pageIndex = Number.isInteger(requestedPage) && requestedPage >= 1
        ? requestedPage - 1
        : pages.length - 1;
      const targetPage = pages[pageIndex];
      if (!targetPage) throw new Error("The requested signature page could not be found.");

      const { width, height } = targetPage.getSize();
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        throw new Error("The target PDF page has invalid dimensions.");
      }

      const rawScale = Number(options.signScale);
      if (!Number.isFinite(rawScale) || rawScale < 10 || rawScale > 100) {
        throw new Error("Signature scale must be between 10 and 100 percent.");
      }
      const scale = rawScale / 100;
      const rawX = Number(options.signX);
      const rawY = Number(options.signY);
      if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
        throw new Error("Signature horizontal and vertical positions must be valid numbers.");
      }
      if (rawX < 0 || rawY < 0) {
        throw new Error("Signature positions cannot be negative.");
      }
      const colorHex = (options.signColor ?? "#000000").replace("#", "");
      if (!/^[0-9a-f]{6}$/i.test(colorHex)) {
        throw new Error("Signature color must be a valid six-digit hex color.");
      }
      const signatureColor = rgb(
        parseInt(colorHex.slice(0, 2), 16) / 255,
        parseInt(colorHex.slice(2, 4), 16) / 255,
        parseInt(colorHex.slice(4, 6), 16) / 255,
      );

      if (options.text.startsWith("data:image/png;base64,")) {
        const base64 = options.text.slice("data:image/png;base64,".length);
        if (!base64 || base64.length > 8_000_000) {
          throw new Error("The PNG signature data is missing or too large.");
        }
        let bytes: Uint8Array;
        try {
          const binary = atob(base64);
          bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        } catch {
          throw new Error("The PNG signature data is invalid.");
        }
        if (bytes.length < 8
          || bytes[0] !== 137
          || bytes[1] !== 80
          || bytes[2] !== 78
          || bytes[3] !== 71) {
          throw new Error("Only valid PNG signature images are supported.");
        }

        let image;
        try {
          image = await source.embedPng(bytes);
        } catch (cause) {
          throw new Error(
            cause instanceof Error
              ? `The PNG signature could not be embedded: ${cause.message}`
              : "The PNG signature could not be embedded.",
          );
        }
        const dimensions = image.scale(scale);
        const fittedScale = Math.min(
          1,
          width / Math.max(1, dimensions.width),
          height / Math.max(1, dimensions.height),
        );
        const renderedWidth = dimensions.width * fittedScale;
        const renderedHeight = dimensions.height * fittedScale;
        const x = Math.max(0, Math.min(width - renderedWidth, rawX));
        const y = Math.max(0, Math.min(height - renderedHeight, rawY));
        targetPage.drawImage(image, {
          x,
          y,
          width: renderedWidth,
          height: renderedHeight,
        });
      } else {
        const signature = options.text.trim();
        if (!signature) throw new Error("Enter typed signature text or draw a PNG signature.");
        const font = await source.embedFont(StandardFonts.HelveticaOblique);
        const fontSize = Math.max(8, Math.min(72, 20 * scale * 2.5));
        const signatureWidth = font.widthOfTextAtSize(signature, fontSize);
        if (signatureWidth > width) {
          throw new Error("The typed signature is too wide for the selected page.");
        }
        const x = Math.max(0, Math.min(width - signatureWidth, rawX));
        const y = Math.max(0, Math.min(height - fontSize, rawY));
        targetPage.drawText(signature, {
          x,
          y,
          size: fontSize,
          font,
          color: signatureColor,
          maxWidth: width - x - 12,
        });
      }

      const signed = await source.save({ useObjectStreams: true });
      let verified;
      try {
        verified = await PDFDocument.load(signed);
      } catch (cause) {
        throw new Error(
          cause instanceof Error
            ? `The signed PDF could not be validated: ${cause.message}`
            : "The signed PDF could not be validated.",
        );
      }
      if (verified.getPageCount() !== pages.length) {
        throw new Error(
          `Signing changed the PDF page count from ${pages.length} to ${verified.getPageCount()}.`,
        );
      }
      return {
        ...blobUrl(signed, "application/pdf", `${baseName(file.name)}-signed.pdf`),
        previewMessage:
          "Visible signature overlay added to the selected page. This is not a certified or cryptographically signed digital signature.",
      };
    }
    default:
      throw new Error("This tool is not implemented.");
  }
}

function documentCreateCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  return canvas;
}
