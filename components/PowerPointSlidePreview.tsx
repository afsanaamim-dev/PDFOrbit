"use client";

import { useEffect, useState } from "react";
import JSZip from "jszip";

type PreviewShape = {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  color: string;
  bold: boolean;
  align: string;
  fill: string;
};

type PreviewSlide = {
  background: string;
  shapes: PreviewShape[];
};

type PresentationPreview = {
  width: number;
  height: number;
  slides: PreviewSlide[];
};

const presentationNamespace = "http://schemas.openxmlformats.org/presentationml/2006/main";
const drawingNamespace = "http://schemas.openxmlformats.org/drawingml/2006/main";
const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";

function firstDescendant(element: Element, namespace: string, name: string) {
  return element.getElementsByTagNameNS(namespace, name).item(0);
}

function directChild(element: Element, namespace: string, name: string) {
  return Array.from(element.children).find(
    (child) => child.namespaceURI === namespace && child.localName === name,
  ) ?? null;
}

function parseXml(source: string, label: string) {
  const document = new DOMParser().parseFromString(source, "application/xml");
  if (document.getElementsByTagName("parsererror").length > 0) {
    throw new Error(`The PPTX ${label} is invalid.`);
  }
  return document;
}

function colorFrom(element: Element | null, fallback: string) {
  if (!element) return fallback;
  const rgb = firstDescendant(element, drawingNamespace, "srgbClr")?.getAttribute("val");
  if (rgb && /^[\da-f]{6}$/i.test(rgb)) return `#${rgb}`;

  const scheme = firstDescendant(element, drawingNamespace, "schemeClr")?.getAttribute("val");
  const themeColors: Record<string, string> = {
    dk1: "#000000",
    lt1: "#FFFFFF",
    tx1: "#000000",
    bg1: "#FFFFFF",
    accent1: "#0F4C3A",
    accent2: "#168653",
  };
  return scheme ? themeColors[scheme] ?? fallback : fallback;
}

function resolvePartPath(sourcePart: string, target: string) {
  const parts = target.startsWith("/") ? [] : sourcePart.split("/").slice(0, -1);
  for (const part of target.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) throw new Error("The PPTX contains an invalid slide path.");
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

function parseSlide(source: string): PreviewSlide {
  const document = parseXml(source, "slide");
  const backgroundElement = firstDescendant(document.documentElement, presentationNamespace, "bg");
  const shapes = Array.from(document.getElementsByTagNameNS(presentationNamespace, "sp"))
    .flatMap((shape): PreviewShape[] => {
      const shapeProperties = directChild(shape, presentationNamespace, "spPr");
      const transform = shapeProperties
        ? firstDescendant(shapeProperties, drawingNamespace, "xfrm")
        : null;
      const offset = transform ? directChild(transform, drawingNamespace, "off") : null;
      const extent = transform ? directChild(transform, drawingNamespace, "ext") : null;
      const textBody = directChild(shape, presentationNamespace, "txBody");
      if (!shapeProperties || !offset || !extent || !textBody) return [];

      const paragraphs = Array.from(textBody.children).filter(
        (child) => child.namespaceURI === drawingNamespace && child.localName === "p",
      );
      const text = paragraphs.map((paragraph) => (
        Array.from(paragraph.getElementsByTagNameNS(drawingNamespace, "t"))
          .map((run) => run.textContent ?? "")
          .join("")
      )).join("\n");
      if (!text) return [];

      const firstParagraph = paragraphs[0];
      const runProperties = firstDescendant(firstParagraph, drawingNamespace, "rPr")
        ?? firstDescendant(firstParagraph, drawingNamespace, "defRPr");
      const latinFont = runProperties
        ? firstDescendant(runProperties, drawingNamespace, "latin")
        : null;
      const paragraphProperties = firstDescendant(firstParagraph, drawingNamespace, "pPr");
      const fontSize = Number(runProperties?.getAttribute("sz") ?? 1800) / 100;
      const fill = firstDescendant(shapeProperties, drawingNamespace, "solidFill");

      return [{
        x: Number(offset.getAttribute("x")),
        y: Number(offset.getAttribute("y")),
        width: Number(extent.getAttribute("cx")),
        height: Number(extent.getAttribute("cy")),
        text,
        fontSize: Number.isFinite(fontSize) ? fontSize : 18,
        fontFamily: latinFont?.getAttribute("typeface") || "Arial",
        color: colorFrom(runProperties, "#17201C"),
        bold: runProperties?.getAttribute("b") === "1",
        align: paragraphProperties?.getAttribute("algn") ?? "l",
        fill: fill ? colorFrom(fill, "transparent") : "transparent",
      }];
    });

  return {
    background: colorFrom(backgroundElement, "#FFFFFF"),
    shapes,
  };
}

async function loadPresentationPreview(sourceUrl: string): Promise<PresentationPreview> {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error("The generated PPTX could not be read.");

  const archive = await JSZip.loadAsync(await response.arrayBuffer());
  const presentationPart = archive.file("ppt/presentation.xml");
  const relationshipsPart = archive.file("ppt/_rels/presentation.xml.rels");
  if (!presentationPart || !relationshipsPart) {
    throw new Error("The PPTX is missing presentation or slide relationship data.");
  }

  const presentationDocument = parseXml(await presentationPart.async("text"), "presentation data");
  const relationshipDocument = parseXml(await relationshipsPart.async("text"), "slide relationships");
  const size = firstDescendant(presentationDocument.documentElement, presentationNamespace, "sldSz");
  const width = Number(size?.getAttribute("cx"));
  const height = Number(size?.getAttribute("cy"));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("The PPTX slide dimensions are invalid.");
  }

  const relationshipTargets = new Map(
    Array.from(relationshipDocument.getElementsByTagNameNS(packageRelationshipNamespace, "Relationship"))
      .map((relationship) => [
        relationship.getAttribute("Id"),
        relationship.getAttribute("Target"),
      ]),
  );
  const slideIds = Array.from(
    presentationDocument.getElementsByTagNameNS(presentationNamespace, "sldId"),
  );
  if (slideIds.length === 0) throw new Error("The PPTX does not contain any slides.");

  const slides = await Promise.all(slideIds.map(async (slideId) => {
    const relationshipId = slideId.getAttributeNS(relationshipNamespace, "id");
    const target = relationshipTargets.get(relationshipId);
    if (!target) throw new Error("A PPTX slide relationship is missing.");

    const slidePath = resolvePartPath("ppt/presentation.xml", target);
    const slidePart = archive.file(slidePath);
    if (!slidePart) throw new Error("A PPTX slide could not be found.");
    return parseSlide(await slidePart.async("text"));
  }));

  return { width, height, slides };
}

function SlideGraphic({
  slide,
  width,
  height,
  slideNumber,
}: {
  slide: PreviewSlide;
  width: number;
  height: number;
  slideNumber: number;
}) {
  const slideWidth = width / 12700;
  const slideHeight = height / 12700;

  return (
    <svg
      viewBox={`0 0 ${slideWidth} ${slideHeight}`}
      role="img"
      aria-label={`Preview of slide ${slideNumber}`}
      className="block h-auto w-full"
    >
      <rect x="0" y="0" width={slideWidth} height={slideHeight} fill={slide.background} />
      {slide.shapes.map((shape, index) => (
        <g key={`${shape.x}-${shape.y}-${index}`}>
          {shape.fill !== "transparent" && (
            <rect
              x={shape.x / 12700}
              y={shape.y / 12700}
              width={shape.width / 12700}
              height={shape.height / 12700}
              fill={shape.fill}
            />
          )}
          <text
            x={(shape.x + (shape.align === "r" ? shape.width : 0)) / 12700}
            y={(shape.y / 12700) + shape.fontSize * 1.1}
            fill={shape.color}
            fontFamily={shape.fontFamily}
            fontSize={shape.fontSize}
            fontWeight={shape.bold ? 700 : 400}
            textAnchor={shape.align === "ctr" ? "middle" : shape.align === "r" ? "end" : "start"}
            xmlSpace="preserve"
          >
            {shape.text.split(/\r?\n/).map((line, lineIndex) => (
              <tspan
                key={`${index}-${lineIndex}`}
                x={(shape.x + (shape.align === "r" ? shape.width : 0)) / 12700}
                dy={lineIndex === 0 ? 0 : shape.fontSize * 1.2}
              >
                {line}
              </tspan>
            ))}
          </text>
        </g>
      ))}
    </svg>
  );
}

export default function PowerPointSlidePreview({ src }: { src: string }) {
  const [preview, setPreview] = useState<PresentationPreview | null>(null);
  const [selectedSlide, setSelectedSlide] = useState(0);
  const [zoom, setZoom] = useState(1.5);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    void loadPresentationPreview(src)
      .then((loadedPreview) => {
        if (active) setPreview(loadedPreview);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error
            ? cause.message
            : "The generated PPTX slide preview could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [src]);

  if (loading) {
    return <p role="status" className="mt-4 text-sm text-[#64746B]">Preparing slide preview...</p>;
  }

  if (error || !preview) {
    return (
      <p role="alert" className="mt-4 rounded-lg bg-[#FFF4F4] px-3 py-2 text-sm text-[#B52F2F]">
        {error || "The generated PPTX slide preview could not be loaded."}
      </p>
    );
  }

  const slide = preview.slides[selectedSlide];

  return (
    <div className="mt-4 rounded-xl border border-[#E1E8E4] bg-white p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[#0B1F18]">Slide preview</p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedSlide((current) => Math.max(0, current - 1))}
            disabled={selectedSlide === 0}
            className="rounded-lg border border-[#D9E3DE] px-3 py-1.5 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Previous slide"
          >
            Previous
          </button>
          <label className="sr-only" htmlFor="pptx-preview-slide">Select slide</label>
          <select
            id="pptx-preview-slide"
            value={selectedSlide}
            onChange={(event) => setSelectedSlide(Number(event.currentTarget.value))}
            className="rounded-lg border border-[#D9E3DE] bg-white px-2 py-1.5 text-sm text-[#0B1F18]"
          >
            {preview.slides.map((_, index) => (
              <option key={index} value={index}>Slide {index + 1} of {preview.slides.length}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSelectedSlide((current) => Math.min(preview.slides.length - 1, current + 1))}
            disabled={selectedSlide === preview.slides.length - 1}
            className="rounded-lg border border-[#D9E3DE] px-3 py-1.5 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Next slide"
          >
            Next
          </button>
          <button
            type="button"
            onClick={() => setZoom((current) => Math.max(1, current - 0.25))}
            disabled={zoom <= 1}
            className="rounded-lg border border-[#D9E3DE] px-2 py-1.5 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Zoom out"
          >
            -
          </button>
          <span className="min-w-10 text-center text-xs text-[#64746B]">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((current) => Math.min(2.5, current + 0.25))}
            disabled={zoom >= 2.5}
            className="rounded-lg border border-[#D9E3DE] px-2 py-1.5 text-sm font-semibold text-[#0F4C3A] disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
      </div>
      <div className="overflow-auto rounded-lg border border-[#D9E3DE] bg-white shadow-sm">
        <div
          className="mx-auto"
          style={{ width: `${zoom * 100}%`, maxWidth: `${960 * zoom}px` }}
        >
          {slide && (
            <SlideGraphic
              slide={slide}
              width={preview.width}
              height={preview.height}
              slideNumber={selectedSlide + 1}
            />
          )}
        </div>
      </div>
      <p className="mt-2 text-xs text-[#64746B]">
        Preview is rendered from the generated PPTX. Browser fonts and text rendering may differ slightly from PowerPoint.
      </p>
    </div>
  );
}
