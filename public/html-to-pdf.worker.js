"use strict";

const MAX_SOURCE_BYTES = 1024 * 1024;
const MAX_NODES = 5000;
const MAX_DEPTH = 32;
const MAX_TEXT_LENGTH = 100000;
const MAX_BLOCKS = 2000;
const ACTIVE_TAGS = new Set([
  "applet", "audio", "base", "button", "canvas", "embed", "form", "frame",
  "frameset", "iframe", "img", "input", "link", "math", "meta", "object",
  "portal", "script", "select", "source", "style", "svg", "textarea", "track",
  "video",
]);
const ALLOWED_TAGS = new Set([
  "a", "article", "b", "blockquote", "body", "br", "caption", "center", "code",
  "dd", "div", "dl", "dt", "em", "footer", "h1", "h2", "h3", "h4", "h5", "h6",
  "head", "header", "hr", "html", "i", "li", "main", "ol", "p", "pre", "section",
  "span", "strong", "table", "tbody", "td", "tfoot", "th", "thead", "title", "tr",
  "u", "ul",
]);
const VOID_TAGS = new Set(["br", "hr"]);
const BLOCK_TAGS = new Set([
  "blockquote", "caption", "dd", "div", "dl", "dt", "footer", "h1", "h2", "h3",
  "h4", "h5", "h6", "header", "hr", "li", "main", "p", "pre", "section", "table", "td",
  "th", "tr", "ul", "ol",
]);
const CONTAINER_TAGS = new Set(["body", "div", "footer", "header", "html", "main", "section"]);
const NAMED_ENTITIES = new Map([
  ["amp", "&"], ["apos", "'"], ["copy", "\u00a9"], ["gt", ">"], ["hellip", "\u2026"],
  ["lt", "<"], ["mdash", "\u2014"], ["nbsp", "\u00a0"], ["ndash", "\u2013"],
  ["quot", "\""], ["reg", "\u00ae"], ["trade", "\u2122"],
]);
const NAMED_COLORS = new Map([
  ["black", "#000000"], ["blue", "#0000ff"], ["gray", "#808080"],
  ["green", "#008000"], ["maroon", "#800000"], ["navy", "#000080"],
  ["orange", "#ffa500"], ["purple", "#800080"], ["red", "#ff0000"],
  ["teal", "#008080"], ["white", "#ffffff"],
]);

function decodeEntities(value) {
  return value.replace(/&(#(?:x[0-9a-f]{1,6}|[0-9]{1,7})|[a-z][a-z0-9]{1,20});/gi, (match, entity) => {
    if (entity[0] !== "#") return NAMED_ENTITIES.get(entity.toLowerCase()) ?? match;
    const hexadecimal = entity[1]?.toLowerCase() === "x";
    const number = Number.parseInt(entity.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
    if (!Number.isInteger(number) || number < 1 || number > 0x10ffff || (number >= 0xd800 && number <= 0xdfff)) {
      return "\ufffd";
    }
    return String.fromCodePoint(number);
  });
}

function parseColor(value) {
  const normalized = value.trim().toLowerCase();
  if (NAMED_COLORS.has(normalized)) return NAMED_COLORS.get(normalized);
  if (/^#[0-9a-f]{6}$/.test(normalized)) return normalized;
  if (/^#[0-9a-f]{3}$/.test(normalized)) {
    return `#${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}${normalized[3]}${normalized[3]}`;
  }
  return null;
}

function parseStyle(styleText, inherited) {
  if (styleText.length > 1024) return inherited;
  const style = { ...inherited };
  for (const declaration of styleText.split(";")) {
    const separator = declaration.indexOf(":");
    if (separator < 1) continue;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim().toLowerCase();
    if (property === "color") {
      const color = parseColor(value);
      if (color) style.color = color;
    } else if (property === "font-size") {
      const match = value.match(/^(\d{1,2}(?:\.\d{1,2})?)(px|pt|em|rem|%)$/);
      if (match) {
        const amount = Number(match[1]);
        const unit = match[2];
        const points = unit === "pt" ? amount : unit === "px" ? amount * 0.75
          : unit === "%" ? amount * 0.12 : amount * 12;
        if (Number.isFinite(points)) style.fontSize = Math.max(7, Math.min(30, points));
      }
    } else if (property === "font-weight" && /^(normal|bold|400|700)$/.test(value)) {
      style.bold = value === "bold" || value === "700";
    } else if (property === "font-style" && /^(normal|italic)$/.test(value)) {
      style.italic = value === "italic";
    } else if (property === "text-align" && /^(left|center|right)$/.test(value)) {
      style.align = value;
    }
  }
  return style;
}

function findTagEnd(source, start) {
  let quote = "";
  for (let index = start; index < source.length; index++) {
    const character = source[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === "\"" || character === "'") {
      quote = character;
    } else if (character === ">") {
      return index;
    }
  }
  throw new Error("The HTML contains an incomplete tag.");
}

function readAttributes(source) {
  const attributes = new Map();
  const expression = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  let count = 0;
  while ((match = expression.exec(source)) !== null) {
    count++;
    if (count > 32) throw new Error("An HTML element has too many attributes.");
    if (match[0].length === 0) break;
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function makeStyle(tag, attributes, inherited) {
  const style = { ...inherited };
  if (tag === "b" || tag === "strong") style.bold = true;
  if (tag === "i" || tag === "em") style.italic = true;
  const heading = tag.match(/^h([1-6])$/);
  if (heading) {
    style.bold = true;
    style.fontSize = [24, 20, 17, 15, 13, 11][Number(heading[1]) - 1];
  }
  const inlineStyle = attributes.get("style");
  return inlineStyle ? parseStyle(inlineStyle, style) : style;
}

function parseHtml(source) {
  if (new TextEncoder().encode(source).byteLength > MAX_SOURCE_BYTES) {
    throw new Error("The HTML file is too large for local rendering.");
  }

  const root = { tag: "#root", children: [], style: { bold: false, italic: false, fontSize: 11, color: "#000000", align: "left" } };
  const stack = [root];
  let position = 0;
  let nodeCount = 0;
  let textLength = 0;

  function addText(text) {
    if (!text) return;
    textLength += text.length;
    if (textLength > MAX_TEXT_LENGTH) throw new Error("The HTML contains too much text to render safely.");
    nodeCount++;
    if (nodeCount > MAX_NODES) throw new Error("The HTML document is too complex to render safely.");
    stack[stack.length - 1].children.push({ text, style: stack[stack.length - 1].style });
  }

  while (position < source.length) {
    if (source.startsWith("<!--", position)) {
      const end = source.indexOf("-->", position + 4);
      if (end < 0) throw new Error("The HTML contains an incomplete comment.");
      position = end + 3;
      continue;
    }
    if (source[position] !== "<") {
      const next = source.indexOf("<", position);
      addText(source.slice(position, next < 0 ? source.length : next));
      position = next < 0 ? source.length : next;
      continue;
    }

    const end = findTagEnd(source, position + 1);
    const tagSource = source.slice(position + 1, end).trim();
    position = end + 1;
    if (!tagSource || tagSource[0] === "!" || tagSource[0] === "?") continue;

    const closing = tagSource[0] === "/";
    const tagBody = closing ? tagSource.slice(1).trim() : tagSource;
    const nameMatch = tagBody.match(/^([a-z][a-z0-9:-]*)/i);
    if (!nameMatch) continue;
    const tag = nameMatch[1].toLowerCase();

    if (ACTIVE_TAGS.has(tag)) {
      throw new Error("This HTML contains active or embedded content that is not supported.");
    }
    if (!ALLOWED_TAGS.has(tag)) {
      throw new Error("This HTML contains an unsupported element.");
    }

    if (closing) {
      let found = -1;
      for (let index = stack.length - 1; index > 0; index--) {
        if (stack[index].tag === tag) {
          found = index;
          break;
        }
      }
      if (found > 0) stack.length = found;
      continue;
    }

    nodeCount++;
    if (nodeCount > MAX_NODES) throw new Error("The HTML document is too complex to render safely.");
    const attributes = readAttributes(tagBody.slice(nameMatch[0].length));
    const parent = stack[stack.length - 1];
    const node = {
      tag,
      children: [],
      style: makeStyle(tag, attributes, parent.style),
    };
    parent.children.push(node);

    if (!VOID_TAGS.has(tag) && !tagBody.endsWith("/")) {
      if (stack.length >= MAX_DEPTH) throw new Error("The HTML document is nested too deeply to render safely.");
      stack.push(node);
    }
  }

  return flattenDocument(root);
}

function appendRuns(target, runs) {
  for (const run of runs) {
    if (!run.text) continue;
    for (let start = 0; start < run.text.length;) {
      let end = Math.min(start + 4096, run.text.length);
      if (end < run.text.length && run.text.charCodeAt(end - 1) >= 0xd800
        && run.text.charCodeAt(end - 1) <= 0xdbff) end--;
      const piece = run.text.slice(start, end);
      const previous = target[target.length - 1];
      if (previous && previous.bold === run.bold && previous.italic === run.italic
        && previous.fontSize === run.fontSize && previous.color === run.color
        && previous.text.length + piece.length <= 4096) {
        previous.text += piece;
      } else {
        target.push({ ...run, text: piece });
      }
      start = end;
    }
  }
}

function collectInline(node, preserveWhitespace = false) {
  if (typeof node.text === "string") {
    const value = decodeEntities(node.text);
    const text = preserveWhitespace ? value : value.replace(/\s+/g, " ");
    return text ? [{
      text,
      bold: node.style.bold,
      italic: node.style.italic,
      fontSize: node.style.fontSize,
      color: node.style.color,
    }] : [];
  }
  if (node.tag === "head" || node.tag === "title") return [];
  const preserve = preserveWhitespace || node.tag === "pre";
  const runs = [];
  for (const child of node.children) {
    if (child.tag === "br") {
      appendRuns(runs, [{
        text: "\n",
        bold: child.style.bold,
        italic: child.style.italic,
        fontSize: child.style.fontSize,
        color: child.style.color,
      }]);
    } else {
      appendRuns(runs, collectInline(child, preserve));
    }
  }
  return runs;
}

function flattenDocument(root) {
  const blocks = [];

  function addBlock(node, kind, prefix = "") {
    const runs = [];
    if (prefix) {
      runs.push({ text: prefix, bold: false, italic: false, fontSize: 11, color: "#000000" });
    }
    appendRuns(runs, collectInline(node, node.tag === "pre"));
    while (runs.length && !runs[0].text.trim()) runs.shift();
    while (runs.length && !runs[runs.length - 1].text.trim()) runs.pop();
    if (runs.length) {
      blocks.push({ kind, align: node.style.align, runs });
      if (blocks.length > MAX_BLOCKS) throw new Error("The HTML contains too many sections to render safely.");
    }
  }

  function containsBlock(node) {
    return node.children.some((child) =>
      typeof child.text !== "string" && BLOCK_TAGS.has(child.tag),
    );
  }

  function visitContainer(node) {
    let inline = [];
    const flush = () => {
      if (!inline.length) return;
      const wrapper = { tag: "p", style: node.style, children: inline };
      addBlock(wrapper, "p");
      inline = [];
    };

    for (const child of node.children) {
      if (typeof child.text !== "string" && (child.tag === "head" || child.tag === "title")) {
        continue;
      }
      if (typeof child.text !== "string" && CONTAINER_TAGS.has(child.tag)) {
        flush();
        visitContainer(child);
        continue;
      }
      if (typeof child.text !== "string" && BLOCK_TAGS.has(child.tag)) {
        flush();
        visit(child);
      } else {
        inline.push(child);
      }
    }
    flush();
  }

  function visit(node) {
    if (node.tag === "head" || node.tag === "title") return;
    if (CONTAINER_TAGS.has(node.tag)) {
      visitContainer(node);
      return;
    }
    if (node.tag === "ul" || node.tag === "ol") {
      let index = 0;
      for (const child of node.children) {
        if (child.tag !== "li") continue;
        index++;
        addBlock(child, "li", node.tag === "ol" ? `${index}. ` : "\u2022 ");
        for (const nested of child.children) {
          if (nested.tag === "ul" || nested.tag === "ol") visit(nested);
        }
      }
      return;
    }
    if (node.tag === "table") {
      for (const row of node.children.flatMap((child) => child.tag === "tr" ? [child] : child.children.filter((nested) => nested.tag === "tr"))) {
        const cells = row.children.filter((child) => child.tag === "td" || child.tag === "th");
        const runs = [];
        cells.forEach((cell, index) => {
          if (index > 0) runs.push({ text: "  |  ", bold: false, italic: false, fontSize: 10, color: "#000000" });
          appendRuns(runs, collectInline(cell));
        });
        if (runs.length) blocks.push({ kind: "table", align: "left", runs });
        if (blocks.length > MAX_BLOCKS) throw new Error("The HTML contains too many sections to render safely.");
      }
      return;
    }
    if (node.tag === "hr") {
      blocks.push({ kind: "hr", align: "left", runs: [] });
      if (blocks.length > MAX_BLOCKS) throw new Error("The HTML contains too many sections to render safely.");
      return;
    }
    if (node.tag === "p" || node.tag === "blockquote" || node.tag === "pre"
      || /^h[1-6]$/.test(node.tag) || node.tag === "li" || node.tag === "caption") {
      addBlock(node, node.tag);
      for (const child of node.children) {
        if (child.tag === "ul" || child.tag === "ol") visit(child);
      }
      return;
    }
    if (containsBlock(node)) {
      visitContainer(node);
      return;
    }
    addBlock(node, "p");
  }

  visitContainer(root);
  return blocks;
}

self.onmessage = (event) => {
  const request = event.data;
  if (!request || typeof request.id !== "string" || !(request.source instanceof ArrayBuffer)) return;
  try {
    if (request.source.byteLength > MAX_SOURCE_BYTES) {
      throw new Error("The HTML file is too large for local rendering.");
    }
    const source = new TextDecoder("utf-8").decode(request.source);
    const blocks = parseHtml(source);
    self.postMessage({ id: request.id, ok: true, blocks });
  } catch (error) {
    self.postMessage({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : "The HTML file could not be parsed safely.",
    });
  }
};
