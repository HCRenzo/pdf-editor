export interface DocumentSource {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

export type Rotation = 0 | 90 | 180 | 270;

export type FontFamily = "sans" | "serif" | "mono";

/** Rectangle in PDF user space (origin bottom-left, units = points). */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TextAlign = "left" | "center" | "right" | "justify";

/**
 * A text change on one page, expressed in PDF user space so it is independent
 * of zoom and of the page rotation the user applies in the grid. The text is a
 * box: it wraps at `maxWidth`, starting with the first baseline at (x, y) and
 * growing downwards.
 *
 * - Replacement (`covers` not empty): the original lines are painted over with
 *   `background` and `text` is laid out on top.
 * - Addition (`covers` empty): `text` is simply laid out at (x, y).
 */
export interface TextEdit {
  id: string;
  /** Extracted text runs this edit replaces. */
  runKeys: string[];
  originalText: string | null;
  /** May contain "\n" for explicit line breaks. */
  text: string;
  /** Left edge of the box and baseline of its first line. */
  x: number;
  y: number;
  /** Wrapping width of the box. */
  maxWidth: number;
  /** Extra left offset of the first line only. */
  indent: number;
  fontSize: number;
  /** Baseline-to-baseline distance as a multiple of the font size. */
  lineSpacing: number;
  align: TextAlign;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
  /** Hex colour, e.g. "#111111". */
  color: string;
  covers: Box[];
  /** Hex colour used to paint over the original text. */
  background: string;
}

export interface PageRef {
  id: string;
  sourceId: string;
  sourcePageIndex: number;
  rotation: Rotation;
  textEdits: TextEdit[];
}
