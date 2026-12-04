/**
 * Monthly counts from a PostHog endpoint (Dec 2026), server only: an SEO
 * client's inquiries, one `lead_sent` event per form email their website
 * sent (lead_emails_by_month in the Northwest Railing project).
 *
 * POSTHOG_PERSONAL_API_KEY is a personal key with only endpoint:read. Without
 * it, or on any failure, this returns null and the tile just doesn't show a
 * number. Answers are kept for 15 minutes, the endpoint's own freshness.
 */

const HOST = "https://us.posthog.com";
const TTL = 15 * 60 * 1000;
const cache = new Map<string, { at: number; value: Record<string, number> }>();

export interface PosthogEndpointRef {
  projectId: string;
  name: string;
  /** Pinned so an edit to the endpoint's query can't change the report unseen. */
  version: number | null;
}

/** Endpoint rows of [month "YYYY-MM", count] -> { "YYYY-MM": count }. */
export async function endpointMonthlyCounts(ref: PosthogEndpointRef): Promise<Record<string, number> | null> {
  const apiKey = process.env.POSTHOG_PERSONAL_API_KEY;
  if (!apiKey) return null;
  const key = `${ref.projectId}:${ref.name}:${ref.version ?? "latest"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  try {
    const version = ref.version ? `?version=${ref.version}` : "";
    const res = await fetch(
      `${HOST}/api/projects/${encodeURIComponent(ref.projectId)}/endpoints/${encodeURIComponent(ref.name)}/run${version}`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({}),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) throw new Error(`PostHog endpoint ${res.status}`);
    const data = (await res.json()) as { results?: unknown[][] };
    const out: Record<string, number> = {};
    for (const row of data.results ?? []) {
      const [month, n] = row;
      if (typeof month === "string" && /^\d{4}-\d{2}$/.test(month)) out[month] = Number(n) || 0;
    }
    cache.set(key, { at: Date.now(), value: out });
    return out;
  } catch (err) {
    console.error("PostHog live numbers failed:", err instanceof Error ? err.message : err);
    return hit?.value ?? null;
  }
}
