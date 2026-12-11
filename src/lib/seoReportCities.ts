import type { DocumentData, DocumentReference } from "firebase-admin/firestore";
import { after } from "next/server";
import { rankTrackerPositions, type RankRow } from "@/lib/ahrefsRankTracker";
import { cityRuns, hasLocalFalcon, isAi, listScans, scanGrid } from "@/lib/localFalcon";
import { BASE_MAPS, cityProof, type CityMapSearch, type CitySearch, type CityView } from "@/lib/reportCities";

/**
 * The cities on a client's report, server side (see reportCities.ts).
 *
 *   seo_reports/{id}.cities[]          id, name, short, lat, lng, side, and
 *                                      `locations`: the Rank Tracker cities
 *                                      that count as this one ("Seattle",
 *                                      "Bellevue"), and `map`: its dot
 *                                      map's base (BASE_MAPS), if it has one
 *   seo_reports/{id}.local_falcon      place_id: the business on Google Maps
 *   seo_reports/{id}.local_checked_at  when we last looked for new scans (ms)
 *   seo_reports/{id}/local/{YYYY-MM}   one month's Local Falcon scans:
 *                                      cities {id: {ai, map, lats[], lngs[],
 *                                      maps[{term, place, ranks[]}]}}, and
 *                                      google[{term, location, position}],
 *                                      the positions that day, used only if
 *                                      Ahrefs doesn't answer; runs {id:
 *                                      "day#scans"}, what it was made from
 *
 * Google positions are live from Ahrefs Rank Tracker. Scans are copied from
 * Local Falcon once its monthly run is in: a visit to the report looks for new
 * ones, at most every few hours and after the page has gone out, so it never
 * slows anyone down. A month without any shows the newest ones before it.
 */

const LOOK_EVERY = 6 * 60 * 60 * 1000;

interface CityConfig {
  id: string;
  name: string;
  short: string;
  lat: number;
  lng: number;
  side: CityView["side"];
  locations: string[];
  map: string | null;
}

interface LocalCity {
  ai: number | null;
  grid: CityView["grid"];
  maps: CityMapSearch[];
}

interface LocalMonth {
  month: string;
  cities: Record<string, LocalCity>;
  google: RankRow[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as DocumentData) : {});

/** The report's cities, or none (most reports). */
export function readCities(v: unknown): CityConfig[] {
  return list(v).flatMap((x) => {
    const c = obj(x);
    const [lat, lng] = [num(c.lat), num(c.lng)];
    if (!str(c.id) || !str(c.name) || lat === null || lng === null) return [];
    return [
      {
        id: str(c.id),
        name: str(c.name),
        short: str(c.short) || str(c.name),
        lat,
        lng,
        side: (["l", "r", "t", "b"].includes(c.side) ? c.side : "r") as CityView["side"],
        locations: list(c.locations).map(str).filter(Boolean),
        map: BASE_MAPS[str(c.map)] ? str(c.map) : null,
      },
    ];
  });
}

function readLocal(id: string, d: DocumentData): LocalMonth {
  const cities: Record<string, LocalCity> = {};
  for (const [key, v] of Object.entries(obj(d.cities))) {
    const c = obj(v);
    const lats = list(c.lats).map(num);
    const lngs = list(c.lngs).map(num);
    const points = lats.flatMap((lat, i) => (lat !== null && lngs[i] != null ? [[lat, lngs[i]] as [number, number]] : []));
    const map = str(c.map);
    cities[key] = {
      ai: num(c.ai),
      grid: BASE_MAPS[map] && points.length > 0 ? { map, points } : null,
      maps: list(c.maps).flatMap((x) => {
        const m = obj(x);
        const place = num(m.place);
        if (!str(m.term) || place === null) return [];
        const ranks = list(m.ranks).map((r) => num(r) || null);
        return [{ term: str(m.term), place, ranks: points.length > 0 && ranks.length === points.length ? ranks : null }];
      }),
    };
  }
  const google = list(d.google).map((x) => {
    const g = obj(x);
    return { keyword: str(g.term), location: str(g.location), position: num(g.position), checked: true };
  });
  return { month: str(d.month) || id, cities, google };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "aluminum railing spokane" -> "aluminum railing"; a pair of cities keeps the name, as "Bellevue". */
function cleanTerm(term: string, locations: string[]): string {
  let t = term.toLowerCase();
  for (const l of locations) {
    const city = l.toLowerCase();
    t = t
      .split(" ")
      .flatMap((w) => (w !== city ? [w] : locations.length > 1 ? [capital(w)] : []))
      .join(" ");
  }
  return t;
}

function cityView(c: CityConfig, rows: RankRow[], local: LocalCity | undefined): CityView {
  const google: CitySearch[] = rows
    .filter((r) => r.checked && r.position !== null && c.locations.includes(r.location.split(",")[0]!.trim()))
    .map((r) => ({ term: cleanTerm(r.keyword, c.locations), place: r.position! }))
    .sort((a, b) => a.place - b.place);
  const maps: CityMapSearch[] = (local?.maps ?? [])
    .map((m) => ({ ...m, place: Math.max(1, Math.round(m.place)) }))
    .sort((a, b) => a.place - b.place);
  const all = [...google, ...maps].map((s) => s.place);
  // Only searches worth showing: page 1, or page 2 when that's the best there is.
  const worth = google.filter((s) => s.place <= (google[0] && google[0].place <= 10 ? 10 : 20));
  return {
    id: c.id,
    name: c.name,
    short: c.short,
    lat: c.lat,
    lng: c.lng,
    side: c.side,
    best: all.length > 0 ? Math.min(...all) : null,
    proof: cityProof(google, maps),
    google: worth,
    maps,
    grid: maps.some((m) => m.ranks) ? (local?.grid ?? null) : null,
    ai: local?.ai ?? null,
  };
}

/** Every month's cities, from `months` (YYYY-MM). A month with nothing to show is left out. */
export async function citiesByMonth(
  ref: DocumentReference,
  cities: CityConfig[],
  rankProject: number | null,
  months: { month: string; day: string; current: boolean }[],
  /** The report's Local Falcon business, and when its scans were last looked for. */
  falcon: { placeId: string; checkedAt: number } | null,
): Promise<Record<string, CityView[]>> {
  const [snap, positions] = await Promise.all([
    ref.collection("local").get(),
    Promise.all(months.map((m) => (rankProject ? rankTrackerPositions(rankProject, m.day, m.current) : null))),
  ]);
  const local = snap.docs.map((x) => readLocal(x.id, x.data())).sort((a, b) => (a.month < b.month ? 1 : -1));
  const out: Record<string, CityView[]> = {};
  months.forEach((m, i) => {
    const scans = local.find((l) => l.month <= m.month);
    // Without Google's side a city would wrongly read as "not showing", so
    // no Ahrefs answer means the positions saved with the scans.
    const live = positions[i]?.some((r) => r.checked) ? positions[i]! : null;
    const rows = live ?? scans?.google ?? [];
    if (rows.length === 0) return;
    out[m.month] = cities
      .map((c) => cityView(c, rows, scans?.cities[c.id]))
      .sort((a, b) => (a.best ?? 999) - (b.best ?? 999));
  });

  if (falcon && hasLocalFalcon() && Date.now() - falcon.checkedAt > LOOK_EVERY) {
    after(async () => {
      try {
        await ref.set({ local_checked_at: Date.now() }, { merge: true });
        // This month and the one before, in case nobody looked since its run.
        for (const [i, m] of months.entries()) {
          if (i < months.length - 2) continue;
          await saveScans(ref, falcon.placeId, cities, m.month, positions[i] ?? []);
        }
      } catch (err) {
        console.error("Local Falcon scans failed:", err instanceof Error ? err.message : err);
      }
    });
  }
  return out;
}

/** Copies a month's Local Falcon run into the report, if it isn't there yet. */
export async function saveScans(ref: DocumentReference, placeId: string, cities: CityConfig[], month: string, rows: RankRow[]): Promise<boolean> {
  const scans = (await listScans(placeId, `${month}-01`)).filter((s) => s.day.startsWith(month));
  const runs = cityRuns(scans, cities);
  if (Object.keys(runs).length === 0) return false;

  const docs = (await ref.collection("local").get()).docs.sort((a, b) => (a.id < b.id ? 1 : -1));
  const saved = docs.find((x) => x.id === month)?.data();
  const before = docs.find((x) => x.id <= month)?.data();
  const signature = Object.fromEntries(Object.entries(runs).map(([id, r]) => [id, `${r.day}#${r.scans.length}`]));
  if (saved && Object.keys(signature).every((id) => obj(saved.runs)[id] === signature[id])) return false;

  // A city with no scans this month keeps its last ones.
  const out: Record<string, DocumentData> = { ...obj(before?.cities) };
  for (const c of cities) {
    const run = runs[c.id];
    if (!run) continue;
    const ai = run.scans.filter((s) => isAi(s) && Number.isFinite(s.share));
    // Shown only where they come up in at least half the city: the average
    // place leaves out every spot where they don't, so one lucky spot would
    // read as a place they hold.
    const maps = run.scans.filter((s) => s.platform === "google" && s.place > 0 && s.place <= 20 && !(s.coverage < 0.5));
    let points: { lat: number; lng: number }[] = [];
    const searches: DocumentData[] = [];
    for (const s of maps) {
      const grid = c.map ? await scanGrid(s.key) : [];
      if (points.length === 0) points = grid;
      const same = grid.length > 0 && grid.length === points.length;
      searches.push({ term: s.keyword, place: s.place, ...(same ? { ranks: grid.map((p) => p.rank) } : {}) });
    }
    out[c.id] = {
      // Every answer counts, also the ones that don't name them: Local
      // Falcon's own campaign average leaves those out and reads far too high.
      ...(ai.length > 0 ? { ai: Math.round(ai.reduce((sum, s) => sum + s.share, 0) / ai.length) } : {}),
      ...(maps.length > 0 ? { maps: searches } : {}),
      ...(points.length > 0 ? { map: c.map, lats: points.map((p) => p.lat), lngs: points.map((p) => p.lng) } : {}),
    };
  }
  const google = rows
    .filter((r) => r.checked && r.position !== null)
    .map((r) => ({ term: r.keyword, location: r.location, position: r.position }));
  await ref
    .collection("local")
    .doc(month)
    .set({
      month,
      source: "Local Falcon API",
      checked_at: new Date().toISOString().slice(0, 10),
      runs: signature,
      cities: out,
      google: google.length > 0 ? google : list(before?.google),
    });
  return true;
}
