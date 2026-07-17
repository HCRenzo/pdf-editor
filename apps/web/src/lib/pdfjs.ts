import * as pdfjsLib from "pdfjs-dist";
import workerSrc from "pdfjs-dist/build/pdf.worker.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

const documentCache = new Map<string, Promise<pdfjsLib.PDFDocumentProxy>>();
const thumbnailCache = new Map<string, string>();

function getPdfDocument(sourceId: string, bytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  let cached = documentCache.get(sourceId);
  if (!cached) {
    // pdf.js may transfer/detach the underlying buffer, so hand it a copy
    // and keep the original bytes intact for pdf-lib exports.
    cached = pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    documentCache.set(sourceId, cached);
  }
  return cached;
}

export async function renderPageThumbnail(
  sourceId: string,
  bytes: Uint8Array,
  pageIndex: number,
  rotation = 0,
  maxWidth = 220
): Promise<string> {
  const cacheKey = `${sourceId}:${pageIndex}:${rotation}:${maxWidth}`;
  const cached = thumbnailCache.get(cacheKey);
  if (cached) return cached;

  const pdf = await getPdfDocument(sourceId, bytes);
  const page = await pdf.getPage(pageIndex + 1); // pdf.js pages are 1-indexed
  const totalRotation = (page.rotate + rotation) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation: totalRotation });
  const scale = maxWidth / baseViewport.width;
  const viewport = page.getViewport({ scale, rotation: totalRotation });

  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("No se pudo obtener el contexto 2D del canvas.");
  }

  await page.render({ canvasContext: context, viewport }).promise;
  const dataUrl = canvas.toDataURL("image/png");
  thumbnailCache.set(cacheKey, dataUrl);
  return dataUrl;
}
