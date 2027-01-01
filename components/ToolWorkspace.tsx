"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { ChevronDown, ChevronRight, ChevronUp, Download, RotateCcw, Upload, X } from "lucide-react";
import type { PdfTool } from "@/lib/tools";
import SiteLogo from "@/components/SiteLogo";
import ToolsHeader from "@/components/ToolsHeader";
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
  checkBrowserTranslationAvailability,
  createSplitPdfZip,
  processPdfTool,
  processSplitPdf,
  type DownloadResult,
  type SplitPdfResult,
} from "@/lib/pdf-tools";
import PdfPagePreview, { type EditPdfOverlay } from "@/components/PdfPagePreview";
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

function languageName(code: string) {
  return code === "bn" ? "Bangla" : "English";
}

function languagePairLabel(sourceLanguage: string, targetLanguage: string) {
  return `${languageName(sourceLanguage)} ↔ ${languageName(targetLanguage)}`;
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
  const [editOverlays, setEditOverlays] = useState<EditPdfOverlay[]>([]);
  const [selectedEditOverlayId, setSelectedEditOverlayId] = useState("");
  const [editPageNumber, setEditPageNumber] = useState(1);
  const [editPageCount, setEditPageCount] = useState(0);
  const [editFontSize, setEditFontSize] = useState("12");
  const [editColor, setEditColor] = useState("17201C");
  const [editFont, setEditFont] = useState<"helvetica" | "times" | "courier">("helvetica");
  const [editAlign, setEditAlign] = useState<"left" | "center" | "right">("left");
  const [summarySentenceCount, setSummarySentenceCount] = useState("5");
  const [summaryMode, setSummaryMode] = useState<"smart" | "extractive">("smart");
  const [copyStatus, setCopyStatus] = useState("");
  const [pages, setPages] = useState("");
  const [splitPages, setSplitPages] = useState("");
  const [pdfToJpgPages, setPdfToJpgPages] = useState("");
  const [pdfToJpgQuality, setPdfToJpgQuality] = useState<"low" | "medium" | "high">("medium");
  const [pdfToJpgDpi, setPdfToJpgDpi] = useState("150");
  const [jpgToPdfPageSize, setJpgToPdfPageSize] = useState<"a4" | "letter" | "legal" | "fit">("a4");
  const [jpgToPdfOrientation, setJpgToPdfOrientation] = useState<"portrait" | "landscape" | "auto">("portrait");
  const [jpgToPdfMargin, setJpgToPdfMargin] = useState<"none" | "small" | "medium" | "large">("small");
  const [rotation, setRotation] = useState("90");
  const [rotatePages, setRotatePages] = useState("");
  const [cropMargin, setCropMargin] = useState("36");
  const [compressionLevel, setCompressionLevel] = useState<"high" | "balanced" | "low">("balanced");
  const [signPage, setSignPage] = useState("");
  const [signX, setSignX] = useState("72");
  const [signY, setSignY] = useState("72");
  const [signScale, setSignScale] = useState("28");
  const [signColor, setSignColor] = useState("#000000");
  const [sourceLanguage, setSourceLanguage] = useState("en");
  const [targetLanguage, setTargetLanguage] = useState("bn");
  const [translationError, setTranslationError] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [signatureUrl, setSignatureUrl] = useState("");
  const [signatureImageDimensions, setSignatureImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [signPreviewPageCount, setSignPreviewPageCount] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const signatureCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const isMergeTool = tool.slug === "merge-pdf";
  const isAppendFilesTool = isMergeTool || tool.slug === "jpg-to-pdf";
  const isSplitTool = tool.slug === "split-pdf";
  const isCompressTool = tool.slug === "compress-pdf";
  const handoffUnavailable = handoffHash === PDF_FILE_HANDOFF_HASH && files.length === 0;

  async function copySummary() {
    if (!result?.url) return;
    setCopyStatus("");
    try {
      const response = await fetch(result.url);
      if (!response.ok) throw new Error("The summary could not be read.");
      const text = await response.text();
      await navigator.clipboard.writeText(text);
      setCopyStatus("Summary copied.");
    } catch {
      setCopyStatus("The summary could not be copied.");
    }
  }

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
      if (splitResult?.combined.url) URL.revokeObjectURL(splitResult.combined.url);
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
    setEditOverlays([]);
    setSelectedEditOverlayId("");
    setEditPageNumber(1);
    setEditPageCount(0);
    setStatus("");
    if (isAppendFilesTool) {
      setFiles((current) => [...current, ...nextFiles]);
      if (tool.slug === "jpg-to-pdf" && !previewUrl) {
        const firstFile = nextFiles[0];
        setPreviewUrl(firstFile && firstFile.type.startsWith("image/")
          ? URL.createObjectURL(firstFile)
          : "");
      }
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
    setEditOverlays([]);
    setSelectedEditOverlayId("");
    setEditPageNumber(1);
    setEditPageCount(0);
    setStatus("");
    setProgress(0);
    setError("");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const firstFile = nextFiles[0];
    setPreviewUrl(firstFile && (firstFile.type === "application/pdf" || firstFile.type.startsWith("image/"))
      ? URL.createObjectURL(firstFile)
      : "");
  }

  function moveFile(index: number, direction: -1 | 1) {
    if (processingRef.current) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= files.length) return;
    setFiles((current) => {
      const next = [...current];
      const item = next[index];
      if (!item) return current;
      next.splice(index, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
    setResult(null);
    setError("");
    setStatus("");
    setProgress(0);
  }

  function moveFileTo(index: number, targetIndex: number) {
    if (processingRef.current || index === targetIndex) return;
    if (targetIndex < 0 || targetIndex >= files.length) return;
    setFiles((current) => {
      const next = [...current];
      const item = next[index];
      if (!item) return current;
      next.splice(index, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
    setResult(null);
    setError("");
    setStatus("");
    setProgress(0);
  }

  function reset() {
    if (processingRef.current) return;
    clearPdfFileHandoffMarker();
    clearHandoff();
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);
    setSplitResult(null);
    setSplitOutputNames([]);
    setSelectedSplitOutput(0);
    setSplitZipName("split-pdfs.zip");
    setError("");
    setStatus("");
    setProgress(0);
    setOptionText("");
    setSummarySentenceCount("5");
    setSummaryMode("smart");
    setCopyStatus("");
    setEditOverlays([]);
    setSelectedEditOverlayId("");
    setEditPageNumber(1);
    if (tool.slug !== "edit-pdf") setEditPageCount(0);
    setEditFontSize("12");
    setEditColor("17201C");
    setEditFont("helvetica");
    setEditAlign("left");
    setPages("");
    setPdfToJpgPages("");
    setPdfToJpgQuality("medium");
    setPdfToJpgDpi("150");
    setJpgToPdfPageSize("a4");
    setJpgToPdfOrientation("portrait");
    setJpgToPdfMargin("small");
    setRotatePages("");
    setSplitPages("");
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
    setSignColor("#000000");
    setSignatureImageDimensions(null);
    setMergeFileName("merged-document");
    if (inputRef.current) inputRef.current.value = "";
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
  }

  function clearAllFiles() {
    if (processingRef.current) return;
    clearPdfFileHandoffMarker();
    clearHandoff();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl("");
    setFiles([]);
    reset();
    setSplitPages("");
    setEditPageCount(0);
  }

  function beginSignature(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) return;
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    context.lineWidth = 2 * canvas.width / rect.width;
    context.lineCap = "round";
    context.strokeStyle = signColor;
    context.beginPath();
    context.moveTo(x, y);
  }

  function selectEditOverlay(overlayId: string) {
    const overlay = editOverlays.find((item) => item.id === overlayId);
    setSelectedEditOverlayId(overlayId);
    if (overlay) {
      setOptionText(overlay.text);
      setEditFontSize(String(overlay.size));
      setEditColor(overlay.color);
      setEditFont(overlay.font);
      setEditAlign(overlay.align);
    }
  }

  function placeEditOverlay(pageNumber: number, point: [number, number]) {
    const text = optionText.trim();
    if (!text) {
      setError("Enter text before clicking a PDF page to place it.");
      return;
    }
    const id = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `overlay-${Date.now()}-${Math.random()}`;
    const overlay: EditPdfOverlay = {
      id,
      page: pageNumber,
      x: point[0],
      y: point[1],
      text,
      size: Math.max(6, Math.min(72, Number(editFontSize) || 12)),
      color: editColor,
      font: editFont,
      align: editAlign,
    };
    setEditOverlays((current) => [...current, overlay]);
    setSelectedEditOverlayId(id);
    setError("");
  }

  function moveEditOverlay(overlayId: string, point: [number, number]) {
    setEditOverlays((current) =>
      current.map((overlay) =>
        overlay.id === overlayId
          ? { ...overlay, x: point[0], y: point[1] }
          : overlay,
      ),
    );
  }

  function updateSelectedEditText(value: string) {
    setOptionText(value);
    if (!selectedEditOverlayId) return;
    setEditOverlays((current) =>
      current.map((overlay) =>
        overlay.id === selectedEditOverlayId
          ? { ...overlay, text: value }
          : overlay,
      ),
    );
  }

  function updateSelectedEditStyle(
    field: "size" | "color" | "font" | "align",
    value: string,
  ) {
    if (field === "size") setEditFontSize(value);
    if (field === "color") setEditColor(value);
    if (field === "font") setEditFont(value as "helvetica" | "times" | "courier");
    if (field === "align") setEditAlign(value as "left" | "center" | "right");
    if (!selectedEditOverlayId) return;
    setEditOverlays((current) =>
      current.map((overlay) =>
        overlay.id === selectedEditOverlayId
          ? {
            ...overlay,
            ...(field === "size" ? { size: Math.max(6, Math.min(72, Number(value) || 12)) } : {}),
            ...(field === "color" ? { color: value } : {}),
            ...(field === "font" ? { font: value as "helvetica" | "times" | "courier" } : {}),
            ...(field === "align" ? { align: value as "left" | "center" | "right" } : {}),
          }
          : overlay,
      ),
    );
  }

  function deleteSelectedEditOverlay() {
    if (!selectedEditOverlayId) return;
    setEditOverlays((current) =>
      current.filter((overlay) => overlay.id !== selectedEditOverlayId),
    );
    setSelectedEditOverlayId("");
    setOptionText("");
  }

  function drawSignature(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = event.currentTarget;
    const context = canvas.getContext("2d");
    if (!context) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    context.lineWidth = 2 * canvas.width / rect.width;
    context.lineCap = "round";
    context.strokeStyle = signColor;
    context.lineTo(x, y);
    context.stroke();
  }

  function finishSignature(event?: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = signatureCanvasRef.current;
    if (canvas) {
      setSignatureUrl(canvas.toDataURL("image/png"));
      setSignatureImageDimensions({ width: canvas.width, height: canvas.height });
    }
    if (event?.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function clearSignature() {
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      setSignatureUrl("");
      setSignatureImageDimensions(null);
    }
  }

  function changeSignatureColor(color: string) {
    setSignColor(color);
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !signatureUrl) return;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const red = parseInt(color.slice(1, 3), 16);
    const green = parseInt(color.slice(3, 5), 16);
    const blue = parseInt(color.slice(5, 7), 16);
    for (let index = 0; index < image.data.length; index += 4) {
      if (image.data[index + 3] === 0) continue;
      image.data[index] = red;
      image.data[index + 1] = green;
      image.data[index + 2] = blue;
    }
    context.putImageData(image, 0, 0);
    setSignatureUrl(canvas.toDataURL("image/png"));
    setSignatureImageDimensions({ width: canvas.width, height: canvas.height });
  }

  function updateTypedSignature(value: string) {
    setOptionText(value);
    if (tool.slug !== "sign-pdf") return;
    const canvas = signatureCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setSignatureUrl("");
    setSignatureImageDimensions(null);
  }

  function moveSignature(point: [number, number]) {
    setSignX(String(Math.round(point[0] * 10) / 10));
    setSignY(String(Math.round(point[1] * 10) / 10));
  }

  function signatureDimensions() {
    const scale = Math.max(10, Math.min(100, Number(signScale) || 28)) / 100;
    if (signatureUrl && signatureImageDimensions) {
      return {
        width: signatureImageDimensions.width * scale,
        height: signatureImageDimensions.height * scale,
      };
    }
    const signature = optionText.trim();
    if (!signature) return null;
    const fontSize = Math.max(8, Math.min(72, 20 * scale * 2.5));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return { width: signature.length * fontSize * 0.55, height: fontSize };
    context.font = `italic ${fontSize}px Helvetica`;
    return {
      width: context.measureText(signature).width,
      height: fontSize,
    };
  }

  async function process() {
    if (processingRef.current) return;
    clearHandoff();
    setError("");
    setTranslationError("");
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
    if (tool.slug === "ai-summarizer" && summaryMode === "extractive") {
      const rawCount = summarySentenceCount.trim();
      const count = Number(rawCount);
      if (
        !/^\d+$/.test(rawCount)
        || !Number.isInteger(count)
        || count < 1
        || count > 20
      ) {
        setError("Enter a whole sentence count from 1 to 20.");
        return;
      }
    }
    const validationError = validateFiles(files, tool.acceptedTypes, tool.multiple);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (tool.slug === "edit-pdf" && editOverlays.length === 0) {
      setError("");
      setStatus("Click a page preview to place text before processing.");
      setProgress(0);
      return;
    }
    if (tool.slug === "split-pdf" && !splitPages.trim()) {
      setError("Enter page numbers or ranges, such as 1,3-5.");
      return;
    }

    let usageOperation:
      | Awaited<ReturnType<typeof reserveUsageOperation>>
      | undefined;
    let processingSucceeded = false;
    try {
      if (tool.slug === "translate-pdf") {
        if (sourceLanguage === targetLanguage) {
          setTranslationError("Choose two different source and target languages.");
          setProgress(0);
          setStatus("");
          return;
        }
        const availability = await checkBrowserTranslationAvailability(
          sourceLanguage,
          targetLanguage,
        );
        if (availability === "unavailable") {
          const pairLabel = languagePairLabel(sourceLanguage, targetLanguage);
          setTranslationError(
            `${pairLabel} translation is unavailable in this browser or for this language pair. Try a supported browser such as Chrome and confirm the ${pairLabel} pair is enabled.`,
          );
          setProgress(0);
          setStatus("");
          return;
        }
      }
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
        const processed = await processSplitPdf(file, splitPages, setProgress, setStatus);
        processingSucceeded = true;
        setSplitResult(processed);
        setSplitOutputNames(processed.outputs.map((output) => output.name));
        setSplitZipName(processed.zipName);
      } else {
        const processed = await processPdfTool(tool, files, {
          text: tool.slug === "sign-pdf"
            ? (signatureUrl || optionText)
            : tool.slug === "ai-summarizer"
              ? summaryMode === "smart" ? "smart" : summarySentenceCount
              : optionText,
          pages,
          pdfToJpgPages,
          pdfToJpgQuality,
          pdfToJpgDpi,
          jpgToPdfPageSize,
          jpgToPdfOrientation,
          jpgToPdfMargin,
          rotation,
          rotatePages,
          cropMargin,
          compressionLevel,
          signPage,
          signX,
          signY,
          signScale,
          signColor,
          editOverlays,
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
      const message = cause instanceof Error ? cause.message : "";
      if (
        tool.slug === "translate-pdf"
        && message.includes("translation is unavailable in this browser")
      ) {
        setTranslationError(message);
      } else {
        setError(message || "The file could not be processed.");
      }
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
  const selectedSplitOutputData = selectedSplitOutput === -1
    ? splitResult?.combined
    : splitResult?.outputs[selectedSplitOutput];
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
      <ToolsHeader showSearch />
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
                  <button type="button" disabled={isProcessing} onClick={clearAllFiles} className="inline-flex items-center gap-2 text-sm font-semibold text-[#64746B] hover:text-[#D64545] disabled:opacity-50">
                    <X size={16} /> Remove all
                  </button>
                </div>
                <div className="space-y-2">
                  {files.map((file, index) => (
                    <div
                      key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                      draggable={tool.slug === "merge-pdf" && !isProcessing}
                      onDragStart={(event) => {
                        if (tool.slug !== "merge-pdf") return;
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(index));
                      }}
                      onDragOver={(event) => {
                        if (tool.slug !== "merge-pdf") return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                      }}
                      onDrop={(event) => {
                        if (tool.slug !== "merge-pdf") return;
                        event.preventDefault();
                        const sourceIndex = Number(event.dataTransfer.getData("text/plain"));
                        if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= files.length) return;
                        moveFileTo(sourceIndex, index);
                      }}
                      className={`flex items-center justify-between rounded-xl border border-[#E1E8E4] px-4 py-3 ${tool.slug === "merge-pdf" && !isProcessing ? "cursor-move" : ""}`}
                    >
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
                      <div className="flex items-center gap-1">
                        {tool.slug === "merge-pdf" && (
                          <>
                            <button type="button" disabled={isProcessing || index === 0} aria-label={`Move ${file.name} up`} onClick={() => moveFile(index, -1)} className="rounded-lg p-2 text-[#64746B] hover:bg-[#EAF3EE] hover:text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-35">
                              <ChevronUp size={17} />
                            </button>
                            <button type="button" disabled={isProcessing || index === files.length - 1} aria-label={`Move ${file.name} down`} onClick={() => moveFile(index, 1)} className="rounded-lg p-2 text-[#64746B] hover:bg-[#EAF3EE] hover:text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-35">
                              <ChevronDown size={17} />
                            </button>
                          </>
                        )}
                        <button type="button" disabled={isProcessing} aria-label={`Remove ${file.name}`} onClick={() => removeFile(index)} className="rounded-lg p-2 text-[#64746B] hover:bg-[#FDECEC] hover:text-[#D64545] disabled:opacity-50">
                          <X size={17} />
                        </button>
                      </div>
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
                    <>
                      <PdfPagePreview
                        key={previewUrl}
                        src={previewUrl}
                        fileName={files[0].name}
                        onPageInfo={tool.slug === "sign-pdf"
                          ? setSignPreviewPageCount
                          : tool.slug === "edit-pdf"
                            ? setEditPageCount
                            : undefined}
                        signatureOverlay={tool.slug === "sign-pdf" && signatureDimensions() && Number.isFinite(Number(signX)) && Number.isFinite(Number(signY))
                          ? {
                              point: [Number(signX), Number(signY)],
                              width: signatureDimensions()?.width ?? 0,
                              height: signatureDimensions()?.height ?? 0,
                              color: signColor,
                              text: signatureUrl ? "Drawn signature" : optionText,
                              imageUrl: signatureUrl || undefined,
                            }
                          : undefined}
                        signatureOverlayPage={tool.slug === "sign-pdf"
                          ? (signPage.trim() ? Number(signPage) : signPreviewPageCount)
                          : undefined}
                        onMoveSignature={tool.slug === "sign-pdf" ? moveSignature : undefined}
                        controlledPageNumber={tool.slug === "edit-pdf" ? editPageNumber : undefined}
                        editOverlays={tool.slug === "edit-pdf" ? editOverlays : undefined}
                        selectedOverlayId={tool.slug === "edit-pdf" ? selectedEditOverlayId : undefined}
                        onPageChange={tool.slug === "edit-pdf" ? setEditPageNumber : undefined}
                        onPlacePdfPoint={tool.slug === "edit-pdf" ? placeEditOverlay : undefined}
                        onMoveOverlay={tool.slug === "edit-pdf" ? moveEditOverlay : undefined}
                        onSelectOverlay={tool.slug === "edit-pdf" ? selectEditOverlay : undefined}
                      />
                      {tool.slug === "edit-pdf" && editOverlays.length === 0 && (
                        <p role="status" className="mt-3 text-sm font-medium text-[#64746B]">
                          Click a page preview to place text before processing.
                        </p>
                      )}
                    </>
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

            {splitResult && isSplitTool && selectedSplitOutputData && (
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
                    <option value={-1}>
                      Combined PDF — {splitResult.combined.pageCount} {splitResult.combined.pageCount === 1 ? "page" : "pages"}
                    </option>
                  </select>
                </label>
                {selectedSplitOutput !== -1 && (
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
                )}
                <PdfPagePreview
                  key={selectedSplitOutputData.url}
                  src={selectedSplitOutputData.url}
                  fileName={selectedSplitOutput === -1
                    ? buildSplitPdfFilename("", splitResult.combined.name)
                    : buildSplitPdfFilename(splitOutputNames[selectedSplitOutput] ?? "", splitResult.outputs[selectedSplitOutput].name)}
                />
                <div className="mt-4 flex flex-wrap gap-3">
                  {selectedSplitOutput !== -1 && (
                    <a
                      href={splitResult.outputs[selectedSplitOutput].url}
                      download={buildSplitPdfFilename(splitOutputNames[selectedSplitOutput] ?? "", splitResult.outputs[selectedSplitOutput].name)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]"
                    >
                      <Download size={17} /> Download this PDF
                    </a>
                  )}
                  <a
                    href={splitResult.combined.url}
                    download={buildSplitPdfFilename("", splitResult.combined.name)}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F4C3A] px-5 py-3 text-sm font-bold text-white hover:bg-[#0B3D2E]"
                  >
                    <Download size={17} /> Download all selected pages as one PDF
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
            {tool.slug === "ai-summarizer" && result && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void copySummary()}
                  className="rounded-lg border border-[#0F4C3A] px-5 py-2.5 text-sm font-bold text-[#0F4C3A] hover:bg-[#EAF3EE]"
                >
                  Copy complete summary
                </button>
                {copyStatus && <p role="status" className="text-sm text-[#64746B]">{copyStatus}</p>}
              </div>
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
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Compression level
                      <select value={compressionLevel} onChange={(event) => setCompressionLevel(event.currentTarget.value as "high" | "balanced" | "low")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="high">High compression (smaller, lower quality)</option>
                        <option value="balanced">Balanced</option>
                        <option value="low">Low compression (larger, higher quality)</option>
                      </select>
                    </label>
                    <p className="text-xs leading-5 text-[#64746B]">
                      High compression may reduce image quality. Choose Low compression to preserve better quality.
                    </p>
                    <p className="text-xs leading-5 text-[#64746B]">
                      High and Balanced compression may rasterize pages when the raster fallback is smaller, which can make text and links non-selectable.
                    </p>
                  </>
                )}
                {tool.slug === "translate-pdf" && (
                  <div className="grid gap-3">
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Source language
                      <select value={sourceLanguage} onChange={(event) => { setSourceLanguage(event.currentTarget.value); setTranslationError(""); }} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="en">English</option>
                        <option value="bn">Bangla</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Target language
                      <select value={targetLanguage} onChange={(event) => { setTargetLanguage(event.currentTarget.value); setTranslationError(""); }} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="bn">Bangla</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <p className="rounded-lg bg-[#FFF7E8] p-3 text-xs leading-5 text-[#77551D]">
                      Language pair: {languagePairLabel(sourceLanguage, targetLanguage)}. Uses an on-device browser Translation API only when your browser exposes one. No PDF text or file is sent to a server.
                    </p>
                  </div>
                )}
                {["delete-pdf-pages", "extract-pdf-pages", "split-pdf", "organize-pdf"].includes(tool.slug) && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    {tool.slug === "organize-pdf" ? "Desired page order" : "Page numbers"}
                    <input
                      value={tool.slug === "split-pdf" ? splitPages : pages}
                      onChange={(event) => {
                        if (tool.slug === "split-pdf") {
                          setSplitPages(event.currentTarget.value);
                        } else {
                          setPages(event.currentTarget.value);
                        }
                      }}
                      placeholder={tool.slug === "organize-pdf" ? "e.g. 3,1-2" : "e.g. 1,3-5"}
                      className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                    />
                  </label>
                )}
                {tool.slug === "pdf-to-jpg" && (
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Page numbers (optional)
                      <input
                        value={pdfToJpgPages}
                        onChange={(event) => setPdfToJpgPages(event.currentTarget.value)}
                        placeholder="e.g. 1,3-5"
                        className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                      />
                      <span className="mt-2 block text-xs font-normal leading-5 text-[#64746B]">
                        Leave blank to convert all pages. Enter page numbers or ranges to convert selected pages only.
                      </span>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Image quality
                      <select value={pdfToJpgQuality} onChange={(event) => setPdfToJpgQuality(event.currentTarget.value as "low" | "medium" | "high")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Resolution
                      <select value={pdfToJpgDpi} onChange={(event) => setPdfToJpgDpi(event.currentTarget.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="72">72 DPI</option>
                        <option value="150">150 DPI</option>
                        <option value="200">200 DPI</option>
                        <option value="300">300 DPI</option>
                      </select>
                    </label>
                  </>
                )}
                {tool.slug === "jpg-to-pdf" && (
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Page size
                      <select value={jpgToPdfPageSize} onChange={(event) => setJpgToPdfPageSize(event.currentTarget.value as "a4" | "letter" | "legal" | "fit")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="a4">A4</option>
                        <option value="letter">Letter</option>
                        <option value="legal">Legal</option>
                        <option value="fit">Fit to Image</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Orientation
                      <select value={jpgToPdfOrientation} onChange={(event) => setJpgToPdfOrientation(event.currentTarget.value as "portrait" | "landscape" | "auto")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                        <option value="auto">Auto</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Margins
                      <select value={jpgToPdfMargin} onChange={(event) => setJpgToPdfMargin(event.currentTarget.value as "none" | "small" | "medium" | "large")} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="none">No Margin</option>
                        <option value="small">Small</option>
                        <option value="medium">Medium</option>
                        <option value="large">Large</option>
                      </select>
                    </label>
                  </>
                )}
                {tool.slug === "rotate-pdf" && (
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Rotation
                      <select value={rotation} onChange={(event) => setRotation(event.target.value)} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]">
                        <option value="90">90 degrees clockwise</option>
                        <option value="180">180 degrees</option>
                        <option value="270">270 degrees clockwise</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Page numbers (optional)
                      <input
                        value={rotatePages}
                        onChange={(event) => setRotatePages(event.currentTarget.value)}
                        placeholder="e.g. 1,3-5"
                        className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                      />
                      <span className="mt-2 block text-xs font-normal leading-5 text-[#64746B]">
                        Leave blank to rotate all pages. Enter page numbers or ranges to rotate selected pages only.
                      </span>
                    </label>
                  </>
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
                {tool.slug === "ai-summarizer" ? (
                  <>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Summary mode
                      <select
                        value={summaryMode}
                        onChange={(event) => setSummaryMode(event.currentTarget.value as "smart" | "extractive")}
                        className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                      >
                        <option value="smart">Smart Summary</option>
                        <option value="extractive">Extractive Summary</option>
                      </select>
                    </label>
                    {summaryMode === "extractive" && (
                      <label className="block text-sm font-semibold text-[#0B1F18]">
                        Summary sentence count
                        <input
                          type="number"
                          min="1"
                          max="20"
                          step="1"
                          inputMode="numeric"
                          value={summarySentenceCount}
                          onChange={(event) => setSummarySentenceCount(event.currentTarget.value)}
                          className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                        />
                      </label>
                    )}
                  </>
                ) : tool.slug === "edit-pdf" ? (
                  <>
                    <p className="text-sm leading-6 text-[#64746B]">
                      Select a page, then click anywhere on the preview to place text.
                    </p>
                    <p className="text-sm font-semibold text-[#0F4C3A]">
                      Editing page {editPageNumber}{editPageCount > 0 ? ` of ${editPageCount}` : ""}
                    </p>
                    <label className="block text-sm font-semibold text-[#0B1F18]">
                      Text to add
                      <textarea
                        value={optionText}
                        onChange={(event) => updateSelectedEditText(event.currentTarget.value)}
                        rows={3}
                        placeholder="Enter text..."
                        className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-[#0B1F18]">
                        Font size
                        <input type="number" min="6" max="72" value={editFontSize} onChange={(event) => updateSelectedEditStyle("size", event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">
                        Text color
                        <input type="color" value={`#${editColor}`} onChange={(event) => updateSelectedEditStyle("color", event.currentTarget.value.slice(1))} className="mt-1 h-10 w-full rounded-lg border border-[#D9E3DE] p-1" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">
                        Font
                        <select value={editFont} onChange={(event) => updateSelectedEditStyle("font", event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal">
                          <option value="helvetica">Helvetica</option>
                          <option value="times">Times Roman</option>
                          <option value="courier">Courier</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">
                        Alignment
                        <select value={editAlign} onChange={(event) => updateSelectedEditStyle("align", event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal">
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </label>
                    </div>
                    {editOverlays.filter((overlay) => overlay.page === editPageNumber).length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-[#0B1F18]">Text overlays on this page</p>
                        {editOverlays.filter((overlay) => overlay.page === editPageNumber).map((overlay) => (
                          <div key={overlay.id} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${selectedEditOverlayId === overlay.id ? "border-[#0F4C3A] bg-[#EAF3EE]" : "border-[#E1E8E4]"}`}>
                            <button type="button" onClick={() => selectEditOverlay(overlay.id)} className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-[#0B1F18]">{overlay.text || "Text"}</button>
                            <button type="button" onClick={() => {
                              setEditOverlays((current) => current.filter((item) => item.id !== overlay.id));
                              if (selectedEditOverlayId === overlay.id) {
                                setSelectedEditOverlayId("");
                                setOptionText("");
                              }
                            }} className="text-xs font-semibold text-[#B52F2F]">Delete</button>
                          </div>
                        ))}
                      </div>
                    )}
                    {selectedEditOverlayId && (
                      <button type="button" onClick={deleteSelectedEditOverlay} className="text-xs font-semibold text-[#B52F2F]">Delete selected overlay</button>
                    )}
                  </>
                ) : ["watermark-pdf", "page-numbers", "pdf-forms", "word-to-pdf", "sign-pdf"].includes(tool.slug) && (
                  <label className="block text-sm font-semibold text-[#0B1F18]">
                    {tool.slug === "edit-pdf"
                      ? "Text to add"
                      : tool.slug === "watermark-pdf"
                        ? "Watermark text"
                        : tool.slug === "pdf-forms"
                            ? "Field values as JSON"
                            : tool.slug === "sign-pdf"
                              ? "Typed signature fallback"
                              : "Content"}
                    <textarea value={optionText} onChange={(event) => updateTypedSignature(event.currentTarget.value)} rows={4} placeholder={tool.slug === "pdf-forms" ? '{"Name":"Afsana","Email":"..."}' : tool.slug === "sign-pdf" ? "Signed by..." : ""} className="mt-2 w-full rounded-lg border border-[#D9E3DE] px-3 py-2.5 font-normal outline-none focus:border-[#0F4C3A]" />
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
                      onPointerCancel={finishSignature}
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
                      <label className="text-xs font-semibold text-[#0B1F18]">Signature color
                        <select value={signColor} onChange={(event) => changeSignatureColor(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal">
                          <option value="#000000">Black</option>
                          <option value="#0000FF">Blue</option>
                          <option value="#B00020">Red</option>
                          <option value="#006400">Green</option>
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">Horizontal position (PDF points from left)
                        <input type="number" value={signX} onChange={(event) => setSignX(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                      <label className="text-xs font-semibold text-[#0B1F18]">Vertical position (PDF points from bottom)
                        <input type="number" value={signY} onChange={(event) => setSignY(event.currentTarget.value)} className="mt-1 w-full rounded-lg border border-[#D9E3DE] px-2 py-2 font-normal" />
                      </label>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[#64746B]">
                      0,0 is the bottom-left of the PDF page. X increases to the right; Y increases upward. Drag the signature marker in the preview to update these values.
                    </p>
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
            {translationError && (
              <div role="alert" className="mt-3 rounded-lg border border-[#F2CACA] bg-[#FFF4F4] px-4 py-3 text-sm font-medium text-[#B52F2F]">{translationError}</div>
            )}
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
