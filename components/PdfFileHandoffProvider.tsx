"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export const PDF_FILE_HANDOFF_HASH = "#pdforbit-file-handoff";

function subscribeToHandoffHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getHandoffHash() {
  return window.location.hash;
}

function getServerHandoffHash() {
  return "";
}

function updateHandoffHash(marked: boolean) {
  if (typeof window === "undefined") return;
  const hasMarker = window.location.hash === PDF_FILE_HANDOFF_HASH;
  if (hasMarker === marked) return;

  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}${marked ? PDF_FILE_HANDOFF_HASH : ""}`,
  );
  window.dispatchEvent(new Event("hashchange"));
}

export function usePdfFileHandoffMarker() {
  return useSyncExternalStore(
    subscribeToHandoffHash,
    getHandoffHash,
    getServerHandoffHash,
  );
}

export function markPdfFileHandoff() {
  updateHandoffHash(true);
}

export function clearPdfFileHandoffMarker() {
  updateHandoffHash(false);
}

type PdfFileHandoff = {
  files: File[];
  toolSlug: string;
};

type PdfFileHandoffContextValue = {
  handoff: PdfFileHandoff | null;
  stageFiles: (files: File[], toolSlug: string) => void;
  clearHandoff: () => void;
};

const PdfFileHandoffContext = createContext<PdfFileHandoffContextValue | null>(null);

export function PdfFileHandoffProvider({ children }: { children: ReactNode }) {
  const [handoff, setHandoff] = useState<PdfFileHandoff | null>(null);

  const stageFiles = useCallback((files: File[], toolSlug: string) => {
    setHandoff({ files, toolSlug });
  }, []);

  const clearHandoff = useCallback(() => {
    setHandoff(null);
  }, []);

  const value = useMemo(
    () => ({ handoff, stageFiles, clearHandoff }),
    [handoff, stageFiles, clearHandoff],
  );

  return (
    <PdfFileHandoffContext.Provider value={value}>
      {children}
    </PdfFileHandoffContext.Provider>
  );
}

export function usePdfFileHandoff() {
  const context = useContext(PdfFileHandoffContext);
  if (!context) {
    throw new Error("usePdfFileHandoff must be used within PdfFileHandoffProvider.");
  }
  return context;
}
