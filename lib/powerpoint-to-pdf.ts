import { jsPDF } from "jspdf";
import JSZip from "jszip";

const presentationNamespace = "http://schemas.openxmlformats.org/presentationml/2006/main";
const drawingNamespace = "http://schemas.openxmlformats.org/drawingml/2006/main";
const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";
const chartNamespace = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const emuPerCssPixel = 9525;
const emuPerPoint = 12700;
const svgNamespace = "http://www.w3.org/2000/svg";

type Relationship = {
  target: string;
  external: boolean;
};

function firstDescendant(element: Element, namespace: string, name: string) {
  return element.getElementsByTagNameNS(namespace, name).item(0);
}

function directChild(element: Element, namespace: string, name: string) {
  return Array.from(element.children).find(
    (child) => child.namespaceURI === namespace && child.localName === name,
  ) ?? null;
}

function parseXml(source: string, label: string) {
  const parsed = new DOMParser().parseFromString(source, "application/xml");
  if (parsed.getElementsByTagName("parsererror").length > 0) {
    throw new Error(`The PowerPoint ${label} is invalid.`);
  }
  return parsed;
}

function relationshipPartPath(partPath: string) {
  const separator = partPath.lastIndexOf("/");
  return `${partPath.slice(0, separator + 1)}_rels/${partPath.slice(separator + 1)}.rels`;
}

function resolvePartPath(sourcePart: string, target: string) {
  if (/^(?:[a-z]+:|\/\/)/i.test(target)) {
    throw new Error("This presentation references content outside the PPTX file.");
  }
  let decodedTarget: string;
  try {
    decodedTarget = decodeURIComponent(target);
  } catch {
    throw new Error("The PowerPoint contains an invalid file reference.");
  }

  const parts = decodedTarget.startsWith("/")
    ? []
    : sourcePart.split("/").slice(0, -1);
  for (const part of decodedTarget.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) throw new Error("The PowerPoint contains an invalid file reference.");
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

async function readRelationships(archive: JSZip, sourcePart: string) {
  const relationshipsFile = archive.file(relationshipPartPath(sourcePart));
  if (!relationshipsFile) return new Map<string, Relationship>();

  const document = parseXml(await relationshipsFile.async("text"), "relationships");
  const relationships = new Map<string, Relationship>();
  for (const relationship of Array.from(
    document.getElementsByTagNameNS(packageRelationshipNamespace, "Relationship"),
  )) {
    const id = relationship.getAttribute("Id");
    const target = relationship.getAttribute("Target");
    if (id && target) {
      relationships.set(id, {
        target,
        external: relationship.getAttribute("TargetMode") === "External",
      });
    }
  }
  return relationships;
}

function readRelationshipId(element: Element) {
  return element.getAttributeNS(relationshipNamespace, "id")
    ?? element.getAttribute("r:id")
    ?? "";
}

function readColor(element: Element | null, fallback: string) {
  if (!element) return fallback;
  const srgbElement = firstDescendant(element, drawingNamespace, "srgbClr");
  const rgb = srgbElement?.getAttribute("val")
    ?? firstDescendant(element, drawingNamespace, "sysClr")?.getAttribute("lastClr");
  if (rgb && /^[\da-f]{6}$/i.test(rgb)) {
    const alphaElement = srgbElement
      ? firstDescendant(srgbElement, drawingNamespace, "alpha")
      : null;
    const alpha = alphaElement ? numberAttribute(alphaElement, "val", 100000) / 100000 : 1;
    if (alpha < 1) {
      const red = parseInt(rgb.slice(0, 2), 16);
      const green = parseInt(rgb.slice(2, 4), 16);
      const blue = parseInt(rgb.slice(4, 6), 16);
      return `rgba(${red},${green},${blue},${Math.max(0, Math.min(1, alpha))})`;
    }
    return `#${rgb}`;
  }

  const scheme = firstDescendant(element, drawingNamespace, "schemeClr")?.getAttribute("val");
  const themeColors: Record<string, string> = {
    dk1: "#000000",
    dk2: "#44546A",
    lt1: "#FFFFFF",
    lt2: "#E7E6E6",
    tx1: "#000000",
    bg1: "#FFFFFF",
    accent1: "#4472C4",
    accent2: "#ED7D31",
    accent3: "#A5A5A5",
    accent4: "#FFC000",
    hlink: "#0563C1",
    folHlink: "#954F72",
  };
  return scheme ? themeColors[scheme] ?? fallback : fallback;
}

function readSolidFill(parent: Element | null, fallback: string) {
  if (!parent) return fallback;
  const fill = Array.from(parent.children).find(
    (child) => child.namespaceURI === drawingNamespace
      && ["solidFill", "gradFill", "pattFill"].includes(child.localName),
  );
  return fill ? readColor(fill, fallback) : fallback;
}

function numberAttribute(element: Element | null, name: string, fallback = 0) {
  const value = Number(element?.getAttribute(name));
  return Number.isFinite(value) ? value : fallback;
}

function positionFor(element: Element, propertiesName: string, allowZeroExtent = false) {
  const properties = directChild(element, presentationNamespace, propertiesName);
  const transform = properties
    ? firstDescendant(properties, drawingNamespace, "xfrm")
    : null;
  const offset = transform ? directChild(transform, drawingNamespace, "off") : null;
  const extent = transform ? directChild(transform, drawingNamespace, "ext") : null;
  if (!offset || !extent) {
    throw new Error("A PowerPoint slide element has no usable position or size.");
  }

  const x = numberAttribute(offset, "x");
  const y = numberAttribute(offset, "y");
  const width = numberAttribute(extent, "cx");
  const height = numberAttribute(extent, "cy");
  if (width < 0 || height < 0 || (allowZeroExtent ? width === 0 && height === 0 : width === 0 || height === 0)) {
    throw new Error("A PowerPoint slide element has invalid dimensions.");
  }
  return {
    left: x / emuPerCssPixel,
    top: y / emuPerCssPixel,
    width: width / emuPerCssPixel,
    height: height / emuPerCssPixel,
    rotation: numberAttribute(transform, "rot") / 60000,
  };
}

function stylePosition(element: HTMLElement | SVGElement, position: ReturnType<typeof positionFor>) {
  element.style.position = "absolute";
  element.style.left = `${position.left}px`;
  element.style.top = `${position.top}px`;
  element.style.width = `${position.width}px`;
  element.style.height = `${position.height}px`;
  if (position.rotation) {
    element.style.transform = `rotate(${position.rotation}deg)`;
    element.style.transformOrigin = "center";
  }
}

function applyRunStyle(span: HTMLSpanElement, properties: Element | null) {
  if (!properties) return;
  const size = numberAttribute(properties, "sz", 1800) / 100;
  span.style.fontSize = `${size * (4 / 3)}px`;
  const font = firstDescendant(properties, drawingNamespace, "latin")?.getAttribute("typeface");
  if (font) span.style.fontFamily = font.replace(/[<>"'\\;]/g, "");
  else span.style.fontFamily = "Noto Sans Bengali, Arial, sans-serif";
  span.style.color = readSolidFill(properties, "#1B1B1B");
  if (["1", "true"].includes(properties.getAttribute("b")?.toLowerCase() ?? "")) {
    span.style.fontWeight = "bold";
  }
  if (["1", "true"].includes(properties.getAttribute("i")?.toLowerCase() ?? "")) {
    span.style.fontStyle = "italic";
  }
  if (properties.getAttribute("u") && properties.getAttribute("u") !== "none") {
    span.style.textDecoration = "underline";
  }
  if (properties.getAttribute("strike") && properties.getAttribute("strike") !== "noStrike") {
    span.style.textDecoration = `${span.style.textDecoration} line-through`.trim();
  }
}

function appendRun(parent: HTMLElement, run: Element, defaultProperties: Element | null) {
  const properties = directChild(run, drawingNamespace, "rPr")
    ?? directChild(run, drawingNamespace, "endParaRPr")
    ?? defaultProperties;
  const span = document.createElement("span");
  applyRunStyle(span, properties);
  for (const child of Array.from(run.children)) {
    if (child.namespaceURI === drawingNamespace && child.localName === "t") {
      span.append(document.createTextNode(child.textContent ?? ""));
    }
  }
  parent.append(span);
}

function renderTextBody(shape: Element, shapeElement: HTMLDivElement) {
  const textBody = directChild(shape, presentationNamespace, "txBody");
  if (!textBody) return;
  const bodyProperties = directChild(textBody, drawingNamespace, "bodyPr");
  const content = document.createElement("div");
  content.style.fontSize = "24px";
  content.style.color = "#1B1B1B";
  content.style.width = "100%";
  content.style.height = "100%";
  content.style.boxSizing = "border-box";
  content.style.overflow = "hidden";
  content.style.padding = [
    numberAttribute(bodyProperties, "tIns", 45720) / emuPerCssPixel,
    numberAttribute(bodyProperties, "rIns", 91440) / emuPerCssPixel,
    numberAttribute(bodyProperties, "bIns", 45720) / emuPerCssPixel,
    numberAttribute(bodyProperties, "lIns", 91440) / emuPerCssPixel,
  ].map((value) => `${value}px`).join(" ");
  content.style.display = "flex";
  content.style.flexDirection = "column";
  const anchor = bodyProperties?.getAttribute("anchor");
  content.style.justifyContent = anchor === "ctr"
    ? "center"
    : anchor === "b"
      ? "flex-end"
      : "flex-start";
  if (bodyProperties?.getAttribute("wrap") === "none") {
    content.style.whiteSpace = "pre";
  }

  for (const paragraph of Array.from(textBody.children).filter(
    (child) => child.namespaceURI === drawingNamespace && child.localName === "p",
  )) {
    const paragraphText = Array.from(paragraph.getElementsByTagNameNS(drawingNamespace, "t"))
      .map((text) => text.textContent ?? "")
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (/^Page\s+\d+\s+\(\s*\d+\s*\/\s*\d+\s*\)$/i.test(paragraphText)) continue;

    const paragraphProperties = directChild(paragraph, drawingNamespace, "pPr");
    const defaultRunProperties = directChild(paragraphProperties ?? paragraph, drawingNamespace, "defRPr");
    const paragraphElement = document.createElement("div");
    paragraphElement.style.margin = "0";
    paragraphElement.style.lineHeight = "1.2";
    paragraphElement.style.whiteSpace = "pre-wrap";
    paragraphElement.style.wordBreak = "break-word";
    const spacingBefore = paragraphProperties
      ? directChild(paragraphProperties, drawingNamespace, "spcBef")
      : null;
    const spacingBeforePoints = spacingBefore
      ? numberAttribute(directChild(spacingBefore, drawingNamespace, "spcPts"), "val") / 100
      : 0;
    if (spacingBeforePoints > 0) {
      paragraphElement.style.marginTop = `${spacingBeforePoints * (4 / 3)}px`;
    }
    const spacingAfter = paragraphProperties
      ? directChild(paragraphProperties, drawingNamespace, "spcAft")
      : null;
    const spacingInPoints = spacingAfter
      ? numberAttribute(directChild(spacingAfter, drawingNamespace, "spcPts"), "val") / 100
      : 0;
    if (spacingInPoints > 0) {
      paragraphElement.style.marginBottom = `${spacingInPoints * (4 / 3)}px`;
    }
    const lineSpacing = paragraphProperties
      ? directChild(paragraphProperties, drawingNamespace, "lnSpc")
      : null;
    const linePoints = lineSpacing
      ? numberAttribute(directChild(lineSpacing, drawingNamespace, "spcPts"), "val") / 100
      : 0;
    if (linePoints > 0) {
      paragraphElement.style.lineHeight = `${linePoints * (4 / 3) / 16}`;
    }
    const leftMargin = numberAttribute(paragraphProperties, "marL");
    const indent = numberAttribute(paragraphProperties, "indent");
    if (leftMargin) paragraphElement.style.marginLeft = `${leftMargin / emuPerCssPixel}px`;
    if (indent) paragraphElement.style.textIndent = `${indent / emuPerCssPixel}px`;
    const alignment = paragraphProperties?.getAttribute("algn");
    paragraphElement.style.textAlign = alignment === "ctr"
      ? "center"
      : alignment === "r"
        ? "right"
        : alignment === "just"
          ? "justify"
          : "left";
    const bullet = firstDescendant(paragraphProperties ?? paragraph, drawingNamespace, "buChar");
    if (bullet) {
      paragraphElement.append(document.createTextNode(`${bullet.getAttribute("char") ?? "•"} `));
    } else {
      const autoNumber = firstDescendant(paragraphProperties ?? paragraph, drawingNamespace, "buAutoNum");
      if (autoNumber) paragraphElement.append(document.createTextNode("• "));
    }

    for (const child of Array.from(paragraph.children)) {
      if (child.namespaceURI !== drawingNamespace) continue;
      if (child.localName === "r" || child.localName === "fld") {
        appendRun(paragraphElement, child, defaultRunProperties);
      } else if (child.localName === "br") {
        paragraphElement.append(document.createElement("br"));
      }
    }
    if (paragraphElement.childNodes.length === 0) paragraphElement.append(document.createElement("br"));
    content.append(paragraphElement);
  }
  shapeElement.append(content);
}

function createShape(shape: Element) {
  const position = positionFor(shape, "spPr");
  const properties = directChild(shape, presentationNamespace, "spPr");
  const geometry = properties
    ? firstDescendant(properties, drawingNamespace, "prstGeom")?.getAttribute("prst")
    : null;
  const element = document.createElement("div");
  stylePosition(element, position);
  element.style.boxSizing = "border-box";
  element.style.overflow = "hidden";
  element.style.backgroundColor = readSolidFill(properties, "transparent");
  if (geometry === "ellipse" || geometry === "arc") element.style.borderRadius = "50%";
  if (geometry === "roundRect") element.style.borderRadius = "8px";

  const line = properties ? directChild(properties, drawingNamespace, "ln") : null;
  if (line && !directChild(line, drawingNamespace, "noFill")) {
    const lineColor = readSolidFill(line, "transparent");
    const lineWidth = Math.max(0.5, numberAttribute(line, "w", 12700) / emuPerCssPixel);
    if (lineColor !== "transparent") element.style.border = `${lineWidth}px solid ${lineColor}`;
    const dash = line
      ? firstDescendant(line, drawingNamespace, "prstDash")?.getAttribute("val")
      : undefined;
    if (dash && dash !== "solid") element.style.borderStyle = "dashed";
  }
  renderTextBody(shape, element);
  return element;
}

function createConnector(connector: Element) {
  const position = positionFor(connector, "spPr", true);
  const properties = directChild(connector, presentationNamespace, "spPr");
  const line = properties ? directChild(properties, drawingNamespace, "ln") : null;
  const svgWidth = Math.max(position.width, 1);
  const svgHeight = Math.max(position.height, 1);
  const color = readSolidFill(line, "#1B1B1B");
  const thickness = Math.max(1, numberAttribute(line, "w", 12700) / emuPerCssPixel);
  const svg = document.createElementNS(svgNamespace, "svg");
  stylePosition(svg, { ...position, width: svgWidth, height: svgHeight });
  svg.setAttribute("viewBox", `0 0 ${svgWidth} ${svgHeight}`);
  const lineElement = document.createElementNS(svgNamespace, "line");
  lineElement.setAttribute("x1", position.width === 0 ? String(svgWidth / 2) : "0");
  lineElement.setAttribute("y1", position.height === 0 ? String(svgHeight / 2) : "0");
  lineElement.setAttribute("x2", position.width === 0 ? String(svgWidth / 2) : String(svgWidth));
  lineElement.setAttribute("y2", position.height === 0 ? String(svgHeight / 2) : String(svgHeight));
  lineElement.setAttribute("stroke", color);
  lineElement.setAttribute("stroke-width", String(thickness));
  const dash = line
    ? firstDescendant(line, drawingNamespace, "prstDash")?.getAttribute("val")
    : undefined;
  if (dash && dash !== "solid") lineElement.setAttribute("stroke-dasharray", `${thickness * 4} ${thickness * 3}`);
  svg.append(lineElement);
  return svg;
}

function imageMimeType(path: string) {
  const extension = path.split(".").pop()?.toLowerCase();
  const mimeTypes: Record<string, string> = {
    bmp: "image/bmp",
    gif: "image/gif",
    jpeg: "image/jpeg",
    jpg: "image/jpeg",
    png: "image/png",
    svg: "image/svg+xml",
    webp: "image/webp",
  };
  return extension ? mimeTypes[extension] : undefined;
}

async function createPicture(
  picture: Element,
  archive: JSZip,
  slidePart: string,
  relationships: Map<string, Relationship>,
  objectUrls: string[],
) {
  const imageFill = directChild(picture, presentationNamespace, "blipFill");
  const blip = imageFill ? firstDescendant(imageFill, drawingNamespace, "blip") : null;
  const relationshipId = blip?.getAttributeNS(relationshipNamespace, "embed") ?? "";
  const relationship = relationships.get(relationshipId);
  if (!relationship || relationship.external) {
    throw new Error("A slide image is missing or references content outside the PPTX file.");
  }

  const imagePath = resolvePartPath(slidePart, relationship.target);
  const imageFile = archive.file(imagePath);
  if (!imageFile) throw new Error("A slide image could not be found inside the PPTX file.");
  const mimeType = imageMimeType(imagePath);
  if (!mimeType) throw new Error("This presentation contains an image format the browser converter cannot render.");

  const shapeProperties = directChild(picture, presentationNamespace, "spPr");
  const position = positionFor(picture, "spPr");
  const frame = document.createElement("div");
  stylePosition(frame, position);
  frame.style.overflow = "hidden";
  const image = document.createElement("img");
  image.alt = "";
  image.draggable = false;
  image.style.width = "100%";
  image.style.height = "100%";
  image.style.objectFit = imageFill
    && firstDescendant(imageFill, drawingNamespace, "srcRect")
    ? "cover"
    : "contain";
  const line = shapeProperties ? directChild(shapeProperties, drawingNamespace, "ln") : null;
  if (line && !directChild(line, drawingNamespace, "noFill")) {
    const lineColor = readSolidFill(line, "transparent");
    if (lineColor !== "transparent") {
      frame.style.border = `${Math.max(0.5, numberAttribute(line, "w", 12700) / emuPerCssPixel)}px solid ${lineColor}`;
    }
  }

  const imageBlob = new Blob([await imageFile.async("arraybuffer")], { type: mimeType });
  const imageUrl = URL.createObjectURL(imageBlob);
  objectUrls.push(imageUrl);
  image.src = imageUrl;
  frame.append(image);
  return frame;
}

function slideBackground(slide: Element) {
  const commonSlideData = directChild(slide, presentationNamespace, "cSld");
  const background = commonSlideData
    ? directChild(commonSlideData, presentationNamespace, "bg")
    : null;
  const backgroundProperties = background
    ? directChild(background, presentationNamespace, "bgPr")
    : null;
  return readSolidFill(backgroundProperties, "#FFFFFF");
}

async function createSlideElement(
  slideDocument: Document,
  archive: JSZip,
  slidePart: string,
  width: number,
  height: number,
  objectUrls: string[],
) {
  const slide = slideDocument.documentElement;
  const commonSlideData = directChild(slide, presentationNamespace, "cSld");
  const shapeTree = commonSlideData
    ? firstDescendant(commonSlideData, presentationNamespace, "spTree")
    : null;
  if (!shapeTree) throw new Error("A PowerPoint slide has no readable content.");
  const slideElement = document.createElement("div");
  slideElement.setAttribute("aria-hidden", "true");
  slideElement.style.cssText = [
    "position:fixed",
    "left:0",
    "top:0",
    "z-index:-1",
    "pointer-events:none",
    `width:${width}px`,
    `height:${height}px`,
    "overflow:hidden",
    "box-sizing:border-box",
    `background:${slideBackground(slide)}`,
    "font-family:'Noto Sans Bengali','Arial Unicode MS',Arial,sans-serif",
  ].join(";");

  const relationships = await readRelationships(archive, slidePart);
  type GroupTransform = {
    chOffX: number;
    chOffY: number;
    scaleX: number;
    scaleY: number;
  };
  const applyGroupTransform = (element: HTMLElement | SVGElement, groupTransform?: GroupTransform) => {
    if (!groupTransform) return;
    const left = Number.parseFloat(element.style.left || "0");
    const top = Number.parseFloat(element.style.top || "0");
    const width = Number.parseFloat(element.style.width || "0");
    const height = Number.parseFloat(element.style.height || "0");
    element.style.left = `${(left - groupTransform.chOffX) * groupTransform.scaleX}px`;
    element.style.top = `${(top - groupTransform.chOffY) * groupTransform.scaleY}px`;
    if (width) element.style.width = `${width * groupTransform.scaleX}px`;
    if (height) element.style.height = `${height * groupTransform.scaleY}px`;
  };
  const appendChildren = async (
    parent: Element,
    target: HTMLElement = slideElement,
    groupTransform?: GroupTransform,
  ) => {
    for (const child of Array.from(parent.children)) {
      if (child.namespaceURI !== presentationNamespace) continue;
      if (child.localName === "sp") {
        const shape = createShape(child);
        applyGroupTransform(shape, groupTransform);
        target.append(shape);
      } else if (child.localName === "pic") {
        const picture = await createPicture(
          child,
          archive,
          slidePart,
          relationships,
          objectUrls,
        );
        applyGroupTransform(picture, groupTransform);
        target.append(picture);
      } else if (child.localName === "cxnSp") {
        const connector = createConnector(child);
        applyGroupTransform(connector, groupTransform);
        target.append(connector);
      } else if (child.localName === "grpSp") {
        const groupProperties = directChild(child, presentationNamespace, "grpSpPr");
        const transform = groupProperties
          ? firstDescendant(groupProperties, drawingNamespace, "xfrm")
          : null;
        const offset = transform ? directChild(transform, drawingNamespace, "off") : null;
        const extent = transform ? directChild(transform, drawingNamespace, "ext") : null;
        const childOffset = transform ? directChild(transform, drawingNamespace, "chOff") : null;
        const childExtent = transform ? directChild(transform, drawingNamespace, "chExt") : null;
        const wrapper = document.createElement("div");
        wrapper.style.position = "absolute";
        wrapper.style.overflow = "visible";
        if (offset && extent) {
          wrapper.style.left = `${numberAttribute(offset, "x") / emuPerCssPixel}px`;
          wrapper.style.top = `${numberAttribute(offset, "y") / emuPerCssPixel}px`;
          wrapper.style.width = `${numberAttribute(extent, "cx") / emuPerCssPixel}px`;
          wrapper.style.height = `${numberAttribute(extent, "cy") / emuPerCssPixel}px`;
        }
        const chOffX = numberAttribute(childOffset, "x") / emuPerCssPixel;
        const chOffY = numberAttribute(childOffset, "y") / emuPerCssPixel;
        const chWidth = numberAttribute(childExtent, "cx") / emuPerCssPixel;
        const chHeight = numberAttribute(childExtent, "cy") / emuPerCssPixel;
        const wrapperWidth = numberAttribute(extent, "cx") / emuPerCssPixel;
        const wrapperHeight = numberAttribute(extent, "cy") / emuPerCssPixel;
        target.append(wrapper);
        await appendChildren(child, wrapper, {
          chOffX,
          chOffY,
          scaleX: chWidth > 0 ? wrapperWidth / chWidth : 1,
          scaleY: chHeight > 0 ? wrapperHeight / chHeight : 1,
        });
      } else if (child.localName === "graphicFrame") {
        let frameText = Array.from(
          child.getElementsByTagNameNS(drawingNamespace, "t"),
        ).map((text) => text.textContent ?? "").join(" ").trim();
        let unsupportedWarning = "";
        const graphicData = firstDescendant(child, drawingNamespace, "graphicData");
        const graphicUri = graphicData?.getAttribute("uri") ?? "";
        if (graphicUri.includes("smartArt")) {
          unsupportedWarning = "Unsupported SmartArt graphic";
        } else if (child.getElementsByTagNameNS(
          "http://schemas.openxmlformats.org/presentationml/2006/main",
          "OLEObj",
        ).length) {
          unsupportedWarning = "Unsupported embedded PowerPoint object";
        }
        const chart = child.getElementsByTagNameNS(chartNamespace, "chart").item(0);
        const chartRelationshipId = chart?.getAttributeNS(relationshipNamespace, "id")
          ?? chart?.getAttribute("r:id")
          ?? "";
        if (chartRelationshipId) {
          const chartRelationship = relationships.get(chartRelationshipId);
          if (chartRelationship && !chartRelationship.external) {
            try {
              const chartPath = resolvePartPath(slidePart, chartRelationship.target);
              const chartFile = archive.file(chartPath);
              if (chartFile) {
                const chartDocument = parseXml(await chartFile.async("text"), "chart");
                const chartText = [
                  ...Array.from(chartDocument.getElementsByTagNameNS(chartNamespace, "t"))
                    .map((text) => text.textContent ?? ""),
                  ...Array.from(chartDocument.getElementsByTagNameNS(chartNamespace, "v"))
                    .map((text) => text.textContent ?? ""),
                ].map((text) => text.trim()).filter(Boolean);
                frameText = Array.from(new Set([...frameText ? [frameText] : [], ...chartText])).join(" ");
              }
            } catch {
              unsupportedWarning = "Chart data could not be read";
            }
          }
        }
        if (chartRelationshipId && !frameText && !unsupportedWarning) {
          unsupportedWarning = "Chart content could not be rendered";
        }
        if (frameText || unsupportedWarning) {
          const position = positionFor(child, "spPr", true);
          const textElement = document.createElement("div");
          stylePosition(textElement, position);
          applyGroupTransform(textElement, groupTransform);
          textElement.style.cssText +=
            ";box-sizing:border-box;padding:8px;background:rgba(255,255,255,.92);color:#17201C;font-size:14px;overflow:hidden;";
          textElement.textContent = unsupportedWarning
            ? `${unsupportedWarning}${frameText ? ` — ${frameText}` : ""}`
            : frameText;
          target.append(textElement);
        }
      }
    }
  };
  await appendChildren(shapeTree);
  return slideElement;
}

export async function renderPowerPointPdf(
  file: File,
  onProgress: (progress: number) => void,
  onStatus?: (status: string) => void,
) {
  let archive: JSZip;
  try {
    archive = await JSZip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error("This PPTX file is invalid or could not be opened.");
  }

  const presentationPart = "ppt/presentation.xml";
  const presentationFile = archive.file(presentationPart);
  if (!presentationFile) {
    throw new Error("This file is not a readable PowerPoint presentation. Select a .pptx file.");
  }
  onStatus?.("Reading slide order on your device...");

  const presentation = parseXml(await presentationFile.async("text"), "presentation");
  const relationships = await readRelationships(archive, presentationPart);
  const slideSize = firstDescendant(presentation.documentElement, presentationNamespace, "sldSz");
  const widthEmu = numberAttribute(slideSize, "cx");
  const heightEmu = numberAttribute(slideSize, "cy");
  if (widthEmu <= 0 || heightEmu <= 0) {
    throw new Error("The PowerPoint slide dimensions are invalid.");
  }

  const widthPx = widthEmu / emuPerCssPixel;
  const heightPx = heightEmu / emuPerCssPixel;
  if (widthPx * heightPx * (2 ** 2) > 20_000_000) {
    throw new Error("These slide dimensions are too large to render safely in your browser.");
  }

  const slideIds = Array.from(
    presentation.getElementsByTagNameNS(presentationNamespace, "sldId"),
  );
  if (slideIds.length === 0) throw new Error("This PowerPoint file does not contain any slides.");
  if (slideIds.length > 500) {
    throw new Error(
      `This presentation has ${slideIds.length} slides, exceeding the 500-slide browser conversion limit.`,
    );
  }

  const slideParts = slideIds.map((slideId) => {
    const relationship = relationships.get(readRelationshipId(slideId));
    if (!relationship || relationship.external) {
      throw new Error("A slide is missing or references content outside the PPTX file.");
    }
    return resolvePartPath(presentationPart, relationship.target);
  });
  const slideWidthPoints = widthEmu / emuPerPoint;
  const slideHeightPoints = heightEmu / emuPerPoint;
  const orientation = slideWidthPoints > slideHeightPoints ? "landscape" : "portrait";
  const pdf = new jsPDF({
    orientation,
    unit: "pt",
    format: [slideWidthPoints, slideHeightPoints],
    compress: true,
  });
  try {
    const banglaFont = new FontFace(
      "Noto Sans Bengali",
      "url(/fonts/NotoSansBengali-Regular.ttf)",
    );
    await banglaFont.load();
    document.fonts.add(banglaFont);
  } catch {
    onStatus?.("A local Bangla fallback font was unavailable; browser Unicode fallback will be used.");
  }
  const { default: html2canvas } = await import("html2canvas");
  await document.fonts.ready;

  for (let index = 0; index < slideParts.length; index++) {
    const slidePart = slideParts[index];
    if (!slidePart) throw new Error("A PowerPoint slide could not be located.");
    const slideFile = archive.file(slidePart);
    if (!slideFile) throw new Error("A PowerPoint slide could not be found in the presentation.");

    onStatus?.(`Rendering slide ${index + 1} of ${slideParts.length} on your device...`);
    const objectUrls: string[] = [];
    let slideElement: HTMLDivElement | null = null;
    let canvas: HTMLCanvasElement | null = null;
    try {
      const slideDocument = parseXml(await slideFile.async("text"), "slide");
      slideElement = await createSlideElement(
        slideDocument,
        archive,
        slidePart,
        widthPx,
        heightPx,
        objectUrls,
      );
      document.body.append(slideElement);
      const images = Array.from(slideElement.getElementsByTagName("img"));
      await Promise.all(images.map((image) => image.decode()));
      canvas = await html2canvas(slideElement, {
        backgroundColor: slideBackground(slideDocument.documentElement),
        height: Math.ceil(heightPx),
        logging: false,
        scale: 2,
        width: Math.ceil(widthPx),
        windowHeight: Math.ceil(heightPx),
        windowWidth: Math.ceil(widthPx),
      });

      if (index > 0) {
        pdf.addPage([slideWidthPoints, slideHeightPoints], orientation);
      }
      pdf.addImage(
        canvas.toDataURL("image/png"),
        "PNG",
        0,
        0,
        slideWidthPoints,
        slideHeightPoints,
        undefined,
        "FAST",
      );
      const shortEdgePoints = Math.min(slideWidthPoints, slideHeightPoints);
      const pageNumberFontSize = Math.min(12, Math.max(6, shortEdgePoints * 0.015));
      const pageNumberMargin = Math.max(pageNumberFontSize * 1.5, shortEdgePoints * 0.02);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(pageNumberFontSize);
      pdf.setTextColor(96, 105, 100);
      pdf.text(
        `Page ${index + 1}`,
        slideWidthPoints - pageNumberMargin,
        slideHeightPoints - pageNumberMargin,
        { align: "right" },
      );
    } catch (cause) {
      if (cause instanceof Error && cause.message.startsWith("This presentation")) throw cause;
      throw new Error(
        cause instanceof Error
          ? `Slide ${index + 1} could not be rendered: ${cause.message}`
          : `Slide ${index + 1} could not be rendered in your browser.`,
      );
    } finally {
      canvas?.remove();
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      slideElement?.remove();
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    }
    onProgress(10 + Math.round(((index + 1) / slideParts.length) * 80));
  }

  onStatus?.("Writing the PDF on your device...");
  const outputBytes = new Uint8Array(pdf.output("arraybuffer"));
  try {
    const { PDFDocument } = await import("pdf-lib");
    const verification = await PDFDocument.load(outputBytes);
    if (verification.getPageCount() !== slideParts.length) {
      throw new Error(
        `The generated PDF has ${verification.getPageCount()} page${verification.getPageCount() === 1 ? "" : "s"}, but ${slideParts.length} source slide${slideParts.length === 1 ? "" : "s"} were expected.`,
      );
    }
  } catch (cause) {
    throw new Error(
      cause instanceof Error
        ? `The generated PDF could not be validated: ${cause.message}`
        : "The generated PDF could not be validated.",
    );
  }
  return outputBytes;
}
