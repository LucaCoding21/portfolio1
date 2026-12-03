import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Capture from "./Capture";

// Dev tool: renders the /seo hero's lighthouse as a still frame for the share
// image and, with ?save=1, saves it into assets/seo-og. Development only.

export const metadata: Metadata = {
  title: "SEO share image stills",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <Capture />;
}
