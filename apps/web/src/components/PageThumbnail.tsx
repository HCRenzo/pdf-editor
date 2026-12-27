import { useEffect, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DocumentSource, PageRef } from "../features/pdf-editor/types";
import { renderPageThumbnail } from "../lib/pdfjs";

interface PageThumbnailProps {
  page: PageRef;
  index: number;
  source: DocumentSource | undefined;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onEditText: (id: string) => void;
}

export function PageThumbnail({
  page,
  index,
  source,
  selected,
  onToggleSelect,
  onRemove,
  onEditText,
}: PageThumbnailProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: page.id,
  });
  const [thumbnail, setThumbnail] = useState<string | null>(null);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    renderPageThumbnail(source.id, source.bytes, page.sourcePageIndex, page.rotation)
      .then((dataUrl) => {
        if (!cancelled) setThumbnail(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setThumbnail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [source, page.sourcePageIndex, page.rotation]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex flex-col items-center rounded-lg border bg-white p-2 shadow-sm ${
        isDragging ? "opacity-50" : ""
      } ${selected ? "border-blue-500 ring-2 ring-blue-300" : "border-slate-200"}`}
    >
      <button
        type="button"
        onClick={() => onRemove(page.id)}
        className="absolute -right-2 -top-2 hidden h-6 w-6 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white shadow group-hover:flex"
        title="Quitar página"
      >
        ×
      </button>

      <button
        type="button"
        onClick={() => onEditText(page.id)}
        className="absolute -left-2 -top-2 z-10 hidden h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs text-white shadow group-hover:flex"
        title="Editar texto"
      >
        ✎
      </button>

      {page.textEdits.length > 0 && (
        <span
          className="absolute right-3 top-3 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium text-white shadow"
          title="Cambios de texto en esta página"
        >
          ✎ {page.textEdits.length}
        </span>
      )}

      <div
        {...attributes}
        {...listeners}
        className="flex h-40 w-full cursor-grab items-center justify-center overflow-hidden rounded bg-slate-50 active:cursor-grabbing"
      >
        {thumbnail ? (
          <img
            src={thumbnail}
            alt={`Página ${index + 1}`}
            className="max-h-full max-w-full object-contain"
            draggable={false}
          />
        ) : (
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-blue-500" />
        )}
      </div>

      <div className="mt-2 flex w-full flex-col gap-0.5">
        <label className="flex items-center gap-1 text-xs text-slate-500">
          <input type="checkbox" checked={selected} onChange={() => onToggleSelect(page.id)} />
          Pág. {index + 1}
        </label>
        {source && (
          <span className="truncate text-[11px] text-slate-400" title={source.name}>
            {source.name}
          </span>
        )}
      </div>
    </div>
  );
}
