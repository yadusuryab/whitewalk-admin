"use client";

import { useEffect, useRef, useState } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, closestCenter,
  useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/admin-data";
import { Btn } from "@/components/admin/ui";

type Item = { _id: string; img: string | null };

const BOX = "aspect-square select-none overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100";

function Img({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} className="h-full w-full object-cover" />
  ) : (
    <span className="flex h-full w-full items-center justify-center text-xs text-neutral-400">No image</span>
  );
}

function Tile({ shoe }: { shoe: Item }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: shoe._id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: "manipulation" }}
      {...attributes}
      {...listeners}
      className={`${BOX} cursor-grab ${isDragging ? "opacity-30" : ""}`}
    >
      <Img src={shoe.img} />
    </div>
  );
}

export default function ReorderGrid({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), // long-press on mobile
  );

  // Loads ALL shoes (the normal list API is capped at 50)
  useEffect(() => {
    api<{ items: Item[] }>("/api/products/reorder")
      .then((d) => setItems(d.items))
      .catch(() => {
        toast.error("Couldn't load products");
        closeRef.current();
      });
  }, []);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || active.id === over.id || !items) return;
    const from = items.findIndex((s) => s._id === active.id);
    const to = items.findIndex((s) => s._id === over.id);
    setItems(arrayMove(items, from, to));
    setDirty(true);
  };

  const save = async () => {
    if (!items) return;
    setSaving(true);
    try {
      await api("/api/products/reorder", { method: "PUT", body: { ids: items.map((s) => s._id) } });
      toast.success("Order saved");
      onSaved();
      onClose();
    } catch {
      toast.error("Couldn't save order");
      setSaving(false);
    }
  };

  const active = items?.find((s) => s._id === activeId);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
        <div>
          <p className="font-extrabold tracking-tight">Arrange products{items && ` (${items.length})`}</p>
          <p className="text-xs text-neutral-500">Hold &amp; drag to reorder. First = shown first on the website.</p>
        </div>
        <div className="flex gap-2">
          <Btn variant="primary" onClick={save} disabled={!dirty || saving}>
            {saving ? "Saving…" : "Save order"}
          </Btn>
          <Btn icon title="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </Btn>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!items ? (
          <p className="text-sm text-neutral-500">Loading…</p>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={(e) => setActiveId(String(e.active.id))}
            onDragEnd={onDragEnd}
            onDragCancel={() => setActiveId(null)}
          >
            <SortableContext items={items.map((s) => s._id)} strategy={rectSortingStrategy}>
              <div className="mx-auto grid max-w-5xl grid-cols-2 gap-3 md:grid-cols-4">
                {items.map((s) => (
                  <Tile key={s._id} shoe={s} />
                ))}
              </div>
            </SortableContext>
            <DragOverlay>
              {active ? (
                <div className={`${BOX} scale-105 shadow-2xl`}>
                  <Img src={active.img} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>
    </div>
  );
}