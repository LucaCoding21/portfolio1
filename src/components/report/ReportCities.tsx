"use client";

/**
 * "Where people find you" on an SEO client's report (Dec 2026): how many of
 * their cities have them in the top 10, a Washington map with their best spot
 * in each, and a row per city that opens to its searches and, where we scan
 * Google Maps, a dot map. One set of colours for every place: 1 is green, 2
 * to 3 yellow, 4 to 10 orange, the rest red (by request).
 */
import { useRef, useState } from "react";
import { BASE_MAPS, LEVEL_WORDS, citiesFound, level, spot, type CityView, type Level } from "@/lib/reportCities";
import { monthName } from "@/lib/seoReportShared";
import s from "./SeoReport.module.css";
import c from "./ReportCities.module.css";

const LEGEND: [Level, string][] = [
  ["one", "1"],
  ["three", "2 to 3"],
  ["ten", "4 to 10"],
  ["far", "11 and up"],
];
const SIDE: Record<CityView["side"], string> = { l: c.sideL!, r: c.sideR!, t: c.sideT!, b: c.sideB! };
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const Chevron = () => (
  <svg className={c.chevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export default function ReportCities({
  cities,
  before,
}: {
  cities: CityView[];
  /** The last month that has them, to compare with. */
  before: { month: string; cities: CityView[] } | null;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = useRef<Record<string, HTMLDivElement | null>>({});
  const found = citiesFound(cities);
  const was = before ? citiesFound(before.cities) : null;
  const wa = BASE_MAPS.washington!;

  function show(id: string) {
    setOpen(id);
    // Once it has opened, so the whole row is brought on screen.
    requestAnimationFrame(() => rows.current[id]?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  }

  return (
    <section className={s.block}>
      <h2 className={s.head}>Where people find you</h2>
      <p className={s.sub}>Your best spot in each city, on Google or Google Maps.</p>

      <div className={c.card}>
        <div className={c.side}>
          <b className={c.big}>
            {found} of {cities.length}
          </b>
          <span className={c.bigLabel}>cities where you&rsquo;re in the top 10</span>
          <span className={was !== null && found > was ? s.tDelta : s.tFlat}>
            {was === null ? "Your starting point" : found === was ? `Same as ${monthName(before!.month)}` : `${found > was ? "Up from" : "Was"} ${was} in ${monthName(before!.month)}`}
          </span>
          <ul className={c.legend}>
            {LEGEND.map(([l, places]) => (
              <li key={l} data-level={l}>
                <i aria-hidden />
                <b>{LEVEL_WORDS[l]}</b>
                <span>{places}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className={c.wa} style={{ aspectRatio: wa.aspect, backgroundImage: `url(${wa.src})` }}>
          {cities.map((x) => (
            <button
              key={x.id}
              type="button"
              className={`${c.pin} ${SIDE[x.side]}`}
              data-level={level(x.best)}
              style={spot(wa, x.lat, x.lng)}
              aria-label={`${x.name}: ${x.best ? `number ${x.best}` : "not showing up yet"}`}
              onClick={() => show(x.id)}
            >
              <i>{x.best ?? "–"}</i>
              <span>{x.short}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={c.cities}>
        {cities.map((x) => {
          const on = open === x.id;
          const l = level(x.best);
          return (
            <div
              key={x.id}
              className={c.city}
              ref={(el) => {
                rows.current[x.id] = el;
              }}
            >
              <button
                type="button"
                className={c.cityBtn}
                aria-expanded={on}
                aria-controls={`city-${x.id}`}
                onClick={() => setOpen(on ? null : x.id)}
              >
                <span className={c.cityText}>
                  <b>{x.name}</b>
                  <span>{x.proof}</span>
                </span>
                <span className={c.state} data-level={l}>
                  {LEVEL_WORDS[l]}
                </span>
                <Chevron />
              </button>
              {on && (
                <div id={`city-${x.id}`}>
                  <CityDetail city={x} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CityDetail({ city }: { city: CityView }) {
  const scanned = city.maps.filter((m) => m.ranks);
  // Opens on the main search when it has something to show.
  const main = scanned.find((m) => m.term === "railing contractor" && m.place <= 10) ?? scanned[0];
  const [term, setTerm] = useState(main?.term ?? "");
  const ranks = scanned.find((m) => m.term === term)?.ranks;
  const map = city.grid ? BASE_MAPS[city.grid.map] : undefined;

  return (
    <div className={c.body} data-map={(ranks && map) || undefined}>
      <div className={c.groups}>
        {city.google.length > 0 && (
          <div>
            <h3 className={c.groupHead}>Google</h3>
            <div className={c.chips}>
              {city.google.map((g) => (
                <span key={g.term} className={c.chip}>
                  {capital(g.term)} <b data-level={level(g.place)}>#{g.place}</b>
                </span>
              ))}
            </div>
          </div>
        )}
        {city.maps.length > 0 && (
          <div>
            <h3 className={c.groupHead}>Google Maps</h3>
            <div className={c.chips}>
              {city.maps.map((m) =>
                m.ranks && map ? (
                  <button key={m.term} type="button" className={c.chip} aria-pressed={m.term === term} onClick={() => setTerm(m.term)}>
                    {capital(m.term)} <b data-level={level(m.place)}>#{m.place}</b>
                  </button>
                ) : (
                  <span key={m.term} className={c.chip}>
                    {capital(m.term)} <b data-level={level(m.place)}>#{m.place}</b>
                  </span>
                ),
              )}
            </div>
          </div>
        )}
        {city.ai !== null && (
          <div>
            <h3 className={c.groupHead}>ChatGPT, Gemini and Google&rsquo;s AI</h3>
            <p className={c.ai}>
              You&rsquo;re named in <b>{city.ai}%</b> of answers
            </p>
          </div>
        )}
      </div>
      {ranks && map && (
        <div
          className={c.map}
          role="img"
          aria-label={`Your place on Google Maps around ${city.name} for ${term}`}
          style={{ aspectRatio: map.aspect, backgroundImage: `url(${map.src})` }}
        >
          {map.towns.map((t) => (
            <span key={t.name} className={c.town} data-small={t.small || undefined} style={spot(map, t.lat, t.lng)}>
              {t.name}
            </span>
          ))}
          {city.grid!.points.map(([lat, lng], i) => (
            <i key={i} className={c.dot} data-level={level(ranks[i])} style={spot(map, lat, lng)}>
              {ranks[i] ?? "–"}
            </i>
          ))}
          <small className={c.credit}>© OpenStreetMap</small>
        </div>
      )}
    </div>
  );
}
