import { PDFDocument, degrees } from "pdf-lib";
import type { DocumentSource, PageRef } from "./types";

export async function loadSource(name: string, bytes: Uint8Array): Promise<DocumentSource> {
  const doc = await PDFDocument.load(bytes);
  return {
    id: crypto.randomUUID(),
    name,
    bytes,
    pageCount: doc.getPageCount(),
  };
}

export function pageRefsForSource(source: DocumentSource): PageRef[] {
  return Array.from({ length: source.pageCount }, (_, pageIndex) => ({
    id: crypto.randomUUID(),
    sourceId: source.id,
    sourcePageIndex: pageIndex,
    rotation: 0,
  }));
}

/**
 * Materializes the working page list into a single PDF. Source documents are
 * only ever read from — pages are copied into a fresh output document, so
 * the original sources stay untouched and reusable.
 */
export async function exportPdf(
  pages: PageRef[],
  sources: Map<string, DocumentSource>
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const loadedSources = new Map<string, PDFDocument>();

  for (const ref of pages) {
    let srcDoc = loadedSources.get(ref.sourceId);
    if (!srcDoc) {
      const source = sources.get(ref.sourceId);
      if (!source) {
        throw new Error(`Fuente de página no encontrada: ${ref.sourceId}`);
      }
      srcDoc = await PDFDocument.load(source.bytes);
      loadedSources.set(ref.sourceId, srcDoc);
    }

    const [copiedPage] = await outDoc.copyPages(srcDoc, [ref.sourcePageIndex]);
    if (ref.rotation !== 0) {
      const baseAngle = copiedPage.getRotation().angle;
      copiedPage.setRotation(degrees((baseAngle + ref.rotation) % 360));
    }
    outDoc.addPage(copiedPage);
  }

  return outDoc.save();
}
