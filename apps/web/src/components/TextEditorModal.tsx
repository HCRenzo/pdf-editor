import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  extractTextRuns,
  openEditorPage,
  renderEditorPage,
  type EditorPage,
  type TextRun,
} from "../lib/pdfjs";
import { LINE_DESCENT, LINE_HEIGHT } from "../features/pdf-editor/pdfEngine";
import { buildBlocks, type BlockMode, type TextBlock } from "../features/pdf-editor/textBlocks";
import type {
  Box,
  DocumentSource,
  FontFamily,
  PageRef,
  TextAlign,
  TextEdit,
} from "../features/pdf-editor/types";

const SCALE = 1.5;
const DEFAULT_NEW_FONT_SIZE = 14;
/** Distance from the top of a 1.2-high line box to its baseline, in font-size units. */
const LINE_ASCENT = LINE_HEIGHT - LINE_DESCENT;
const MIN_BOX_WIDTH = 20;

const CSS_FONT: Record<FontFamily, string> = {
  sans: "Helvetica, Arial, sans-serif",
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

interface TextEditorModalProps {
  page: PageRef;
  pageNumber: number;
  source: DocumentSource;
  onSave: (edits: TextEdit[]) => void;
  onClose: () => void;
}

function toHex(r: number, g: number, b: number) {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * Estimates the paint-over colour (most common colour in the region) and the
 * text colour (the colour furthest from it) from the rendered page.
 */
function sampleColors(
  canvas: HTMLCanvasElement,
  left: number,
  top: number,
  width: number,
  height: number,
  pixelRatio: number
): { background: string; text: string } {
  const fallback = { background: "#ffffff", text: "#000000" };
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return fallback;

  const x = Math.max(0, Math.floor(left * pixelRatio));
  const y = Math.max(0, Math.floor(top * pixelRatio));
  const w = Math.min(canvas.width - x, Math.ceil(width * pixelRatio));
  const h = Math.min(canvas.height - y, Math.ceil(height * pixelRatio));
  if (w <= 0 || h <= 0) return fallback;

  const { data } = context.getImageData(x, y, w, h);
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const bucket = buckets.get(key);
    if (bucket) bucket.count++;
    else buckets.set(key, { count: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
  }

  let background = { count: 0, r: 255, g: 255, b: 255 };
  for (const bucket of buckets.values()) {
    if (bucket.count > background.count) background = bucket;
  }

  let text = { r: 0, g: 0, b: 0 };
  let farthest = -1;
  for (const bucket of buckets.values()) {
    const distance =
      (bucket.r - background.r) ** 2 + (bucket.g - background.g) ** 2 + (bucket.b - background.b) ** 2;
    if (distance > farthest) {
      farthest = distance;
      text = bucket;
    }
  }

  return {
    background: toHex(background.r, background.g, background.b),
    text: farthest > 0 ? toHex(text.r, text.g, text.b) : "#000000",
  };
}

interface EditableTextProps {
  initialText: string;
  autoFocus: boolean;
  style: React.CSSProperties;
  onChange: (text: string) => void;
  onFocus: () => void;
}

/** Uncontrolled contentEditable so the caret never jumps while typing. */
function EditableText({ initialText, autoFocus, style, onChange, onFocus }: EditableTextProps) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.textContent = initialText;
    if (autoFocus) {
      element.focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
    // Only seed the content on mount; afterwards the DOM owns the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span
      ref={ref}
      data-edit
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      style={style}
      onFocus={onFocus}
      onInput={(event) => onChange(event.currentTarget.textContent ?? "")}
    />
  );
}

/** Top of the first line box for a baseline, given the line spacing used. */
function firstLineTop(baselinePx: number, fontPx: number, lineSpacing: number) {
  return baselinePx - fontPx * (LINE_ASCENT + (lineSpacing - LINE_HEIGHT) / 2);
}

export function TextEditorModal({ page, pageNumber, source, onSave, onClose }: TextEditorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [editorPage, setEditorPage] = useState<EditorPage | null>(null);
  const [runs, setRuns] = useState<TextRun[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edits, setEdits] = useState<TextEdit[]>(page.textEdits);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [blockMode, setBlockMode] = useState<BlockMode>("paragraph");
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  // Edits created by a click but not changed yet: dropped on save.
  const untouched = useRef(new Set<string>());
  const pixelRatio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;

  useEffect(() => {
    let cancelled = false;
    let task: ReturnType<typeof renderEditorPage> | null = null;

    (async () => {
      try {
        const opened = await openEditorPage(source.id, source.bytes, page.sourcePageIndex, SCALE);
        if (cancelled) return;
        setEditorPage(opened);
        if (!opened.supported) return;

        // Wait for the canvas to mount with the right size before drawing.
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        task = renderEditorPage(opened, canvas, pixelRatio);
        await task.promise;
        if (cancelled) return;
        setRuns(await extractTextRuns(opened.page));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.name === "RenderingCancelledException") return;
        setLoadError(err instanceof Error ? err.message : "No se pudo cargar la página.");
      }
    })();

    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [source, page.sourcePageIndex, pixelRatio]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const viewport = editorPage?.viewport;
  const pageWidth = viewport ? viewport.width / SCALE : 0;
  const blocks = useMemo(
    () => buildBlocks(runs, blockMode, pageWidth),
    [runs, blockMode, pageWidth]
  );

  const toViewport = useCallback(
    (x: number, y: number): [number, number] =>
      viewport ? (viewport.convertToViewportPoint(x, y) as [number, number]) : [0, 0],
    [viewport]
  );

  const updateEdit = useCallback((id: string, patch: Partial<TextEdit>) => {
    untouched.current.delete(id);
    setEdits((prev) => prev.map((edit) => (edit.id === id ? { ...edit, ...patch } : edit)));
  }, []);

  const removeEdit = useCallback((id: string) => {
    setEdits((prev) => prev.filter((edit) => edit.id !== id));
    setActiveId((prev) => (prev === id ? null : prev));
  }, []);

  const boxToViewport = useCallback(
    (box: Box) => {
      const [x1, y1] = toViewport(box.x, box.y);
      const [x2, y2] = toViewport(box.x + box.width, box.y + box.height);
      return {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
      };
    },
    [toViewport]
  );

  function startBlockEdit(block: TextBlock) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rects = block.covers.map(boxToViewport);
    const left = Math.min(...rects.map((r) => r.left));
    const top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.left + r.width));
    const bottom = Math.max(...rects.map((r) => r.top + r.height));
    const colors = sampleColors(canvas, left, top, right - left, bottom - top, pixelRatio);

    const edit: TextEdit = {
      id: crypto.randomUUID(),
      runKeys: block.runKeys,
      originalText: block.text,
      text: block.text,
      x: block.x,
      y: block.y,
      maxWidth: block.width,
      indent: block.indent,
      fontSize: block.fontSize,
      lineSpacing: block.lineSpacing,
      align: block.align,
      family: block.family,
      bold: block.bold,
      italic: block.italic,
      color: colors.text,
      background: colors.background,
      covers: block.covers,
    };
    untouched.current.add(edit.id);
    setEdits((prev) => [...prev, edit]);
    setActiveId(edit.id);
    setFocusId(edit.id);
  }

  function handleSurfaceClick(event: React.MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("[data-edit],[data-run]")) return;
    if (!addMode || !viewport) {
      setActiveId(null);
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const [x, y] = viewport.convertToPdfPoint(event.clientX - bounds.left, event.clientY - bounds.top);
    const edit: TextEdit = {
      id: crypto.randomUUID(),
      runKeys: [],
      originalText: null,
      text: "",
      x,
      y,
      maxWidth: Math.max(MIN_BOX_WIDTH * 4, pageWidth - x - 36),
      indent: 0,
      lineSpacing: LINE_HEIGHT,
      align: "left",
      fontSize: DEFAULT_NEW_FONT_SIZE,
      family: "sans",
      bold: false,
      italic: false,
      color: "#000000",
      background: "#ffffff",
      covers: [],
    };
    setEdits((prev) => [...prev, edit]);
    setActiveId(edit.id);
    setFocusId(edit.id);
    setAddMode(false);
  }

  function handleSave() {
    onSave(
      edits.filter((edit) => {
        if (edit.covers.length === 0) return edit.text.trim().length > 0;
        return !(edit.text === edit.originalText && untouched.current.has(edit.id));
      })
    );
  }

  const activeEdit = edits.find((edit) => edit.id === activeId) ?? null;
  const editedRunKeys = new Set(edits.flatMap((edit) => edit.runKeys));

  const keepFocus = (event: React.MouseEvent) => event.preventDefault();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/60">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 shadow-sm">
        <h2 className="mr-2 text-sm font-semibold text-slate-800">
          Editar texto — Pág. {pageNumber}
        </h2>

        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={() => setAddMode((value) => !value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            addMode ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          + Agregar texto
        </button>

        <div className="flex overflow-hidden rounded-md border border-slate-200 text-sm">
          {(["paragraph", "line"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setBlockMode(mode)}
              className={`px-3 py-1.5 ${
                blockMode === mode ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
              title={
                mode === "paragraph"
                  ? "Un clic edita el párrafo completo y lo reacomoda"
                  : "Un clic edita solo una línea"
              }
            >
              {mode === "paragraph" ? "Párrafos" : "Líneas"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
          <label className="flex items-center gap-1 text-xs text-slate-500">
            Tamaño
            <input
              type="number"
              min={4}
              max={200}
              step={0.5}
              disabled={!activeEdit}
              value={activeEdit ? Math.round(activeEdit.fontSize * 10) / 10 : ""}
              onChange={(event) => {
                const size = Number(event.target.value);
                if (activeEdit && size > 0) updateEdit(activeEdit.id, { fontSize: size });
              }}
              className="w-16 rounded border border-slate-300 px-1.5 py-1 text-sm disabled:opacity-50"
            />
          </label>
          <select
            disabled={!activeEdit}
            value={activeEdit?.family ?? "sans"}
            onChange={(event) =>
              activeEdit && updateEdit(activeEdit.id, { family: event.target.value as FontFamily })
            }
            className="rounded border border-slate-300 px-1.5 py-1 text-sm disabled:opacity-50"
          >
            <option value="sans">Sans</option>
            <option value="serif">Serif</option>
            <option value="mono">Mono</option>
          </select>
          <select
            disabled={!activeEdit}
            value={activeEdit?.align ?? "left"}
            onChange={(event) =>
              activeEdit && updateEdit(activeEdit.id, { align: event.target.value as TextAlign })
            }
            className="rounded border border-slate-300 px-1.5 py-1 text-sm disabled:opacity-50"
            title="Alineación"
          >
            <option value="left">Izquierda</option>
            <option value="center">Centro</option>
            <option value="right">Derecha</option>
            <option value="justify">Justificado</option>
          </select>
          <button
            type="button"
            disabled={!activeEdit}
            onMouseDown={keepFocus}
            onClick={() => activeEdit && updateEdit(activeEdit.id, { bold: !activeEdit.bold })}
            className={`h-8 w-8 rounded text-sm font-bold disabled:opacity-50 ${
              activeEdit?.bold ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-700"
            }`}
            title="Negrita"
          >
            B
          </button>
          <button
            type="button"
            disabled={!activeEdit}
            onMouseDown={keepFocus}
            onClick={() => activeEdit && updateEdit(activeEdit.id, { italic: !activeEdit.italic })}
            className={`h-8 w-8 rounded text-sm italic disabled:opacity-50 ${
              activeEdit?.italic ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-700"
            }`}
            title="Cursiva"
          >
            I
          </button>
          <input
            type="color"
            disabled={!activeEdit}
            value={activeEdit?.color ?? "#000000"}
            onChange={(event) => activeEdit && updateEdit(activeEdit.id, { color: event.target.value })}
            className="h-8 w-8 cursor-pointer rounded border border-slate-300 disabled:opacity-50"
            title="Color del texto"
          />
          <button
            type="button"
            disabled={!activeEdit}
            onMouseDown={keepFocus}
            onClick={() => activeEdit && removeEdit(activeEdit.id)}
            className="rounded-md bg-red-100 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-200 disabled:opacity-50"
            title="Descartar este cambio"
          >
            Descartar
          </button>
        </div>

        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-md bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Aplicar cambios
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        {loadError && (
          <div className="mx-auto max-w-md rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
            {loadError}
          </div>
        )}
        {editorPage && !editorPage.supported && (
          <div className="mx-auto max-w-md rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Esta página tiene una rotación propia en el archivo original y todavía no se puede
            editar su texto.
          </div>
        )}
        {!editorPage && !loadError && (
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-blue-500" />
        )}

        {viewport && editorPage?.supported && (
          <div
            onClick={handleSurfaceClick}
            className={`relative mx-auto bg-white shadow-lg ${addMode ? "cursor-crosshair" : ""}`}
            style={{ width: viewport.width, height: viewport.height }}
          >
            <canvas
              ref={canvasRef}
              style={{ width: viewport.width, height: viewport.height }}
              className="absolute inset-0"
            />

            {blocks
              .filter((block) => !block.runKeys.some((key) => editedRunKeys.has(key)))
              .map((block) =>
                block.covers.map((cover, index) => {
                  const rect = boxToViewport(cover);
                  return (
                    <button
                      key={`${block.key}:${index}`}
                      type="button"
                      data-run
                      tabIndex={-1}
                      disabled={addMode}
                      onClick={() => startBlockEdit(block)}
                      onMouseEnter={() => setHoveredKey(block.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      className={`absolute cursor-text rounded-sm disabled:pointer-events-none ${
                        hoveredKey === block.key ? "bg-blue-500/15 outline outline-1 outline-blue-400" : ""
                      }`}
                      style={rect}
                      title="Clic para editar"
                    />
                  );
                })
              )}

            {edits.map((edit) => {
              const [left, baseline] = toViewport(edit.x, edit.y);
              const fontPx = edit.fontSize * SCALE;
              const isActive = edit.id === activeId;
              return (
                <div key={edit.id}>
                  {edit.covers.map((cover, index) => (
                    <div
                      key={index}
                      className="pointer-events-none absolute"
                      style={{ ...boxToViewport(cover), background: edit.background }}
                    />
                  ))}
                  <div
                    data-edit
                    className="absolute"
                    style={{
                      left,
                      top: firstLineTop(baseline, fontPx, edit.lineSpacing),
                      width: edit.maxWidth * SCALE,
                    }}
                  >
                    <EditableText
                      initialText={edit.text}
                      autoFocus={edit.id === focusId}
                      onFocus={() => setActiveId(edit.id)}
                      onChange={(text) => updateEdit(edit.id, { text })}
                      style={{
                        display: "block",
                        minHeight: fontPx * edit.lineSpacing,
                        lineHeight: `${fontPx * edit.lineSpacing}px`,
                        textIndent: edit.indent * SCALE,
                        textAlign: edit.align,
                        fontSize: fontPx,
                        fontFamily: CSS_FONT[edit.family],
                        fontWeight: edit.bold ? 700 : 400,
                        fontStyle: edit.italic ? "italic" : "normal",
                        color: edit.color,
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                        outline: isActive ? "1px solid #3b82f6" : "1px dashed #93c5fd",
                        outlineOffset: 1,
                        cursor: "text",
                      }}
                    />
                    {isActive && (
                      <div
                        className="absolute -right-2 top-0 h-full w-2 cursor-ew-resize rounded-r bg-blue-500/60 hover:bg-blue-500"
                        title="Arrastra para cambiar el ancho"
                        onPointerDown={(event) => {
                          event.preventDefault();
                          const startX = event.clientX;
                          const startWidth = edit.maxWidth;
                          const target = event.currentTarget;
                          target.setPointerCapture(event.pointerId);
                          const onMove = (move: PointerEvent) =>
                            updateEdit(edit.id, {
                              maxWidth: Math.max(
                                MIN_BOX_WIDTH,
                                startWidth + (move.clientX - startX) / SCALE
                              ),
                            });
                          const onUp = () => {
                            target.removeEventListener("pointermove", onMove);
                            target.removeEventListener("pointerup", onUp);
                          };
                          target.addEventListener("pointermove", onMove);
                          target.addEventListener("pointerup", onUp);
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 bg-white px-4 py-1.5 text-xs text-slate-500">
        Haz clic en un párrafo para editarlo (se reacomoda solo), o en «Agregar texto» y luego en la
        página. Arrastra el borde azul para cambiar el ancho de la caja. El texto original se tapa
        con el color de fondo; sigue existiendo en el archivo.
      </div>
    </div>
  );
}
