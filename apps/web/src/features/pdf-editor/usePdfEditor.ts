import { useCallback, useState } from "react";
import { arrayMove } from "@dnd-kit/sortable";
import { resolveToPdfBytes } from "../document-import/resolveToPdfBytes";
import { exportPdf, loadSource, pageRefsForSource } from "./pdfEngine";
import type { DocumentSource, PageRef, Rotation, TextEdit } from "./types";

function normalizeRotation(degrees: number): Rotation {
  const normalized = ((degrees % 360) + 360) % 360;
  return normalized as Rotation;
}

async function ingestFile(file: File): Promise<{ source: DocumentSource; refs: PageRef[] }> {
  const pdfBytes = await resolveToPdfBytes(file);
  const source = await loadSource(file.name, pdfBytes);
  const refs = pageRefsForSource(source);
  return { source, refs };
}

export function usePdfEditor() {
  const [sources, setSources] = useState<Map<string, DocumentSource>>(new Map());
  const [pages, setPages] = useState<PageRef[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openDocument = useCallback(async (file: File) => {
    setError(null);
    setIsProcessing(true);
    try {
      const { source, refs } = await ingestFile(file);
      setSources(new Map([[source.id, source]]));
      setPages(refs);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo abrir el archivo.");
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const addPages = useCallback(async (files: FileList | File[]) => {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    setError(null);
    setIsProcessing(true);
    const failed: string[] = [];
    try {
      for (const file of fileList) {
        try {
          const { source, refs } = await ingestFile(file);
          setSources((prev) => new Map(prev).set(source.id, source));
          setPages((prev) => [...prev, ...refs]);
        } catch {
          failed.push(file.name);
        }
      }
      if (failed.length > 0) {
        setError(`No se pudo agregar: ${failed.join(", ")}`);
      }
    } finally {
      setIsProcessing(false);
    }
  }, []);

  const removePages = useCallback((ids: Set<string>) => {
    if (ids.size === 0) return;
    setPages((prev) => prev.filter((page) => !ids.has(page.id)));
    setSelectedIds(new Set());
  }, []);

  const removePage = useCallback((id: string) => {
    setPages((prev) => prev.filter((page) => page.id !== id));
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const reorderPages = useCallback((activeId: string, overId: string) => {
    setPages((prev) => {
      const oldIndex = prev.findIndex((page) => page.id === activeId);
      const newIndex = prev.findIndex((page) => page.id === overId);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, []);

  const rotatePages = useCallback((ids: Set<string>, deltaDegrees: number) => {
    if (ids.size === 0) return;
    setPages((prev) =>
      prev.map((page) =>
        ids.has(page.id)
          ? { ...page, rotation: normalizeRotation(page.rotation + deltaDegrees) }
          : page
      )
    );
  }, []);

  const setPageTextEdits = useCallback((pageId: string, textEdits: TextEdit[]) => {
    setPages((prev) => prev.map((page) => (page.id === pageId ? { ...page, textEdits } : page)));
  }, []);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setSources(new Map());
    setPages([]);
    setSelectedIds(new Set());
    setError(null);
  }, []);

  const exportAndDownload = useCallback(
    async (filename = "documento-editado.pdf") => {
      setError(null);
      setIsProcessing(true);
      try {
        const bytes = await exportPdf(pages, sources);
        const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        setError(err instanceof Error ? err.message : "No se pudo exportar el PDF.");
      } finally {
        setIsProcessing(false);
      }
    },
    [pages, sources]
  );

  return {
    sources,
    pages,
    selectedIds,
    isProcessing,
    error,
    hasDocument: pages.length > 0,
    openDocument,
    addPages,
    removePages,
    removePage,
    reorderPages,
    rotatePages,
    setPageTextEdits,
    toggleSelection,
    reset,
    exportAndDownload,
  };
}
