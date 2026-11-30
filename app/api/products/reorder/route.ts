import { NextRequest, NextResponse } from "next/server";
import { authed, bust, writeClient } from "@/lib/sanity-server";

export const dynamic = "force-dynamic";

const CDN = `https://cdn.sanity.io/images/${process.env.NEXT_PUBLIC_SANITY_PROJECT_ID}/${
  process.env.NEXT_PUBLIC_SANITY_DATASET || "production"
}/`;

const toUrl = (ref?: string, w = 240) => {
  const m = ref?.match(/^image-(.+)-(\d+x\d+)-(\w+)$/);
  return m ? `${CDN}${m[1]}-${m[2]}.${m[3]}?w=${w}&h=${w}&fit=crop&q=60&auto=format` : null;
};

const ALL = `*[_type == "shoe"] | order(orderNumber asc)[0...10000]{ _id, "img": images[0].asset._ref }`;

export async function GET(req: NextRequest) {
  if (!(await authed(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const rows = await writeClient.fetch(ALL);
    return NextResponse.json(
      { total: rows.length, items: rows.map((r: any) => ({ _id: r._id, img: toUrl(r.img) })) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await authed(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { ids } = (await req.json()) as { ids: string[] };
    if (!Array.isArray(ids) || !ids.length) return NextResponse.json({ error: "Bad request" }, { status: 400 });

    // Shoes the client didn't know about go to the end, so numbers never collide.
    const all: { _id: string }[] = await writeClient.fetch(ALL);
    const known = new Set(all.map((s) => s._id));
    const sent = ids.filter((id) => known.has(id));
    const sentSet = new Set(sent);
    const final = [...sent, ...all.map((s) => s._id).filter((id) => !sentSet.has(id))];

    const tx = writeClient.transaction();
    final.forEach((id, i) => tx.patch(id, { set: { orderNumber: i + 1 } }));
    await tx.commit();

    bust();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to save order" }, { status: 500 });
  }
}