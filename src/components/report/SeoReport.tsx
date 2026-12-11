"use client";

/**
 * An SEO client's live report, /report/<token> (Nov 2026). William asked for
 * the monthly report from the /seo page's "Tracking and reporting" card
 * (seo/pillars/ResultsCard) one for one, only bigger: the black card with the
 * title and line at its top left, the white report rising out of it with the
 * long logo, a chip, "Monthly report" and the month, the stat tiles with green
 * "vs last month" lines and "What we did this month" with green checks. The
 * colours are the SEO page's yellows (the CRO cards' bar gradient, #e9d95c to
 * #f7f0c4, and the #1 badges' #fbe35a), no blue.
 *
 * The client only looks: they press a month, or a city for its details.
 * Everything is logged in Command Center (its SEO projects page).
 *
 * Dec 2026: jobs won from Google go at the very top once there is one, a
 * report with cities shows where the client is found in each (ReportCities),
 * and the work runs from now to next to done, cut to a few lines each.
 */
import Image from "next/image";
import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { WILLIAM_PHONE } from "@/lib/giftShared";
import {
  dayLabel,
  formatMetric,
  metricChange,
  monthLabel,
  monthName,
  monthShort,
  shiftMonth,
  type ReportView,
  type ReportWork,
} from "@/lib/seoReportShared";
import ReportCities from "./ReportCities";
import s from "./SeoReport.module.css";

const bare = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

const Up = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);
const Down = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </svg>
);
const Check = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const Arrow = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);
const Search = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </svg>
);
const Chevron = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
/** Searches and competitors shown before "Show all". */
const RANKS_SHOWN = 5;
const RIVALS_SHOWN = 3;
/** Lines of work shown before "Show all". */
const DONE_SHOWN = 5;
const NEXT_SHOWN = 3;
const SALES_SHOWN = 4;
/** A job won this recently is tagged "New". */
const NEW_DAYS = 14;

/**
 * "Show all ..." under a cut-down list. Closing it shrinks the list above the
 * button, so the page is moved to keep the button where it was on screen.
 */
function ShowMore({ open, label, onChange }: { open: boolean; label: string; onChange: (open: boolean) => void }) {
  return (
    <button
      type="button"
      className={s.more}
      aria-expanded={open}
      onClick={(e) => {
        if (!open) return onChange(true);
        const btn = e.currentTarget;
        const before = btn.getBoundingClientRect().top;
        flushSync(() => onChange(false));
        // Instant: the site scrolls smoothly by default, which would slide.
        window.scrollBy({ top: btn.getBoundingClientRect().top - before, behavior: "instant" });
      }}
    >
      {open ? "Show less" : label}
      <Chevron />
    </button>
  );
}

const Pin = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
);

export default function SeoReport({ report }: { report: ReportView }) {
  const [month, setMonth] = useState(report.defaultMonth);
  const [allRanks, setAllRanks] = useState(false);
  const [allRivals, setAllRivals] = useState(false);
  const [today] = useState(() => Date.now());
  const data = report.months.find((m) => m.month === month) ?? null;
  const done = report.work.filter((w) => w.status === "done" && w.date.startsWith(month));
  const doing = report.work.filter((w) => w.status === "doing");
  const next = report.work.filter((w) => w.status === "next");
  const empty = report.work.length === 0 && report.months.length === 0;

  // Where they're found, city by city, and the closest earlier month to
  // compare with. A report with cities leaves out the by-month chart.
  const cities = report.cities[month];
  const citiesBefore = Object.keys(report.cities)
    .filter((m) => m < month)
    .sort()
    .at(-1);
  const hasCities = Object.keys(report.cities).length > 0;

  // Jobs won from Google, up to the end of the month shown.
  const sales = report.sales.filter((x) => x.date.slice(0, 7) <= month);
  const won = sales.reduce((sum, x) => sum + (x.amount ?? 0), 0);

  // Numbers for the month: only the metrics it has (none = still to come).
  const tiles = report.metrics.filter((m) => data?.values[m.id] != null);
  const first = report.metrics[0];
  const chart = useMemo(
    () =>
      first
        ? [...report.months]
            .filter((m) => m.values[first.id] != null)
            .sort((a, b) => (a.month < b.month ? -1 : 1))
            .slice(-12)
            .map((m) => ({ month: m.month, value: m.values[first.id]! }))
        : [],
    [report.months, first],
  );
  const max = Math.max(1, ...chart.map((c) => c.value));
  const sel = chart.find((c) => c.month === month);
  const firstPoint = chart[0];

  // The starting point: the month before the SEO work started (Dec 2026).
  const baseMonth = report.startedMonth ? shiftMonth(report.startedMonth, 1) : null;
  // The newest month while its numbers aren't in: shown as being counted, with
  // a waiting bar on the chart, rather than as an empty month.
  const newest = report.monthList[0] ?? null;
  const counting =
    first && newest && !report.months.some((m) => m.month === newest && report.metrics.some((x) => m.values[x.id] != null))
      ? newest
      : null;
  const ghost = counting && (chart.length === 0 || counting > chart[chart.length - 1]!.month) ? counting : null;
  // Its number so far, if there is one (live visitors, weekly inquiries).
  const ghostSoFar = ghost && first && report.soFar?.month === ghost ? report.soFar.values[first.id] : undefined;
  const cols = chart.length + (ghost ? 1 : 0);

  // Positions: the newest check on or before this month, and the first ever.
  // This month's live positions (Ahrefs) count as a check too.
  const rankMonths = report.soFar?.ranks
    ? [...report.months, { month: report.soFar.month, values: {}, ranks: report.soFar.ranks, rivals: report.soFar.rivals }]
    : report.months;
  const ranks = report.keywords
    .map((k) => {
      const checked = [...rankMonths].filter((m) => m.ranks[k.id] != null).sort((a, b) => (a.month < b.month ? -1 : 1));
      const now = [...checked].reverse().find((m) => m.month <= month);
      if (!now) return null;
      const start = checked[0]!;
      return { k, pos: now.ranks[k.id]!, at: now.month, start: start.ranks[k.id]!, startMonth: start.month };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  // Competitors, head to head: for each one, on how many of the client's
  // searches the client shows up higher on Google, and on how many they do
  // (from the newest check on or before this month; searches where neither
  // shows up don't count). The toughest competitor first. Under them, who
  // the client passed since the check before.
  const rivalChecks = [...rankMonths].filter((m) => m.rivals).sort((a, b) => (a.month < b.month ? -1 : 1));
  const rivalAt = rivalChecks.findLastIndex((m) => m.month <= month);
  const rivalMonth = rivalAt >= 0 ? rivalChecks[rivalAt] : undefined;
  const rivalBefore = rivalAt > 0 ? rivalChecks[rivalAt - 1] : undefined;
  const ahead = (you: number | undefined, them: number | undefined) => you != null && you > 0 && (them === 0 || (them != null && you < them));
  const termOf = new Map(report.keywords.map((k) => [k.id, k.term]));
  const headToHead = rivalMonth
    ? report.rivals
        .map((c) => {
          let you = 0;
          let them = 0;
          for (const [kid, pos] of Object.entries(rivalMonth.ranks)) {
            const theirs = rivalMonth.rivals?.[c.domain]?.[kid];
            if (theirs == null) continue;
            if (ahead(pos, theirs)) you++;
            else if (ahead(theirs, pos)) them++;
          }
          return { ...c, you, them };
        })
        .sort((a, b) => b.them - b.you - (a.them - a.you) || b.them - a.them)
    : [];
  const passed =
    rivalMonth && rivalBefore
      ? report.rivals.flatMap((c) =>
          Object.entries(rivalMonth.ranks)
            .filter(([kid, pos]) => {
              const was = rivalBefore.ranks[kid];
              const theirs = rivalMonth.rivals?.[c.domain]?.[kid];
              const theirsWas = rivalBefore.rivals?.[c.domain]?.[kid];
              return ahead(pos, theirs) && ahead(theirsWas, was) && termOf.has(kid);
            })
            .map(([kid]) => ({ key: `${c.domain}:${kid}`, name: c.name, term: termOf.get(kid)! })),
        )
      : [];

  return (
    <div className={s.page}>
      <header className={s.hero}>
        <div className={s.heroInner}>
          <h1 className={s.title}>{report.business}</h1>
          {report.siteUrl && (
            <a className={s.pill} href={report.siteUrl} target="_blank" rel="noopener noreferrer">
              {bare(report.siteUrl)}
              <Arrow />
            </a>
          )}
        </div>
      </header>

      <main className={s.sheetWrap}>
        <article className={s.sheet}>
          <div className={s.rTop}>
            <Image className={s.rLogo} src="/cloverfield-logo.png" alt="Cloverfield Studio" width={4162} height={662} sizes="120px" priority />
            <span className={s.rChip}>
              {report.fresh && <i className={s.liveDot} aria-hidden />}
              Updated {report.updated}
            </span>
            <b className={s.rName}>Monthly report</b>
            <span className={s.rMonth}>{monthLabel(month)}</span>
          </div>

          {report.monthList.length > 1 && (
            <div className={s.months} role="group" aria-label="Month">
              {report.monthList.map((m) => (
                <button key={m} type="button" className={s.monthBtn} aria-pressed={m === month} onClick={() => setMonth(m)}>
                  {monthShort(m)}
                  {m.slice(0, 4) !== report.monthList[0]!.slice(0, 4) && ` ${m.slice(0, 4)}`}
                </button>
              ))}
            </div>
          )}

          {empty ? (
            <p className={s.soft}>Your report is being set up. The first things we do will show up here.</p>
          ) : (
            <>
              {sales.length > 0 && (
                <section className={s.won} aria-label="Jobs won from Google">
                  <div className={s.wonSide}>
                    <span className={s.wonLabel}>Jobs won from Google</span>
                    <b className={s.wonBig}>{won > 0 ? formatMetric(won, "money") : sales.length}</b>
                    <span className={s.wonSub}>
                      {won > 0 && `${sales.length} ${sales.length === 1 ? "job" : "jobs"} `}since {monthName(report.startedMonth ?? month)}
                    </span>
                  </div>
                  <ul className={s.wonList}>
                    {sales.slice(0, SALES_SHOWN).map((x, i) => (
                      <li key={i}>
                        <span>
                          {dayLabel(x.date)}
                          {today - Date.parse(`${x.date}T12:00:00Z`) < NEW_DAYS * 86_400_000 && <em>New</em>}
                        </span>
                        {x.amount != null ? <b>{formatMetric(x.amount, "money")}</b> : <small>Amount to come</small>}
                      </li>
                    ))}
                    {sales.length > SALES_SHOWN && (
                      <li>
                        <small>And {sales.length - SALES_SHOWN} more</small>
                      </li>
                    )}
                  </ul>
                </section>
              )}

              {report.metrics.length > 0 &&
                (tiles.length > 0 ? (
                  <div className={s.tiles} data-n={tiles.length}>
                    {tiles.map((m) => {
                      const change = metricChange(report.months, month, m);
                      const vs = change ? (change.lastMonth ? "last month" : monthName(change.against)) : "";
                      // No change to show: either nothing came before, or it was 0 (no share from zero).
                      const earlier = change
                        ? null
                        : report.months.find((x) => x.month < month && x.values[m.id] != null) ?? null;
                      return (
                        <div key={m.id} className={s.tile}>
                          <span className={s.tLabel}>{m.label}</span>
                          <b className={s.tValue}>{formatMetric(data!.values[m.id]!, m.kind)}</b>
                          {change ? (
                            <span className={change.dir === "up" ? s.tDelta : s.tFlat}>
                              {change.dir === "up" && <Up />}
                              {change.dir === "down" && <Down />}
                              {change.dir === "same" ? `Same as ${vs}` : `${change.text} vs ${vs}`}
                            </span>
                          ) : earlier ? (
                            <span className={s.tFlat}>
                              Was {formatMetric(earlier.values[m.id]!, m.kind)} in {monthName(earlier.month)}
                            </span>
                          ) : (
                            <span className={s.tFlat}>{month === baseMonth ? "Your starting point" : "First month we counted"}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : month === counting ? (
                  <div className={s.tiles} data-n={report.metrics.length}>
                    {report.metrics.map((m) => {
                      const now = report.soFar?.month === month ? report.soFar.values[m.id] : undefined;
                      return (
                        <div key={m.id} className={s.tile}>
                          <span className={s.tLabel}>{m.label}</span>
                          {now != null ? (
                            <>
                              <b className={s.tValue}>{formatMetric(now, m.kind)}</b>
                              <span className={s.tFlat}>So far</span>
                            </>
                          ) : (
                            <span className={s.tCounting}>
                              <i aria-hidden />
                              Counting
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : null)}

              {cities && (
                <ReportCities
                  key={month}
                  cities={cities}
                  before={citiesBefore ? { month: citiesBefore, cities: report.cities[citiesBefore]! } : null}
                />
              )}

              {!hasCities && first && (chart.length > 1 || (chart.length > 0 && ghost)) && (
                <section className={s.block}>
                  <h2 className={s.head}>{first.label} by month</h2>
                  <div
                    className={s.chart}
                    data-few={cols < 6 || undefined}
                    style={{ "--n": cols } as React.CSSProperties}
                  >
                    {chart.map((c, i) => (
                      <button
                        key={c.month}
                        type="button"
                        className={s.col}
                        aria-pressed={c.month === month}
                        aria-label={`${monthLabel(c.month)}: ${formatMetric(c.value, first.kind)}`}
                        onClick={() => report.monthList.includes(c.month) && setMonth(c.month)}
                        style={{ "--i": i } as React.CSSProperties}
                      >
                        <span className={s.colValue}>{formatMetric(c.value, first.kind)}</span>
                        <span className={s.colTrack}>
                          <span className={s.colBar} style={{ height: `${Math.max(4, (c.value / max) * 100)}%` }} />
                        </span>
                        <span className={s.colMonth}>{monthShort(c.month)}</span>
                      </button>
                    ))}
                    {ghost && (
                      <button
                        type="button"
                        className={`${s.col} ${s.colGhost}`}
                        aria-pressed={ghost === month}
                        aria-label={
                          ghostSoFar != null
                            ? `${monthLabel(ghost)}: ${formatMetric(ghostSoFar, first.kind)} so far`
                            : `${monthLabel(ghost)}: counting`
                        }
                        onClick={() => setMonth(ghost)}
                        style={{ "--i": chart.length } as React.CSSProperties}
                      >
                        <span className={s.colValue}>
                          {ghostSoFar != null ? `${formatMetric(ghostSoFar, first.kind)} so far` : "Counting"}
                        </span>
                        <span className={s.colTrack}>
                          <span className={s.colBar} />
                        </span>
                        <span className={s.colMonth}>{monthShort(ghost)}</span>
                      </button>
                    )}
                  </div>
                  {sel && firstPoint && firstPoint.month !== sel.month && sel.value > firstPoint.value && (
                    <p className={s.chartNote}>
                      Up from {formatMetric(firstPoint.value, first.kind)} in {monthName(firstPoint.month)}.
                    </p>
                  )}
                </section>
              )}

              {ranks.length > 0 && (
                <section className={s.block}>
                  <h2 className={s.head}>Where you show up on Google</h2>
                  <p className={s.sub}>We check these searches every month. #1 is the top spot.</p>
                  <ul className={s.ranks}>
                    {(allRanks ? ranks : ranks.slice(0, RANKS_SHOWN)).map(({ k, pos, at, start, startMonth }) => {
                      const gained = start === 0 ? (pos > 0 ? Infinity : 0) : pos === 0 ? -Infinity : start - pos;
                      return (
                        <li key={k.id} className={s.rank}>
                          <span className={s.searchBox}>
                            {k.where === "maps" ? <Pin /> : <Search />}
                            <span className={s.term}>{k.term}</span>
                          </span>
                          <span className={s.where}>
                            {k.where === "maps" ? "Google Maps" : "Google"}
                            {k.location && ` · ${k.location}`}
                            {at !== month && ` · checked in ${monthName(at)}`}
                          </span>
                          <span className={s.rankRight}>
                            {startMonth !== at && gained !== 0 && (
                              <span className={gained > 0 ? s.gain : s.loss}>
                                {gained === Infinity
                                  ? "New"
                                  : gained === -Infinity
                                    ? `Was #${start}`
                                    : gained > 0
                                      ? `Up ${gained} since ${monthShort(startMonth)}`
                                      : `Down ${-gained} since ${monthShort(startMonth)}`}
                              </span>
                            )}
                            {pos === 0 ? (
                              <span className={s.notYet}>Not showing yet</span>
                            ) : (
                              <b className={pos <= 3 ? s.badgeTop : s.badge}>#{pos}</b>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {ranks.length > RANKS_SHOWN && (
                    <ShowMore open={allRanks} label={`Show all ${ranks.length} searches`} onChange={setAllRanks} />
                  )}
                </section>
              )}

              {headToHead.length > 0 && (
                <section className={s.block}>
                  <h2 className={s.head}>You vs your competitors</h2>
                  <p className={s.sub}>Who shows up higher on Google, search by search.</p>
                  <ul className={s.rivals}>
                    {(allRivals ? headToHead : headToHead.slice(0, RIVALS_SHOWN)).map((r) => {
                      const total = r.you + r.them;
                      return (
                        <li key={r.domain} className={s.rival}>
                          <span className={s.rivalName}>{r.name}</span>
                          {total > 0 ? (
                            <>
                              <span className={s.rivalTrack} aria-hidden>
                                <span className={s.rivalYouBar} style={{ flexGrow: r.you }} />
                                <span className={s.rivalThemBar} style={{ flexGrow: r.them }} />
                              </span>
                              <span className={s.rivalScore}>
                                <span className={s.rivalYouScore}>
                                  You&rsquo;re ahead on <b>{r.you}</b>
                                </span>
                                <span>
                                  They&rsquo;re ahead on <b>{r.them}</b>
                                </span>
                              </span>
                            </>
                          ) : (
                            <span className={s.rivalScore}>Neither of you shows up yet</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {headToHead.length > RIVALS_SHOWN && (
                    <ShowMore open={allRivals} label={`Show all ${headToHead.length} competitors`} onChange={setAllRivals} />
                  )}
                  {passed.length > 0 && (
                    <>
                      <h3 className={s.passedHead}>Passed in {monthName(rivalMonth!.month)}</h3>
                      <ul className={s.passed}>
                        {passed.slice(0, 5).map((p) => (
                          <li key={p.key}>
                            <span className={s.passedIcon}>
                              <Up />
                            </span>
                            <span>
                              You passed <b>{p.name}</b> on &ldquo;{p.term}&rdquo;
                            </span>
                          </li>
                        ))}
                      </ul>
                      {passed.length > 5 && <p className={s.passedMore}>And {passed.length - 5} more</p>}
                    </>
                  )}
                </section>
              )}

              {(doing.length > 0 || next.length > 0) && (
                <section className={s.block}>
                  {doing.length > 0 && (
                    <>
                      <h2 className={s.head}>What we&rsquo;re working on now</h2>
                      <WorkList list={doing} />
                    </>
                  )}
                  {next.length > 0 && (
                    <>
                      <h2 className={`${s.head} ${doing.length > 0 ? s.headGap : ""}`}>Next up</h2>
                      <WorkList list={next} shown={NEXT_SHOWN} />
                    </>
                  )}
                </section>
              )}

              {/* The starting point is from before we began, so no work for it. */}
              {!(month === baseMonth && done.length === 0) && (
                <section className={s.block}>
                  <h2 className={s.head}>
                    What we did in {monthName(month)}
                    {done.length > 0 && <span className={s.count}>{done.length}</span>}
                  </h2>
                  {done.length > 0 ? (
                    <WorkList key={month} list={done} shown={DONE_SHOWN} />
                  ) : (
                    <p className={s.sub}>Nothing logged for {monthName(month)} yet.</p>
                  )}
                </section>
              )}
            </>
          )}

          {report.giftLink && (
            <section className={s.gift}>
              <span className={s.giftCard} aria-hidden>
                <Image src="/gift/card-front.webp" alt="" fill sizes="120px" />
                <span className={s.giftAmount}>
                  $500
                  <small>off a new website</small>
                </span>
              </span>
              <span className={s.giftText}>
                <b>Give $500, get $500</b>
                Know someone who needs a website? Send them $500 off a new site. When they sign, you get $500 off your
                hosting or any future work with us.
              </span>
              <a className={s.giftBtn} href={report.giftLink}>
                Send a gift
                <Arrow />
              </a>
            </section>
          )}

          <footer className={s.sheetFoot}>
            <span>
              Questions about anything here?{" "}
              <a href={`sms:${WILLIAM_PHONE}`} className={s.footLink}>
                Text William
              </a>
            </span>
            {report.startedMonth && <span className={s.since}>Working on your SEO since {monthLabel(report.startedMonth)}</span>}
          </footer>
        </article>

        <a className={s.madeBy} href="https://cloverfield.studio">
          Cloverfield Studio
        </a>
      </main>
    </div>
  );
}

/** A list of work, cut to the first `shown` lines with "Show all" under them. */
function WorkList({ list, shown = Infinity }: { list: ReportWork[]; shown?: number }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className={s.checks}>
        {(all ? list : list.slice(0, shown)).map((w) => (
          <WorkLine key={w.id} w={w} />
        ))}
      </ul>
      {list.length > shown && <ShowMore open={all} label={`Show all ${list.length}`} onChange={setAll} />}
    </>
  );
}

function WorkLine({ w }: { w: ReportWork }) {
  return (
    <li className={s.line} data-status={w.status}>
      <span className={s.mark} aria-hidden>
        {w.status === "done" && <Check />}
      </span>
      <span className={s.lineBody}>
        <span className={s.lineTitle}>{w.title}</span>
        {w.why && <span className={s.lineWhy}>{w.why}</span>}
      </span>
      <span className={s.lineMeta}>
        {w.status === "done" && <span className={s.lineDate}>{dayLabel(w.date)}</span>}
        {w.link && (
          <a className={s.lineLink} href={w.link} target="_blank" rel="noopener noreferrer">
            See it
            <Arrow />
          </a>
        )}
      </span>
    </li>
  );
}
