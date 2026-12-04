import { createSign } from "node:crypto";
import { loadServiceAccount } from "@/lib/firebaseAdmin";

/**
 * Live GA4 numbers for an SEO client's report (Dec 2026), server only. It uses
 * the same service account as Firestore, so there's no extra key: the client's
 * GA4 property lists that account as a Viewer, and the Google Analytics Data
 * API is on in its Cloud project. Command Center asks the same questions in
 * its lib/ga4.ts.
 *
 * Plain fetch with a self-signed token, no Google client library: that
 * library's HTTP client broke the page's streamed response. Answers are kept
 * for an hour, and a failure returns null, so GA4 can never slow down or
 * break a report page.
 */

export interface Ga4Numbers {
  /** Total users (GA4's "Users"). */
  visitors: number;
  /** Users who came from Google search ("google / organic"). */
  googleVisitors: number;
  /** phone_click events: taps on the website's phone number. */
  phoneTaps: number;
}

const HOUR = 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: Record<string, Ga4Numbers> }>();
let token: { value: string; expires: number } | null = null;

/** An OAuth token for the service account, from a signed JWT (RFC 7523). */
async function accessToken(): Promise<string> {
  if (token && Date.now() < token.expires - 60_000) return token.value;
  const sa = loadServiceAccount() as { client_email: string; private_key: string };
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
  return token.value;
}

type Row = { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] };
type BatchResponse = { reports?: { rows?: Row[] }[] };

/**
 * Visitors, visitors from Google and phone taps for every month from
 * `fromMonth` (YYYY-MM) until today, keyed "YYYY-MM". The current month is
 * so far. A month with no visits is left out (read it as 0).
 */
export async function ga4ByMonth(propertyId: string, fromMonth: string): Promise<Record<string, Ga4Numbers> | null> {
  const key = `${propertyId}:${fromMonth}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < HOUR) return hit.value;
  try {
    const base = {
      dateRanges: [{ startDate: `${fromMonth}-01`, endDate: "today" }],
      dimensions: [{ name: "yearMonth" }],
    };
    const res = await fetch(
      `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:batchRunReports`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json" },
        body: JSON.stringify({
          requests: [
            { ...base, metrics: [{ name: "totalUsers" }] },
            {
              ...base,
              metrics: [{ name: "totalUsers" }],
              dimensionFilter: {
                filter: { fieldName: "sessionSourceMedium", stringFilter: { value: "google / organic" } },
              },
            },
            {
              ...base,
              metrics: [{ name: "eventCount" }],
              dimensionFilter: { filter: { fieldName: "eventName", stringFilter: { value: "phone_click" } } },
            },
          ],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) throw new Error(`GA4 ${res.status}`);
    const data = (await res.json()) as BatchResponse;
    const out: Record<string, Ga4Numbers> = {};
    const fields = ["visitors", "googleVisitors", "phoneTaps"] as const;
    data.reports?.forEach((report, i) => {
      for (const row of report.rows ?? []) {
        const ym = row.dimensionValues?.[0]?.value ?? ""; // "202612"
        if (!/^\d{6}$/.test(ym)) continue;
        const month = `${ym.slice(0, 4)}-${ym.slice(4)}`;
        out[month] ??= { visitors: 0, googleVisitors: 0, phoneTaps: 0 };
        out[month][fields[i]!] = Number(row.metricValues?.[0]?.value ?? 0);
      }
    });
    cache.set(key, { at: Date.now(), value: out });
    return out;
  } catch (err) {
    console.error("GA4 live numbers failed:", err instanceof Error ? err.message : err);
    return hit?.value ?? null;
  }
}
