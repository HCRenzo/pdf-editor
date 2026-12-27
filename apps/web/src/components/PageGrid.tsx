import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import type { DocumentSource, PageRef } from "../features/pdf-editor/types";
import { PageThumbnail } from "./PageThumbnail";

interface PageGridProps {
  pages: PageRef[];
  sources: Map<string, DocumentSource>;
  selectedIds: Set<string>;
  onReorder: (activeId: string, overId: string) => void;
  onToggleSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onEditText: (id: string) => void;
}

export function PageGrid({
  pages,
  sources,
  selectedIds,
  onReorder,
  onToggleSelect,
  onRemove,
  onEditText,
}: PageGridProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(String(active.id), String(over.id));
    }
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={pages.map((page) => page.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {pages.map((page, index) => (
            <PageThumbnail
              key={page.id}
              page={page}
              index={index}
              source={sources.get(page.sourceId)}
              selected={selectedIds.has(page.id)}
              onToggleSelect={onToggleSelect}
              onRemove={onRemove}
              onEditText={onEditText}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
