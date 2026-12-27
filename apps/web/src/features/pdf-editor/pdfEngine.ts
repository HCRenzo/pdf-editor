import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { DocumentSource, FontFamily, PageRef, TextEdit } from "./types";

/** Vertical extent of a text line relative to its baseline, in font-size units. */
export const LINE_DESCENT = 0.25;
export const LINE_HEIGHT = 1.2;

const STANDARD_FONTS: Record<FontFamily, [regular: StandardFonts, bold: StandardFonts, italic: StandardFonts, boldItalic: StandardFonts]> = {
  sans: [
    StandardFonts.Helvetica,
    StandardFonts.HelveticaBold,
    StandardFonts.HelveticaOblique,
    StandardFonts.HelveticaBoldOblique,
  ],
  serif: [
    StandardFonts.TimesRoman,
    StandardFonts.TimesRomanBold,
    StandardFonts.TimesRomanItalic,
    StandardFonts.TimesRomanBoldItalic,
  ],
  mono: [
    StandardFonts.Courier,
    StandardFonts.CourierBold,
    StandardFonts.CourierOblique,
    StandardFonts.CourierBoldOblique,
  ],
};

function hexToRgb(hex: string) {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  const value = match ? parseInt(match[1], 16) : 0;
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/** Standard fonts only cover WinAnsi; swap anything else for "?" instead of throwing. */
function sanitizeForFont(text: string, font: PDFFont): string {
  const supported = new Set(font.getCharacterSet());
  let out = "";
  for (const char of text.replace(/[\t\r]/g, " ")) {
    out += char === "\n" || supported.has(char.codePointAt(0)!) ? char : "?";
  }
  return out;
}

interface LaidOutLine {
  text: string;
  /** True when the line ended because of wrapping (and so may be justified). */
  wrapped: boolean;
}

/** Greedy word wrap. Honours "\n" and breaks words that are wider than the box. */
function wrapText(text: string, font: PDFFont, size: number, width: number, indent: number) {
  const measure = (value: string) => font.widthOfTextAtSize(value, size);
  const lines: LaidOutLine[] = [];
  const available = () => (lines.length === 0 ? width - indent : width);

  for (const raw of text.split("\n")) {
    let current = "";
    for (const word of raw.split(" ")) {
      const candidate = current === "" ? word : `${current} ${word}`;
      if (measure(candidate) <= available()) {
        current = candidate;
        continue;
      }
      if (current !== "") {
        lines.push({ text: current, wrapped: true });
        current = "";
      }
      let rest = word;
      while (rest.length > 1 && measure(rest) > available()) {
        let cut = rest.length - 1;
        while (cut > 1 && measure(rest.slice(0, cut)) > available()) cut--;
        lines.push({ text: rest.slice(0, cut), wrapped: true });
        rest = rest.slice(cut);
      }
      current = rest;
    }
    lines.push({ text: current, wrapped: false });
  }
  return lines;
}

async function applyTextEdits(
  doc: PDFDocument,
  page: PDFPage,
  edits: TextEdit[],
  fontCache: Map<StandardFonts, PDFFont>
): Promise<void> {
  // Paint every cover first so a cover can never hide text from another edit.
  for (const edit of edits) {
    for (const cover of edit.covers) {
      page.drawRectangle({
        x: cover.x,
        y: cover.y,
        width: cover.width,
        height: cover.height,
        color: hexToRgb(edit.background),
        borderWidth: 0,
      });
    }
  }

  for (const edit of edits) {
    if (edit.text.trim().length === 0) continue;
    const variants = STANDARD_FONTS[edit.family];
    const fontName = variants[(edit.bold ? 1 : 0) + (edit.italic ? 2 : 0)];
    let font = fontCache.get(fontName);
    if (!font) {
      font = await doc.embedFont(fontName);
      fontCache.set(fontName, font);
    }

    const size = edit.fontSize;
    const color = hexToRgb(edit.color);
    const lines = wrapText(sanitizeForFont(edit.text, font), font, size, edit.maxWidth, edit.indent);
    const spaceWidth = font.widthOfTextAtSize(" ", size);

    lines.forEach((line, index) => {
      if (line.text === "") return;
      const lineIndent = index === 0 ? edit.indent : 0;
      const availableWidth = edit.maxWidth - lineIndent;
      const lineWidth = font.widthOfTextAtSize(line.text, size);
      const y = edit.y - index * size * edit.lineSpacing;
      let x = edit.x + lineIndent;

      if (edit.align === "center") x += (availableWidth - lineWidth) / 2;
      else if (edit.align === "right") x += availableWidth - lineWidth;

      const words = line.text.split(" ");
      if (edit.align === "justify" && line.wrapped && words.length > 1 && lineWidth < availableWidth) {
        const gap = (availableWidth - lineWidth) / (words.length - 1);
        for (const word of words) {
          if (word !== "") page.drawText(word, { x, y, size, font, color });
          x += font.widthOfTextAtSize(word, size) + spaceWidth + gap;
        }
      } else {
        page.drawText(line.text, { x, y, size, font, color });
      }
    });
  }
}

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
    textEdits: [],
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
  const fontCache = new Map<StandardFonts, PDFFont>();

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
    if (ref.textEdits.length > 0) {
      await applyTextEdits(outDoc, copiedPage, ref.textEdits, fontCache);
    }
    if (ref.rotation !== 0) {
      const baseAngle = copiedPage.getRotation().angle;
      copiedPage.setRotation(degrees((baseAngle + ref.rotation) % 360));
    }
    outDoc.addPage(copiedPage);
  }

  return outDoc.save();
}
