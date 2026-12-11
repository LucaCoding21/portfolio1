/**
 * Local Falcon (Dec 2026), server only: the Google Maps and AI scans behind
 * a client report's cities. Its monthly campaigns run by themselves; this
 * reads the finished scans. Reading costs no credits, only running scans does.
 *
 * LOCAL_FALCON_API_KEY is the account's API key. At most 5 calls a second.
 * Docs: https://docs.localfalcon.com/openapi.yaml
 */

const API = "https://api.localfalcon.com/v1";

export interface Scan {
  key: string;
  /** Its day, YYYY-MM-DD, in the Local Falcon account's time zone. */
  day: string;
  keyword: string;
  /** google and apple are maps; chatgpt, gemini, aimode, gaio and grok are AI. */
  platform: string;
  lat: number;
  lng: number;
  /** Average place over the spots where the client shows up; 21 = none. */
  place: number;
  /** The share of the spots where the client shows up, 0 to 1. */
  coverage: number;
  /** AI scans: the share of answers that name the client, in percent. */
  share: number;
}

const MAPS = new Set(["google", "apple"]);
export const isAi = (s: Scan) => !MAPS.has(s.platform);

export const hasLocalFalcon = () => Boolean(process.env.LOCAL_FALCON_API_KEY?.trim());

async function call(path: string, fields: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ api_key: process.env.LOCAL_FALCON_API_KEY!.trim(), ...fields }),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Local Falcon ${res.status}`);
  const body = (await res.json()) as { success?: boolean; message?: unknown; data?: Record<string, unknown> };
  if (body.success === false || !body.data) throw new Error(`Local Falcon: ${String(body.message || "no data")}`);
  return body.data;
}

const num = (v: unknown) => (v === "" || v == null || v === false ? NaN : Number(v));

/** "12/10/2026 12:53 PM" -> "2026-12-10" */
function toDay(v: unknown): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v ?? ""));
  return m ? `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}` : "";
}

export function toScan(r: Record<string, unknown>): Scan | null {
  const s: Scan = {
    key: String(r.report_key ?? ""),
    day: toDay(r.date),
    keyword: String(r.keyword ?? "").trim().toLowerCase(),
    platform: String(r.platform ?? "").trim().toLowerCase(),
    lat: num(r.lat),
    lng: num(r.lng),
    place: num(r.arp),
    coverage: num(r.found_in) / num(r.data_points),
    // The list gives the AI share in `solv` too.
    share: num(r.saiv ?? r.solv),
  };
  return s.key && s.day && s.keyword && s.platform && Number.isFinite(s.lat) && Number.isFinite(s.lng) ? s : null;
}

/** Every scan of a business since `from` (YYYY-MM-DD). */
export async function listScans(placeId: string, from: string): Promise<Scan[]> {
  const [y, m, d] = from.split("-");
  const out: Scan[] = [];
  let token = "";
  for (let page = 0; page < 10; page++) {
    const data = await call("/reports/", {
      place_id: placeId,
      start_date: `${m}/${d}/${y}`,
      limit: "100",
      ...(token ? { next_token: token } : {}),
    });
    for (const r of Array.isArray(data.reports) ? (data.reports as Record<string, unknown>[]) : []) {
      const s = toScan(r);
      if (s) out.push(s);
    }
    token = typeof data.next_token === "string" ? data.next_token : "";
    if (!token) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return out;
}

/** A maps scan's grid: each spot and the client's place there (0 = not showing). */
export async function scanGrid(key: string): Promise<{ lat: number; lng: number; rank: number }[]> {
  await new Promise((r) => setTimeout(r, 250));
  const data = await call(`/reports/${encodeURIComponent(key)}/`, { fieldmask: "report_key,data_points" });
  return (Array.isArray(data.data_points) ? (data.data_points as Record<string, unknown>[]) : [])
    .map((p) => ({ lat: num(p.lat), lng: num(p.lng), rank: typeof p.rank === "number" ? p.rank : Number(p.rank) || 0 }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

const miles = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.hypot((a.lat - b.lat) * 69, (a.lng - b.lng) * 69 * Math.cos((a.lat * Math.PI) / 180));

/**
 * Each city's scans from one run: the newest day that month. A day with far
 * fewer scans than the fullest one is a one-off test, not a run.
 */
export function cityRuns<C extends { id: string; lat: number; lng: number }>(scans: Scan[], cities: C[]): Record<string, { day: string; scans: Scan[] }> {
  const byCity: Record<string, Record<string, Scan[]>> = {};
  for (const s of scans) {
    const city = [...cities].sort((a, b) => miles(a, s) - miles(b, s))[0];
    if (!city || miles(city, s) > 20) continue;
    ((byCity[city.id] ??= {})[s.day] ??= []).push(s);
  }
  return Object.fromEntries(
    Object.entries(byCity).map(([id, days]) => {
      const most = Math.max(...Object.values(days).map((d) => d.length));
      const [day, list] = Object.entries(days)
        .filter(([, d]) => d.length >= most / 2)
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))[0]!;
      return [id, { day, scans: list }];
    }),
  );
}
