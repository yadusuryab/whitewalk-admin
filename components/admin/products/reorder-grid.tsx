"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, closestCenter,
  useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpToLine, Check, ChevronsDown, ChevronsUp,
  LayoutGrid, ListChecks, MapPin, Redo2, RotateCcw, Undo2, X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/admin-data";
import { Btn } from "@/components/admin/ui";

type Item = { _id: string; img: string | null };

const BOX = "aspect-square select-none overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100";
const on = (c: boolean) => (c ? { variant: "primary" as const } : {});
const ids = (l: Item[]) => l.map((s) => s._id).join();

function Img({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      draggable={false}
      loading="lazy"
      decoding="async"
      className="pointer-events-none h-full w-full object-cover"
      style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
    />
  ) : (
    <span className="flex h-full w-full items-center justify-center text-xs text-neutral-400">No image</span>
  );
}

function Tile({
  shoe, index, selectMode, selected, placing, dimmed, flash, onTap,
}: {
  shoe: Item;
  index: number;
  selectMode: boolean;
  selected: boolean;
  placing: boolean;
  dimmed: boolean; // part of the group currently being dragged
  flash: boolean; // just moved
  onTap: (e: React.MouseEvent) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: shoe._id,
    disabled: placing,
  });
  return (
    <div
      ref={setNodeRef}
      data-id={shoe._id}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        touchAction: "manipulation",
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
      }}
      {...attributes}
      {...listeners}
      onContextMenu={(e) => e.preventDefault()}
      onClick={onTap}
      className={`${BOX} relative transition-shadow ${selectMode ? "cursor-pointer" : "cursor-grab"} ${
        isDragging || dimmed ? "opacity-30" : ""
      } ${selected ? "ring-4 ring-blue-500" : flash ? "ring-4 ring-amber-400" : ""} ${
        placing && !selected ? "ring-2 ring-dashed ring-blue-400" : ""
      }`}
    >
      <Img src={shoe.img} />
      <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white">
        {index + 1}
      </span>
      {selectMode && !placing && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 ${
            selected ? "border-blue-500 bg-blue-500 text-white" : "border-white bg-black/20"
          }`}
        >
          {selected && <Check className="h-3.5 w-3.5" />}
        </span>
      )}
    </div>
  );
}

export default function ReorderGrid({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [base, setBase] = useState<Item[]>([]); // last saved order
  const [past, setPast] = useState<Item[][]>([]);
  const [future, setFuture] = useState<Item[][]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dense, setDense] = useState(false);
  const [flash, setFlash] = useState<Set<string>>(new Set());

  const [selectMode, setSelectMode] = useState(false);
  const [range, setRange] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [posInput, setPosInput] = useState("");
  const [lastN, setLastN] = useState("");
  const [goInput, setGoInput] = useState("");

  const lastTapped = useRef<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 12 } }), // long-press on mobile
  );

  // Loads ALL shoes (the normal list API is capped at 50)
  useEffect(() => {
    api<{ items: Item[] }>("/api/products/reorder")
      .then((d) => {
        setItems(d.items);
        setBase(d.items);
      })
      .catch(() => {
        toast.error("Couldn't load products");
        closeRef.current();
      });
  }, []);

  const baseKey = useMemo(() => ids(base), [base]);
  const dirty = !!items && ids(items) !== baseKey;

  // Warn before leaving the page with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ---------- helpers ----------
  const scrollToId = (id?: string) => {
    if (!id) return;
    requestAnimationFrame(() =>
      scroller.current
        ?.querySelector(`[data-id="${id}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  };

  // Every change goes through here so Undo / Redo work. `moved` = shoes to highlight.
  const commit = (next: Item[], moved: string[] = []) => {
    if (!items) return;
    setPast((p) => [...p.slice(-49), items]);
    setFuture([]);
    setItems(next);
    setFlash(new Set(moved));
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(new Set()), 1800);
  };

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev || !items) return;
    setFuture((f) => [items, ...f]);
    setItems(prev);
    setPast(past.slice(0, -1));
  };

  const redo = () => {
    const next = future[0];
    if (!next || !items) return;
    setPast((p) => [...p, items]);
    setItems(next);
    setFuture(future.slice(1));
  };

  const reset = () => {
    if (!dirty) return;
    commit(base);
  };

  // ---------- drag ----------
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || active.id === over.id || !items) return;
    const from = items.findIndex((s) => s._id === active.id);
    const to = items.findIndex((s) => s._id === over.id);

    // Dragging one of several selected shoes → move the whole group
    if (selectMode && sel.size > 1 && sel.has(String(active.id))) {
      if (sel.has(String(over.id))) return; // dropped on another selected shoe
      const picked = items.filter((s) => sel.has(s._id));
      const rest = items.filter((s) => !sel.has(s._id));
      const at = rest.findIndex((s) => s._id === over.id) + (from < to ? 1 : 0);
      commit([...rest.slice(0, at), ...picked, ...rest.slice(at)], picked.map((s) => s._id));
      return;
    }

    commit(arrayMove(items, from, to), [String(active.id)]);
  };

  // ---------- selection ----------
  const exitSelect = () => {
    setSelectMode(false);
    setRange(false);
    setPlacing(false);
    setSel(new Set());
    lastTapped.current = null;
  };

  const tap = (id: string, e: React.MouseEvent) => {
    if (!items || !selectMode) return;
    if (placing) {
      if (!sel.has(id)) place(id);
      return;
    }
    const prevId = lastTapped.current;
    setSel((prev) => {
      const n = new Set(prev);
      if ((e.shiftKey || range) && prevId) {
        const a = items.findIndex((s) => s._id === prevId);
        const b = items.findIndex((s) => s._id === id);
        const [lo, hi] = a < b ? [a, b] : [b, a];
        items.slice(lo, hi + 1).forEach((s) => n.add(s._id));
      } else if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    lastTapped.current = id;
  };

  const allSelected = !!items && items.length > 0 && sel.size === items.length;
  const toggleAll = () => setSel(allSelected ? new Set() : new Set(items!.map((s) => s._id)));
  const invert = () => setSel(new Set(items!.filter((s) => !sel.has(s._id)).map((s) => s._id)));

  const selectLast = () => {
    const n = Math.floor(Number(lastN));
    if (!items || !(n > 0)) return;
    const pick = items.slice(-n);
    setSel(new Set(pick.map((s) => s._id)));
    lastTapped.current = pick[pick.length - 1]?._id ?? null;
    scrollToId(pick[0]?._id);
  };

  // ---------- bulk moves (selected shoes keep their current relative order) ----------
  const split = () => ({
    picked: items!.filter((s) => sel.has(s._id)),
    rest: items!.filter((s) => !sel.has(s._id)),
  });

  const afterMove = (picked: Item[]) => {
    setPlacing(false);
    scrollToId(picked[0]?._id);
  };

  const moveTop = () => {
    const { picked, rest } = split();
    commit([...picked, ...rest], picked.map((s) => s._id));
    afterMove(picked);
  };

  const moveEnd = () => {
    const { picked, rest } = split();
    commit([...rest, ...picked], picked.map((s) => s._id));
    afterMove(picked);
  };

  const place = (beforeId: string) => {
    const { picked, rest } = split();
    const at = rest.findIndex((s) => s._id === beforeId);
    if (at < 0) return;
    commit([...rest.slice(0, at), ...picked, ...rest.slice(at)], picked.map((s) => s._id));
    afterMove(picked);
  };

  // First selected shoe lands at position N
  const moveToPos = () => {
    const n = Math.floor(Number(posInput));
    if (!items || !(n > 0)) return;
    const { picked, rest } = split();
    const at = Math.min(Math.max(n - 1, 0), rest.length);
    commit([...rest.slice(0, at), ...picked, ...rest.slice(at)], picked.map((s) => s._id));
    afterMove(picked);
    setPosInput("");
  };

  // Move the selected group one step earlier / later
  const nudge = (dir: -1 | 1) => {
    if (!items) return;
    const next = [...items];
    if (dir === -1) {
      for (let i = 1; i < next.length; i++)
        if (sel.has(next[i]._id) && !sel.has(next[i - 1]._id)) [next[i - 1], next[i]] = [next[i], next[i - 1]];
    } else {
      for (let i = next.length - 2; i >= 0; i--)
        if (sel.has(next[i]._id) && !sel.has(next[i + 1]._id)) [next[i + 1], next[i]] = [next[i], next[i + 1]];
    }
    if (ids(next) === ids(items)) return;
    const picked = next.filter((s) => sel.has(s._id));
    commit(next, picked.map((s) => s._id));
    scrollToId(picked[0]?._id);
  };

  // ---------- navigation ----------
  const goTo = () => {
    const n = Math.floor(Number(goInput));
    if (!items || !(n > 0)) return;
    scrollToId(items[Math.min(n, items.length) - 1]?._id);
    setGoInput("");
  };

  const scrollEdge = (where: "top" | "bottom") => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: where === "top" ? 0 : el.scrollHeight, behavior: "smooth" });
  };

  // ---------- save / close ----------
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

  const close = () => {
    if (dirty && !window.confirm("Discard unsaved order changes?")) return;
    onClose();
  };

  // ---------- keyboard shortcuts (desktop) ----------
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === "z") {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (mod && k === "y") {
      e.preventDefault();
      redo();
    } else if (mod && k === "s") {
      e.preventDefault();
      if (dirty && !saving) save();
    } else if (mod && k === "a" && selectMode && items) {
      e.preventDefault();
      setSel(new Set(items.map((s) => s._id)));
    } else if (e.key === "Escape") {
      if (placing) setPlacing(false);
      else if (sel.size) setSel(new Set());
    }
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const active = items?.find((s) => s._id === activeId);
  const groupDrag = !!activeId && selectMode && sel.size > 1 && sel.has(activeId);
  const showBar = selectMode && sel.size > 0;

  // text-base (16px) stops iOS Safari auto-zoom on focus
  const numInput =
    "h-10 w-16 rounded-xl border border-neutral-200 bg-white px-2 text-base font-semibold outline-none focus:border-neutral-400";

  return (
    <div className="fixed inset-0 z-50 flex h-dvh flex-col bg-white">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
        <div className="min-w-0">
          <p className="font-extrabold tracking-tight">
            Arrange products{items && ` (${items.length})`}
            {dirty && <span className="ml-2 align-middle text-xs font-semibold text-amber-600">● Unsaved</span>}
          </p>
          <p className="truncate text-xs text-neutral-500">
            {selectMode
              ? "Tap to select. Drag a selected shoe to move the whole group."
              : "Hold & drag to reorder. #1 is shown first on the website."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Btn variant="primary" onClick={save} disabled={!dirty || saving}>
            {saving ? "Saving…" : "Save"}
          </Btn>
          <Btn icon title="Close" onClick={close}>
            <X className="h-4 w-4" />
          </Btn>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b border-neutral-200 px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Btn {...on(selectMode)} onClick={selectMode ? exitSelect : () => setSelectMode(true)}>
            <ListChecks className="h-4 w-4" />
            {selectMode ? "Done" : "Select"}
          </Btn>

          <Btn icon title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length}>
            <Undo2 className="h-4 w-4" />
          </Btn>
          <Btn icon title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!future.length}>
            <Redo2 className="h-4 w-4" />
          </Btn>
          <Btn icon title="Reset to saved order" onClick={reset} disabled={!dirty}>
            <RotateCcw className="h-4 w-4" />
          </Btn>
          <Btn icon title="Smaller tiles" {...on(dense)} onClick={() => setDense((d) => !d)}>
            <LayoutGrid className="h-4 w-4" />
          </Btn>

          <div className="ml-auto flex items-center gap-1">
            <input
              type="number" min={1} inputMode="numeric" placeholder="Go to #" value={goInput}
              onChange={(e) => setGoInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && goTo()}
              className={`${numInput} w-24`}
            />
            <Btn onClick={goTo} disabled={!goInput}>Go</Btn>
          </div>
        </div>

        {selectMode && (
          <div className="flex flex-wrap items-center gap-2">
            <Btn onClick={toggleAll}>{allSelected ? "Clear all" : "Select all"}</Btn>
            <Btn onClick={invert}>Invert</Btn>
            <Btn {...on(range)} onClick={() => setRange((r) => !r)}>Range</Btn>
            <div className="flex items-center gap-1">
              <input
                type="number" min={1} inputMode="numeric" placeholder="N" value={lastN}
                onChange={(e) => setLastN(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && selectLast()}
                className={numInput}
              />
              <Btn onClick={selectLast} disabled={!lastN}>Select last</Btn>
            </div>
            <span className="text-sm font-semibold text-neutral-500">{sel.size} selected</span>
          </div>
        )}
      </div>

      {/* Grid */}
      <div
        ref={scroller}
        className={`flex-1 overflow-y-auto overscroll-contain p-4 [-webkit-overflow-scrolling:touch] ${
          showBar ? "pb-40" : "pb-24"
        }`}
      >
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
              <div
                className={`mx-auto grid max-w-5xl gap-3 ${
                  dense ? "grid-cols-3 md:grid-cols-6 md:max-w-6xl" : "grid-cols-2 md:grid-cols-4"
                }`}
              >
                {items.map((s, i) => (
                  <Tile
                    key={s._id}
                    shoe={s}
                    index={i}
                    selectMode={selectMode}
                    selected={sel.has(s._id)}
                    placing={placing}
                    dimmed={groupDrag && sel.has(s._id) && s._id !== activeId}
                    flash={flash.has(s._id)}
                    onTap={(e) => tap(s._id, e)}
                  />
                ))}
              </div>
            </SortableContext>
            <DragOverlay>
              {active ? (
                <div className={`${BOX} relative scale-105 shadow-2xl`}>
                  <Img src={active.img} />
                  {groupDrag && (
                    <span className="absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-blue-600 px-2 text-sm font-extrabold text-white">
                      {sel.size}
                    </span>
                  )}
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}
      </div>

      {/* Jump to top / bottom */}
      {items && items.length > 12 && (
        <div className={`absolute right-4 flex flex-col gap-2 ${showBar ? "bottom-36" : "bottom-6"}`}>
          <Btn icon title="Jump to top" onClick={() => scrollEdge("top")}>
            <ChevronsUp className="h-4 w-4" />
          </Btn>
          <Btn icon title="Jump to bottom" onClick={() => scrollEdge("bottom")}>
            <ChevronsDown className="h-4 w-4" />
          </Btn>
        </div>
      )}

      {/* Bulk action bar */}
      {showBar && (
        <div className="absolute inset-x-0 bottom-0 border-t border-neutral-200 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
          {placing ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Tap the shoe to insert {sel.size} before it</p>
              <Btn onClick={() => setPlacing(false)}>Cancel</Btn>
            </div>
          ) : (
            <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-extrabold">{sel.size} selected</span>

              <Btn icon title="Move 1 step earlier" onClick={() => nudge(-1)}>
                <ArrowLeft className="h-4 w-4" />
              </Btn>
              <Btn icon title="Move 1 step later" onClick={() => nudge(1)}>
                <ArrowRight className="h-4 w-4" />
              </Btn>
              <Btn onClick={moveTop}>
                <ArrowUpToLine className="h-4 w-4" />
                Top
              </Btn>
              <Btn onClick={moveEnd}>
                <ArrowDownToLine className="h-4 w-4" />
                End
              </Btn>

              <div className="flex items-center gap-1">
                <input
                  type="number" min={1} inputMode="numeric" placeholder="#" value={posInput}
                  onChange={(e) => setPosInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && moveToPos()}
                  className={numInput}
                />
                <Btn onClick={moveToPos} disabled={!posInput}>Move to #</Btn>
              </div>

              <Btn variant="primary" onClick={() => setPlacing(true)}>
                <MapPin className="h-4 w-4" />
                Place…
              </Btn>
            </div>
          )}
        </div>
      )}
    </div>
  );
}