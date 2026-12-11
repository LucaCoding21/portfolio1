import type { Sale } from "@/lib/reportCities";

/**
 * Jobs a client won from Google, server only: the top card on their report.
 * Northwest Railing's own quote system sends a read-only feed of quotes
 * (number, date, status, lead source) and jobs (contract amount). Command
 * Center reads the same feed (lib/nwr-feed.ts and lib/nwr-quotes.ts there).
 *
 * A job counts once its quote is won and its lead source, which the client
 * picks, is Google, Google Maps or AI. Referrals and repeat customers aren't
 * ours to claim. Without the token, on any failure, or with no such job yet,
 * the card just doesn't show.
 */

const FEEDS: Record<string, { url: string; token: () => string | undefined }> = {
  nwr: {
    url: "https://zwfuweekogspssxkczyn.supabase.co/functions/v1/cloverfield-report",
    token: () => process.env.NWR_FEED_TOKEN,
  },
};

const WON = new Set(["sold", "in progress", "completed"]);
const FROM_SEARCH = /google|\bmaps?\b|\bai\b|chatgpt/i;
const PAID = /\bads?\b/i;

const FRESH = 15 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);

/** The won jobs from Google quoted on or after `from` (YYYY-MM-DD), newest first. */
export function googleSales(feed: unknown, from: string): Sale[] {
  const f = (feed && typeof feed === "object" ? feed : {}) as Row;
  const amounts = new Map<string, number>();
  for (const j of rows(f.jobs)) {
    const n = Number(j.contract_amount);
    if (j.contract_amount == null || j.contract_amount === "" || !Number.isFinite(n)) continue;
    const id = String(j.quote_id);
    amounts.set(id, (amounts.get(id) ?? 0) + n);
  }
  return rows(f.quotes)
    .filter((q) => WON.has(String(q.status ?? "").trim().toLowerCase()))
    .filter((q) => FROM_SEARCH.test(String(q.lead_source ?? "")) && !PAID.test(String(q.lead_source ?? "")))
    .map((q) => ({ date: String(q.quote_date ?? "").slice(0, 10), amount: amounts.get(String(q.quote_id)) ?? null }))
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.date >= from)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export async function salesFromGoogle(name: string, from: string): Promise<Sale[]> {
  const feed = FEEDS[name];
  const token = feed?.token()?.trim();
  if (!feed || !token) return [];
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < FRESH) return googleSales(hit.value, from);
  try {
    const res = await fetch(feed.url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Sales feed ${res.status}`);
    const value: unknown = await res.json();
    cache.set(name, { at: Date.now(), value });
    return googleSales(value, from);
  } catch (err) {
    console.error("Sales feed failed:", err instanceof Error ? err.message : err);
    return hit ? googleSales(hit.value, from) : [];
  }
}
