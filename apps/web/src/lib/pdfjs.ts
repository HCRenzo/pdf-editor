import * as pdfjsLib from "pdfjs-dist";
import type { FontFamily } from "../features/pdf-editor/types";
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

export interface TextRun {
  /** Stable within a page: index in extraction order. */
  key: string;
  str: string;
  /** Baseline-left in PDF user space. */
  x: number;
  y: number;
  width: number;
  fontSize: number;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
}

export interface EditorPage {
  page: pdfjsLib.PDFPageProxy;
  viewport: pdfjsLib.PageViewport;
  /** Pages with an intrinsic /Rotate are not supported by the text editor yet. */
  supported: boolean;
}

export async function openEditorPage(
  sourceId: string,
  bytes: Uint8Array,
  pageIndex: number,
  scale: number
): Promise<EditorPage> {
  const pdf = await getPdfDocument(sourceId, bytes);
  const page = await pdf.getPage(pageIndex + 1);
  return {
    page,
    viewport: page.getViewport({ scale }),
    supported: (((page.rotate % 360) + 360) % 360) === 0,
  };
}

export function renderEditorPage(
  { page, viewport }: EditorPage,
  canvas: HTMLCanvasElement,
  pixelRatio: number
): pdfjsLib.RenderTask {
  canvas.width = Math.floor(viewport.width * pixelRatio);
  canvas.height = Math.floor(viewport.height * pixelRatio);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo obtener el contexto 2D del canvas.");
  return page.render({
    canvasContext: context,
    viewport,
    transform: pixelRatio !== 1 ? [pixelRatio, 0, 0, pixelRatio, 0, 0] : undefined,
  });
}

/** Call after the page has been rendered so pdf.js has resolved its fonts. */
export async function extractTextRuns(page: pdfjsLib.PDFPageProxy): Promise<TextRun[]> {
  const content = await page.getTextContent();
  const traitsCache = new Map<string, { bold: boolean; italic: boolean; family?: FontFamily }>();

  const traitsFor = (fontName: string) => {
    let traits = traitsCache.get(fontName);
    if (!traits) {
      traits = { bold: false, italic: false };
      try {
        if (page.commonObjs.has(fontName)) {
          const font = page.commonObjs.get(fontName) as {
            name?: string;
            bold?: boolean;
            italic?: boolean;
            isMonospace?: boolean;
            isSerifFont?: boolean;
          };
          const name = String(font?.name ?? "");
          traits = {
            bold: !!font?.bold || /bold|black|heavy/i.test(name),
            italic: !!font?.italic || /italic|oblique/i.test(name),
            family: font?.isMonospace ? "mono" : font?.isSerifFont ? "serif" : undefined,
          };
        }
      } catch {
        // Font metadata is best-effort; fall back to defaults.
      }
      traitsCache.set(fontName, traits);
    }
    return traits;
  };

  const runs: TextRun[] = [];
  content.items.forEach((item, index) => {
    if (!("str" in item) || item.str.trim() === "") return;
    const [a, b, c, d, e, f] = item.transform as number[];
    // Only upright, unmirrored horizontal text can be edited in place.
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || a <= 0 || d <= 0) return;

    const fontFamily = content.styles[item.fontName]?.fontFamily;
    const traits = traitsFor(item.fontName);
    const family: FontFamily =
      traits.family ??
      (fontFamily === "monospace" ? "mono" : fontFamily === "serif" ? "serif" : "sans");

    runs.push({
      key: String(index),
      str: item.str,
      x: e,
      y: f,
      width: item.width,
      fontSize: d,
      family,
      bold: traits.bold,
      italic: traits.italic,
    });
  });
  return runs;
}
