import { NextResponse } from "next/server";
import { z } from "zod";
import { SITES } from "@/lib/corpus";
import { buildVerifiedSummary } from "@/lib/summarize";

export const dynamic = "force-dynamic";

const KNOWN = new Set(SITES.map((s) => s.id));

// The request carries public site IDs only — no address, coordinates, or user ID.
const Body = z.object({
  siteIds: z.array(z.string()).max(10).transform((ids) => ids.filter((id) => KNOWN.has(id))),
  lang: z.enum(["en", "es"]).default("en"),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  try {
    const summary = await buildVerifiedSummary(parsed.data.siteIds);
    return NextResponse.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    // Fail closed: if anything in the pipeline breaks, show no claims rather than unverified ones.
    console.error("summary pipeline failed:", (err as Error).message);
    return NextResponse.json({ error: "Summary unavailable" }, { status: 503 });
  }
}
