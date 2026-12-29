"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ChevronRight, Download, RotateCcw, Upload, X } from "lucide-react";
import type { PdfTool } from "@/lib/tools";
import SiteLogo from "@/components/SiteLogo";
import {
  PDF_FILE_HANDOFF_HASH,
  clearPdfFileHandoffMarker,
  markPdfFileHandoff,
  usePdfFileHandoff,
  usePdfFileHandoffMarker,
} from "@/components/PdfFileHandoffProvider";
import {
  buildPdfDownloadFilename,
  validateFiles,
} from "@/lib/pdf-validation";
import { MAX_HTML_FILE_SIZE } from "@/lib/html-to-pdf";
import { MAX_EXCEL_FILE_SIZE } from "@/lib/excel-to-pdf-types";
import {
  buildSplitPdfFilename,
  buildSplitZipFilename,
  createSplitPdfZip,
  processPdfTool,
  processSplitPdf,
  type DownloadResult,
  type SplitPdfResult,
} from "@/lib/pdf-tools";
import PdfPagePreview from "@/components/PdfPagePreview";
import GeneratedResultReview from "@/components/GeneratedResultReview";
import {
  completeUsageOperation,
  reserveUsageOperation,
  refundUsageOperation,
} from "@/lib/usage-accounting";

type Props = { tool: PdfTool };

function formatExactFileSize(bytes: number) {
  const formattedSize = bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(2)} KB`;
  return `${formattedSize} (${bytes.toLocaleString()} bytes)`;
}

function formatSizeDifference(bytes: number) {
  const magnitude = Math.abs(bytes);
  const formattedSize = magnitude < 1024
    ? `${magnitude.toLocaleString()} bytes`
    : formatExactFileSize(magnitude);
  return bytes < 0 ? `-${formattedSize}` : formattedSize;
}

export default function ToolWorkspace({ tool }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  const { handoff, clearHandoff } = usePdfFileHandoff();
  const handoffHash = usePdfFileHandoffMarker();
  const incomingFiles = handoff?.toolSlug === tool.slug ? handoff.files : [];
  const incomingValidationError = incomingFiles.length > 0
    ? validateFiles(incomingFiles, tool.acceptedTypes, tool.multiple)
    : null;
  const [files, setFiles] = useState<File[]>(() =>
    incomingValidationError ? [] : incomingFiles,
  );
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState(() =>
    incomingValidationError
      ? `The selected PDFs could not be used. ${incomingValidationError} Please select them again.`
      : "",
  );
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<DownloadResult | null>(null);
  const [compressionOutputSize, setCompressionOutputSize] = useState<{
    url: string;
    size?: number;
    error?: string;
  } | null>(null);
  const [splitResult, setSplitResult] = useState<SplitPdfResult | null>(null);
  const [splitOutputNames, setSplitOutputNames] = useState<string[]>([]);
  const [selectedSplitOutput, setSelectedSplitOutput] = useState(0);
  const [splitZipName, setSplitZipName] = useState("split-pdfs.zip");
  const [mergeFileName, setMergeFileName] = useState("merged-document");
  const [optionText, setOptionText] = useState("");
  const [pages, setPages] = useState("");
  const [rotation, setRotation] = useState("90");
  const [cropMargin, setCropMargin] = useState("36");
  const [compressionLevel, setCompressionLevel] = useState<"high" | "balanced" | "low">("balanced");
  const [signPage, setSignPage] = useState("");
  const [signX, setSignX] = useState("72");
  const [signY, setSignY] = useState("72");
  const [signScale, setSignScale] = useState("28");
  const [sourceLanguage, setSourceLanguage] = useState("en");
  const [targetLanguage, setTargetLanguage] = useState("bn");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [signatureUrl, setSignatureUrl] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const signatureCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const isMergeTool = tool.slug === "merge-pdf";
  const isSplitTool = tool.slug === "split-pdf";
  const isCompressTool = tool.slug === "compress-pdf";
  const handoffUnavailable = handoffHash === PDF_FILE_HANDOFF_HASH && files.length === 0;

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
      result?.outputs?.forEach((output) => URL.revokeObjectURL(output.url));
    };
  }, [result]);

  useEffect(() => {
    if (!isCompressTool || !result) return;
    let active = true;
    void fetch(result.url)
      .then((response) => {
        if (!response.ok) throw new Error("The generated PDF size could not be read.");
        return response.blob();
      })
      .then((blob) => {
        if (active) setCompressionOutputSize({ url: result.url, size: blob.size });
      })
      .catch(() => {
        if (active) {
          setCompressionOutputSize({
            url: result.url,
            error: "The generated PDF size could not be read.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isCompressTool, result]);

  useEffect(() => {
    return () => {
      splitResult?.outputs.forEach((output) => URL.revokeObjectURL(output.url));
    };
  }, [splitResult]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (handoff?.toolSlug === tool.slug) clearHandoff();
  }, [clearHandoff, handoff, tool.slug]);

  function addFiles(nextFiles: File[]) {
    if (nextFiles.length === 0 || processingRef.current) return;
    const validationError = validateFiles(nextFiles, tool.acceptedTypes, tool.multiple);
    if (validationError) {
      setError(validationError);
      return;
    }
    markPdfFileHandoff();
    clearHandoff();
    setError("");
    setResult(null);
    setSplitResult(null);
    setSplitOutputNames([]);
    setSelectedSplitOutput(0);
    setStatus("");
    if (isMergeTool) {
      setFiles((current) => [...current, ...nextFiles]);
    } else {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const firstFile = nextFiles[0];
      setPreviewUrl(firstFile && (firstFile.type === "application/pdf" || firstFile.type.startsWith("image/"))
        ? URL.createObjectURL(firstFile)
        : "");
      setFiles(tool.multiple ? nextFiles : [nextFiles[0]]);
    }
  }

  function openFilePicker() {
    if (!inputRef.current || processingRef.current) return;
    inputRef.current.value = "";
    inputRef.current.click();
  }

  function removeFile(index: number) {
    if (processingRef.current) return;
    const nextFiles = files.filter((_, fileIndex) => fileIndex !== index);
    setFiles(nextFiles);
    setResult(null);
    setSplitResult(null);
    setSplitOutputNames([]);
    setSelectedSplitOutput(0);
    setStatus("");
    setProgress(0);
    setError("");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const firstFile = nextFiles[0];
    setPreviewUrl(firstFile && (firstFile.type === "application/pdf" || firstFile.type.startsWith("image/"))
      ? URL.createObjectURL(firstFile)
      : "");
  }

  function reset() {
    if (processingRef.current) return;
    clearPdfFileHandoffMarker();
    clearHandoff();
    if (result?.url) URL.revokeObjectURL(result.url);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setFiles([]);
    setResult(null);
    setSplitResult(null);
    setSplitOutputNames([]);
    setSelectedSplitOutput(0);
    setSplitZipName("split-pdfs.zip");
    setError("");
    setStatus("");
    setProgress(0);
    setOptionText("");
    setPages("");
    setRotation("90");
    setCropMargin("36");
    setCompressionLevel("balanced");
    setSignPage("");
    setSignX("72");
    setSignY("72");
    setSignScale("28");
    setSourceLanguage("en");
    setTargetLanguage("bn");
    setPassword("");
    setConfirmPassword("");
    setSignatureUrl("");
    setMergeFileName("merged-document");
    if (inputRef.current) inputRef.current.value = "";
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function beginSignature(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) return;
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    context.beginPath();
    context.moveTo(event.clientX - rect.left, event.clientY - rect.top);
  }

  function drawSignature(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    context.lineWidth = 2;
    context.lineCap = "round";
    context.strokeStyle = "#0B1F18";
    context.lineTo(event.clientX - rect.left, event.clientY - rect.top);
    context.stroke();
  }

  function finishSignature() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = signatureCanvasRef.current;
    if (canvas) setSignatureUrl(canvas.toDataURL("image/png"));
  }

  function clearSignature() {
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      setSignatureUrl("");
    }
  }

  async function process() {
    if (processingRef.current) return;
    clearHandoff();
    setError("");
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);
    setSplitResult(null);
    setSplitOutputNames([]);
    setSelectedSplitOutput(0);
    if (tool.status === "unsupported") {
      setError("This tool is not available yet because it requires a capability that is not safely implementable with the current browser-only engine.");
      return;
    }
    if (tool.slug === "html-to-pdf" && files.some((file) => file.size > MAX_HTML_FILE_SIZE)) {
      setError("This HTML file is too large to process. Choose a smaller file and try again.");
      return;
    }
    if (tool.slug === "excel-to-pdf" && files.some((file) => file.size > MAX_EXCEL_FILE_SIZE)) {
      setError("This workbook is too large to process. Choose a smaller file and try again.");
      return;
    }
    if (tool.slug === "merge-pdf" && files.length < 2) {
      setError("Select at least two PDF files to merge.");
      return;
    }
    if (tool.slug === "protect-pdf" && password !== confirmPassword) {
      setError("The password and confirmation do not match.");
      return;
    }
    const validationError = validateFiles(files, tool.acceptedTypes, tool.multiple);
    if (validationError) {
      setError(validationError);
      return;
    }

    let usageOperation:
      | Awaited<ReturnType<typeof reserveUsageOperation>>
      | undefined;
    let processingSucceeded = false;
    try {
      processingRef.current = true;
      setIsProcessing(true);
      setStatus(tool.slug === "merge-pdf" ? "Preparing to merge PDFs on your device..." : "Processing on your device...");
      setProgress(5);

      usageOperation = await reserveUsageOperation(
        tool.slug,
        tool.name,
        files[0]?.name,
      );

      if (isSplitTool) {
        const file = files[0];
        if (!file) throw new Error("Please select a file.");
        const processed = await processSplitPdf(file, pages, setProgress, setStatus);
        processingSucceeded = true;
        setSplitResult(processed);
        setSplitOutputNames(processed.outputs.map((output) => output.name));
        setSplitZipName(processed.zipName);
      } else {
        const processed = await processPdfTool(tool, files, {
          text: tool.slug === "sign-pdf" ? (signatureUrl || optionText) : optionText,
          pages,
          rotation,
          cropMargin,
          compressionLevel,
          signPage,
          signX,
          signY,
          signScale,
          sourceLanguage,
          targetLanguage,
          password,
          confirmPassword,
          onProgress: setProgress,
          onStatus: setStatus,
        });
        processingSucceeded = true;
        setResult(processed);
      }
      setProgress(100);
      setStatus(isMergeTool ? "Merged PDF ready for preview" : isSplitTool ? "Split PDFs ready for preview" : "Ready to download");
      if (isMergeTool) setMergeFileName("merged-document");
    } catch (cause) {
      if (!processingSucceeded && usageOperation) {
        const refunded = await refundUsageOperation(
          usageOperation,
          tool.slug,
          tool.name,
          files[0]?.name,
        );
        if (!refunded) {
          setError(
            `${cause instanceof Error ? cause.message : "The file could not be processed."} The failed usage reservation could not be refunded or verified.`,
          );
          setProgress(0);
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
      setError(cause instanceof Error ? cause.message : "The file could not be processed.");
    } finally {
      if (processingSucceeded && usageOperation) {
        try {
          await completeUsageOperation(
            usageOperation,
            tool.slug,
            tool.name,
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

  async function downloadSplitZip() {
    if (!splitResult) return;
    try {
      const archive = await createSplitPdfZip(
        splitResult.outputs.map((output, index) => ({
          name: buildSplitPdfFilename(splitOutputNames[index] ?? output.name, output.name),
          blob: output.blob,
        })),
        splitZipName,
      );
      const anchor = document.createElement("a");
      anchor.href = archive.url;
      anchor.download = archive.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(archive.url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The split PDFs could not be downloaded.");
    }
  }

  const accepts = tool.acceptedTypes
    .filter((value) => value.startsWith("."))
    .join(",");
  const visibleError = error || (handoffUnavailable
    ? "Your previously selected PDFs are no longer available, for example after a refresh. Please choose them again."
    : "");
  const compressionOriginalFile = isCompressTool ? files[0] : undefined;
  const currentCompressionOutput = result && compressionOutputSize?.url === result.url
    ? compressionOutputSize
    : null;
  const inputImagePreview = previewUrl && files[0]?.type !== "application/pdf" ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={previewUrl} alt={`Preview of ${files[0]?.name ?? "selected image"}`} className="mx-auto max-h-[420px] w-auto object-contain" />
  ) : null;
  const spaceSaved = compressionOriginalFile && currentCompressionOutput?.size !== undefined
    ? compressionOriginalFile.size - currentCompressionOutput.size
    : null;
  const compressionPercentage = spaceSaved !== null && compressionOriginalFile?.size
    ? (spaceSaved / compressionOriginalFile.size) * 100
    : null;

  return (
    <main className="bg-[#F8FAF9]">
      <section className="border-b border-[#E1E8E4] bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <SiteLogo />
            <div className="flex items-center gap-2 text-sm text-[#64746B]">
              <Link href="/tools" className="hover:text-[#0F4C3A]">All Tools</Link>
              <ChevronRight size={15} />
              <span className="font-medium text-[#0F4C3A]">{tool.name}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#0F4C3A]">{tool.category}</p>
              <h1 className="text-3xl font-bold tracking-tight text-[#0B1F18] sm:text-4xl">{tool.name}</h1>
              <p className="mt-3 max-w-2xl text-[#64746B]">{tool.description}</p>
            </div>
            {tool.status === "unsupported" && (
              <span className="rounded-full bg-[#FDECEC] px-3 py-1.5 text-xs font-bold text-[#B52F2F]">
                Not yet available
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1240px] px-5 py-10 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
          <div className="rounded-2xl border border-[#E1E8E4] bg-white p-5 shadow-sm sm:p-7">
            {files.length === 0 ? (
              <button
                type="button"
                onClick={openFilePicker}
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  addFiles(Array.from(event.dataTransfer.files));
                }}
                className={`flex min-h-72 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 text-center transition ${dragging ? "border-[#0F4C3A] bg-[#EAF3EE]" : "border-[#B9D2C4] bg-[#F9FBF9] hover:border-[#0F4C3A]"}`}
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#EAF3EE]">
                  <Upload className="h-8 w-8 text-[#0F4C3A]" />
                </div>
                <span className="mt-5 text-lg font-bold text-[#0B1F18]">Choose or drop {tool.acceptedTypes.some((t) => t.includes("pdf")) ? "PDF" : "files"} here</span>
                <span className="mt-2 text-sm text-[#64746B]">
                  {tool.slug === "merge-pdf"
                    ? "Select multiple PDFs to combine."
                    : "Select a file to get started."}
                </span>
              </button>
            ) : (
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="font-bold text-[#0B1F18]">
                    {tool.slug === "merge-pdf" ? `Selected PDFs (${files.length})` : "Selected files"}
                  </h2>
                  <button type="button" disabled={isProcessing} onClick={reset} className="inline-flex items-center gap-2 text-sm font-semibold text-[#64746B] hover:text-[#D64545] disabled:opacity-50">
                    <X size={16} /> Remove all
                  </button>
                </div>
                <div className="space-y-2">
                  {files.map((file, index) => (
                    <div key={`${file.name}-${file.size}-${file.lastModified}-${index}`} className="flex items-center justify-between rounded-xl border border-[#E1E8E4] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B1F18]">
                          {isCompressTool ? `Original PDF: ${file.name}` : file.name}
                        </p>
                        <p className="mt-1 text-xs text-[#64746B]">
                          {isCompressTool
                            ? `Original Size: ${formatExactFileSize(file.size)}`
                            : file.size >= 1024 * 1024
                              ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                              : `${(file.size / 1024).toFixed(1)} KB`}
                        </p>
                      </div>
                      <button type="button" disabled={isProcessing} aria-label={`Remove ${file.name}`} onClick={() => removeFile(index)} className="rounded-lg p-2 text-[#64746B] hover:bg-[#FDECEC] hover:text-[#D64545] disabled:opacity-50">
                        <X size={17} />
                      </button>
                    </div>
                  ))}
                </div>
                {tool.multiple && (
                  <button type="button" disabled={isProcessing} onClick={openFilePicker} className="mt-4 rounded-lg border border-[#E1E8E4] px-4 py-2.5 text-sm font-semibold text-[#0F4C3A] hover:bg-[#EAF3EE] disabled:opacity-50">
                    {tool.slug === "merge-pdf" ? "Add Another File" : "Add another file"}
                  </button>
                )}
                {previewUrl && tool.slug !== "merge-pdf" && (
                  files[0].type === "application/pdf" ? (
                    <PdfPagePreview key={previewUrl} src={previewUrl} fileName={files[0].name} />
                  ) : (
                    <div className="mt-5 overflow-hidden rounded-xl border border-[#E1E8E4] bg-[#F8FAF9]">
                      {inputImagePreview}
                    </div>
                  )
                )}
              </div>
            )}

            <input
              ref={inputRef}
              type="file"
              accept={accepts}
              multiple={tool.multiple}
              disabled={isProcessing}
              className="hidden"
              onChange={(event) => {
                const selectedFiles = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                addFiles(selectedFiles);
              }}
            />

            {visibleError && (
              <div role="alert" className="mt-5 rounded-xl border border-[#F2CACA] bg-[#FFF4F4] px-4 py-3 text-sm font-medium text-[#B52F2F]">{visibleError}</div>
            )}

            {status && (
              <div className="mt-5" aria-live="polite">
                <div className="mb-2 flex justify-between text-sm">
                  <span className="font-medium text-[#0B1F18]">{status}</span>
                  <span className="text-[#64746B]">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#E1E8E4]">
                  <div className="h-full rounded-full bg-[#168653] transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            {result && tool.slug === "merge-pdf" && (
              <div className="mt-5 rounded-xl border border-[#BFDCCB] bg-[#F0F8F3] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#0B1F18]">Merged PDF is ready to review</p>
                    <p className="mt-1 text-xs text-[#64746B]">{buildPdfDownloadFilename(mergeFileName)}</p>
                  </div>
                  <a href={result.url} download={buildPdfDownloadFilename(mergeFileName)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]">
                    <Download size={17} /> Download PDF
                  </a>
                </div>
                <label htmlFor="merge-output-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  File Name
                  <input
                    id="merge-output-filename"
                    type="text"
                    value={mergeFileName}
                    onChange={(event) => setMergeFileName(event.currentTarget.value)}
                    autoComplete="off"
                    className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
                  />
                </label>
                <PdfPagePreview key={result.url} src={result.url} fileName={buildPdfDownloadFilename(mergeFileName)} />
                <button
                  type="button"
                  onClick={() => {
                    if (result.url) URL.revokeObjectURL(result.url);
                    setResult(null);
                    setStatus("");
                    setProgress(0);
                  }}
                  className="mt-3 rounded-lg border border-[#E1E8E4] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F4C3A] hover:bg-[#EAF3EE]"
                >
                  Return to selected files
                </button>
              </div>
            )}

            {splitResult && isSplitTool && splitResult.outputs[selectedSplitOutput] && (
              <div className="mt-5 rounded-xl border border-[#BFDCCB] bg-[#F0F8F3] p-4">
                <p className="font-bold text-[#0B1F18]">Split PDFs ready to review</p>
                <p className="mt-1 text-xs text-[#64746B]">
                  {splitResult.outputs.length} output {splitResult.outputs.length === 1 ? "PDF" : "PDFs"} created on your device.
                </p>
                <label htmlFor="split-preview-output" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  Preview
                  <select
                    id="split-preview-output"
                    value={selectedSplitOutput}
                    onChange={(event) => setSelectedSplitOutput(Number(event.currentTarget.value))}
                    className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                  >
                    {splitResult.outputs.map((output, index) => (
                      <option key={`${output.name}-${index}`} value={index}>
                        {buildSplitPdfFilename(splitOutputNames[index] ?? "", output.name)} — {output.pageCount} {output.pageCount === 1 ? "page" : "pages"}
                      </option>
                    ))}
                  </select>
                </label>
                <label htmlFor="split-output-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  Filename
                  <input
                    id="split-output-filename"
                    type="text"
                    value={splitOutputNames[selectedSplitOutput] ?? ""}
                    onBlur={(event) => {
                      const name = buildSplitPdfFilename(
                        event.currentTarget.value,
                        splitResult.outputs[selectedSplitOutput].name,
                      );
                      setSplitOutputNames((current) => current.map((value, index) =>
                        index === selectedSplitOutput ? name : value,
                      ));
                    }}
                    onChange={(event) => {
                      const name = event.currentTarget.value;
                      setSplitOutputNames((current) => current.map((value, index) =>
                        index === selectedSplitOutput ? name : value,
                      ));
                    }}
                    autoComplete="off"
                    className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
                  />
                </label>
                <PdfPagePreview
                  key={splitResult.outputs[selectedSplitOutput].url}
                  src={splitResult.outputs[selectedSplitOutput].url}
                  fileName={buildSplitPdfFilename(splitOutputNames[selectedSplitOutput] ?? "", splitResult.outputs[selectedSplitOutput].name)}
                />
                <div className="mt-4 flex flex-wrap gap-3">
                  <a
                    href={splitResult.outputs[selectedSplitOutput].url}
                    download={buildSplitPdfFilename(splitOutputNames[selectedSplitOutput] ?? "", splitResult.outputs[selectedSplitOutput].name)}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]"
                  >
                    <Download size={17} /> Download this PDF
                  </a>
                  <button
                    type="button"
                    onClick={downloadSplitZip}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#0F4C3A] bg-white px-5 py-3 text-sm font-bold text-[#0F4C3A] hover:bg-[#EAF3EE]"
                  >
                    <Download size={17} /> {splitResult.outputs.length > 1 ? "Download all as ZIP" : "Download as ZIP"}
                  </button>
                </div>
                <label htmlFor="split-zip-filename" className="mt-4 block text-sm font-semibold text-[#0B1F18]">
                  ZIP filename
                  <input
                    id="split-zip-filename"
                    type="text"
                    value={splitZipName}
                    onBlur={(event) => setSplitZipName(buildSplitZipFilename(event.currentTarget.value))}
                    onChange={(event) => setSplitZipName(event.currentTarget.value)}
                    autoComplete="off"
                    className="mt-2 w-full rounded-lg border border-[#D9E3DE] bg-white px-3 py-2.5 font-normal text-[#0B1F18] outline-none focus:border-[#0F4C3A] focus:ring-2 focus:ring-[#0F4C3A]/10"
                  />
                  <span className="mt-1 block text-xs font-normal text-[#64746B]">
                    Downloads as {buildSplitZipFilename(splitZipName)}
                  </span>
                  <span className="mt-1 block text-xs font-normal text-[#64746B]">
                    Duplicate PDF filenames in a ZIP are numbered so every output is included.
                  </span>
                </label>
              </div>
            )}

            {result && tool.slug !== "merge-pdf" && tool.slug !== "split-pdf" && (
              <GeneratedResultReview key={result.url} result={result} />
            )}
            {result && isCompressTool && compressionOriginalFile && (
              <div className="mt-5 rounded-xl border border-[#BFDCCB] bg-[#F0F8F3] p-4">
                <p className="font-bold text-[#0B1F18]">Compressed PDF: {result.name}</p>
                {currentCompressionOutput?.size === undefined ? (
                  <p role={currentCompressionOutput?.error ? "alert" : "status"} className="mt-2 text-sm text-[#64746B]">
                    {currentCompressionOutput?.error ?? "Reading the generated PDF size..."}
                  </p>
                ) : (
                  <>
                    <dl className="mt-3 space-y-2 text-sm text-[#0B1F18]">
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt>Original Size</dt>
                        <dd>{formatExactFileSize(compressionOriginalFile.size)}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt>Compressed Size</dt>
                        <dd>{formatExactFileSize(currentCompressionOutput.size)}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt>Space Saved</dt>
                        <dd>{formatSizeDifference(spaceSaved ?? 0)}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt>Compression Percentage</dt>
                        <dd>{compressionPercentage?.toFixed(2) ?? "0.00"}%</dd>
                      </div>
                    </dl>
                    {spaceSaved !== null && spaceSaved <= 0 && (
                      <p role="status" className="mt-3 text-sm font-semibold text-[#77551D]">
                        {spaceSaved === 0
                          ? "No size reduction was achieved; the compressed PDF is the same size as the original."
                          : `No size reduction was achieved; the compressed PDF is ${formatSizeDifference(-spaceSaved)} larger than the original.`}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-[#E1E8E4] bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-[#0B1F18]">Options</h2>
            {["merge-pdf", "jpg-to-pdf", "pdf-to-jpg", "split-pdf", "delete-pdf-pages", "extract-pdf-pages", "rotate-pdf", "edit-pdf", "watermark-pdf", "page-numbers", "crop-pdf", "compress-pdf", "repair-pdf", "pdf-forms", "scan-to-pdf", "sign-pdf", "organize-pdf", "ai-summarizer", "pdf-to-word", "pdf-to-powerpoint", "pdf-to-excel", "html-to-pdf", "word-to-pdf", "translate-pdf", "protect-pdf", "unlock-pdf"].includes(tool.slug) && (
              <div className="mt-5 space-y-4">
                {tool.slug === "compress-pdf" && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    Compression level
                    <select value={compressionLevel} onChange={(event) => setCompressionLevel(event.currentTarget.value as "high" | "balanced" | "low")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                      <option value="high">High compression (smaller, lower quality)</option>
                      <option value="balanced">Balanced</option>
                      <option value="low">Low compression (larger, higher quality)</option>
                    </select>
                  </label>
                )}
                {tool.slug === "translate-pdf" && (
                  <div className="grid gap-3">
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Source language
                      <select value={sourceLanguage} onChange={(event) => setSourceLanguage(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="en">English</option>
                        <option value="bn">Bangla</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Target language
                      <select value={targetLanguage} onChange={(event) => setTargetLanguage(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="bn">Bangla</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <p className="rounded-lg bg-[#FFF7E8] p-3 text-xs leading-5 text-[#77551D]">
                      Uses an on-device browser Translation API only when your browser exposes one. No PDF text or file is sent to a server.
                    </p>
                  </div>
                )}
                {["delete-pdf-pages", "extract-pdf-pages", "split-pdf", "organize-pdf"].includes(tool.slug) && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    {tool.slug === "organize-pdf" ? "Desired page order" : "Page numbers"}
                    <input value={pages} onChange={(event) => setPages(event.target.value)} placeholder={tool.slug === "organize-pdf" ? "e.g. 3,1-2" : "e.g. 1,3-5"} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                  </label>
                )}
                {tool.slug === "rotate-pdf" && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    Rotation
                    <select value={rotation} onChange={(event) => setRotation(event.target.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                      <option value="90">90 degrees clockwise</option>
                      <option value="180">180 degrees</option>
                      <option value="270">270 degrees clockwise</option>
                    </select>
                  </label>
                )}
                {tool.slug === "crop-pdf" && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    Margin to crop (points)
                    <input type="number" min="0" max="300" step="1" value={cropMargin} onChange={(event) => setCropMargin(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                  </label>
                )}
                {tool.slug === "protect-pdf" && (
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Password (at least 8 characters)
                      <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} minLength={8} required className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Confirm password
                      <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.currentTarget.value)} minLength={8} required className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                    </label>
                    <p className="text-xs leading-5 text-[#64746B]">AES-256 encryption runs locally. PDF permission restrictions are advisory; use a password to prevent opening.</p>
                  </>
                )}
                {tool.slug === "unlock-pdf" && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    Existing PDF password
                    <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} required className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                  </label>
                )}
                {["edit-pdf", "watermark-pdf", "page-numbers", "pdf-forms", "word-to-pdf", "ai-summarizer", "sign-pdf"].includes(tool.slug) && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    {tool.slug === "edit-pdf"
                      ? "Text to add"
                      : tool.slug === "watermark-pdf"
                        ? "Watermark text"
                        : tool.slug === "ai-summarizer"
                          ? "Summary sentence count"
                          : tool.slug === "pdf-forms"
                            ? "Field values as JSON"
                            : tool.slug === "sign-pdf"
                              ? "Typed signature fallback"
                              : "Content"}
                    <textarea value={optionText} onChange={(event) => setOptionText(event.target.value)} rows={4} placeholder={tool.slug === "ai-summarizer" ? "e.g. 5" : tool.slug === "pdf-forms" ? '{"Name":"Afsana","Email":"..."}' : tool.slug === "sign-pdf" ? "Signed by..." : ""} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
                  </label>
                )}
                {tool.slug === "sign-pdf" && (
                  <div>
                    <p className="text-sm font-semibold text-[#0B1F18]">Draw your signature</p>
                    <canvas
                      ref={signatureCanvasRef}
                      width={600}
                      height={280}
                      onPointerDown={beginSignature}
                      onPointerMove={drawSignature}
                      onPointerUp={finishSignature}
                      onPointerLeave={finishSignature}
                      className="mt-2 h-32 w-full touch-none rounded-lg border border-[#D9E3DE] bg-white"
                      aria-label="Signature drawing canvas"
                    />
                    <button type="button" onClick={clearSignature} className="mt-2 text-xs font-bold text-[#64746B] hover:text-[#D64545]">
                      Clear signature
                    </button>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-[#0B1F18]">Page (blank = last)
                        <input type="number" min="1" value={signPage} onChange={(event) => setSignPage(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">Scale %
                        <input type="number" min="10" max="100" value={signScale} onChange={(event) => setSignScale(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">Horizontal position
                        <input type="number" value={signX} onChange={(event) => setSignX(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">Vertical position
                        <input type="number" value={signY} onChange={(event) => setSignY(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[#64746B]">This creates a visible signature image only, not a certificate-backed digital signature.</p>
                  </div>
                )}
              </div>
            )}

            {tool.status === "unsupported" && (
              <p className="mt-5 rounded-lg bg-[#FDECEC] p-3 text-xs leading-5 text-[#963535]">
                This conversion or operation is not offered with a fake result. No file will be uploaded or sent to a third-party API.
              </p>
            )}

            {tool.slug === "merge-pdf" && (
              <p className="mt-4 text-xs leading-5 text-[#64746B]">
                Larger combined selections may exceed available browser memory.
              </p>
            )}

            <button type="button" disabled={files.length === 0 || isProcessing} onClick={process} className="mt-6 w-full rounded-lg bg-[#0F4C3A] px-5 py-3.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 hover:bg-[#0B3D2E]">
              {isMergeTool && isProcessing ? "Merging PDFs..." : isSplitTool && isProcessing ? "Splitting PDF..." : tool.status === "unsupported" ? "Check availability" : `Process ${tool.name}`}
            </button>
            {files.length > 0 && (
              <button type="button" disabled={isProcessing} onClick={reset} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-[#64746B] hover:bg-[#EAF3EE] disabled:opacity-50">
                <RotateCcw size={16} /> Reset
              </button>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}
