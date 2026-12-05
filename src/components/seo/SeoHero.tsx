/**
 * The SEO page's hero (Nov 13 2026): one card under the nav. Its photo (a
 * woodworker in his shop) gave way on Dec 2 2026, by request, to a dithered
 * lighthouse drawn live in WebGL (hero-dither/HeroDither). The
 * headline, sub-line and promise sit top left; "Book a free SEO call" and
 * the trust line bottom right. William
 * chose this (layout 5) and its overlay (2) from six of each.
 *
 * Entrance (Nov 25 2026, by request, after the homepage's words and the
 * /work load-in): the headline's words come into focus in turn (the card
 * opening out from the middle came out on Dec 2 2026, when the lighthouse
 * brought its own intro). Pure CSS, starting the moment the copy shows
 * (see "hero entrance" in the stylesheet). The words are plain inline spans,
 * numbered for the stagger, so the line breaks stay the browser's own.
 */

import Image from "next/image";
import { Fragment } from "react";
import { SEO_CAL_URL } from "@/data/projects";
import AiSwap from "./AiSwap";
import HeroDither from "./hero-dither/HeroDither";
import s from "./SeoPage.module.css";

/** each word in its own span, numbered from `from` for the entrance's stagger */
function words(text: string, from: number) {
  return text.split(" ").map((w, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className={s.w} style={{ "--i": from + i } as React.CSSProperties}>
        {w}
      </span>
    </Fragment>
  ));
}

/** Trust line faces, as on the free homepage sample page: WrapCity, Innovative Aluminum, Flow State, ACE. */
const FACES = [
  "/wrapcity-headshot-v3.webp",
  "/testimonials/mike-victory.webp",
  "/flowstate/paula-headshot.jpg",
  "/ACE/ace-headshot-v5.webp",
];

export default function SeoHero() {
  return (
    <section className={s.hero} data-section="hero">
      <div className={s.heroCard}>
        {/* Dec 2 2026: the dithered lighthouse, in place of the woodworker
            photo; it brings its own intro ("develop") */}
        <HeroDither className={s.heroDither} />
        <div className={s.heroShade} aria-hidden />

        <div className={s.heroCopy}>
          <h1 className={s.h1}>
            {words("Get more calls from Google and", 0)}{" "}
            <span className={`${s.nowrap} ${s.w}`} style={{ "--i": 6 } as React.CSSProperties}>
              AI <AiSwap />
            </span>{" "}
            {/* phones keep "without paying" on one line, so the headline always
                breaks the same way (Dec 5 2026; see .heroCopy > .h1) */}
            <span className={s.keepPhone}>{words("without paying", 7)}</span> {words("for\u00a0ads.", 9)}
          </h1>
          {/* "or outbound sales" added Dec 1 2026, by request */}
          <p className={s.lede}>
            Turn Google into another source of customers, so you rely less on word of mouth or outbound sales.
          </p>
          <p className={s.promiseText}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden className={s.shield}>
              <path
                d="M12 3 5 6v5c0 4.5 2.9 8.2 7 10 4.1-1.8 7-5.5 7-10V6l-7-3Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="m8.8 11.8 2.2 2.2 4.2-4.4"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              {/* the guarantee: the share image has it too (lib/seoOg.tsx),
                  so change both together */}
              3× your SEO investment back in gross profit, or we work for free until you get&nbsp;there.{" "}
              {/* Nov 25 2026: a quiet link down to the guarantee section, so
                  owners who doubt it can read how it works; its clicks are
                  counted (guarantee_link_click) to see how many want that */}
              <a className={s.promiseMore} href="#guarantee" data-click="guarantee_link_click">
                How it works
              </a>
            </span>
          </p>
          {/* the buttons and trust line share a column (bottom right on
              desktop), so on short laptop windows they sit beside the
              headline instead of adding to the hero's height (Nov 15 2026) */}
          <div className={s.heroSide}>
            <div className={s.heroCtas}>
              <a className={s.heroBtn} href={SEO_CAL_URL} target="_blank" rel="noopener noreferrer">
                Book a free SEO call
              </a>
              <a className={s.heroBtnGhost} href="#results">
                See our results
              </a>
            </div>
            <div className={s.proof}>
              <div className={s.faces} aria-hidden>
                {FACES.map((src) => (
                  <Image key={src} src={src} alt="" width={40} height={40} className={s.face} />
                ))}
              </div>
              <p className={s.proofText}>
                <strong>3,000+ inquiries</strong>{" "}
                <span className={s.proofLong}>generated for local businesses by sites we&rsquo;ve built</span>
                {/* phones: the short version, so it fits beside the faces */}
                <span className={s.proofShort}>from sites we&rsquo;ve&nbsp;built</span>
              </p>
            </div>
          </div>
          {/* The copy shows once the browser has read this far (see
              .heroCopy in the CSS), so it never paints half-built. */}
          <span data-hero-done hidden />
        </div>
      </div>
    </section>
  );
}
