"use client";

import { useEffect, useState } from "react";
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
import type { Shoe } from "./shared";

function Tile({ shoe, overlay }: { shoe: Shoe; overlay?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: shoe._id });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition, touchAction: "manipulation" }}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      className={`aspect-square cursor-grab select-none overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 ${
        isDragging && !overlay ? "opacity-30" : ""
      } ${overlay ? "scale-105 shadow-2xl" : ""}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={shoe.img || ''} alt="" draggable={false} className="h-full w-full object-cover" />
    </div>
  );
}

export default function ReorderGrid({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<Shoe[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), // long-press on mobile
  );

  useEffect(() => {
    api<{ items: Shoe[] }>("/api/products?page=1&per=1000&status=all&label=all&q=")
      .then((d) => setItems([...d.items].sort((a, b) => a.orderNumber - b.orderNumber)))
      .catch(() => {
        toast.error("Couldn't load products");
        onClose();
      });
  }, [onClose]);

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
          <p className="font-extrabold tracking-tight">Arrange products</p>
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
            <DragOverlay>{active ? <Tile shoe={active} overlay /> : null}</DragOverlay>
          </DndContext>
        )}
      </div>
    </div>
  );
}