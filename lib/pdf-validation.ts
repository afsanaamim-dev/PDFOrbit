export const MAX_FILE_SIZE = 50 * 1024 * 1024;

export function validateFiles(files: File[], acceptedTypes: string[], multiple: boolean) {
  if (!multiple && files.length > 1) {
    return "Please select only one file.";
  }
  if (multiple && files.length === 0) {
    return "Please select at least one file.";
  }

  for (const file of files) {
    if (file.size === 0) return `${file.name} is empty.`;
    if (file.size > MAX_FILE_SIZE) return "This file is too large to process. Choose a smaller file and try again.";

    const extension = `.${file.name.split(".").pop()?.toLowerCase() ?? ""}`;
    const accepted = acceptedTypes.some(
      (type) => type.startsWith(".") ? extension === type : file.type === type,
    );
    if (!accepted) return `${file.name} is not a supported file type.`;
  }
  return null;
}

export function safeDownloadName(name: string, fallback: string) {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  return cleaned || fallback;
}

export function buildOutputFilename(value: string, fallback: string) {
  const extension = fallback.match(/\.[^.]+$/)?.[0] ?? "";
  const extensionPattern = extension
    ? new RegExp(`(?:\\s*${extension.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})+$`, "i")
    : null;
  const cleanBase = (name: string) => {
    let base = name
      .replace(/[<>:"/\\|?*\u0000-\u001F\u007F-\u009F]/g, "-")
      .trim()
      .replace(/[ .]+$/g, "");
    if (extensionPattern) {
      base = base.replace(extensionPattern, "").trim().replace(/[ .]+$/g, "");
    }
    return base;
  };
  const base = cleanBase(value) || cleanBase(fallback.replace(/\.[^.]+$/, "")) || "document";
  const safeBase = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base)
    ? `_${base}`
    : base;
  return `${safeBase}${extension}`;
}

export function sanitizePdfFilenameBase(value: string) {
  return value
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/^ +| +$/g, "")
    .replace(/(?:\.pdf)+$/i, "");
}

export function buildPdfDownloadFilename(value: string) {
  const base = sanitizePdfFilenameBase(value) || "merged-document";
  const safeBase = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)
    ? `_${base}`
    : base;
  return `${safeBase}.pdf`;
}
