import { SEO_OG_ALT, SEO_OG_SIZE, seoOgImage } from "@/lib/seoOg";

// The link preview when /seo is shared (Dec 3 2026): the hero's dithered
// lighthouse and the guarantee, drawn in lib/seoOg.tsx. Rendered once at build
// time. It carries the guarantee's words: change them there if it changes.

export const alt = SEO_OG_ALT;
export const size = SEO_OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return seoOgImage();
}
