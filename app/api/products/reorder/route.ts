import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { TAG, authed, bust, writeClient } from "@/lib/sanity-server";

const CDN = `https://cdn.sanity.io/images/${process.env.NEXT_PUBLIC_SANITY_PROJECT_ID}/${
  process.env.NEXT_PUBLIC_SANITY_DATASET || "production"
}/`;

const toUrl = (ref?: string, w = 240) => {
  const m = ref?.match(/^image-(.+)-(\d+x\d+)-(\w+)$/);
  return m ? `${CDN}${m[1]}-${m[2]}.${m[3]}?w=${w}&h=${w}&fit=crop&q=60&auto=format` : null;
};

const getAll = unstable_cache(
  async () => {
    const rows = await writeClient.fetch(
      `*[_type == "shoe"] | order(orderNumber asc){ _id, "img": images[0].asset._ref }`,
    );
    return rows.map((r: any) => ({ _id: r._id, img: toUrl(r.img) }));
  },
  ["admin-shoes-order"],
  { tags: [TAG], revalidate: 3600 },
);

export async function GET(req: NextRequest) {
  if (!(await authed(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ items: await getAll() });
  } catch {
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await authed(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { ids } = (await req.json()) as { ids: string[] };
    if (!Array.isArray(ids) || !ids.length) return NextResponse.json({ error: "Bad request" }, { status: 400 });

    const tx = writeClient.transaction();
    ids.forEach((id, i) => tx.patch(id, { set: { orderNumber: i + 1 } }));
    await tx.commit();

    bust(); // same cache bust your other writes use
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Failed to save order" }, { status: 500 });
  }
}