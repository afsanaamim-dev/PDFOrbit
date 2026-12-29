import * as XLSX from "@e965/xlsx";
import {
  MAX_EXCEL_CELL_LENGTH,
  MAX_EXCEL_CELLS,
  MAX_EXCEL_COLUMNS,
  MAX_EXCEL_FILE_SIZE,
  MAX_EXCEL_ROWS,
  MAX_EXCEL_SHEETS,
  MAX_EXCEL_TEXT_LENGTH,
  type ExcelPdfSheet,
} from "./excel-to-pdf-types";

type WorkerRequest = {
  id?: unknown;
  extension?: unknown;
  source?: unknown;
};

type WorkerResponse =
  | { id: string; ok: true; sheets: ExcelPdfSheet[] }
  | { id: string; ok: false; error: string };

type WorkerScope = {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
};

class WorkbookInputError extends Error {}

const workerScope = self as unknown as WorkerScope;
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const MAX_ZIP_ENTRIES = 1024;
const MAX_ZIP_TOTAL_SIZE = 32 * 1024 * 1024;
const MAX_ZIP_ENTRY_SIZE = 12 * 1024 * 1024;
const MAX_ZIP_RATIO = 1000;

function inputError(message: string): never {
  throw new WorkbookInputError(message);
}

function validateXlsxArchive(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minimumOffset = Math.max(0, bytes.length - 22 - 65535);
  let endOffset = -1;

  for (let offset = bytes.length - 22; offset >= minimumOffset; offset--) {
    if (
      view.getUint32(offset, true) === 0x06054b50
      && offset + 22 + view.getUint16(offset + 20, true) === bytes.length
    ) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) inputError("This is not a valid .xlsx workbook.");

  const diskNumber = view.getUint16(endOffset + 4, true);
  const directoryDisk = view.getUint16(endOffset + 6, true);
  const diskEntries = view.getUint16(endOffset + 8, true);
  const entryCount = view.getUint16(endOffset + 10, true);
  const directorySize = view.getUint32(endOffset + 12, true);
  const directoryOffset = view.getUint32(endOffset + 16, true);
  if (
    diskNumber !== 0
    || directoryDisk !== 0
    || diskEntries !== entryCount
    || entryCount === 0
    || entryCount === 0xffff
    || directorySize === 0xffffffff
    || directoryOffset === 0xffffffff
    || entryCount > MAX_ZIP_ENTRIES
    || directoryOffset + directorySize > endOffset
  ) inputError("This .xlsx archive is malformed or exceeds workbook safety limits.");

  let offset = directoryOffset;
  let totalUncompressed = 0;
  const entries = new Set<string>();
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > directoryOffset + directorySize || view.getUint32(offset, true) !== 0x02014b50) {
      inputError("This .xlsx archive is malformed.");
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const entryEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (
      nameLength === 0
      || entryEnd > directoryOffset + directorySize
      || (flags & 1) !== 0
      || (method !== 0 && method !== 8)
      || uncompressedSize === 0xffffffff
      || compressedSize === 0xffffffff
      || uncompressedSize > MAX_ZIP_ENTRY_SIZE
      || (compressedSize === 0 && uncompressedSize > 0)
      || (compressedSize > 0 && uncompressedSize / compressedSize > MAX_ZIP_RATIO)
    ) inputError("This .xlsx archive is encrypted, malformed, or exceeds workbook safety limits.");

    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLength);
    const name = new TextDecoder().decode(nameBytes);
    if (entries.has(name)) inputError("This .xlsx archive contains duplicate file entries.");
    entries.add(name);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_SIZE) {
      inputError("This .xlsx workbook expands beyond the safe processing limit.");
    }
    offset = entryEnd;
  }

  if (!entries.has("[Content_Types].xml") || !entries.has("xl/workbook.xml")) {
    inputError("The selected file is not a supported .xlsx workbook.");
  }
}

function validateLegacyExcel(bytes: Uint8Array) {
  const hasOleHeader = OLE_SIGNATURE.every((byte, index) => bytes[index] === byte);
  const firstRecord = bytes.length >= 2 ? bytes[0]! | (bytes[1]! << 8) : -1;
  const hasBiffHeader = [0x0009, 0x0209, 0x0409, 0x0809].includes(firstRecord);
  if (!hasOleHeader && !hasBiffHeader) {
    inputError("This is not a valid .xls workbook.");
  }
}

function cellText(cell: XLSX.CellObject | undefined) {
  if (!cell || cell.t === "z") return "";
  let value: unknown = typeof cell.w === "string" ? cell.w : cell.v;
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    value = Number.isFinite(value.getTime()) ? value.toISOString() : "";
  } else if (typeof value === "boolean") {
    value = value ? "TRUE" : "FALSE";
  } else if (typeof value === "number") {
    value = Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value !== "string") return "";
  const normalized = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  if (normalized.length > MAX_EXCEL_CELL_LENGTH) {
    inputError("A workbook cell contains too much text to render safely.");
  }
  return normalized;
}

function readWorkbook(buffer: ArrayBuffer, extension: "xls" | "xlsx"): ExcelPdfSheet[] {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_EXCEL_FILE_SIZE) {
    inputError("This workbook is empty or too large to process.");
  }
  const bytes = new Uint8Array(buffer);
  if (extension === "xlsx") validateXlsxArchive(bytes);
  else validateLegacyExcel(bytes);

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, {
      type: "array",
      cellFormula: false,
      cellDates: true,
      cellStyles: true,
      bookVBA: false,
      bookDeps: false,
      bookProps: false,
    });
  } catch {
    inputError("This workbook is damaged, encrypted, or uses unsupported Excel features.");
  }

  if (!Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    inputError("This workbook contains no readable worksheets.");
  }
  if (workbook.SheetNames.length > MAX_EXCEL_SHEETS) {
    inputError(`This workbook has more than ${MAX_EXCEL_SHEETS} worksheets.`);
  }

  let totalCells = 0;
  let totalText = 0;
  const sheets: ExcelPdfSheet[] = [];
  for (let sheetIndex = 0; sheetIndex < workbook.SheetNames.length; sheetIndex++) {
    const sheetName = workbook.SheetNames[sheetIndex]!;
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) inputError("A worksheet could not be read.");

    const reference = worksheet["!ref"];
    if (!reference) {
      sheets.push({
        name: sheetName.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 128) || `Sheet ${sheetIndex + 1}`,
        headers: [],
        rows: [],
        columnWidths: [],
        rowHeights: [],
        mergedRanges: [],
        hidden: workbook.Workbook?.Sheets?.[sheetIndex]?.Hidden === 1
          || workbook.Workbook?.Sheets?.[sheetIndex]?.Hidden === 2,
      });
      continue;
    }

    let range: XLSX.Range;
    try {
      range = XLSX.utils.decode_range(reference);
    } catch {
      inputError("A worksheet has an invalid cell range.");
    }
    const rowCount = range.e.r + 1;
    const columnCount = range.e.c + 1;
    if (
      range.s.r < 0
      || range.s.c < 0
      || range.e.r >= MAX_EXCEL_ROWS
      || range.e.c >= MAX_EXCEL_COLUMNS
      || rowCount < 1
      || columnCount < 1
      || rowCount > MAX_EXCEL_ROWS
      || columnCount > MAX_EXCEL_COLUMNS
      || rowCount * columnCount > MAX_EXCEL_CELLS
    ) inputError("A worksheet exceeds the safe row, column, or cell limit.");

    totalCells += rowCount * columnCount;
    if (totalCells > MAX_EXCEL_CELLS) inputError("This workbook contains too many cells to render safely.");

    const rows: string[][] = [];
    for (let rowIndex = 0; rowIndex <= range.e.r; rowIndex++) {
      const row: string[] = [];
      for (let columnIndex = 0; columnIndex <= range.e.c; columnIndex++) {
        const value = cellText(worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })]);
        totalText += value.length;
        if (totalText > MAX_EXCEL_TEXT_LENGTH) {
          inputError("This workbook contains too much text to render safely.");
        }
        row.push(value);
      }
      rows.push(row);
    }

    const merges = worksheet["!merges"] ?? [];
    if (merges.length > 5000) inputError("This worksheet contains too many merged cells.");
    const mergedRanges = merges.map((merge) => {
      if (
        merge.s.r < 0
        || merge.s.c < 0
        || merge.e.r > range.e.r
        || merge.e.c > range.e.c
      ) inputError("A merged cell range exceeds its worksheet bounds.");
      return {
        startRow: merge.s.r,
        endRow: merge.e.r,
        startColumn: merge.s.c,
        endColumn: merge.e.c,
      };
    });

    const columnWidths = Array.from({ length: columnCount }, (_, index) => {
      const width = worksheet["!cols"]?.[index]?.wch
        ?? worksheet["!cols"]?.[index]?.width;
      return typeof width === "number" && Number.isFinite(width)
        ? Math.max(6, Math.min(50, width))
        : 12;
    });
    const rowHeights = Array.from({ length: rowCount }, (_, index) => {
      if (index === 0) return 18;
      const height = worksheet["!rows"]?.[index]?.hpt;
      return typeof height === "number" && Number.isFinite(height)
        ? Math.max(12, Math.min(100, height))
        : 18;
    });

    sheets.push({
      name: sheetName.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 128) || `Sheet ${sheetIndex + 1}`,
      headers: rows[0] ?? [],
      rows: rows.slice(1),
      columnWidths,
      rowHeights,
      mergedRanges,
      hidden: workbook.Workbook?.Sheets?.[sheetIndex]?.Hidden === 1
        || workbook.Workbook?.Sheets?.[sheetIndex]?.Hidden === 2,
    });
  }
  return sheets;
}

workerScope.onmessage = (event) => {
  const request = event.data;
  if (!request || typeof request.id !== "string") return;
  if (
    (request.extension !== "xls" && request.extension !== "xlsx")
    || !(request.source instanceof ArrayBuffer)
  ) {
    workerScope.postMessage({
      id: request.id,
      ok: false,
      error: "The isolated spreadsheet processor received invalid workbook data.",
    });
    return;
  }

  try {
    const sheets = readWorkbook(request.source, request.extension);
    workerScope.postMessage({ id: request.id, ok: true, sheets });
  } catch (cause) {
    const error = cause instanceof WorkbookInputError
      ? cause.message
      : "This workbook is damaged, encrypted, or uses unsupported Excel features.";
    workerScope.postMessage({ id: request.id, ok: false, error });
  }
};
