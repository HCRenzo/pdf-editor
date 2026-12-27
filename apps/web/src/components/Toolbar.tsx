import { useRef } from "react";

interface ToolbarProps {
  selectedCount: number;
  isProcessing: boolean;
  onAddFile: (files: FileList) => void;
  onRemoveSelected: () => void;
  onRotateSelected: () => void;
  onEditText: () => void;
  onExport: () => void;
  onReset: () => void;
}

const ACCEPTED = ".pdf,.doc,.docx";

export function Toolbar({
  selectedCount,
  isProcessing,
  onAddFile,
  onRemoveSelected,
  onRotateSelected,
  onEditText,
  onExport,
  onReset,
}: ToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex w-full flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm md:w-56">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isProcessing}
        className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        + Agregar hojas
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED}
        multiple
        className="hidden"
        onChange={(event) => {
          const files = event.target.files;
          if (files && files.length > 0) onAddFile(files);
          event.target.value = "";
        }}
      />

      <button
        type="button"
        onClick={onEditText}
        disabled={isProcessing || selectedCount !== 1}
        className="w-full rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
        title="Selecciona una sola página para editar su texto"
      >
        ✎ Editar texto
      </button>

      <button
        type="button"
        onClick={onRotateSelected}
        disabled={isProcessing || selectedCount === 0}
        className="w-full rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
        title="Girar 90° las páginas seleccionadas"
      >
        ⟳ Rotar seleccionadas{selectedCount > 0 ? ` (${selectedCount})` : ""}
      </button>

      <button
        type="button"
        onClick={onRemoveSelected}
        disabled={isProcessing || selectedCount === 0}
        className="w-full rounded-md bg-red-100 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-200 disabled:opacity-50"
      >
        Quitar seleccionadas{selectedCount > 0 ? ` (${selectedCount})` : ""}
      </button>

      <div className="mt-2 flex flex-col gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={onReset}
          disabled={isProcessing}
          className="w-full rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
        >
          Nuevo documento
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={isProcessing}
          className="w-full rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Descargar PDF
        </button>
      </div>
    </div>
  );
}
