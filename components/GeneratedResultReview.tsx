"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import PdfPagePreview from "@/components/PdfPagePreview";
import PowerPointSlidePreview from "@/components/PowerPointSlidePreview";
import {
  buildOutputFilename,
} from "@/lib/pdf-validation";
import {
  createOutputZip,
  type DownloadResult,
} from "@/lib/pdf-tools";

export default function GeneratedResultReview({ result }: { result: DownloadResult }) {
  const isDocxTextOutput = typeof result.previewText === "string";
  const [filename, setFilename] = useState(result.name);
  const [outputNames, setOutputNames] = useState(
    () => result.outputs?.map((output) => output.name) ?? [],
  );
  const [selectedOutput, setSelectedOutput] = useState(0);
  const [zipFilename, setZipFilename] = useState(result.name);
  const [textPreview, setTextPreview] = useState("");
  const [textPreviewLoaded, setTextPreviewLoaded] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [downloadError, setDownloadError] = useState("");

  const extension = result.name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? "";
  const isExcelTableOutput = extension === "xlsx" && result.excelSheets !== undefined && result.extractionReport !== undefined;
  const excelSheets = result.excelSheets ?? [];
  const extractionReport = result.extractionReport;
  const downloadableName = buildOutputFilename(filename, result.name);
  const selectedFile = result.outputs?.[selectedOutput];
  const selectedFilename = selectedFile
    ? buildOutputFilename(outputNames[selectedOutput] ?? selectedFile.name, selectedFile.name)
    : "";
  const selectedExtension = selectedFile?.name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? "";

  useEffect(() => {
    if (extension !== "txt" && extension !== "csv") return;
    let active = true;
    void fetch(result.url)
      .then((response) => {
        if (!response.ok) throw new Error("The generated file could not be read.");
        return response.text();
      })
      .then((text) => {
        if (active) {
          setTextPreview(text);
          setTextPreviewLoaded(true);
        }
      })
      .catch(() => {
        if (active) {
          setPreviewError("This output could not be opened for preview.");
          setTextPreviewLoaded(true);
        }
      });
    return () => {
      active = false;
    };
  }, [extension, result.url]);

  async function downloadZip() {
    if (!result.outputs) return;
    setDownloadError("");
    let archiveUrl = "";
    try {
      const archive = await createOutputZip(
        result.outputs,
        outputNames,
        buildOutputFilename(zipFilename, result.name),
      );
      archiveUrl = archive.url;
      const anchor = document.createElement("a");
      anchor.href = archive.url;
      anchor.download = archive.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (cause) {
      setDownloadError(cause instanceof Error ? cause.message : "The ZIP could not be created.");
    } finally {
      if (archiveUrl) window.setTimeout(() => URL.revokeObjectURL(archiveUrl), 1000);
    }
  }

  return (
    <div className="mt-5 rounded-xl border border-[#BFDCCB] bg-[#F0F8F3] p-4">
      {result.outputs && selectedFile ? (
        <>
          <p className="font-bold text-[#0B1F18]">Generated images are ready to review</p>
          <label htmlFor="generated-preview-output" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
            Preview
            <select
              id="generated-preview-output"
              value={selectedOutput}
              onChange={(event) => setSelectedOutput(Number(event.currentTarget.value))}
              className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
            >
              {result.outputs.map((output, index) => (
                <option key={`${output.name}-${index}`} value={index}>
                  {index + 1}. {buildOutputFilename(outputNames[index] ?? output.name, output.name)}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="generated-output-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
            Filename
            <input
              id="generated-output-filename"
              type="text"
              value={outputNames[selectedOutput] ?? ""}
              onBlur={(event) => {
                const name = buildOutputFilename(event.currentTarget.value, selectedFile.name);
                setOutputNames((current) => current.map((value, index) =>
                  index === selectedOutput ? name : value,
                ));
              }}
              onChange={(event) => {
                const name = event.currentTarget.value;
                setOutputNames((current) => current.map((value, index) =>
                  index === selectedOutput ? name : value,
                ));
              }}
              autoComplete="off"
              className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
            />
          </label>
          {selectedExtension === "jpg" || selectedExtension === "jpeg" || selectedExtension === "png" ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-[#E1E8E4] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={selectedFile.url} alt={`Preview of ${selectedFilename}`} className="mx-auto max-h-[640px] max-w-full object-contain" />
            </div>
          ) : (
            <p className="mt-4 rounded-lg border border-[#E1E8E4] bg-white px-3 py-2 text-sm text-[#64746B]">
              This output format cannot be previewed in the browser.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href={selectedFile.url}
              download={selectedFilename}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#0F4C3A] bg-white px-5 py-3 text-sm font-bold text-[#0F4C3A] hover:bg-[#EAF3EE]"
            >
              <Download size={17} /> Download this image
            </a>
          </div>
          <label htmlFor="generated-zip-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
            ZIP filename
            <input
              id="generated-zip-filename"
              type="text"
              value={zipFilename}
              onBlur={(event) => setZipFilename(buildOutputFilename(event.currentTarget.value, result.name))}
              onChange={(event) => setZipFilename(event.currentTarget.value)}
              autoComplete="off"
              className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
            />
          </label>
          <button
            type="button"
            onClick={downloadZip}
            className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]"
          >
            <Download size={17} /> Download all as ZIP
          </button>
          {downloadError && <p role="alert" className="mt-3 text-sm text-[#B52F2F]">{downloadError}</p>}
        </>
      ) : (
        <>
          <p role="status" aria-live="polite" className="font-bold text-[#0B1F18]">
            {isDocxTextOutput
              ? "DOCX created successfully on your device."
              : isExcelTableOutput
                ? "Excel workbook (.xlsx) created successfully on your device."
                : "Output is ready to review."}
          </p>
          {result.previewMessage ? (
            <p role="status" className="mt-4 rounded-lg border border-[#E1E8E4] bg-white px-3 py-2 text-sm text-[#64746B]">
              {result.previewMessage}
            </p>
          ) : isDocxTextOutput ? (
            <p className="mt-1 text-sm text-[#64746B]">
              This document preserves extracted text, basic page structure, tables and embedded page images where supported; complex original layout may differ.
            </p>
          ) : null}
          {isExcelTableOutput && (
            <>
              <p className="mt-1 text-sm text-[#64746B]">
                Processed {extractionReport?.processedPages} of {extractionReport?.totalPages} PDF pages.
                {" "}Selectable-text pages: {extractionReport?.selectableTextPages};
                {" "}OCR pages: {extractionReport?.ocrPages}.
                {" "}Detected content: {extractionReport?.detectedContentTypes.join(", ") || "none"}.
              </p>
              <p className="mt-1 text-sm text-[#64746B]">
                {extractionReport?.tablesDetected} tables / {extractionReport?.tableRows} table rows;
                {" "}{extractionReport?.programmingProblems} identifiable programming problems / {extractionReport?.codeBlocks} code blocks;
                {" "}{extractionReport?.textBlocks} text blocks / {extractionReport?.listItems} list items;
                {" "}{extractionReport?.totalRecords} extracted content records.
                {" "}Column and content boundaries are inferred; review the source before relying on the output.
              </p>
              {!!extractionReport?.failedPages.length && (
                <p className="mt-1 text-sm text-[#B52F2F]">
                  Pages that could not be fully processed: {extractionReport.failedPages.join(", ")}.
                </p>
              )}
              {!!extractionReport?.lowConfidencePages.length && (
                <p className="mt-1 text-sm text-[#B52F2F]">
                  Pages needing review due to low-confidence or uncertain extraction: {extractionReport.lowConfidencePages.join(", ")}.
                </p>
              )}
            </>
          )}
          <label htmlFor="generated-output-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
            {isDocxTextOutput ? "DOCX filename" : isExcelTableOutput ? "Excel filename" : "Filename"}
            <input
              id="generated-output-filename"
              type="text"
              value={filename}
              onBlur={(event) => setFilename(buildOutputFilename(event.currentTarget.value, result.name))}
              onChange={(event) => setFilename(event.currentTarget.value)}
              autoComplete="off"
              className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
            />
          </label>
          {isDocxTextOutput ? (
            <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E1E8E4] bg-white p-4">
              <p className="mb-3 text-sm font-semibold text-[#0B1F18]">Extracted content preview</p>
              <pre className="whitespace-pre-wrap break-words text-sm text-[#0B1F18]">{result.previewText}</pre>
            </div>
          ) : isExcelTableOutput ? (
            <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E1E8E4] bg-white p-4">
              <p className="mb-3 text-sm font-semibold text-[#0B1F18]">Extracted workbook preview</p>
              {excelSheets.map((sheet) => (
                <section key={sheet.name} className="mt-4 first:mt-0">
                  <p className="mb-2 text-sm font-semibold text-[#0B1F18]">
                    {sheet.name} (showing {sheet.rows.length} of {sheet.totalRows} records)
                  </p>
                  <table className="min-w-full border-collapse text-left text-sm text-[#0B1F18]">
                    <thead>
                      <tr className="border-b border-[#E1E8E4]">
                        {sheet.headers.map((header, index) => (
                          <th key={index} className="whitespace-pre-wrap px-3 py-2 align-top font-semibold">{header}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.rows.map((row, rowIndex) => (
                        <tr key={rowIndex} className="border-b border-[#E1E8E4] last:border-b-0">
                          {sheet.headers.map((_, cellIndex) => (
                            <td key={cellIndex} className="whitespace-pre-wrap px-3 py-2 align-top">
                              {row[cellIndex] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              ))}
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-[#0B1F18]">Page-by-page processing report</summary>
                <table className="mt-2 min-w-full border-collapse text-left text-sm text-[#0B1F18]">
                  <thead>
                    <tr className="border-b border-[#E1E8E4]">
                      {["Page", "Source", "Content", "Tables / rows", "Code blocks", "Text blocks", "List items", "Review notes"].map((header) => (
                        <th key={header} className="whitespace-pre-wrap px-3 py-2 align-top font-semibold">{header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {extractionReport?.pages.map((page) => (
                      <tr key={page.pageNumber} className="border-b border-[#E1E8E4] last:border-b-0">
                        <td className="px-3 py-2 align-top">{page.pageNumber}</td>
                        <td className="px-3 py-2 align-top">{page.method}</td>
                        <td className="px-3 py-2 align-top">{page.contentTypes.join(", ")}</td>
                        <td className="px-3 py-2 align-top">{page.tablesDetected} / {page.tableRows}</td>
                        <td className="px-3 py-2 align-top">{page.codeBlocks}</td>
                        <td className="px-3 py-2 align-top">{page.textBlocks}</td>
                        <td className="px-3 py-2 align-top">{page.listItems}</td>
                        <td className="whitespace-pre-wrap px-3 py-2 align-top">
                          {[...page.notes, ...(!page.processed ? ["Page processing failed."] : []), ...(page.lowConfidence ? ["Low confidence; review against source."] : [])].join(" ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </div>
          ) : extension === "pptx" ? (
            <PowerPointSlidePreview key={result.url} src={result.url} />
          ) : extension === "pdf" && result.previewable !== false ? (
            <PdfPagePreview key={result.url} src={result.url} fileName={downloadableName} />
          ) : extension === "pdf" ? null
          : extension === "txt" || extension === "csv" ? (
            previewError ? (
              <p role="alert" className="mt-4 rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{previewError}</p>
            ) : !textPreviewLoaded ? (
              <p className="mt-4 rounded-lg border border-[#E1E8E4] bg-white px-3 py-2 text-sm text-[#64746B]">Loading output preview...</p>
            ) : (
              <div className="mt-4 max-h-[640px] overflow-auto rounded-xl border border-[#E1E8E4] bg-white p-4">
                <pre className="whitespace-pre-wrap break-words text-sm text-[#0B1F18]">{textPreview}</pre>
              </div>
            )
          ) : extension === "jpg" || extension === "jpeg" || extension === "png" ? (
            <div className="mt-4 overflow-hidden rounded-xl border border-[#E1E8E4] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.url} alt={`Preview of ${downloadableName}`} className="mx-auto max-h-[640px] max-w-full object-contain" />
            </div>
          ) : extension !== "zip" ? (
            <p className="mt-4 rounded-lg border border-[#E1E8E4] bg-white px-3 py-2 text-sm text-[#64746B]">
              This output format cannot be previewed in the browser.
            </p>
          ) : null}
          <a
            href={result.url}
            download={downloadableName}
            className="mt-4 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]"
          >
            <Download size={17} /> {isDocxTextOutput ? "Download DOCX" : isExcelTableOutput ? "Download Excel (.xlsx)" : "Download"}
          </a>
        </>
      )}
    </div>
  );
}
