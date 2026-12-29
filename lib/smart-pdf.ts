export type PageText = {
  page: number;
  text: string;
  confidence?: number;
};

export type SearchMatch = {
  fileName: string;
  page: number;
  snippet: string;
  score: number;
};

export async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

export async function extractSelectablePages(file: File): Promise<PageText[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const document = await loadingTask.promise;
  const pages: PageText[] = [];

  try {
    if (document.numPages > 200) {
      throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page browser processing limit.`);
    }
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items
        .filter((item): item is typeof item & { str: string; transform: number[]; width: number; hasEOL?: boolean } =>
          "str" in item && typeof item.str === "string" && item.str.trim().length > 0,
        )
        .map((item) => ({
          text: item.str,
          x: item.transform[4] ?? 0,
          y: item.transform[5] ?? 0,
          width: item.width ?? 0,
          hasEOL: item.hasEOL,
        }));
      const medianFontSize = 10;
      const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
      const groups: Array<{ y: number; items: typeof items }> = [];
      for (const item of sorted) {
        const last = groups[groups.length - 1];
        if (last && Math.abs(last.y - item.y) <= medianFontSize * 0.6) {
          last.items.push(item);
        } else {
          groups.push({ y: item.y, items: [item] });
        }
      }
      const lines = groups.map((group) => {
        const lineItems = [...group.items].sort((a, b) => a.x - b.x);
        return lineItems
          .map((item) => item.text.trim())
          .filter(Boolean)
          .join(" ")
          .replace(/[ \t]+/g, " ")
          .trim();
      }).filter(Boolean);
      const text = lines.join("\n");
      if (text.length > 500_000) {
        throw new Error("This PDF exceeds the 500,000-character browser processing limit.");
      }
      pages.push({ page: pageNumber, text });
    }
  } finally {
    await loadingTask.destroy();
  }

  return pages;
}

export async function extractHybridPages(
  file: File,
  language: "eng" | "ben" | "eng+ben" = "eng",
  onProgress?: (page: number, total: number, percent: number) => void,
): Promise<PageText[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const document = await loadingTask.promise;
  const pages: PageText[] = [];
  let worker: Awaited<ReturnType<(typeof import("tesseract.js"))["createWorker"]>> | undefined;

  try {
    if (document.numPages > 200) {
      throw new Error(`This PDF has ${document.numPages} pages, exceeding the 200-page browser processing limit.`);
    }
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const selectable = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (selectable.length >= 24) {
        pages.push({ page: pageNumber, text: selectable, confidence: 100 });
        onProgress?.(pageNumber, document.numPages, Math.round((pageNumber / document.numPages) * 100));
        continue;
      }

      if (!worker) {
        const { createWorker, PSM } = await import("tesseract.js");
        worker = await createWorker(language, 1, {
          workerPath: new URL("/tesseract/worker.min.js", window.location.origin).href,
          corePath: new URL("/tesseract/core/tesseract-core-lstm.wasm.js", window.location.origin).href,
          langPath: new URL("/tesseract/lang", window.location.origin).href,
          gzip: true,
          workerBlobURL: false,
        });
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      }

      const viewport = page.getViewport({ scale: 2 });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
        const recognized = await worker.recognize(canvas);
        const text = recognized.data.text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
        pages.push({
          page: pageNumber,
          text: text || selectable,
          confidence: recognized.data.confidence,
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
      onProgress?.(pageNumber, document.numPages, Math.round((pageNumber / document.numPages) * 100));
    }
  } finally {
    if (worker) await worker.terminate();
    await loadingTask.destroy();
  }
  return pages;
}

export function normalizeSearchText(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string) {
  const normalized = normalizeSearchText(text);
  return normalized.match(/[\p{L}\p{N}_]+/gu) ?? [];
}

export function searchPages(
  pages: PageText[],
  fileName: string,
  query: string,
): SearchMatch[] {
  const normalizedQuery = normalizeSearchText(query);
  const terms = Array.from(new Set(tokenize(query))).filter((term) => term.length >= 2);
  if (!normalizedQuery || !terms.length) return [];

  return pages
    .map((page) => {
      const normalized = normalizeSearchText(page.text);
      const positions = terms
        .map((term) => normalized.indexOf(term))
        .filter((position) => position >= 0);
      const exactPosition = normalized.indexOf(normalizedQuery);
      if (exactPosition >= 0) positions.push(exactPosition);
      if (!positions.length) return null;
      const first = Math.min(...positions);
      const start = Math.max(0, first - 100);
      const end = Math.min(page.text.length, first + 260);
      return {
        fileName,
        page: page.page,
        snippet: `${start > 0 ? "..." : ""}${page.text.slice(start, end)}${end < page.text.length ? "..." : ""}`,
        score: positions.length,
      };
    })
    .filter((match): match is SearchMatch => match !== null)
    .sort((left, right) => right.score - left.score || left.page - right.page);
}

export function splitSentences(text: string) {
  return text
    .replace(/\r/g, " ")
    .split(/(?<=[.!?।])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 25);
}

export function extractSummary(pages: PageText[], requestedCount = 8) {
  const seenSentences = new Set<string>();
  const sentences = pages.flatMap((page) =>
    splitSentences(page.text)
      .map((sentence) => sentence
        .replace(/[^\p{L}\p{N}\s,.!?।:-]/gu, " ")
        .replace(/\s+/g, " ")
        .trim())
      .filter((sentence) => {
        const key = normalizeSearchText(sentence).replace(/[^\p{L}\p{N}\s]/gu, "");
        if (!key || seenSentences.has(key)) return false;
        seenSentences.add(key);
        return true;
      })
      .map((sentence) => ({ page: page.page, sentence })),
  );
  const termFrequency = new Map<string, number>();

  for (const item of sentences) {
    for (const term of tokenize(item.sentence)) {
      if (term.length >= 3) termFrequency.set(term, (termFrequency.get(term) ?? 0) + 1);
    }
  }
  const pageFrequency = new Map<number, number>();
  for (const item of sentences) {
    pageFrequency.set(item.page, (pageFrequency.get(item.page) ?? 0) + 1);
  }
  const stopTerms = new Set([
    "the", "and", "for", "that", "with", "this", "from", "have", "was", "were",
    "will", "our", "you", "they", "has", "had", "but", "not", "are", "can",
    "এই", "হয়", "তবে", "থেকে", "করে", "এর", "এবং", "ও", "এক", "জন",
  ]);

  return sentences
    .map((item, index) => ({
      ...item,
      score: (() => {
        const terms = tokenize(item.sentence).filter(
          (term) => term.length >= 3 && !stopTerms.has(term),
        );
        const frequencyScore = terms.reduce(
          (sum, term) => sum + (termFrequency.get(term) ?? 0),
          0,
        );
        const lengthBonus = terms.length >= 8 && terms.length <= 40 ? 3 : 0;
        const pageCoverage = 1 / Math.sqrt(Math.max(1, pageFrequency.get(item.page) ?? 1));
        return (frequencyScore / Math.sqrt(Math.max(1, terms.length)) + lengthBonus) * pageCoverage;
      })(),
      index,
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, Math.max(3, Math.min(requestedCount, 20)))
    .sort((left, right) => left.index - right.index);
}

export function answerDocumentQuestion(pages: PageText[], question: string) {
  const terms = tokenize(question).filter((term) => term.length >= 2);
  if (!terms.length) return [];

  return pages
    .map((page) => {
      const pageTerms = new Set(tokenize(page.text));
      const matches = terms.filter((term) => pageTerms.has(term));
      if (!matches.length) return null;

      const normalizedText = normalizeSearchText(page.text);
      let bestPosition = normalizedText.length;
      for (const term of matches) {
        const position = normalizedText.indexOf(term);
        if (position >= 0) bestPosition = Math.min(bestPosition, position);
      }
      const source = page.text.slice(
        Math.max(0, bestPosition - 180),
        Math.min(page.text.length, bestPosition + 700),
      );

      return { page: page.page, score: matches.length, source };
    })
    .filter((match): match is { page: number; score: number; source: string } => match !== null)
    .sort((left, right) => right.score - left.score || left.page - right.page)
    .slice(0, 5);
}

export function lineDiff(left: string, right: string) {
  const leftLines = left
    .split(/\n|(?<=[.!?।])\s+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5000);
  const rightLines = right
    .split(/\n|(?<=[.!?।])\s+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5000);
  const table = Array.from({ length: leftLines.length + 1 }, () =>
    new Uint32Array(rightLines.length + 1),
  );

  for (let leftIndex = 1; leftIndex <= leftLines.length; leftIndex++) {
    for (let rightIndex = 1; rightIndex <= rightLines.length; rightIndex++) {
      table[leftIndex][rightIndex] =
        normalizeSearchText(leftLines[leftIndex - 1]) === normalizeSearchText(rightLines[rightIndex - 1])
          ? table[leftIndex - 1][rightIndex - 1] + 1
          : Math.max(table[leftIndex - 1][rightIndex], table[leftIndex][rightIndex - 1]);
    }
  }

  const result: Array<{ type: "same" | "added" | "removed"; text: string }> = [];
  let leftIndex = leftLines.length;
  let rightIndex = rightLines.length;

  while (leftIndex > 0 || rightIndex > 0) {
    if (
      leftIndex > 0 &&
      rightIndex > 0 &&
      normalizeSearchText(leftLines[leftIndex - 1]) === normalizeSearchText(rightLines[rightIndex - 1])
    ) {
      result.push({ type: "same", text: leftLines[leftIndex - 1] });
      leftIndex--;
      rightIndex--;
    } else if (
      rightIndex > 0 &&
      (leftIndex === 0 ||
        table[leftIndex][rightIndex - 1] >= table[leftIndex - 1][rightIndex])
    ) {
      result.push({ type: "added", text: rightLines[rightIndex - 1] });
      rightIndex--;
    } else if (leftIndex > 0) {
      result.push({ type: "removed", text: leftLines[leftIndex - 1] });
      leftIndex--;
    }
  }

  return result.reverse();
}

export function safeTextBlob(text: string, name: string) {
  return {
    name,
    url: URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })),
  };
}
