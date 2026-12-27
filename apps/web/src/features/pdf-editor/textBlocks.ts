import type { TextRun } from "../../lib/pdfjs";
import { LINE_DESCENT, LINE_HEIGHT } from "./pdfEngine";
import type { Box, FontFamily, TextAlign } from "./types";

export type BlockMode = "paragraph" | "line";

/** Something the user can click to edit: a whole paragraph, or a single line. */
export interface TextBlock {
  key: string;
  runKeys: string[];
  text: string;
  x: number;
  y: number;
  width: number;
  indent: number;
  fontSize: number;
  lineSpacing: number;
  align: TextAlign;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
  /** One box per original line, used to paint the old text over. */
  covers: Box[];
}

interface Line {
  runs: TextRun[];
  text: string;
  left: number;
  right: number;
  y: number;
  fontSize: number;
  lead: TextRun;
}

/** Runs that share a baseline and are close together form one line; big gaps split columns/cells. */
function buildLines(runs: TextRun[]): Line[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextRun[][] = [];
  for (const run of sorted) {
    const row = rows.find((candidate) => Math.abs(candidate[0].y - run.y) <= 0.3 * run.fontSize);
    if (row) row.push(run);
    else rows.push([run]);
  }

  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let group: TextRun[] = [];
    const flush = () => {
      if (group.length === 0) return;
      const lead = group.reduce((best, run) => (run.width > best.width ? run : best));
      let text = "";
      group.forEach((run, index) => {
        if (index > 0) {
          const prev = group[index - 1];
          const gap = run.x - (prev.x + prev.width);
          const spaced = prev.str.endsWith(" ") || run.str.startsWith(" ");
          if (!spaced && gap > 0.15 * lead.fontSize) text += " ";
        }
        text += run.str;
      });
      const last = group[group.length - 1];
      lines.push({
        runs: group,
        text: text.replace(/\s+/g, " ").trim(),
        left: group[0].x,
        right: last.x + last.width,
        y: group[0].y,
        fontSize: lead.fontSize,
        lead,
      });
      group = [];
    };
    for (const run of row) {
      const prev = group[group.length - 1];
      if (prev && run.x - (prev.x + prev.width) > 3 * run.fontSize) flush();
      group.push(run);
    }
    flush();
  }
  return lines.sort((a, b) => b.y - a.y || a.left - b.left);
}

function coverFor(line: Line): Box {
  return {
    x: line.left - 1,
    y: line.y - line.fontSize * LINE_DESCENT,
    width: line.right - line.left + 2,
    height: line.fontSize * LINE_HEIGHT,
  };
}

function toBlock(lines: Line[], pageWidth: number, mode: BlockMode): TextBlock {
  const first = lines[0];
  const left = Math.min(...lines.map((line) => line.left));
  const right = Math.max(...lines.map((line) => line.right));

  let lineSpacing = LINE_HEIGHT;
  if (lines.length > 1) {
    const pitch = (first.y - lines[lines.length - 1].y) / (lines.length - 1);
    lineSpacing = Math.min(2.5, Math.max(1, pitch / first.fontSize));
  }

  // Justified text: every line but the last ends at the right margin.
  const justified =
    lines.length > 1 &&
    lines.slice(0, -1).every((line) => line.right >= right - 0.5 * first.fontSize);

  // A single line keeps room up to the page margin so slightly wider
  // substitute fonts don't wrap it by surprise.
  const width =
    mode === "line" ? Math.max(right - left, pageWidth - left - 24) : Math.max(right - left, 20);

  return {
    key: lines.flatMap((line) => line.runs.map((run) => run.key)).join(","),
    runKeys: lines.flatMap((line) => line.runs.map((run) => run.key)),
    text: lines.map((line) => line.text).join(" "),
    x: left,
    y: first.y,
    width,
    indent: first.left - left,
    fontSize: first.fontSize,
    lineSpacing,
    align: justified ? "justify" : "left",
    family: first.lead.family,
    bold: first.lead.bold,
    italic: first.lead.italic,
    covers: lines.map(coverFor),
  };
}

export function buildBlocks(runs: TextRun[], mode: BlockMode, pageWidth: number): TextBlock[] {
  const lines = buildLines(runs);
  if (mode === "line") return lines.map((line) => toBlock([line], pageWidth, mode));

  interface Paragraph {
    lines: Line[];
    left: number;
    right: number;
  }
  const paragraphs: Paragraph[] = [];

  for (const line of lines) {
    let best: Paragraph | null = null;
    let bestGap = Infinity;

    for (const para of paragraphs) {
      const last = para.lines[para.lines.length - 1];
      const gap = last.y - line.y;
      const size = last.fontSize;
      if (gap < 0.8 * size || gap > 1.9 * size || gap >= bestGap) continue;
      if (Math.abs(line.fontSize - size) > 0.6) continue;
      if (line.right <= para.left || line.left >= para.right) continue;

      if (para.lines.length === 1) {
        // Second line: may start further left than an indented first line.
        if (line.left < para.left - 12 * size || line.left > para.right - size) continue;
      } else {
        if (Math.abs(line.left - para.left) > size) continue;
        const pitch = (para.lines[0].y - last.y) / (para.lines.length - 1);
        if (Math.abs(gap - pitch) > 0.25 * pitch) continue;
      }
      // A short last line ends the paragraph.
      if (last.right < para.left + 0.6 * (para.right - para.left)) continue;

      best = para;
      bestGap = gap;
    }

    if (best) {
      best.lines.push(line);
      best.left = Math.min(best.left, line.left);
      best.right = Math.max(best.right, line.right);
    } else {
      paragraphs.push({ lines: [line], left: line.left, right: line.right });
    }
  }

  return paragraphs.map((para) => toBlock(para.lines, pageWidth, mode));
}
