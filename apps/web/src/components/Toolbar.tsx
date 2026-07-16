import { useRef } from "react";

interface ToolbarProps {
  selectedCount: number;
  isProcessing: boolean;
  onAddFile: (file: File) => void;
  onRemoveSelected: () => void;
  onExport: () => void;
  onReset: () => void;
}

const ACCEPTED = ".pdf,.doc,.docx";

export function Toolbar({
  selectedCount,
  isProcessing,
  onAddFile,
  onRemoveSelected,
  onExport,
  onReset,
}: ToolbarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isProcessing}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        + Agregar hojas
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onAddFile(file);
          event.target.value = "";
        }}
      />

      <button
        type="button"
        onClick={onRemoveSelected}
        disabled={isProcessing || selectedCount === 0}
        className="rounded-md bg-red-100 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-200 disabled:opacity-50"
      >
        Quitar seleccionadas{selectedCount > 0 ? ` (${selectedCount})` : ""}
      </button>

      <div className="ml-auto flex items-center gap-3">
        <button
          type="button"
          onClick={onReset}
          disabled={isProcessing}
          className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
        >
          Nuevo documento
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={isProcessing}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          Descargar PDF
        </button>
      </div>
    </div>
  );
}
