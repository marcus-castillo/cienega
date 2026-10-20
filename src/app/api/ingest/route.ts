import { NextResponse } from "next/server";
import { z } from "zod";
import { ingestPdf } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;

const Meta = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(3),
  publisher: z.string().min(2),
  sourceUrl: z.string().url(),
  publishedOn: z.string().optional(),
  siteIds: z.array(z.string()).min(1),
});

/** Admin-only: upload a new agency PDF. Authorization: Bearer <INGEST_ADMIN_TOKEN> */
export async function POST(req: Request) {
  const token = process.env.INGEST_ADMIN_TOKEN;
  if (!token || req.headers.get("authorization") !== `Bearer ${token}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const form = await req.formData();
  const file = form.get("file");
  const meta = Meta.safeParse(JSON.parse(String(form.get("meta") ?? "{}")));
  if (!(file instanceof Blob) || !meta.success) {
    return NextResponse.json({ error: "Expected multipart fields: file (PDF) and meta (JSON)" }, { status: 400 });
  }
  const result = await ingestPdf(Buffer.from(await file.arrayBuffer()), meta.data);
  return NextResponse.json(result);
}
