// app/admin/settings/page.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Pencil,
  Plus,
  Shuffle,
  Tag,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, useList } from "@/lib/admin-data";
import { Btn, PageHead, Skeleton, inputCls } from "@/components/admin/ui";

const UPI = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;
const CODE_RE = /^[A-Z0-9_-]{3,20}$/;

type DiscountType = "flat" | "percentage";
type Promo = {
  _key: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount?: number;
  minOrderValue?: number;
  expiresAt?: string;
  usageLimit?: number;
  active: boolean;
};
type Settings = { _id: string | null; upiId: string; promoCodes?: Promo[] };

/* ----------------------------- helpers ----------------------------- */

const rupee = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const offLabel = (p: Pick<Promo, "discountType" | "discountValue">) =>
  p.discountType === "percentage"
    ? `${p.discountValue}% OFF`
    : `${rupee(p.discountValue)} OFF`;
const isExpired = (iso?: string) => !!iso && new Date(iso).getTime() < Date.now();
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const endOfDayISO = (yyyyMmDd: string) =>
  new Date(`${yyyyMmDd}T23:59:59`).toISOString();
const randomCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `SAVE${s}`;
};
const digits = (v: string) => v.replace(/\D/g, "");
const decimal = (v: string) => v.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");

/* ----------------------------- small UI ----------------------------- */

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        checked ? "bg-green-500" : "bg-neutral-300"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block px-1 text-xs font-bold text-neutral-600">
        {label}
      </span>
      {children}
      {error ? (
        <span className="mt-1.5 block px-1 text-xs font-semibold text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span className="mt-1.5 block px-1 text-xs font-medium text-neutral-500">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

const inputWhite = `${inputCls} !bg-white`;
const errRing = "!ring-2 !ring-red-400";

/* ----------------------------- UPI card ----------------------------- */

function UpiCard({
  data,
  onSaved,
}: {
  data: Settings;
  onSaved: (doc: Settings) => void;
}) {
  const [value, setValue] = useState(data.upiId);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const v = value.trim();
  const valid = !v || UPI.test(v);
  const dirty = v !== data.upiId;
  const showError = touched && !valid;

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid) {
      toast.error("That UPI ID doesn't look right. Use the format name@bank");
      return;
    }
    setBusy(true);
    try {
      const doc = await api<Settings>("/api/admin/settings", {
        method: "PUT",
        body: { upiId: v },
      });
      onSaved(doc);
      setValue(v);
      setTouched(false);
      toast.success(v ? `Payments will now go to ${v}` : "UPI ID cleared. Default will be used");
    } catch (err) {
      toast.error((err as Error).message || "Couldn't save UPI ID. Try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-3 rounded-3xl bg-neutral-100 p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-green-600 to-emerald-400">
          <Wallet className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold tracking-tight">UPI ID</p>
          <p className="text-xs font-medium text-neutral-500">
            Checkout payments go to this ID
          </p>
        </div>
        {!dirty && data.upiId && (
          <span className="flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">
            <Check className="h-3 w-3" /> Saved
          </span>
        )}
        {dirty && (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">
            Unsaved
          </span>
        )}
      </div>

      <div className="flex gap-2">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder="name@bank"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          aria-invalid={showError}
          className={`${inputWhite} ${showError ? errRing : ""}`}
        />
        <Btn
          type="submit"
          variant="primary"
          className="h-12"
          loading={busy}
          disabled={!dirty || busy}
        >
          Save
        </Btn>
      </div>

      {showError ? (
        <p className="px-1 text-xs font-semibold text-red-600">
          Enter a valid UPI ID, for example name@okhdfcbank
        </p>
      ) : dirty && v ? (
        <p className="px-1 text-xs font-semibold text-green-700">
          Looks good. Press Save to apply
        </p>
      ) : !v ? (
        <p className="px-1 text-xs font-medium text-neutral-500">
          Leave empty to use the default UPI ID from your site config
        </p>
      ) : null}

      {dirty && (
        <button
          type="button"
          onClick={() => {
            setValue(data.upiId);
            setTouched(false);
          }}
          className="px-1 text-xs font-semibold text-neutral-500 underline-offset-4 hover:text-neutral-950 hover:underline"
        >
          Discard changes
        </button>
      )}
    </form>
  );
}

/* --------------------------- Promo codes --------------------------- */

const EMPTY_FORM = {
  code: "",
  type: "flat" as DiscountType,
  value: "",
  maxDiscount: "",
  minOrder: "",
  expires: "",
  limit: "",
};
type FormState = typeof EMPTY_FORM;

function validate(f: FormState, codes: Promo[], editingKey: string | null) {
  const e: Partial<Record<keyof FormState, string>> = {};
  const code = f.code.trim().toUpperCase();

  if (!code) e.code = "Enter a code";
  else if (!CODE_RE.test(code))
    e.code = "3-20 characters. Letters, numbers, - or _ only";
  else if (codes.some((c) => c.code === code && c._key !== editingKey))
    e.code = "This code already exists";

  const val = Number(f.value);
  if (!f.value) e.value = "Enter the discount amount";
  else if (!(val > 0)) e.value = "Must be more than 0";
  else if (f.type === "percentage" && val > 100)
    e.value = "Percentage can't be more than 100";

  if (f.type === "percentage" && f.maxDiscount && !(Number(f.maxDiscount) > 0))
    e.maxDiscount = "Must be more than 0";
  if (f.minOrder && Number(f.minOrder) < 0) e.minOrder = "Can't be negative";
  if (f.expires && f.expires < toDateInput(new Date().toISOString()))
    e.expires = "Pick today or a future date";
  if (f.limit && !(Number(f.limit) >= 1)) e.limit = "Must be at least 1";

  return e;
}

function previewText(f: FormState) {
  const v = Number(f.value);
  if (!(v > 0)) return "";
  let s = f.type === "percentage" ? `${v}% off` : `${rupee(v)} off`;
  if (f.type === "percentage" && Number(f.maxDiscount) > 0)
    s += `, up to ${rupee(Number(f.maxDiscount))}`;
  if (Number(f.minOrder) > 0)
    s += `, on orders of ${rupee(Number(f.minOrder))} or more`;
  if (f.expires) s += `, valid till ${fmtDate(endOfDayISO(f.expires))}`;
  if (Number(f.limit) > 0) s += `, first ${Number(f.limit)} redemptions`;
  return s;
}

function PromoSection({
  data,
  onSaved,
}: {
  data: Settings;
  onSaved: (doc: Settings) => void;
}) {
  const [codes, setCodes] = useState<Promo[]>(data.promoCodes ?? []);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const errors = validate(form, codes, editingKey);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const err = (k: keyof FormState) => (showErrors ? errors[k] : undefined);

  // The "Delete?" confirmation resets itself after 3 seconds
  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(null), 3000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  /** Optimistic save: UI updates instantly, rolls back if the server fails. */
  const persist = async (next: Promo[], okMsg: string) => {
    const prev = codes;
    setCodes(next);
    setPending(true);
    try {
      const doc = await api<Settings>("/api/admin/settings", {
        method: "PUT",
        body: { promoCodes: next },
      });
      onSaved(doc);
      if (doc.promoCodes) setCodes(doc.promoCodes);
      toast.success(okMsg);
      return true;
    } catch (e) {
      setCodes(prev);
      toast.error((e as Error).message || "Couldn't save. Nothing was changed");
      return false;
    } finally {
      setPending(false);
    }
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingKey(null);
    setShowErrors(false);
    setShowMore(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (Object.keys(errors).length) {
      toast.error("Fix the highlighted fields first");
      return;
    }

    const existing = codes.find((c) => c._key === editingKey);
    const promo: Promo = {
      _key: existing?._key ?? crypto.randomUUID().slice(0, 12),
      code: form.code.trim().toUpperCase(),
      discountType: form.type,
      discountValue: Number(form.value),
      active: existing?.active ?? true,
      ...(form.type === "percentage" && form.maxDiscount
        ? { maxDiscount: Number(form.maxDiscount) }
        : {}),
      ...(form.minOrder ? { minOrderValue: Number(form.minOrder) } : {}),
      ...(form.expires ? { expiresAt: endOfDayISO(form.expires) } : {}),
      ...(form.limit ? { usageLimit: Number(form.limit) } : {}),
    };

    const next = existing
      ? codes.map((c) => (c._key === existing._key ? promo : c))
      : [promo, ...codes];

    const ok = await persist(
      next,
      existing ? `${promo.code} updated` : `${promo.code} created and live`,
    );
    if (ok) resetForm();
  };

  const startEdit = (p: Promo) => {
    setEditingKey(p._key);
    setForm({
      code: p.code,
      type: p.discountType,
      value: String(p.discountValue),
      maxDiscount: p.maxDiscount ? String(p.maxDiscount) : "",
      minOrder: p.minOrderValue ? String(p.minOrderValue) : "",
      expires: toDateInput(p.expiresAt),
      limit: p.usageLimit ? String(p.usageLimit) : "",
    });
    setShowMore(!!(p.maxDiscount || p.minOrderValue || p.expiresAt || p.usageLimit));
    setShowErrors(false);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const toggle = (p: Promo) =>
    persist(
      codes.map((c) => (c._key === p._key ? { ...c, active: !c.active } : c)),
      p.active ? `${p.code} turned off` : `${p.code} is live again`,
    );

  const remove = async (p: Promo) => {
    setConfirmDelete(null);
    if (editingKey === p._key) resetForm();
    await persist(
      codes.filter((c) => c._key !== p._key),
      `${p.code} deleted`,
    );
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`${code} copied`);
    } catch {
      toast.error("Couldn't copy. Select and copy manually");
    }
  };

  const preview = previewText(form);
  const liveCount = codes.filter((c) => c.active && !isExpired(c.expiresAt)).length;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-3 px-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-400">
          <Tag className="h-5 w-5 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold tracking-tight">Promo codes</p>
          <p className="text-xs font-medium text-neutral-500">
            {codes.length === 0
              ? "No codes yet"
              : `${liveCount} live · ${codes.length} total`}
          </p>
        </div>
      </div>

      {/* ---------- Form ---------- */}
      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        className={`space-y-4 rounded-3xl p-4 transition-colors ${
          editingKey ? "bg-violet-50 ring-2 ring-violet-300" : "bg-neutral-100"
        }`}
      >
        <div className="flex items-center justify-between">
          <p className="text-sm font-extrabold tracking-tight">
            {editingKey ? `Editing ${form.code || "code"}` : "New promo code"}
          </p>
          {editingKey && (
            <button
              type="button"
              onClick={resetForm}
              className="flex items-center gap-1 text-xs font-semibold text-neutral-500 hover:text-neutral-950"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          )}
        </div>

        <Field
          label="Code"
          hint="What customers type at checkout. Not case-sensitive"
          error={err("code")}
        >
          <div className="flex gap-2">
            <input
              value={form.code}
              onChange={(e) =>
                set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))
              }
              placeholder="WELCOME200"
              maxLength={20}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className={`${inputWhite} font-bold tracking-wide ${err("code") ? errRing : ""}`}
            />
            <button
              type="button"
              onClick={() => set("code", randomCode())}
              title="Generate a code"
              aria-label="Generate a code"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-neutral-600 transition-colors hover:text-neutral-950"
            >
              <Shuffle className="h-4 w-4" />
            </button>
          </div>
        </Field>

        <div>
          <span className="mb-1.5 block px-1 text-xs font-bold text-neutral-600">
            Discount type
          </span>
          <div className="grid grid-cols-2 gap-1 rounded-full bg-white p-1">
            {(
              [
                ["flat", "Flat ₹ off"],
                ["percentage", "Percentage % off"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  set("type", val);
                  if (val === "flat") set("maxDiscount", "");
                }}
                className={`h-10 rounded-full text-sm font-bold transition-colors ${
                  form.type === val
                    ? "bg-neutral-950 text-white"
                    : "text-neutral-500 hover:text-neutral-950"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Field
          label={form.type === "flat" ? "Discount amount (₹)" : "Discount percentage (%)"}
          error={err("value")}
        >
          <input
            value={form.value}
            onChange={(e) => set("value", decimal(e.target.value))}
            placeholder={form.type === "flat" ? "200" : "15"}
            inputMode="decimal"
            className={`${inputWhite} ${err("value") ? errRing : ""}`}
          />
        </Field>

        <button
          type="button"
          onClick={() => setShowMore((s) => !s)}
          className="flex items-center gap-1 px-1 text-xs font-bold text-neutral-600 hover:text-neutral-950"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${showMore ? "rotate-180" : ""}`}
          />
          {showMore ? "Hide conditions" : "Add conditions (optional)"}
        </button>

        {showMore && (
          <div className="grid gap-3 sm:grid-cols-2">
            {form.type === "percentage" && (
              <Field
                label="Max discount (₹)"
                hint="Cap for percentage codes"
                error={err("maxDiscount")}
              >
                <input
                  value={form.maxDiscount}
                  onChange={(e) => set("maxDiscount", digits(e.target.value))}
                  placeholder="500"
                  inputMode="numeric"
                  className={`${inputWhite} ${err("maxDiscount") ? errRing : ""}`}
                />
              </Field>
            )}
            <Field
              label="Minimum order (₹)"
              hint="Cart must be at least this"
              error={err("minOrder")}
            >
              <input
                value={form.minOrder}
                onChange={(e) => set("minOrder", digits(e.target.value))}
                placeholder="999"
                inputMode="numeric"
                className={`${inputWhite} ${err("minOrder") ? errRing : ""}`}
              />
            </Field>
            <Field
              label="Expires on"
              hint="Works until the end of this day"
              error={err("expires")}
            >
              <input
                type="date"
                value={form.expires}
                min={toDateInput(new Date().toISOString())}
                onChange={(e) => set("expires", e.target.value)}
                className={`${inputWhite} ${err("expires") ? errRing : ""}`}
              />
            </Field>
            <Field
              label="Usage limit"
              hint="Total redemptions allowed"
              error={err("limit")}
            >
              <input
                value={form.limit}
                onChange={(e) => set("limit", digits(e.target.value))}
                placeholder="100"
                inputMode="numeric"
                className={`${inputWhite} ${err("limit") ? errRing : ""}`}
              />
            </Field>
          </div>
        )}

        {preview && (
          <p className="rounded-2xl bg-white px-4 py-3 text-xs font-semibold text-neutral-600">
            Customers get <span className="text-neutral-950">{preview}</span>
          </p>
        )}

        <Btn
          type="submit"
          variant="primary"
          className="h-12 w-full"
          loading={pending}
          disabled={pending}
        >
          {editingKey ? "Update code" : "Create code"}
        </Btn>
      </form>

      {/* ---------- List ---------- */}
      {codes.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-neutral-200 px-6 py-10 text-center">
          <p className="text-sm font-extrabold tracking-tight">No promo codes yet</p>
          <p className="mt-1 text-xs font-medium text-neutral-500">
            Create your first code above. It goes live right away.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {codes.map((p) => {
            const expired = isExpired(p.expiresAt);
            const live = p.active && !expired;
            return (
              <li
                key={p._key}
                className={`rounded-3xl bg-neutral-100 p-4 transition-opacity ${
                  live ? "" : "opacity-70"
                } ${editingKey === p._key ? "ring-2 ring-violet-300" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copy(p.code)}
                        title="Copy code"
                        className="group flex items-center gap-1.5 text-base font-extrabold tracking-wide"
                      >
                        {p.code}
                        <Copy className="h-3.5 w-3.5 text-neutral-400 transition-colors group-hover:text-neutral-950" />
                      </button>
                      <span className="rounded-full bg-neutral-950 px-2.5 py-0.5 text-xs font-bold text-white">
                        {offLabel(p)}
                      </span>
                      {expired ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                          Expired
                        </span>
                      ) : !p.active ? (
                        <span className="rounded-full bg-neutral-200 px-2.5 py-0.5 text-xs font-bold text-neutral-600">
                          Off
                        </span>
                      ) : (
                        <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-700">
                          Live
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs font-medium text-neutral-500">
                      {[
                        p.minOrderValue ? `Min ${rupee(p.minOrderValue)}` : null,
                        p.maxDiscount ? `Up to ${rupee(p.maxDiscount)}` : null,
                        p.expiresAt ? `Till ${fmtDate(p.expiresAt)}` : null,
                        p.usageLimit ? `Limit ${p.usageLimit}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "No conditions"}
                    </p>
                  </div>

                  <Switch
                    checked={p.active}
                    onChange={() => toggle(p)}
                    disabled={pending}
                    label={`${p.active ? "Turn off" : "Turn on"} ${p.code}`}
                  />
                </div>

                <div className="mt-3 flex items-center gap-4 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => startEdit(p)}
                    disabled={pending}
                    className="flex items-center gap-1 text-neutral-600 hover:text-neutral-950 disabled:opacity-50"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  {confirmDelete === p._key ? (
                    <button
                      type="button"
                      onClick={() => remove(p)}
                      disabled={pending}
                      className="flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Tap again to delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(p._key)}
                      disabled={pending}
                      className="flex items-center gap-1 text-neutral-600 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------ Page ------------------------------ */

export default function SettingsPage() {
  const { data, mutate } = useList<Settings>("/api/admin/settings", "");

  return (
    <>
      <PageHead title="Settings." count="Site" />

      <div className="mt-8 space-y-8">
        {!data ? (
          <>
            <Skeleton rows={1} />
            <Skeleton rows={3} />
          </>
        ) : (
          <>
            <UpiCard data={data} onSaved={(doc) => mutate(() => doc)} />
            <PromoSection data={data} onSaved={(doc) => mutate(() => doc)} />
          </>
        )}
      </div>
    </>
  );
}