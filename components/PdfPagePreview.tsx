"use client";

import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  PageViewport,
  RenderTask,
} from "pdfjs-dist";
import type { PointerEvent as ReactPointerEvent } from "react";

export type EditPdfOverlay = {
  id: string;
  page: number;
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
  font: "helvetica" | "times" | "courier";
  align: "left" | "center" | "right";
};

export default function PdfPagePreview({
  src,
  fileName,
  controlledPageNumber,
  editOverlays,
  selectedOverlayId,
  onPageChange,
  onPageInfo,
  onPlacePdfPoint,
  onMoveOverlay,
  onSelectOverlay,
  signatureOverlay,
  signatureOverlayPage,
  onMoveSignature,
}: {
  src: string;
  fileName: string;
  controlledPageNumber?: number;
  editOverlays?: EditPdfOverlay[];
  selectedOverlayId?: string;
  onPageChange?: (pageNumber: number) => void;
  onPageInfo?: (pageCount: number) => void;
  onPlacePdfPoint?: (pageNumber: number, point: [number, number]) => void;
  onMoveOverlay?: (overlayId: string, point: [number, number]) => void;
  onSelectOverlay?: (overlayId: string) => void;
  signatureOverlay?: {
    point: [number, number];
    width: number;
    height: number;
    color: string;
    text: string;
    imageUrl?: string;
  };
  signatureOverlayPage?: number;
  onMoveSignature?: (point: [number, number]) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState("");
  const [viewport, setViewport] = useState<PageViewport | null>(null);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    offset?: [number, number];
    boxWidth?: number;
    boxHeight?: number;
  } | null>(null);
  const effectivePageNumber = controlledPageNumber ?? pageNumber;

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
        onPageInfo?.(loadedDocument.numPages);
      } catch {
        if (!cancelled) setError("This PDF could not be opened for preview.");
      }
    })();

    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy();
    };
  }, [src, onPageInfo]);

  useEffect(() => {
    if (!document || !canvasRef.current) return;
    let renderTask: RenderTask | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const page = await document.getPage(effectivePageNumber);
        if (cancelled || !canvasRef.current) return;
        const nextViewport = page.getViewport({ scale: 1.4 });
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas rendering is unavailable.");
        canvas.width = Math.ceil(nextViewport.width);
        canvas.height = Math.ceil(nextViewport.height);
        setViewport(nextViewport);
        renderTask = page.render({ canvas, canvasContext: context, viewport: nextViewport });
        await renderTask.promise;
      } catch {
        if (!cancelled) setError("This page could not be rendered in the preview.");
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [document, effectivePageNumber]);

  function changePage(nextPageNumber: number) {
    const next = Math.max(1, Math.min(pageCount, nextPageNumber));
    if (controlledPageNumber === undefined) setPageNumber(next);
    onPageChange?.(next);
  }

  function previewPointToPdfPoint(clientX: number, clientY: number): [number, number] | null {
    const canvas = canvasRef.current;
    if (!canvas || !viewport) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const canvasX = (clientX - rect.left) * canvas.width / rect.width;
    const canvasY = (clientY - rect.top) * canvas.height / rect.height;
    const viewportX = canvasX * viewport.width / canvas.width;
    const viewportY = canvasY * viewport.height / canvas.height;
    const point = viewport.convertToPdfPoint(viewportX, viewportY);
    return [point[0] ?? 0, point[1] ?? 0];
  }

  function placeFromClick(event: ReactPointerEvent<HTMLDivElement>) {
    if (!onPlacePdfPoint || event.button !== 0) return;
    const point = previewPointToPdfPoint(event.clientX, event.clientY);
    if (point) onPlacePdfPoint(effectivePageNumber, point);
  }

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, overlayId: string) {
    event.stopPropagation();
    dragRef.current = { id: overlayId, pointerId: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    onSelectOverlay?.(overlayId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    if (dragRef.current.id === "signature") {
      if (
        !onMoveSignature
        || !dragRef.current.offset
        || !dragRef.current.boxWidth
        || !dragRef.current.boxHeight
      ) return;
      const wrapper = canvasRef.current?.parentElement;
      if (!wrapper) return;
      const wrapperRect = wrapper.getBoundingClientRect();
      const desiredLeft = event.clientX - wrapperRect.left - dragRef.current.offset[0];
      const desiredTop = event.clientY - wrapperRect.top - dragRef.current.offset[1];
      const boundedLeft = Math.max(
        0,
        Math.min(wrapperRect.width - dragRef.current.boxWidth, desiredLeft),
      );
      const boundedTop = Math.max(
        0,
        Math.min(wrapperRect.height - dragRef.current.boxHeight, desiredTop),
      );
      const point = previewPointToPdfPoint(
        wrapperRect.left + boundedLeft,
        wrapperRect.top + boundedTop + dragRef.current.boxHeight,
      );
      if (point) onMoveSignature(point);
      return;
    }
    const point = previewPointToPdfPoint(event.clientX, event.clientY);
    if (!point) return;
    if (onMoveOverlay) onMoveOverlay(dragRef.current.id, point);
  }

  function endDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function startSignatureDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!signatureOverlay) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      id: "signature",
      pointerId: event.pointerId,
      offset: [
        event.clientX - rect.left,
        event.clientY - rect.top,
      ],
      boxWidth: rect.width,
      boxHeight: rect.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return (
    <div className="mt-4 rounded-xl border border-[#E1E8E4] bg-[#F8FAF9] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-semibold text-[#0B1F18]">{fileName}</p>
        <p className="text-sm text-[#64746B]" aria-live="polite">
          {pageCount > 0 ? `Page ${effectivePageNumber} of ${pageCount}` : "Loading PDF preview..."}
        </p>
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">{error}</p>
      ) : (
        <div className="max-h-[640px] overflow-auto rounded-lg bg-[#E9EEEB] p-3">
          <div
            className="relative mx-auto"
            style={{
              width: viewport ? `${viewport.width}px` : "100%",
              maxWidth: "100%",
              aspectRatio: viewport ? `${viewport.width}/${viewport.height}` : undefined,
            }}
            onPointerDown={placeFromClick}
          >
            <canvas ref={canvasRef} className="block h-full w-full bg-white shadow-sm" />
            {viewport && editOverlays?.filter((overlay) => overlay.page === effectivePageNumber).map((overlay) => {
              const point = viewport.convertToViewportPoint(overlay.x, overlay.y);
              return (
                <button
                  key={overlay.id}
                  type="button"
                  onPointerDown={(event) => startDrag(event, overlay.id)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onClick={(event) => {
                    event.stopPropagation();
                    onSelectOverlay?.(overlay.id);
                  }}
                  style={{
                    left: `${point[0] / viewport.width * 100}%`,
                    top: `${point[1] / viewport.height * 100}%`,
                    borderColor: `#${overlay.color}`,
                    backgroundColor: `#${overlay.color}`,
                  }}
                  className={`absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full border-2 shadow-sm ${selectedOverlayId === overlay.id ? "ring-2 ring-[#0F4C3A]/30" : ""}`}
                >
                  <span
                    style={{
                      color: `#${overlay.color}`,
                      fontSize: `${Math.max(8, overlay.size * 1.2)}px`,
                    }}
                    className="absolute left-5 top-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-white/95 px-1.5 py-0.5 font-semibold shadow-sm"
                  >
                    {overlay.text || "Text"}
                  </span>
                </button>
              );
            })}
            {viewport && signatureOverlay && signatureOverlayPage === effectivePageNumber && (() => {
              const point = viewport.convertToViewportPoint(
                signatureOverlay.point[0],
                signatureOverlay.point[1],
              );
              const origin = viewport.convertToViewportPoint(0, 0);
              const widthPoint = viewport.convertToViewportPoint(signatureOverlay.width, 0);
              const heightPoint = viewport.convertToViewportPoint(0, signatureOverlay.height);
              const visualWidth = Math.abs(widthPoint[0] - origin[0])
                + Math.abs(heightPoint[0] - origin[0]);
              const visualHeight = Math.abs(widthPoint[1] - origin[1])
                + Math.abs(heightPoint[1] - origin[1]);
              return (
                <button
                  type="button"
                  aria-label="Drag signature"
                  onPointerDown={startSignatureDrag}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onClick={(event) => event.stopPropagation()}
                  style={{
                    left: `${point[0] / viewport.width * 100}%`,
                    top: `${point[1] / viewport.height * 100}%`,
                    width: `${visualWidth / viewport.width * 100}%`,
                    height: `${visualHeight / viewport.height * 100}%`,
                    borderColor: signatureOverlay.color,
                    backgroundColor: signatureOverlay.imageUrl ? "transparent" : `${signatureOverlay.color}18`,
                    color: signatureOverlay.color,
                    transform: "translate(0, -100%)",
                  }}
                  className="absolute touch-none cursor-move border border-dashed"
                >
                  {signatureOverlay.imageUrl ? (
                    <img
                      src={signatureOverlay.imageUrl}
                      alt=""
                      className="h-full w-full object-contain"
                      draggable={false}
                    />
                  ) : (
                    <span className="block h-full w-full overflow-hidden whitespace-nowrap px-1 text-left font-semibold">
                      {signatureOverlay.text || "Signature"}
                    </span>
                  )}
                </button>
              );
            })()}
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          disabled={effectivePageNumber <= 1 || !pageCount}
          onClick={() => changePage(effectivePageNumber - 1)}
          className="rounded-lg border border-[#E1E8E4] bg-white px-4 py-2 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Previous page
        </button>
        <button
          type="button"
          disabled={effectivePageNumber >= pageCount || !pageCount}
          onClick={() => changePage(effectivePageNumber + 1)}
          className="rounded-lg border border-[#E1E8E4] bg-white px-4 py-2 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Next page
        </button>
      </div>
    </div>
  );
}
