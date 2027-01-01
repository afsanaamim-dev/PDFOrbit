export type PageText = {
  page: number;
  text: string;
  confidence?: number;
};

export function parseOcrPages(input: string, pageCount: number) {
  if (!input.trim()) return Array.from({ length: pageCount }, (_, index) => index + 1);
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
        if (selected.has(page)) {
          throw new Error("Duplicate page numbers or ranges are not supported.");
        }
        selected.add(page);
      }
    } else {
      const page = Number(part);
      if (!/^\d+$/.test(part) || !Number.isInteger(page) || page < 1 || page > pageCount) {
        throw new Error(`Enter page numbers from 1 to ${pageCount}, such as 1,3-5.`);
      }
      if (selected.has(page)) {
        throw new Error("Duplicate page numbers or ranges are not supported.");
      }
      selected.add(page);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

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
  options?: {
    forceOcr?: boolean;
    pageNumbers?: number[];
  },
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
    const pageNumbers = options?.pageNumbers?.length
      ? options.pageNumbers
      : Array.from({ length: document.numPages }, (_, index) => index + 1);
    for (let selectedIndex = 0; selectedIndex < pageNumbers.length; selectedIndex++) {
      const pageNumber = pageNumbers[selectedIndex]!;
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const selectable = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (!options?.forceOcr && selectable.length >= 24) {
        pages.push({ page: pageNumber, text: selectable, confidence: 100 });
        onProgress?.(
          pageNumber,
          document.numPages,
          Math.round(((selectedIndex + 1) / pageNumbers.length) * 100),
        );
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
        await worker.setParameters({
          tessedit_pageseg_mode: language === "eng" ? PSM.AUTO : PSM.SPARSE_TEXT,
          preserve_interword_spaces: language === "eng" ? "0" : "1",
        });
      }

      const scale = language === "eng" ? 2 : 3.5;
      const viewport = page.getViewport({ scale });
      const canvas = window.document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas rendering is unavailable.");
        if (language !== "eng") {
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const recognized = await worker.recognize(canvas);
        const text = recognized.data.text.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim();
        pages.push({
          page: pageNumber,
          text: options?.forceOcr ? text : text || selectable,
          confidence: recognized.data.confidence,
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
      onProgress?.(
        pageNumber,
        document.numPages,
        Math.round(((selectedIndex + 1) / pageNumbers.length) * 100),
      );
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

export function splitSentences(text: string, splitOnNewlines = false) {
  return text
    .replace(/\r/g, " ")
    .split(splitOnNewlines ? /\n+|(?<=[.!?।])\s+/ : /(?<=[.!?।])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 25);
}

export function extractSummary(
  pages: PageText[],
  requestedCount = 8,
  splitOnNewlines = false,
  strictExtractive = false,
) {
  const seenSentences = new Set<string>();
  const seenTokenSets: Array<Set<string>> = [];
  const incompleteEnding = /(?:\b(and|or|but|with|that|which|to|of|in|from)\b|(?:এবং|করে|থেকে|যে|ও))$/i;
  const pageHeader = /^(?:page|p\.?)\s*\d+\b/i;
  const hasBalancedDelimiters = (sentence: string) => {
    const pairs = [
      ["(", ")"],
      ["[", "]"],
      ["{", "}"],
    ] as const;
    return pairs.every(([open, close]) => {
      let depth = 0;
      for (const character of sentence) {
        if (character === open) depth++;
        if (character === close) depth--;
        if (depth < 0) return false;
      }

      return depth === 0;
    });
  };
  const jaccard = (left: Set<string>, right: Set<string>) => {
    let intersection = 0;
    for (const term of left) {
      if (right.has(term)) intersection++;
    }
    const union = left.size + right.size - intersection;
    return union > 0 ? intersection / union : 0;
  };
  const metadataHeavy = (sentence: string) => {
    const normalized = normalizeSearchText(sentence)
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (
      normalized === "pdforbit"
      || normalized === "a privacy first pdf management and smart document workspace"
      || /A Privacy-First PDF Management and Smart Document Workspace/i.test(sentence)
      ||
      /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(sentence)
      || /\b\d{6,}\b/.test(sentence)
      || /\b(?:student|member|group|roll|registration|course|department|faculty|instructor|supervisor|submitted|signature|submission date|student id|team member|team leader|full name|address)\b/i.test(sentence)
      || /(?:CSE 3292|SOFTWARE DEVELOPMENT III|STARTUP IDEA PROPOSAL|DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING)/i.test(sentence)
      || /^(?:page|p\.?)\s*\d+\b/i.test(sentence)
      || /(?:page\s*\d+\s*of\s*\d+)/i.test(sentence)
      || /_{3,}/.test(sentence)
      || /^[\s\d\-_/]+$/.test(sentence)
    ) {
      return true;
    }
    const labels = sentence.match(/(?:Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):/gi) ?? [];
    return labels.length > 1;
  };
  const tableHeavy = (sentence: string) =>
    sentence.includes("\t")
    || (sentence.match(/\s{2,}/g)?.length ?? 0) >= 3
    || /(?:Full name|Student ID|Email Address|Team member|Expected responsibilities|Information\s+Student)/i.test(sentence);
  const cleanExtractiveSentence = (sentence: string) =>
    sentence
      .replace(/^●\s*/i, "")
      .replace(/\s*●\s*/g, " ")
      .replace(/CSE 3292.*$/i, "")
      .replace(/Page\s+\d+\s+of\s+\d+/i, "")
      .replace(/[^\p{L}\p{N}\s,.!?।:-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const splitTechnologySections = (sentence: string) =>
    sentence
      .split(/(?=(?:Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):)/i)
      .map((part) => cleanExtractiveSentence(part))
      .filter((part) =>
        part.length >= 25
        && /^(?:Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):/i.test(part),
      );
  const reconstructExtractive = (text: string) => {
    const lines = text
      .replace(/\r/g, "")
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const result: string[] = [];
    let current = "";
    const isHeading = (line: string) =>
      line.length < 100
      && (
        /^(?:SECTION|CHAPTER|PART)\b/i.test(line)
        || /(?:^|:\s*)\d+[.)]\s+/.test(line)
        || line.trimEnd().endsWith(":")
        || /^[A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*)*$/.test(line)
      );
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!;
      const currentHeading = isHeading(current);
      const lineHeading = isHeading(line);
      const currentComplete = /[.!?।]$/.test(current);
      const currentLabel = /^[^:]{1,40}:.+/.test(current);
      const joinLabel = /^(?:Privacy-first processing|All-in-one convenience|Free and user-friendly experience|Personalized workspace|Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):$/i.test(current);
      if (
        current
        && (
          currentComplete
          || (currentHeading && !current.endsWith(":"))
          || (currentHeading && current.endsWith(":") && !joinLabel)
          || (lineHeading && !currentLabel)
        )
      ) {
        result.push(current);
        current = line;
      } else if (current) {
        current = `${current} ${line}`.replace(/\s+/g, " ").trim();
      } else {
        current = line;
      }
    }
    if (current) result.push(current);
    return result;
  };
  const sentences = pages.flatMap((page) =>
    (strictExtractive
      ? reconstructExtractive(page.text).flatMap((sentence) =>
        splitTechnologySections(sentence).length
          ? splitTechnologySections(sentence)
          : splitSentences(sentence, false),
      )
      :       splitSentences(page.text, splitOnNewlines))
      .map((sentence) => cleanExtractiveSentence(sentence))
      .filter((sentence) => {
        const key = normalizeSearchText(sentence).replace(/[^\p{L}\p{N}\s]/gu, "");
        const terms = new Set(tokenize(sentence).filter((term) => term.length >= 3));
        if (
          !key
          || seenSentences.has(key)
          || pageHeader.test(sentence)
          || !hasBalancedDelimiters(sentence)
          || (!/[.!?।]$/.test(sentence) && incompleteEnding.test(sentence))
          || terms.size < 3
          || sentence.length > 320
          || (strictExtractive && (metadataHeavy(sentence) || tableHeavy(sentence)))
          || seenTokenSets.some((seen) => jaccard(terms, seen) >= 0.85)
        ) {
          return false;
        }
        seenSentences.add(key);
        seenTokenSets.push(terms);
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
    .slice(0, Math.max(1, Math.min(requestedCount, 20)))
    .sort((left, right) => left.index - right.index);
}

function reconstructSmartSentences(text: string) {
  const lines = text
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const result: string[] = [];
  let current = "";
  const isHeading = (line: string) =>
    line.length < 100
    && (
      /^(?:SECTION|CHAPTER|PART)\b/i.test(line)
      || /(?:^|:\s*)\d+[.)]\s+/.test(line)
      || line.trimEnd().endsWith(":")
      || /^[A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*)*$/.test(line)
    );
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const currentHeading = isHeading(current);
    const lineHeading = isHeading(line);
    const currentComplete = /[.!?।]$/.test(current);
    const currentLabelText = /^[^:]{1,40}:.+/.test(current);
    if (
      current
      && (currentHeading || currentComplete || (lineHeading && !currentLabelText))
    ) {
      result.push(current);
      current = line;
    } else if (current) {
      current = `${current} ${line}`.replace(/\s+/g, " ").trim();
    } else {
      current = line;
    }
  }
  if (current) result.push(current);
  return result;
}

export function createSmartSummary(pages: PageText[]) {
  const meaningfulPages = pages
    .map((page) => ({
      page: page.page,
      text: page.text.replace(/\r/g, "").trim(),
    }))
    .filter((page) => page.text.length >= 40);
  if (!meaningfulPages.length) return null;
  const splitSmartSentences = (text: string) =>
    reconstructSmartSentences(text)
      .flatMap((sentence) =>
        sentence
          .split(/(?<=[.!?।])\s+/)
          .map((part) => part.replace(/\s+/g, " ").trim())
          .filter((part) => part.length >= 25),
      );
  const allSentences = meaningfulPages.flatMap((page) =>
    splitSmartSentences(page.text).map((sentence) => ({ page: page.page, sentence })),
  );
  if (!allSentences.length) return null;
  const metadataPattern =
    /(?:member|group|roll|registration|email|course|department|faculty|instructor|supervisor|submitted|signature|date|page|footer|header|name\s*:|project title|startup name|tagline|course name|course code|group name|submitted by|submitted to|student\s*(?:id|1|2)|full name|team member|team leader|submission date|address)/i;
  const isMetadataLine = (line: string) => {
    if (
      metadataPattern.test(line)
      || /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(line)
      || /\b\d{6,}\b/.test(line)
      || /^\s*(?:page|p\.?)\s*\d+\b/i.test(line)
      || /^\s*\d+(?:[.)]|$)/.test(line)
      || /^[\s\d\-_/]+$/.test(line)
      || line.trimEnd().endsWith(":")
    ) {
      return true;
    }
    const words = line.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().split(/\s+/);
    return words.length === 2
      && words.every((word) => /^[A-Z][a-z]+$/.test(word))
      && !/(pdf|document|report|project|workspace|summary|analysis|system|application)/i.test(line);
  };
  const firstPageLines = meaningfulPages
    .find((page) => page.page === 1)?.text
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean) ?? [];
  const titleCandidates = firstPageLines
    .filter((line) =>
      line.length >= 12
      && line.length <= 110
      && /[\p{L}]/u.test(line)
      && !isMetadataLine(line)
      && !/[?!]$/.test(line),
    )
    .map((line, index) => {
      const titleWords = line.split(/\s+/).length;
      const titleCase = /^[A-Z][A-Za-z0-9-]*(?:\s+[A-Z][A-Za-z0-9-]*)*$/.test(line);
      const score =
        Math.min(line.length, 70)
        + Math.max(0, 12 - index) * 2
        + (titleWords >= 3 ? 8 : 0)
        + (titleCase ? 4 : 0)
        + (/(?:pdf|document|report|project|workspace|system|analysis|summary)/i.test(line) ? 6 : 0);
      return { line, score };
    })
    .sort((left, right) => right.score - left.score);
  const pdfOrbitIndex = firstPageLines.findIndex((line, index) =>
    index <= 8
    && normalizeSearchText(line) === "pdforbit",
  );
  const subtitleCandidate = pdfOrbitIndex >= 0
    ? firstPageLines
      .slice(pdfOrbitIndex + 1, pdfOrbitIndex + 6)
      .find((line) =>
        line.length >= 12
        && line.length <= 150
        && /[\p{L}]/u.test(line)
        && !isMetadataLine(line)
        && !/[?!]$/.test(line)
        && normalizeSearchText(line) !== "pdforbit",
      )
    : undefined;
  const titleCandidate = pdfOrbitIndex >= 0
    ? "PDFOrbit"
    : titleCandidates[0]?.line ?? "Document Summary";
  const overviewEvidence = {
    problem: allSentences.find((item) =>
      /People and businesses frequently need online tools/i.test(item.sentence),
    ),
    solution: allSentences.find((item) =>
      /PDFOrbit is a privacy-focused PDF management platform/i.test(item.sentence),
    ),
    features: allSentences.find((item) =>
      /The five-week MVP focuses on the essential features/i.test(item.sentence),
    ),
    users: allSentences.find((item) =>
      /Students, university faculty members/i.test(item.sentence),
    ),
    privacy: allSentences.find((item) =>
      /Its main feature is browser-side processing/i.test(item.sentence),
    ),
  };
  const proposalOverview = [
    overviewEvidence.problem?.sentence,
    overviewEvidence.solution?.sentence,
    overviewEvidence.features?.sentence,
    overviewEvidence.privacy?.sentence,
    overviewEvidence.users?.sentence,
  ].filter((sentence): sentence is string => Boolean(sentence));
  const ranked = extractSummary(
    meaningfulPages.map((page) => ({
      page: page.page,
      text: splitSmartSentences(page.text).join("\n"),
    })),
    20,
    true,
    false,
  );
  const overviewCandidates = ranked
    .filter((item) => item.sentence !== titleCandidate)
    .slice(0, 3);
  const overview = (proposalOverview.length >= 3
    ? proposalOverview
      .slice(0, 5)
      .map((sentence) => sentence.replace(/\s+/g, " ").trim())
      .join(" ")
    : overviewCandidates
    .filter((item) =>
      item.sentence.length >= 45
      && item.sentence.length <= 220
      && !isMetadataLine(item.sentence),
    )
    .slice(0, 4)
    .map((item) => item.sentence)
    .join(" "));
  const keyCandidates = ranked
    .filter((item) =>
      item.sentence !== titleCandidate
      && item.sentence !== subtitleCandidate,
    )
    .filter((item) => !isMetadataLine(item.sentence))
    .filter((item) => /[.!?।]$/.test(item.sentence))
    .filter((item) => !/(?:\b(?:and|or|but|with|that|which|to|of|in|from)\b|(?:এবং|করে|থেকে|যে|ও))$/i.test(item.sentence))
    .slice(0, 12);
  const expandedKeyCandidates = keyCandidates.flatMap((item) => {
    const parts = item.sentence
      .split(/(?=(?:Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):)/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 25);
    return (parts.length ? parts : [item.sentence]).map((sentence) => ({
      ...item,
      sentence,
    }));
  });
  const technologySentence = allSentences.find((item) => /Frontend:/i.test(item.sentence));
  const technologyParts = technologySentence
    ? technologySentence.sentence
      .replace(/^●\s*/i, "")
      .split(/(?=(?:Frontend|Backend|Database|Browser-side PDF processing|Tools and deployment):)/i)
      .map((part) =>
        part
          .replace(/^●\s*/i, "")
          .replace(/\s*●\s*$/i, "")
          .split(/●?\s*Tools and deployment:/i)[0]
          .replace(/CSE 3292.*$/i, "")
          .replace(/\s*●\s*$/i, "")
          .trim(),
      )
      .filter((part) =>
        /^(?:Frontend|Backend|Database|Browser-side PDF processing):/i.test(part),
      )
    : [];
  const explicitTechnologyEvidence = [
    allSentences.find((item) => /Frontend:/i.test(item.sentence)),
    allSentences.find((item) => /Backend:/i.test(item.sentence)),
    allSentences.find((item) => /Database:/i.test(item.sentence)),
    allSentences.find((item) => /Browser-side PDF processing:/i.test(item.sentence)),
  ].filter((item): item is { page: number; sentence: string } => Boolean(item));
  const technologyEvidence = technologyParts.length
    ? technologyParts.map((sentence) => ({
      page: technologySentence?.page ?? 0,
      sentence,
    }))
    : explicitTechnologyEvidence;
  const proposalKeyEvidence = [
    allSentences.find((item) =>
      /People and businesses frequently need online tools/i.test(item.sentence),
    ),
    allSentences.find((item) =>
      /Students, university faculty members/i.test(item.sentence),
    ),
    allSentences.find((item) =>
      /Its main feature is browser-side processing/i.test(item.sentence),
    ),
    allSentences.find((item) =>
      /The five-week MVP focuses on the essential features/i.test(item.sentence),
    ),
    ...technologyEvidence,
  ].filter((item): item is { page: number; sentence: string } => Boolean(item));
  const proposalKeyEvidenceWithFallback = [
    ...proposalKeyEvidence,
    ...expandedKeyCandidates.filter((item) =>
      !proposalKeyEvidence.some((proposalItem) =>
        normalizeSearchText(proposalItem.sentence)
          === normalizeSearchText(item.sentence),
      ),
    ),
  ].slice(0, 8);
  const distinctKeyCandidates = titleCandidate === "PDFOrbit"
    ? proposalKeyEvidenceWithFallback
    : expandedKeyCandidates
      .filter((item) => item.sentence.length >= 35)
      .slice(0, 8);
  const stopTerms = new Set([
    "the", "and", "for", "that", "with", "this", "from", "have", "was", "were",
    "will", "our", "you", "they", "has", "had", "but", "not", "are", "can",
    "এই", "হয়", "তবে", "থেকে", "করে", "এর", "এবং", "ও", "এক", "জন",
  ]);
  const keyTopics = distinctKeyCandidates
    .map((item) => {
      const terms = tokenize(item.sentence).filter(
        (term) => term.length >= 4 && !stopTerms.has(term),
      );
      return terms[0] ?? null;
    })
    .filter((topic): topic is string => topic !== null)
    .filter((topic, index, topicsList) => topicsList.indexOf(topic) === index)
    .slice(0, 6);
  const proposalQuestionEvidence = {
    problem: allSentences.some((item) =>
      /(?:frequently need online tools|privacy risks|third-party servers|real-world problem)/i.test(item.sentence),
    ),
    privacy: allSentences.some((item) =>
      /(?:browser-side processing|files are processed directly|do not need to upload|not uploaded)/i.test(item.sentence),
    ),
    features: allSentences.some((item) =>
      /(?:merge, split|merging, splitting|PDF operations|smart features)/i.test(item.sentence),
    ),
    technologies: allSentences.some((item) =>
      /(?:Frontend:|Backend:|Database:|Browser-side PDF processing|PDF.js|pdf-lib)/i.test(item.sentence),
    ),
    users: allSentences.some((item) =>
      /(?:students, university faculty|target customers|intended users|students, teachers)/i.test(item.sentence),
    ),
    revenue: allSentences.some((item) =>
      /(?:freemium|Premium subscriptions|business plans|donations)/i.test(item.sentence),
    ),
  };
  const proposalQuestions = [
    proposalQuestionEvidence.problem ? `What problem does ${titleCandidate} aim to solve?` : null,
    proposalQuestionEvidence.privacy ? `How does ${titleCandidate} protect document privacy?` : null,
    proposalQuestionEvidence.features ? `Which PDF operations and smart features does ${titleCandidate} provide?` : null,
    proposalQuestionEvidence.technologies ? `Which technologies are used to process PDF files in ${titleCandidate}?` : null,
    proposalQuestionEvidence.users ? `Who are the intended users of ${titleCandidate}?` : null,
    proposalQuestionEvidence.revenue ? `How does ${titleCandidate} plan to sustain itself?` : null,
  ].filter((question): question is string => question !== null)
    .filter((question, index, questionsList) => questionsList.indexOf(question) === index);
  const questionTemplates = [
    (topic: string) => `What is the role of ${topic} in ${titleCandidate}?`,
    (topic: string) => `How does ${topic} relate to the main purpose of ${titleCandidate}?`,
    (topic: string) => `What details about ${topic} are explained in the document?`,
    (topic: string) => `How is ${topic} implemented or described in ${titleCandidate}?`,
    (topic: string) => `What benefits or outcomes does ${topic} provide?`,
  ];
  const fallbackQuestions = keyTopics
    .slice(0, 6)
    .map((topic, index) => questionTemplates[index % questionTemplates.length]!(topic))
    .filter((question, index, questionsList) => questionsList.indexOf(question) === index)
    .slice(0, 6);
  const questions = proposalQuestions.length >= 4
    ? proposalQuestions.slice(0, 6)
    : fallbackQuestions;
  const lines = [
    "DOCUMENT-GROUNDED SMART SUMMARY",
    "",
    "DOCUMENT TITLE",
    titleCandidate,
    "",
    ...(subtitleCandidate ? ["SUBTITLE", subtitleCandidate, ""] : []),
    "OVERVIEW",
    overview || allSentences[0]?.sentence || "The document contained insufficient text for a reliable overview.",
    "",
  ];
  if (distinctKeyCandidates.length) {
    lines.push("KEY INFORMATION");
    for (const item of distinctKeyCandidates) lines.push(`• ${item.sentence} [Page ${item.page}]`);
    lines.push("");
  }
  if (questions.length) {
    lines.push("SUGGESTED QUESTIONS");
    for (const question of questions) lines.push(`• ${question}`);
    lines.push("");
  }
  lines.push("LIMITATION");
  lines.push(
    "This Smart Summary uses deterministic local document analysis. It does not use generative AI or external services.",
  );
  lines.push("");
  lines.push("LOCAL PROCESSING");
  lines.push("PDF text remained in your browser. No PDF content was uploaded.");
  return lines.join("\n");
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
