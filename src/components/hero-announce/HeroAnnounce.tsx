"use client";

/**
 * A small announcement in the homepage hero (Dec 5 2026, by request): we now
 * offer monthly SEO, in /seo's own look (its ink #0e0d0b, its yellow #fbe35a
 * and the hero's live dithered lighthouse). William picked these from five
 * desktop and five phone drafts:
 *  - desktop: an ink card in the bottom right corner, the lighthouse in a
 *    square tile beside "New", "Monthly SEO", "Get more calls from Google and
 *    AI." and "Learn more"
 *  - phones: a wide ink banner along the foot, the lighthouse filling its
 *    right side (HomeHero's .announce covers the hero there and the banner
 *    places itself above Safari's toolbar)
 * The toast, postcard, guarantee and search cards, and the phone card, pill,
 * corner tile and top pill, were the others, deleted with their picker.
 *
 * It shows a moment after the hero's words have landed, links to /seo, and
 * the × closes it for good on that device (in production; on localhost it
 * comes back on reload). It loads in its own chunk (HomeHero), renders
 * nothing on the server and is positioned over the hero, so it costs the
 * first load nothing and never shifts the page: Lighthouse scored the
 * homepage the same with and without it (Dec 5 2026). Clicks report as
 * seo_announce_click and seo_announce_close (data-click, components/Analytics).
 */

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import HeroDither from "@/components/seo/hero-dither/HeroDither";
import s from "./HeroAnnounce.module.css";

const CLOSED_KEY = "cf_seo_announce_closed";
const PHONE_MEDIA = "(max-width: 767px)";
const DEV = process.env.NODE_ENV === "development";
const LABEL = "New: monthly SEO. Get more calls from Google and AI.";

const subscribeClosed = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};
const readClosed = () => {
  try {
    return !DEV && window.localStorage.getItem(CLOSED_KEY) === "1";
  } catch {
    return false;
  }
};
const subscribePhone = (cb: () => void) => {
  const m = window.matchMedia(PHONE_MEDIA);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const readPhone = () => window.matchMedia(PHONE_MEDIA).matches;

const Arrow = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden>
    <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Cross = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden>
    <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export default function HeroAnnounce({ on }: { on: boolean }) {
  // closed until the client knows better, so the server renders nothing
  const closed = useSyncExternalStore(subscribeClosed, readClosed, () => true);
  const phone = useSyncExternalStore(subscribePhone, readPhone, () => false);
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [hidden, setHidden] = useState(false);

  // a moment after the hero's words and wins line have landed
  useEffect(() => {
    if (!on) return;
    const id = window.setTimeout(() => setShown(true), 1200);
    return () => window.clearTimeout(id);
  }, [on]);

  if (!shown || closed || hidden) return null;

  const close = () => {
    setLeaving(true);
    window.setTimeout(() => {
      setHidden(true);
      if (!DEV) {
        try {
          window.localStorage.setItem(CLOSED_KEY, "1");
        } catch {}
      }
    }, 260);
  };

  const closeButton = (
    <button type="button" className={s.close} onClick={close} aria-label="Close" data-click="seo_announce_close">
      <Cross />
    </button>
  );
  // the whole card is the link to /seo; the × sits over it
  const hit = <Link href="/seo" className={s.hit} data-click="seo_announce_click" aria-label={LABEL} />;

  return (
    <div className={s.wrap} data-leaving={leaving || undefined} data-phone={phone || undefined}>
      {phone ? (
        <div className={`${s.box} ${s.banner}`}>
          <HeroDither className={s.dither} focus={[0.84, 0.32, 1.9]} />
          <div className={s.bannerShade} aria-hidden />
          {hit}
          <div className={s.bannerText}>
            <span className={s.chip}>New</span>
            <span className={s.title}>Monthly SEO</span>
            <span className={s.line}>Get more calls from Google and AI.</span>
          </div>
          {closeButton}
        </div>
      ) : (
        <div className={`${s.box} ${s.tile}`}>
          {hit}
          <div className={s.tileArt}>
            <HeroDither className={s.dither} focus={[0.72, 0.36, 2.0]} />
          </div>
          <div className={s.tileText}>
            <span className={s.chip}>New</span>
            <span className={s.title}>Monthly SEO</span>
            <span className={s.line}>Get more calls from Google and AI.</span>
            <span className={s.more}>
              Learn more <Arrow />
            </span>
          </div>
          {closeButton}
        </div>
      )}
    </div>
  );
}
