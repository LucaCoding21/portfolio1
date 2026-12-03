import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The /seo page's share image (Dec 3 2026), William's pick of eight drafts:
 * the hero's dithered lighthouse on the right, its beam up to the top right,
 * and on the left the logo and the guarantee, its "3×" big in the beam's
 * yellow. Drawn by app/seo/opengraph-image.tsx, once at build time.
 *
 * THE GUARANTEE IS IN THE IMAGE. If the guarantee's wording changes (the
 * hero's line, the FAQ, the meta and share descriptions, llms.txt), change
 * GUARANTEE_LINES and SEO_OG_ALT here too, or the link preview keeps the old
 * promise.
 *
 * The lighthouse is a still from the hero's own shaders, rendered on the
 * dev tool /seo-og/capture into assets/seo-og/bg-clean.png (one texel per
 * 3px cell, so the dots stay crisp). The renderer can't read woff2 or webp,
 * so Outfit and the light mark live there too.
 */

const YELLOW = "#fbe35a";

export const SEO_OG_SIZE = { width: 1200, height: 630 };
export const SEO_OG_ALT =
  "Monthly SEO from Cloverfield Studio: 3× your SEO investment back in gross profit, or we work for free until you get there";

/** the hero's guarantee line after the big "3×", broken by hand into three lines */
const GUARANTEE_LINES = ["your SEO investment back in", "gross profit, or we work for", "free until you get there."];

const read = (name: string) => readFile(join(process.cwd(), "assets/seo-og", name));
const png = async (name: string) => `data:image/png;base64,${(await read(name)).toString("base64")}`;

export async function seoOgImage() {
  const [r500, r600, bg, mark] = await Promise.all([
    read("outfit-500.woff"),
    read("outfit-600.woff"),
    png("bg-clean.png"),
    png("mark-light.png"),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: 1200,
        height: 630,
        display: "flex",
        position: "relative",
        background: "#0e0d0b",
        fontFamily: "Outfit",
        overflow: "hidden",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bg} width={1200} height={630} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
      {/* the hero's shade, darker on the left where the words sit */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: 1200,
          height: 630,
          backgroundImage: "linear-gradient(90deg, rgba(14,13,11,0.72) 0%, rgba(14,13,11,0) 55%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 72,
          top: 64,
          width: 640,
          height: 502,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* the mark and the wordmark, as the nav sets them */}
        <div style={{ display: "flex", alignItems: "center", gap: 14.4 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mark} width={48} height={48} alt="" />
          <div style={{ display: "flex", fontSize: 37.2, fontWeight: 600, letterSpacing: -0.72, color: "#fff" }}>
            cloverfield
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 196,
              fontWeight: 500,
              lineHeight: 0.8,
              letterSpacing: -10,
              color: YELLOW,
              marginLeft: -8,
            }}
          >
            3×
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 26 }}>
            {GUARANTEE_LINES.map((l) => (
              <div
                key={l}
                style={{ display: "flex", fontSize: 46, fontWeight: 500, lineHeight: 1.04, letterSpacing: -1.15, color: "#fff" }}
              >
                {l}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    {
      ...SEO_OG_SIZE,
      fonts: [
        { name: "Outfit", data: r500, weight: 500, style: "normal" },
        { name: "Outfit", data: r600, weight: 600, style: "normal" },
      ],
    },
  );
}
