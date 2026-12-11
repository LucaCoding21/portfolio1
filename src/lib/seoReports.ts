import { cache } from "react";
import { after } from "next/server";
import type { DocumentData } from "firebase-admin/firestore";
import { firestore } from "@/lib/firebaseAdmin";
import { ga4ByMonth } from "@/lib/ga4";
import { endpointMonthlyCounts } from "@/lib/posthogEndpoint";
import { rankTrackerPositions, rankTrackerRivals } from "@/lib/ahrefsRankTracker";
import { citiesByMonth, readCities } from "@/lib/seoReportCities";
import { salesFromGoogle } from "@/lib/salesFeed";
import { shiftMonth } from "@/lib/seoReportShared";
import type { MetricKind, ReportKeyword, ReportRival, ReportMetric, ReportMonth, ReportView, ReportWork, WorkStatus } from "@/lib/seoReportShared";

export type { ReportView } from "@/lib/seoReportShared";

/**
 * SEO client reports, server side (Nov 2026). Each SEO client gets a live
 * report at /report/<token>: no login, read only. The work log and the
 * monthly results are added in Command Center (the ~/mysoftware repo, its SEO
 * reports page and lib/seo-reports-server.ts), which owns this layout:
 *
 *   seo_reports/{id}                business, site_url, token, active,
 *                                   started_month, metrics[{id, label, kind}],
 *                                   keywords[{id, term, where}],
 *                                   referral_client_id, updated_at
 *   seo_reports/{id}/work/{id}      title, why, link, status (done, doing,
 *                                   next), date (YYYY-MM-DD)
 *   seo_reports/{id}/months/{YYYY-MM}  month, values {metricId: n},
 *                                   ranks {keywordId: position, 0 = not
 *                                   showing yet}, rivals {competitor
 *                                   domain: {keywordId: position}}
 *                                   last_live {YYYY-MM: {metricId: n}}: the
 *                                   last live numbers, saved here
 *   seo_reports/{id}/local/{YYYY-MM}   Google Maps and AI scans, city by city
 *
 * A report with `cities` shows where the client is found in each of them
 * (seoReportCities.ts) instead of its keywords and competitors, and one with
 * a `sales_feed` the jobs it won them (salesFeed.ts).
 *
 * A report that is switched off (active false) reads as not found. The token
 * is 16 random characters, so a link can't be guessed.
 */

export const REPORT_TOKEN_RE = /^[A-Za-z0-9]{10,64}$/;

const TZ = "America/Vancouver";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const numMap = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === "object") {
    for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
      if (typeof n === "number" && Number.isFinite(n)) out[k] = n;
    }
  }
  return out;
};

function toDate(v: unknown): Date | null {
  if (v && typeof (v as { toDate?: () => Date }).toDate === "function") return (v as { toDate: () => Date }).toDate();
  return null;
}

/** Last day of a YYYY-MM month, as YYYY-MM-DD. */
function monthEndDay(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

export const getReportByToken = cache(async (token: string): Promise<ReportView | null> => {
  if (!REPORT_TOKEN_RE.test(token)) return null;
  const db = firestore();
  const snap = await db.collection("seo_reports").where("token", "==", token).limit(1).get();
  const doc = snap.docs[0];
  if (!doc) return null;
  const d: DocumentData = doc.data();
  if (d.active === false) return null;

  const [workSnap, monthSnap] = await Promise.all([
    doc.ref.collection("work").get(),
    doc.ref.collection("months").get(),
  ]);

  const metrics: ReportMetric[] = (Array.isArray(d.metrics) ? d.metrics : [])
    .filter((m: DocumentData) => m && str(m.id) && str(m.label))
    .map((m: DocumentData) => ({
      id: str(m.id),
      label: str(m.label),
      kind: (["number", "money", "percent"].includes(m.kind) ? m.kind : "number") as MetricKind,
    }));
  // Cities take the place of the keyword list and the competitors.
  const cityList = readCities(d.cities);
  const keywords: ReportKeyword[] = (Array.isArray(d.keywords) && cityList.length === 0 ? d.keywords : [])
    .filter((k: DocumentData) => k && str(k.id) && str(k.term))
    .map((k: DocumentData) => ({
      id: str(k.id),
      term: str(k.term),
      where: k.where === "maps" ? "maps" : "google",
      location: str(k.location) || null,
    }));

  const work: ReportWork[] = workSnap.docs
    .map((w) => {
      const x = w.data();
      return {
        id: w.id,
        title: str(x.title),
        why: str(x.why),
        link: /^https?:\/\//i.test(str(x.link)) ? str(x.link) : null,
        status: (["done", "doing", "next"].includes(x.status) ? x.status : "done") as WorkStatus,
        date: /^\d{4}-\d{2}-\d{2}$/.test(str(x.date)) ? str(x.date) : "",
        added: toDate(x.created_at)?.getTime() ?? 0,
      };
    })
    .filter((w) => w.title && w.date)
    // Newest day first; the same day, newest added first (as Command Center lists them).
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.added - a.added))
    .map((w): ReportWork => ({ id: w.id, title: w.title, why: w.why, link: w.link, status: w.status, date: w.date }));

  // The client's results start at the base month: the month before the SEO
  // work started (their starting numbers). Older history stays in Command
  // Center only, so the first month they see has no "vs last month".
  const startedMonth = /^\d{4}-\d{2}$/.test(str(d.started_month)) ? str(d.started_month) : null;
  const baseMonth = startedMonth ? shiftMonth(startedMonth, 1) : null;

  const months: ReportMonth[] = monthSnap.docs
    .map((m) => {
      const x = m.data();
      const rivals: Record<string, Record<string, number>> = {};
      if (x.rivals && typeof x.rivals === "object") {
        for (const [domain, byKeyword] of Object.entries(x.rivals as Record<string, unknown>)) {
          const m = numMap(byKeyword);
          if (Object.keys(m).length > 0) rivals[domain] = m;
        }
      }
      return {
        month: str(x.month) || m.id,
        values: numMap(x.values),
        ranks: numMap(x.ranks),
        ...(Object.keys(rivals).length > 0 ? { rivals } : {}),
      };
    })
    .filter((m) => /^\d{4}-\d{2}$/.test(m.month) && (!baseMonth || m.month >= baseMonth));

  const thisMonth = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" })
    .format(new Date())
    .slice(0, 7);

  // Every month from the start on comes straight from the APIs: visitors,
  // visitors from Google and website phone taps from GA4, inquiries from a
  // PostHog endpoint. Nothing is saved or counted by hand; a month someone did
  // save in Command Center wins. The current month is "so far".
  let soFar: ReportView["soFar"] = null;
  const sources: Record<string, string> = {};
  const raw = d.live_sources && typeof d.live_sources === "object" ? (d.live_sources as Record<string, unknown>) : {};
  for (const m of metrics) {
    const s = raw[m.id];
    if (s === "visitors" || s === "google_visitors" || s === "phone_clicks" || s === "inquiries") sources[m.id] = s;
  }
  // Google positions come from the report's Ahrefs Rank Tracker project: each
  // search is matched on its words and city (Seattle, Tacoma, ...).
  const tracker = d.ahrefs_rank_tracker && typeof d.ahrefs_rank_tracker === "object" ? (d.ahrefs_rank_tracker as DocumentData) : null;
  const rankProject = Number(tracker?.project_id) || null;
  // The competitors shown beside the client: the ones tracked in that Ahrefs
  // project that Command Center lists, as "apexrailings.com" or
  // {domain, name} ("Apex Railing Solutions").
  const rivals: ReportRival[] = [];
  for (const c of Array.isArray(tracker?.competitors) && cityList.length === 0 ? (tracker.competitors as unknown[]) : []) {
    const o = c && typeof c === "object" ? (c as DocumentData) : null;
    const domain = str(o ? o.domain : c).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || rivals.some((r) => r.domain === domain)) continue;
    rivals.push({ domain, name: str(o?.name).trim() || domain });
  }
  const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
  const sameSearch = (k: ReportKeyword, r: { keyword: string; location: string }) =>
    r.keyword.toLowerCase() === k.term.toLowerCase() && (!k.location || r.location.split(",")[0]!.trim() === k.location);
  const liveFrom = startedMonth && startedMonth <= thisMonth ? startedMonth : null;
  // Ahrefs dates its checks in UTC: an evening check in Vancouver is
  // tomorrow's, so this month asks for today's UTC date.
  const utcToday = new Date().toISOString().slice(0, 10);
  const dayFor = (m: string) => (m === thisMonth ? utcToday : monthEndDay(m));
  const sinceStart: string[] = [];
  for (let m = liveFrom; m && m <= thisMonth; m = shiftMonth(m, -1)) sinceStart.push(m);
  const extras = Promise.all([
    cityList.length > 0
      ? citiesByMonth(
          doc.ref,
          cityList,
          rankProject,
          sinceStart.map((m) => ({ month: m, day: dayFor(m), current: m === thisMonth })),
          str(d.local_falcon?.place_id) ? { placeId: str(d.local_falcon.place_id), checkedAt: Number(d.local_checked_at) || 0 } : null,
        ).catch((err: unknown) => {
          // The rest of the report still shows.
          console.error("Report cities failed:", err instanceof Error ? err.message : err);
          return {};
        })
      : {},
    startedMonth && str(d.sales_feed) ? salesFromGoogle(str(d.sales_feed), `${startedMonth}-01`) : [],
  ]);
  const liveMonths: string[] = [];
  for (let m = liveFrom; m && m <= thisMonth; m = shiftMonth(m, -1)) {
    if (!months.some((x) => x.month === m && Object.keys(x.values).length > 0)) liveMonths.push(m);
  }
  if (liveMonths.length > 0 && (Object.keys(sources).length > 0 || (rankProject && keywords.length > 0))) {
    const propertyId = /^\d+$/.test(str(d.ga4_property_id)) ? str(d.ga4_property_id) : null;
    const ph = d.posthog_inquiries && typeof d.posthog_inquiries === "object" ? (d.posthog_inquiries as DocumentData) : null;
    const phRef =
      ph && /^\d+$/.test(str(ph.project_id)) && str(ph.endpoint)
        ? { projectId: str(ph.project_id), name: str(ph.endpoint), version: typeof ph.version === "number" ? ph.version : null }
        : null;
    const kinds = Object.values(sources);
    const [ga4, inquiries, positions, rivalRows] = await Promise.all([
      propertyId && liveFrom && kinds.some((s) => s !== "inquiries") ? ga4ByMonth(propertyId, liveFrom) : null,
      phRef && kinds.includes("inquiries") ? endpointMonthlyCounts(phRef) : null,
      rankProject && keywords.length > 0
        ? Promise.all(liveMonths.map((m) => rankTrackerPositions(rankProject, dayFor(m), m === thisMonth)))
        : null,
      rankProject && keywords.length > 0 && rivals.length > 0
        ? Promise.all(liveMonths.map((m) => rankTrackerRivals(rankProject, dayFor(m), m === thisMonth)))
        : null,
    ]);
    // The last numbers each source gave. One that's slow to answer shows its
    // last one rather than "Counting" next to the others.
    const lastLive = d.last_live && typeof d.last_live === "object" ? (d.last_live as Record<string, unknown>) : {};
    const changed: Record<string, Record<string, number>> = {};
    for (const [i, month] of liveMonths.entries()) {
      const g = ga4?.[month];
      const values: Record<string, number> = {};
      for (const [id, source] of Object.entries(sources)) {
        if (source === "visitors" && ga4) values[id] = g?.visitors ?? 0;
        if (source === "google_visitors" && ga4) values[id] = g?.googleVisitors ?? 0;
        if (source === "phone_clicks" && ga4) values[id] = g?.phoneTaps ?? 0;
        if (source === "inquiries" && inquiries) values[id] = inquiries[month] ?? 0;
      }
      const last = numMap(lastLive[month]);
      for (const id of Object.keys(sources)) {
        if (values[id] == null) {
          if (last[id] != null) values[id] = last[id];
        } else if (values[id] !== last[id]) {
          (changed[month] ??= {})[id] = values[id];
        }
      }
      const ranks: Record<string, number> = {};
      const rows = positions?.[i];
      if (rows) {
        for (const k of keywords) {
          const row = rows.find((r) => sameSearch(k, r));
          // 0 = checked and not in the top 100 ("Not showing yet"); unchecked rows stay out.
          if (row && row.checked) ranks[k.id] = row.position ?? 0;
        }
      }
      // Each competitor's position on the same searches (0 = not in the top
      // 100): its best-placed page, known by the page's host.
      let rivalRanks: Record<string, Record<string, number>> | undefined;
      const rr = rivalRows?.[i];
      if (rr && Object.keys(ranks).length > 0) {
        const byRival: Record<string, Record<string, number>> = Object.fromEntries(rivals.map((c) => [c.domain, {}]));
        let seen = 0;
        for (const k of keywords) {
          if (ranks[k.id] == null) continue;
          const row = rr.find((r) => sameSearch(k, r));
          if (!row || !row.checked) continue;
          seen++;
          for (const c of rivals) {
            const best = Math.min(...row.hits.filter((h) => onDomain(h.host, c.domain)).map((h) => h.position));
            byRival[c.domain]![k.id] = Number.isFinite(best) ? best : 0;
          }
        }
        if (seen > 0) rivalRanks = byRival;
      }
      if (Object.keys(values).length === 0 && Object.keys(ranks).length === 0) continue;
      const entry = { month, values, ranks, ...(rivalRanks ? { rivals: rivalRanks } : {}) };
      if (month === thisMonth) soFar = entry;
      else months.push(entry);
    }
    if (Object.keys(changed).length > 0) {
      after(() =>
        doc.ref
          .set({ last_live: changed }, { merge: true })
          .catch((err: unknown) => console.error("Saving live numbers failed:", err instanceof Error ? err.message : err)),
      );
    }
  }
  months.sort((a, b) => (a.month < b.month ? 1 : -1));

  const set = new Set<string>();
  for (const m of months) if (Object.keys(m.values).length || Object.keys(m.ranks).length) set.add(m.month);
  for (const w of work) if (w.status === "done") set.add(w.date.slice(0, 7));
  if (soFar) set.add(soFar.month);

  const updatedAt = toDate(d.updated_at) ?? toDate(d.created_at) ?? new Date();

  // The gift box at the foot links to the client's own referral page, when
  // Command Center has the report tied to one of the referral clients.
  let giftLink: string | null = null;
  const referralId = str(d.referral_client_id);
  if (referralId) {
    const ref = await db.collection("referral_clients").doc(referralId).get();
    const t = str(ref.data()?.token);
    if (REPORT_TOKEN_RE.test(t)) giftLink = `/g/${t}`;
  }

  const [cities, sales] = await extras;
  for (const m of Object.keys(cities)) set.add(m);
  const monthList = [...set].sort().reverse();

  return {
    business: str(d.business),
    siteUrl: /^https?:\/\//i.test(str(d.site_url)) ? str(d.site_url) : "",
    startedMonth,
    updated: new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(updatedAt),
    metrics,
    keywords,
    months,
    work,
    monthList,
    defaultMonth: monthList[0] ?? thisMonth,
    fresh: Date.now() - updatedAt.getTime() < 14 * 86_400_000,
    giftLink,
    rivals,
    soFar,
    cities,
    sales,
  };
});

