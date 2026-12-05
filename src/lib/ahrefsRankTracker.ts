/**
 * Google positions from an Ahrefs Rank Tracker project (Dec 2026), server
 * only: the client's own, and the tracked competitors'. Each search is tracked from a city (Seattle, Tacoma, ...), so a row is
 * a keyword plus its location. Ahrefs checks them about weekly; Rank Tracker
 * reads cost no API units.
 *
 * AHREFS_API_KEY is the workspace's Ahrefs API v3 key. Without it, or on any
 * failure, this returns null and the positions just don't show. Answers are
 * kept for an hour (a past day's for a day: it can't change).
 */

const HOUR = 60 * 60 * 1000;
/**
 * Ahrefs saves Google's results first and works out positions later (about an
 * hour after a new project's first check). Until a check is this old, a
 * search with no position may just not be worked out yet, so it isn't shown
 * as "Not showing yet".
 */
const SETTLE = 6 * HOUR;
const settled = (checkedAt: string) => Date.now() - Date.parse(checkedAt) > SETTLE;
const cache = new Map<string, { at: number; ttl: number; value: RankRow[] }>();
const rivalCache = new Map<string, { at: number; ttl: number; value: RivalRow[] }>();

export interface RankRow {
  keyword: string;
  /** "Seattle, Washington, United States" */
  location: string;
  /** Organic position, or null when not in the top 100. */
  position: number | null;
  /** false until Ahrefs has checked Google for the search (serp_updated is
   * empty before the first check; keyword_has_data is already true then). */
  checked: boolean;
}

/** Every tracked search's position on `date` (YYYY-MM-DD), mobile results. */
export async function rankTrackerPositions(projectId: number, date: string, isToday: boolean): Promise<RankRow[] | null> {
  const apiKey = process.env.AHREFS_API_KEY;
  if (!apiKey) return null;
  const key = `${projectId}:${date}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
  try {
    const params = new URLSearchParams({
      project_id: String(projectId),
      date,
      device: "mobile",
      select: "keyword,location,position,serp_updated",
    });
    const res = await fetch(`https://api.ahrefs.com/v3/rank-tracker/overview?${params}`, {
      headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Ahrefs Rank Tracker ${res.status}`);
    const data = (await res.json()) as {
      overviews?: { keyword?: string; location?: string; position?: number | null; serp_updated?: string | null }[];
    };
    let rows: RankRow[] = (data.overviews ?? [])
      .filter((r) => typeof r.keyword === "string" && typeof r.location === "string")
      .map((r) => ({
        keyword: r.keyword!,
        location: r.location!,
        position: typeof r.position === "number" ? r.position : null,
        checked:
          typeof r.serp_updated === "string" && r.serp_updated !== "" && (typeof r.position === "number" || settled(r.serp_updated)),
      }));
    // Ahrefs saves Google's results first and works out positions a while
    // later (hours, after a project's first check). Checked searches with no
    // position anywhere in the project means that hasn't happened yet, not
    // "not in the top 100" everywhere, so none count as checked.
    if (!rows.some((r) => r.checked && r.position != null)) rows = rows.map((r) => ({ ...r, checked: false }));
    cache.set(key, { at: Date.now(), ttl: isToday ? HOUR : 24 * HOUR, value: rows });
    return rows;
  } catch (err) {
    console.error("Ahrefs positions failed:", err instanceof Error ? err.message : err);
    return hit?.value ?? null;
  }
}

export interface RivalRow {
  keyword: string;
  location: string;
  checked: boolean;
  /** Where each tracked competitor ranks: the ranking page's host
   * ("www.apexrailings.com") and its position. Competitors not in the top 100
   * are left out. */
  hits: { host: string; position: number }[];
}

/**
 * The project's tracked competitors (added in Ahrefs) for every search on
 * `date`, mobile results. Ahrefs lists them without saying which is which, so
 * each one is known by the host of the page that ranks.
 */
export async function rankTrackerRivals(projectId: number, date: string, isToday: boolean): Promise<RivalRow[] | null> {
  const apiKey = process.env.AHREFS_API_KEY;
  if (!apiKey) return null;
  const key = `${projectId}:${date}`;
  const hit = rivalCache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
  try {
    const params = new URLSearchParams({
      project_id: String(projectId),
      date,
      device: "mobile",
      select: "keyword,location,serp_updated,competitors_list",
    });
    const res = await fetch(`https://api.ahrefs.com/v3/rank-tracker/competitors-overview?${params}`, {
      headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`Ahrefs competitors ${res.status}`);
    const data = (await res.json()) as {
      keywords?: {
        keyword?: string;
        location?: string;
        serp_updated?: string | null;
        competitors_list?: { url?: string | null; position?: number | null }[];
      }[];
    };
    let rows: RivalRow[] = (data.keywords ?? [])
      .filter((r) => typeof r.keyword === "string" && typeof r.location === "string")
      .map((r) => {
        const hits = (r.competitors_list ?? []).flatMap((c) => {
          if (typeof c.url !== "string" || typeof c.position !== "number") return [];
          try {
            return [{ host: new URL(c.url).hostname.toLowerCase(), position: c.position }];
          } catch {
            return [];
          }
        });
        const at = r.serp_updated;
        // A search counts once anyone has a position on it (the client's own
        // page is in the list too) or its check has settled.
        const checked = typeof at === "string" && at !== "" && (hits.length > 0 || settled(at));
        return { keyword: r.keyword!, location: r.location!, checked, hits };
      });
    // As with positions: no competitor anywhere means not worked out yet.
    if (!rows.some((r) => r.checked && r.hits.length > 0)) rows = rows.map((r) => ({ ...r, checked: false }));
    rivalCache.set(key, { at: Date.now(), ttl: isToday ? HOUR : 24 * HOUR, value: rows });
    return rows;
  } catch (err) {
    console.error("Ahrefs competitors failed:", err instanceof Error ? err.message : err);
    return hit?.value ?? null;
  }
}
