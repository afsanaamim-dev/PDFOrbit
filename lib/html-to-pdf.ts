import { jsPDF } from "jspdf";

export const MAX_HTML_FILE_SIZE = 1024 * 1024;

const WORKER_TIMEOUT_MS = 5000;
const RENDER_TIMEOUT_MS = 8000;
const MAX_PAGES = 50;
const MAX_PDF_SIZE = 20 * 1024 * 1024;
const ALLOWED_BLOCK_KINDS = new Set([
  "blockquote", "caption", "dd", "dl", "dt", "h1", "h2", "h3", "h4", "h5", "h6",
  "hr", "li", "p", "pre", "table",
]);

type HtmlRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  fontSize: number;
  color: string;
};

type HtmlBlock = {
  kind: string;
  align: "left" | "center" | "right";
  runs: HtmlRun[];
};

function isHtmlBlocks(value: unknown): value is HtmlBlock[] {
  if (!Array.isArray(value) || value.length > 2000) return false;
  let totalText = 0;
  for (const block of value) {
    if (
      typeof block !== "object"
      || block === null
      || typeof block.kind !== "string"
      || !ALLOWED_BLOCK_KINDS.has(block.kind)
      || !["left", "center", "right"].includes(block.align)
      || !Array.isArray(block.runs)
    ) return false;
    for (const run of block.runs) {
      if (
        typeof run !== "object"
        || run === null
        || typeof run.text !== "string"
        || run.text.length > 4096
        || typeof run.bold !== "boolean"
        || typeof run.italic !== "boolean"
        || typeof run.fontSize !== "number"
        || run.fontSize < 7
        || run.fontSize > 30
        || typeof run.color !== "string"
        || !/^#[0-9a-f]{6}$/i.test(run.color)
      ) return false;
      totalText += run.text.length;
      if (totalText > 100000) return false;
    }
  }
  return true;
}

async function parseHtml(file: File, onStatus?: (status: string) => void): Promise<HtmlBlock[]> {
  if (file.size > MAX_HTML_FILE_SIZE) {
    throw new Error("This HTML file is too large to process. Choose a smaller file and try again.");
  }
  const source = await file.arrayBuffer();
  if (source.byteLength > MAX_HTML_FILE_SIZE) {
    throw new Error("This HTML file is too large to process. Choose a smaller file and try again.");
  }

  onStatus?.("Checking supported HTML locally...");
  return new Promise<HtmlBlock[]>((resolve, reject) => {
    const worker = new Worker("/html-to-pdf.worker.js");
    const id = crypto.randomUUID();
    const timeout = window.setTimeout(() => {
      worker.terminate();
      reject(new Error("HTML processing took too long. Simplify the document and try again."));
    }, WORKER_TIMEOUT_MS);
    const finish = (callback: () => void) => {
      window.clearTimeout(timeout);
      worker.terminate();
      callback();
    };

    worker.onmessage = (event: MessageEvent<unknown>) => {
      const response = event.data as {
        id?: unknown;
        ok?: unknown;
        error?: unknown;
        blocks?: unknown;
      } | null;
      if (!response || response.id !== id || typeof response.ok !== "boolean") {
        finish(() => reject(new Error("The HTML renderer returned an invalid response.")));
        return;
      }
      if (!response.ok) {
        const message = typeof response.error === "string"
          ? response.error
          : "This HTML file could not be rendered safely.";
        finish(() => reject(new Error(message)));
        return;
      }
      if (!isHtmlBlocks(response.blocks)) {
        finish(() => reject(new Error("The HTML renderer returned invalid document data.")));
        return;
      }
      const blocks = response.blocks;
      finish(() => resolve(blocks));
    };
    worker.onerror = () => {
      finish(() => reject(new Error("The isolated HTML renderer could not be started.")));
    };
    worker.postMessage({ id, source }, [source]);
  });
}

function fontStyle(run: HtmlRun) {
  if (run.bold && run.italic) return "bolditalic";
  if (run.bold) return "bold";
  if (run.italic) return "italic";
  return "normal";
}

function setRunStyle(pdf: jsPDF, run: HtmlRun, hasBanglaFont: boolean) {
  const containsBangla = /[\u0980-\u09ff]/.test(run.text);
  pdf.setFont(containsBangla && hasBanglaFont ? "NotoSansBengali" : "helvetica",
    containsBangla && hasBanglaFont ? "normal" : fontStyle(run));
  pdf.setFontSize(run.fontSize);
  const color = run.color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (color) {
    pdf.setTextColor(
      Number.parseInt(color[1], 16),
      Number.parseInt(color[2], 16),
      Number.parseInt(color[3], 16),
    );
  }
}

type LinePart = { text: string; run: HtmlRun; width: number };
type TextLine = { parts: LinePart[]; width: number; height: number };

function wrapBlock(
  pdf: jsPDF,
  block: HtmlBlock,
  maxWidth: number,
  hasBanglaFont: boolean,
  deadline: number,
) {
  const lines: TextLine[] = [];
  let line: TextLine = { parts: [], width: 0, height: 12 };
  let operations = 0;
  const checkDeadline = () => {
    operations++;
    if (operations % 128 === 0 && performance.now() > deadline) {
      throw new Error("HTML rendering took too long. Simplify the document and try again.");
    }
  };
  const finishLine = () => {
    lines.push(line);
    line = { parts: [], width: 0, height: 12 };
  };
  const addPart = (text: string, run: HtmlRun) => {
    if (!text) return;
    checkDeadline();
    setRunStyle(pdf, run, hasBanglaFont);
    const width = pdf.getTextWidth(text);
    if (line.parts.length > 0 && line.width + width > maxWidth) finishLine();
    if (width <= maxWidth) {
      line.parts.push({ text, run, width });
      line.width += width;
      line.height = Math.max(line.height, run.fontSize * 1.35);
      return;
    }
    const fragments = pdf.splitTextToSize(text, maxWidth) as string[];
    fragments.forEach((fragment, index) => {
      if (index > 0) finishLine();
      setRunStyle(pdf, run, hasBanglaFont);
      const fragmentWidth = pdf.getTextWidth(fragment);
      line.parts.push({ text: fragment, run, width: fragmentWidth });
      line.width += fragmentWidth;
      line.height = Math.max(line.height, run.fontSize * 1.35);
      if (index < fragments.length - 1) finishLine();
    });
  };

  for (const run of block.runs) {
    const pieces = run.text.match(/\n|[^\S\n]+|[^\s]+/g) ?? [];
    for (const piece of pieces) {
      if (piece.includes("\n")) {
        const segments = piece.split("\n");
        segments.forEach((segment, index) => {
          if (segment) addPart(segment, run);
          if (index < segments.length - 1) finishLine();
        });
      } else if (/^\s+$/.test(piece)) {
        if (line.parts.length > 0) addPart(" ", run);
      } else {
        addPart(piece, run);
      }
    }
  }
  if (line.parts.length > 0 || lines.length === 0) finishLine();
  return lines;
}

async function loadBanglaFont(pdf: jsPDF, blocks: HtmlBlock[]) {
  if (!blocks.some((block) => block.runs.some((run) => /[\u0980-\u09ff]/.test(run.text)))) {
    return false;
  }
  const response = await fetch("/fonts/NotoSansBengali-Regular.ttf", { credentials: "same-origin" });
  if (!response.ok) throw new Error("The local Bangla font could not be loaded.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("The local font file is unexpectedly large.");
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  pdf.addFileToVFS("NotoSansBengali-Regular.ttf", btoa(binary));
  pdf.addFont("NotoSansBengali-Regular.ttf", "NotoSansBengali", "normal");
  return true;
}

export async function renderHtmlToPdf(
  file: File,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  const startedAt = performance.now();
  const blocks = await parseHtml(file, onStatus);
  if (blocks.length === 0) throw new Error("No supported text content was found in this HTML file.");

  onStatus?.("Creating the PDF locally...");
  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter", compress: true });
  const hasBanglaFont = await loadBanglaFont(pdf, blocks);
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 54;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;
  let processedBlocks = 0;

  for (const block of blocks) {
    if (performance.now() - startedAt > RENDER_TIMEOUT_MS) {
      throw new Error("HTML rendering took too long. Simplify the document and try again.");
    }
    if (block.kind === "hr") {
      if (y + 14 > pageHeight - margin) {
        if (pdf.getNumberOfPages() >= MAX_PAGES) throw new Error("The HTML would create too many PDF pages.");
        pdf.addPage();
        y = margin;
      }
      pdf.setDrawColor(180, 190, 185);
      pdf.line(margin, y + 4, pageWidth - margin, y + 4);
      y += 14;
      continue;
    }

    const indent = block.kind === "blockquote" ? 14 : block.kind === "li" ? 10 : 0;
    const maxWidth = contentWidth - indent;
    const lines = wrapBlock(pdf, block, maxWidth, hasBanglaFont, startedAt + RENDER_TIMEOUT_MS);
    const spacing = /^h[1-6]$/.test(block.kind) ? 7 : 4;
    y += spacing;
    if (block.kind === "blockquote") {
      pdf.setDrawColor(150, 165, 157);
      pdf.line(margin + 4, y - 2, margin + 4, y + lines.reduce((sum, item) => sum + item.height, 0));
    }

    for (const line of lines) {
      if (y + line.height > pageHeight - margin) {
        if (pdf.getNumberOfPages() >= MAX_PAGES) throw new Error("The HTML would create too many PDF pages.");
        pdf.addPage();
        y = margin;
      }
      const availableWidth = maxWidth;
      let x = margin + indent;
      if (block.align === "center") x += (availableWidth - line.width) / 2;
      if (block.align === "right") x += availableWidth - line.width;
      for (const part of line.parts) {
        setRunStyle(pdf, part.run, hasBanglaFont);
        pdf.text(part.text, x, y);
        x += part.width;
      }
      y += line.height;
    }
    y += 2;
    processedBlocks++;
    if (processedBlocks % 50 === 0) {
      onProgress(Math.min(90, Math.round((processedBlocks / blocks.length) * 90)));
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
  }

  const output = new Uint8Array(pdf.output("arraybuffer"));
  if (performance.now() - startedAt > RENDER_TIMEOUT_MS) {
    throw new Error("HTML rendering took too long. Simplify the document and try again.");
  }
  if (output.byteLength > MAX_PDF_SIZE) throw new Error("The generated PDF is too large to download safely.");
  onProgress(95);
  return output;
}
