import { useState } from "react";
import { Dropzone } from "./components/Dropzone";
import { PageGrid } from "./components/PageGrid";
import { TextEditorModal } from "./components/TextEditorModal";
import { Toolbar } from "./components/Toolbar";
import { usePdfEditor } from "./features/pdf-editor/usePdfEditor";

function App() {
  const {
    sources,
    pages,
    selectedIds,
    isProcessing,
    error,
    hasDocument,
    openDocument,
    addPages,
    removePages,
    removePage,
    reorderPages,
    rotatePages,
    setPageTextEdits,
    toggleSelection,
    reset,
    exportAndDownload,
  } = usePdfEditor();
  const [editingPageId, setEditingPageId] = useState<string | null>(null);

  const editingIndex = pages.findIndex((page) => page.id === editingPageId);
  const editingPage = editingIndex >= 0 ? pages[editingIndex] : null;
  const editingSource = editingPage ? sources.get(editingPage.sourceId) : undefined;

  return (
    <div className="min-h-full">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4">
          <h1 className="text-xl font-semibold text-slate-800">Editor de PDF</h1>
          <p className="text-sm text-slate-500">
            Convierte, edita texto, reordena, agrega y quita páginas — todo en tu navegador.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8">
        {error && (
          <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {!hasDocument ? (
          <div className="flex justify-center">
            <Dropzone onFile={openDocument} disabled={isProcessing} />
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:flex-row md:items-start">
            <div className="md:sticky md:top-8 md:shrink-0">
              <Toolbar
                selectedCount={selectedIds.size}
                isProcessing={isProcessing}
                onAddFile={addPages}
                onRemoveSelected={() => removePages(selectedIds)}
                onRotateSelected={() => rotatePages(selectedIds, 90)}
                onEditText={() => setEditingPageId([...selectedIds][0] ?? null)}
                onExport={() => exportAndDownload()}
                onReset={reset}
              />
            </div>
            <div className="min-w-0 flex-1">
              <PageGrid
                pages={pages}
                sources={sources}
                selectedIds={selectedIds}
                onReorder={reorderPages}
                onToggleSelect={toggleSelection}
                onRemove={removePage}
                onEditText={setEditingPageId}
              />
            </div>
          </div>
        )}

        {editingPage && editingSource && (
          <TextEditorModal
            key={editingPage.id}
            page={editingPage}
            pageNumber={editingIndex + 1}
            source={editingSource}
            onSave={(edits) => {
              setPageTextEdits(editingPage.id, edits);
              setEditingPageId(null);
            }}
            onClose={() => setEditingPageId(null)}
          />
        )}

        {isProcessing && (
          <div className="fixed inset-0 flex items-center justify-center bg-black/20">
            <div className="rounded-lg bg-white px-6 py-4 text-sm font-medium text-slate-700 shadow-lg">
              Procesando…
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
