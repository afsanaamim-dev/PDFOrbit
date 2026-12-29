"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";

export default function PdfPagePreview({
  src,
  fileName,
}: {
  src: string;
  fileName: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let loadingTask: PDFDocumentLoadingTask | undefined;

    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
        loadingTask = pdfjs.getDocument({ url: src });
        const loadedDocument = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setDocument(loadedDocument);
        setPageCount(loadedDocument.numPages);
      } catch {
        if (!cancelled) setError("This PDF could not be opened for preview.");
      }
    })();

    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [src]);

  useEffect(() => {
    if (!document || !canvasRef.current) return;
    let renderTask: RenderTask | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const page = await document.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const viewport = page.getViewport({ scale: 1.4 });
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas rendering is unavailable.");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvas, canvasContext: context, viewport });
        await renderTask.promise;
      } catch {
        if (!cancelled) setError("This page could not be rendered in the preview.");
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [document, pageNumber]);

  return (
    <div className="mt-4 rounded-xl border border-[#E1E8E4] bg-[#F8FAF9] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-[#0B1F18]">{fileName}</p>
        <p className="text-sm text-[#64746B]" aria-live="polite">
          {pageCount > 0 ? `Page ${pageNumber} of ${pageCount}` : "Loading PDF preview..."}
        </p>
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>
      ) : (
        <div className="max-h-[640px] overflow-auto rounded-lg bg-[#E9EEEB] p-3">
          <canvas ref={canvasRef} className="mx-auto h-auto max-w-full bg-white shadow-sm" />
        </div>
      )}
      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          disabled={pageNumber <= 1 || !pageCount}
          onClick={() => setPageNumber((current) => Math.max(1, current - 1))}
          className="rounded-lg border border-[#E1E8E4] bg-white px-4 py-2 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Previous page
        </button>
        <button
          type="button"
          disabled={pageNumber >= pageCount || !pageCount}
          onClick={() => setPageNumber((current) => Math.min(pageCount, current + 1))}
          className="rounded-lg border border-[#E1E8E4] bg-white px-4 py-2 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Next page
        </button>
      </div>
    </div>
  );
}
