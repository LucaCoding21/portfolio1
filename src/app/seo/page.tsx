import type { Metadata } from "next";
import SeoPage from "@/components/seo/SeoPage";

const TITLE = "Monthly SEO | Cloverfield Studio, Surrey, BC";
const DESCRIPTION =
  "Get more calls from Google and AI without paying for ads. Monthly SEO from Cloverfield Studio in Surrey, BC: 3× your SEO investment back in gross profit, or we work for free until you get there.";

// The guarantee in the hero's words (Nov 24 2026; the top 3 in 6 months
// promise before it). Keep in step with the hero, the solution box, the FAQ's
// "Can you guarantee results?", llms.txt and the share image, which has the
// guarantee written into it (lib/seoOg.tsx).
const SHARE =
  "Get more calls from Google and AI without paying for ads. 3× your SEO investment back in gross profit, or we work for free until you get there.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "https://cloverfield.studio/seo",
  },
  // The share image is opengraph-image.tsx beside this file (the dithered
  // lighthouse, Dec 2 2026); X falls back to it too. metadataBase makes its
  // address absolute on the live domain.
  metadataBase: new URL("https://cloverfield.studio"),
  // Its own share card text; a page's openGraph replaces the layout's whole.
  openGraph: {
    title: "Monthly SEO | Cloverfield Studio",
    description: SHARE,
    url: "https://cloverfield.studio/seo",
    siteName: "Cloverfield Studio",
    locale: "en_CA",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Monthly SEO | Cloverfield Studio",
    description: SHARE,
  },
};

export default function Page() {
  return <SeoPage />;
}
