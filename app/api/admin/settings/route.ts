import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { authed, writeClient } from "@/lib/sanity-server";

const UPI = /^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/;
const CODE_RE = /^[A-Z0-9_-]{3,20}$/;
const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

type RawPromo = Record<string, unknown>;

const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

function sanitizePromos(
  input: RawPromo[],
): { value: Record<string, unknown>[] } | { error: string } {
  if (input.length > 100) return { error: "Too many promo codes (max 100)" };

  const seen = new Set<string>();
  const out: Record<string, unknown>[] = [];

  for (const p of input) {
    const code = String(p.code ?? "").trim().toUpperCase();
    if (!CODE_RE.test(code))
      return { error: `Invalid code: ${code || "(empty)"}` };
    if (seen.has(code)) return { error: `Duplicate code: ${code}` };
    seen.add(code);

    const discountType = p.discountType === "percentage" ? "percentage" : "flat";
    const discountValue = num(p.discountValue);
    if (!discountValue || discountValue <= 0)
      return { error: `${code}: discount must be more than 0` };
    if (discountType === "percentage" && discountValue > 100)
      return { error: `${code}: percentage can't exceed 100` };

    const maxDiscount = num(p.maxDiscount);
    const minOrderValue = num(p.minOrderValue);
    const usageLimit = num(p.usageLimit);
    const expiresAt =
      typeof p.expiresAt === "string" && !Number.isNaN(Date.parse(p.expiresAt))
        ? new Date(p.expiresAt).toISOString()
        : undefined;

    out.push({
      _key:
        typeof p._key === "string" && p._key
          ? p._key
          : crypto.randomUUID().slice(0, 12),
      _type: "promoCode",
      code,
      discountType,
      discountValue,
      active: p.active !== false,
      ...(discountType === "percentage" && maxDiscount && maxDiscount > 0
        ? { maxDiscount }
        : {}),
      ...(minOrderValue && minOrderValue > 0 ? { minOrderValue } : {}),
      ...(usageLimit && usageLimit >= 1
        ? { usageLimit: Math.floor(usageLimit) }
        : {}),
      ...(expiresAt ? { expiresAt } : {}),
    });
  }
  return { value: out };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const shape = (s: any) => ({
  _id: s?._id ?? null,
  upiId: s?.upiId ?? "",
  promoCodes: s?.promoCodes ?? [],
});

export async function GET(req: NextRequest) {
  if (!(await authed(req))) return fail("Unauthorized", 401);
  try {
    const s = await writeClient.fetch(
      `*[_type == "settings"][0]{ _id, upiId, promoCodes }`,
    );
    return NextResponse.json(shape(s));
  } catch {
    return fail("Failed to load settings", 500);
  }
}

export async function PUT(req: NextRequest) {
  if (!(await authed(req))) return fail("Unauthorized", 401);
  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};

    // Only touch the fields that were actually sent, so saving the UPI ID
    // never wipes the promo list (and vice versa).
    if (typeof body.upiId === "string") {
      const upiId = body.upiId.trim();
      if (upiId && !UPI.test(upiId))
        return fail("Enter a valid UPI ID (name@bank)", 400);
      patch.upiId = upiId;
    }

    if (Array.isArray(body.promoCodes)) {
      const r = sanitizePromos(body.promoCodes);
      if ("error" in r) return fail(r.error, 400);
      patch.promoCodes = r.value;
    }

    if (!Object.keys(patch).length) return fail("Nothing to update", 400);

    const cur = await writeClient.fetch(`*[_type == "settings"][0]{ _id }`);
    // The settings doc is created on first save, not on first read.
    const doc = cur?._id
      ? await writeClient.patch(cur._id).set(patch).commit()
      : await writeClient.create({
          _type: "settings",
          title: "Global Settings",
          freeSocksOffer: false,
          shoeCleanerAddon: false,
          upiId: "",
          ...patch,
        });

    revalidateTag("settings", "max"); // storefront tag, adjust if yours differs
    return NextResponse.json(shape(doc));
  } catch {
    return fail("Failed to save settings", 500);
  }
}