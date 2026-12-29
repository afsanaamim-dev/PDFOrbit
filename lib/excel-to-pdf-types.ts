export const MAX_EXCEL_FILE_SIZE = 10 * 1024 * 1024;
export const MAX_EXCEL_SHEETS = 40;
export const MAX_EXCEL_ROWS = 10000;
export const MAX_EXCEL_COLUMNS = 256;
export const MAX_EXCEL_CELLS = 100000;
export const MAX_EXCEL_TEXT_LENGTH = 2 * 1024 * 1024;
export const MAX_EXCEL_CELL_LENGTH = 20000;

export type ExcelPdfSheet = {
  name: string;
  headers: string[];
  rows: string[][];
  columnWidths: number[];
  rowHeights: number[];
  mergedRanges: Array<{
    startRow: number;
    endRow: number;
    startColumn: number;
    endColumn: number;
  }>;
  hidden: boolean;
};
