"use client";

import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/admin-data";
import { Btn } from "@/components/admin/ui";

// Same for every shoe in the bulk
const DEFAULTS = {
  productName: "Whitewalk Sneakers",
  price: 1499,
  offer1Pair: true,
  offer2Pair: true,
  offer3Pair: true,
};

// Shrinks to max 1600px JPEG so each request stays well under Vercel's 4 MB limit
async function shrink(file: File, max = 1600): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

async function uploadImage(id: string, file: File) {
  const fd = new FormData();
  fd.append("images", await shrink(file)); // "images" = append (create flow)
  const res = await fetch(`/api/products/${id}/media`, { method: "PUT", body: fd });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "upload failed");
}
export default function BulkAdd({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews]);

// ⚠️ Guess: adjust to match your /api/products/[id]/media route


const submit = async () => {
  let ok = 0;
  for (let i = 0; i < files.length; i++) {
    setProgress(i + 1);
    let id: string | null = null;
    try {
      ({ _id: id } = await api<{ _id: string }>("/api/products", { method: "POST", body: DEFAULTS }));
      await uploadImage(id, files[i]);
      ok++;
    } catch {
      toast.error(`Failed: ${files[i].name}`);
      // don't leave an image-less shoe behind
      if (id) await api(`/api/products/${id}`, { method: "DELETE" }).catch(() => {});
    }
  }
  setProgress(null);
  if (ok) toast.success(`${ok} product${ok > 1 ? "s" : ""} added`);
  onDone();
  onClose();
};

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => progress === null && onClose()}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-lg font-extrabold tracking-tight">Bulk add shoes</p>
          <Btn icon title="Close" onClick={onClose} disabled={progress !== null}>
            <X className="h-4 w-4" />
          </Btn>
        </div>
        <p className="mt-1 text-sm text-neutral-500">
          Every shoe gets: <b>{DEFAULTS.productName}</b> · ₹{DEFAULTS.price} · 1 / 2 / 3 pair offers.
        </p>

        <label className="mt-4 flex cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-neutral-300 py-8 text-sm font-semibold text-neutral-500">
          Select images
          <input
            type="file" accept="image/*" multiple hidden
            onChange={(e) => setFiles((p) => [...p, ...Array.from(e.target.files ?? [])])}
          />
        </label>

        {!!files.length && (
          <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {previews.map((src, i) => (
              <div key={src} className="relative aspect-square overflow-hidden rounded-xl bg-neutral-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-full w-full object-cover" />
                {progress === null && (
                  <button
                    onClick={() => setFiles((p) => p.filter((_, j) => j !== i))}
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <Btn variant="primary" className="mt-5 h-12 w-full" disabled={!files.length || progress !== null} onClick={submit}>
          {progress !== null ? `Adding ${progress} / ${files.length}…` : `Add ${files.length || ""} shoes`}
        </Btn>
      </div>
    </div>
  );
}