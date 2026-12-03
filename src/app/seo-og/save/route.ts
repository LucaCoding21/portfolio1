import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { notFound } from "next/navigation";

// Saves a lighthouse still from /seo-og/capture into assets/seo-og, where the
// share image reads it. Development only.

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== "development") notFound();
  const name = new URL(req.url).searchParams.get("name") ?? "";
  if (!/^[a-z0-9-]+$/.test(name)) return new Response("bad name", { status: 400 });
  const png = Buffer.from(await req.arrayBuffer());
  await writeFile(join(process.cwd(), "assets/seo-og", `${name}.png`), png);
  return Response.json({ ok: true, bytes: png.length });
}
