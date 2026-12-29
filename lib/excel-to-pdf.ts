import {
  MAX_EXCEL_CELL_LENGTH,
  MAX_EXCEL_CELLS,
  MAX_EXCEL_COLUMNS,
  MAX_EXCEL_FILE_SIZE,
  MAX_EXCEL_ROWS,
  MAX_EXCEL_SHEETS,
  MAX_EXCEL_TEXT_LENGTH,
  type ExcelPdfSheet,
} from "@/lib/excel-to-pdf-types";

type WorkerResponse = {
  id?: unknown;
  ok?: unknown;
  error?: unknown;
  sheets?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidMergeRange(value: unknown) {
  if (!isRecord(value)) return false;
  const { startRow, endRow, startColumn, endColumn } = value;
  return (
    typeof startRow === "number"
    && Number.isInteger(startRow)
    && typeof endRow === "number"
    && Number.isInteger(endRow)
    && typeof startColumn === "number"
    && Number.isInteger(startColumn)
    && typeof endColumn === "number"
    && Number.isInteger(endColumn)
    && startRow >= 0
    && endRow >= startRow
    && endRow < MAX_EXCEL_ROWS
    && startColumn >= 0
    && endColumn >= startColumn
    && endColumn < MAX_EXCEL_COLUMNS
  );
}

function isExcelSheets(value: unknown): value is ExcelPdfSheet[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EXCEL_SHEETS) return false;
  let totalCells = 0;
  let totalText = 0;

  for (const candidate of value as unknown[]) {
    if (!isRecord(candidate)) return false;
    const sheet = candidate;
    if (
      typeof sheet !== "object"
      || sheet === null
      || typeof sheet.name !== "string"
      || sheet.name.length > 128
      || typeof sheet.hidden !== "boolean"
      || !Array.isArray(sheet.headers)
      || !Array.isArray(sheet.rows)
      || !Array.isArray(sheet.columnWidths)
      || !Array.isArray(sheet.rowHeights)
      || !Array.isArray(sheet.mergedRanges)
    ) return false;

    if (sheet.headers.length > MAX_EXCEL_COLUMNS || sheet.rows.length > MAX_EXCEL_ROWS) return false;
    totalCells += sheet.headers.length;
    for (const row of sheet.rows) {
      if (!Array.isArray(row) || row.length > MAX_EXCEL_COLUMNS) return false;
      totalCells += row.length;
      if (totalCells > MAX_EXCEL_CELLS) return false;
      for (const cell of row) {
        if (typeof cell !== "string" || cell.length > MAX_EXCEL_CELL_LENGTH) return false;
        totalText += cell.length;
        if (totalText > MAX_EXCEL_TEXT_LENGTH) return false;
      }
    }

    for (const header of sheet.headers) {
      if (typeof header !== "string" || header.length > MAX_EXCEL_CELL_LENGTH) return false;
      totalText += header.length;
      if (totalText > MAX_EXCEL_TEXT_LENGTH) return false;
    }
    if (
      sheet.columnWidths.length > MAX_EXCEL_COLUMNS
      || sheet.columnWidths.some((width: unknown) => typeof width !== "number" || !Number.isFinite(width) || width <= 0 || width > 50)
      || sheet.rowHeights.length > MAX_EXCEL_ROWS + 1
      || sheet.rowHeights.some((height: unknown) => typeof height !== "number" || !Number.isFinite(height) || height <= 0 || height > 100)
      || sheet.mergedRanges.length > 5000
      || sheet.mergedRanges.some((range: unknown) => !isValidMergeRange(range))
    ) return false;
  }
  return true;
}

export async function parseExcelWorkbook(
  file: File,
  onStatus?: (status: string) => void,
): Promise<ExcelPdfSheet[]> {
  if (file.size > MAX_EXCEL_FILE_SIZE) {
    throw new Error("This workbook is too large to process. Choose a smaller file and try again.");
  }
  const extension = file.name.match(/\.(xls|xlsx)$/i)?.[1]?.toLowerCase();
  if (!extension) throw new Error("Choose a valid .xls or .xlsx workbook.");

  let source: ArrayBuffer;
  try {
    source = await file.arrayBuffer();
  } catch {
    throw new Error("The workbook could not be read from your device.");
  }
  if (source.byteLength === 0 || source.byteLength > MAX_EXCEL_FILE_SIZE) {
    throw new Error("This workbook is empty or too large to process.");
  }

  onStatus?.("Checking and reading the workbook locally...");
  return new Promise<ExcelPdfSheet[]>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./excel-to-pdf.worker.ts", import.meta.url), { type: "module" });
    } catch {
      reject(new Error("The isolated spreadsheet processor could not be started."));
      return;
    }

    let finished = false;
    const requestId = crypto.randomUUID();
    const finish = (callback: () => void) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      worker.terminate();
      callback();
    };
    const timeout = window.setTimeout(() => {
      finish(() => reject(new Error("Workbook processing took too long. Try a smaller or simpler workbook.")));
    }, 12000);

    worker.onmessage = (event: MessageEvent<unknown>) => {
      const response = event.data as WorkerResponse | null;
      if (
        !response
        || typeof response !== "object"
        || response.id !== requestId
        || typeof response.ok !== "boolean"
      ) {
        finish(() => reject(new Error("The spreadsheet processor returned an invalid response.")));
        return;
      }
      if (!response.ok) {
        const message = typeof response.error === "string" && response.error.length <= 240
          ? response.error
          : "This workbook is damaged, encrypted, or uses unsupported Excel features.";
        finish(() => reject(new Error(message)));
        return;
      }
      if (!isExcelSheets(response.sheets)) {
        finish(() => reject(new Error("The workbook contains too much data to render safely.")));
        return;
      }
      finish(() => resolve(response.sheets as ExcelPdfSheet[]));
    };
    worker.onerror = () => {
      finish(() => reject(new Error("The isolated spreadsheet processor failed. The workbook was not converted.")));
    };
    worker.onmessageerror = () => {
      finish(() => reject(new Error("The spreadsheet processor returned unreadable workbook data.")));
    };

    try {
      worker.postMessage({ id: requestId, extension, source }, [source]);
    } catch {
      finish(() => reject(new Error("The workbook could not be sent to the isolated processor.")));
    }
  });
}
