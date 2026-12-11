/**
 * Where a client shows up, city by city (Dec 2026). William wanted a report
 * on every city a client goes after, on Google and Google Maps, with only
 * what they need on screen: one spot per city, and the rest a tap away. A
 * report whose Firestore doc lists cities shows this instead of the keyword
 * list, the competitors and the by-month chart.
 *
 * Safe in the browser; the server side is seoReportCities.ts.
 */

/** The same four colours everywhere a place is shown: 1, 2 to 3, 4 to 10, the rest. */
export type Level = "one" | "three" | "ten" | "far";

export const level = (place: number | null | undefined): Level =>
  place === 1 ? "one" : place && place <= 3 ? "three" : place && place <= 10 ? "ten" : "far";

export const LEVEL_WORDS: Record<Level, string> = {
  one: "Easy to find",
  three: "Almost there",
  ten: "Getting there",
  far: "Just starting",
};

/** A search the client shows up for in a city. */
export interface CitySearch {
  term: string;
  place: number;
}

/** A Google Maps search, with the client's place at every spot checked across the city. */
export interface CityMapSearch extends CitySearch {
  /** One per point of the city's grid; null = not showing there. */
  ranks: (number | null)[] | null;
}

export interface CityView {
  id: string;
  name: string;
  /** The name on the Washington map. */
  short: string;
  lat: number;
  lng: number;
  /** Which side of its pin the name sits on. */
  side: "l" | "r" | "t" | "b";
  /** The client's best place in the city, on Google or Google Maps; null = not showing. */
  best: number | null;
  /** "Page 1 on Google for deck and glass railing" */
  proof: string;
  google: CitySearch[];
  maps: CityMapSearch[];
  /** The dot map: which base map, and where the dots go. */
  grid: { map: string; points: [number, number][] } | null;
  /** The share of AI answers (ChatGPT, Gemini, Google's AI) that name them, in percent. */
  ai: number | null;
}

/** A job won that came from Google (see salesFeed.ts). */
export interface Sale {
  /** YYYY-MM-DD */
  date: string;
  /** null until the client's system has the contract amount. */
  amount: number | null;
}

/** How many of the cities have the client in the top 10. */
export const citiesFound = (cities: CityView[]) => cities.filter((c) => level(c.best) !== "far").length;

/** "aluminum, deck and glass railing" from three searches that all end in "railing". */
function joinTerms(terms: string[]): string {
  const last = terms.map((t) => t.split(" ").at(-1)!);
  const shared = terms.length > 1 && terms.every((t) => t.includes(" ")) && new Set(last).size === 1 ? last[0]! : null;
  const list = shared ? terms.map((t) => t.slice(0, -(shared.length + 1))) : terms;
  const joined = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]!;
  return shared ? `${joined} ${shared}` : joined;
}

/** The one line under a city's name: the best thing to say about it. */
export function cityProof(google: CitySearch[], maps: CitySearch[]): string {
  const upTo = (list: CitySearch[], n: number) => list.filter((s) => s.place <= n).map((s) => s.term);
  const searches = (terms: string[]) => (terms.length <= 3 ? joinTerms(terms) : `${terms.length} searches`);
  const gBest = Math.min(Infinity, ...google.map((s) => s.place));
  const mBest = Math.min(Infinity, ...maps.map((s) => s.place));

  const onGoogle =
    gBest === 1 ? "#1 on Google" : gBest <= 10 ? `Page 1 on Google for ${searches(upTo(google, 10))}` : null;
  const onMaps = mBest <= 3 ? "Top 3 on Google Maps" : mBest <= 10 ? `Top 10 on Google Maps for ${searches(upTo(maps, 10))}` : null;

  if (onGoogle && onMaps) return `${onGoogle}, ${mBest <= 3 ? "top 3" : "top 10"} on Google Maps`;
  if (onGoogle || onMaps) return (onGoogle ?? onMaps)!;
  if (gBest <= 20) return `Page 2 on Google for ${searches(upTo(google, 20))}`;
  if (mBest < Infinity) return `#${mBest} on Google Maps for ${maps.find((s) => s.place === mBest)!.term}`;
  return "Not showing up yet";
}

/** A base map in public/report (roads and rivers from OpenStreetMap) and the area it covers. */
export interface BaseMap {
  src: string;
  aspect: string;
  south: number;
  north: number;
  west: number;
  east: number;
  /** Town names, placed between two rows of dots. `small` ones are left out on phones. */
  towns: { name: string; lat: number; lng: number; small?: boolean }[];
}

export const BASE_MAPS: Record<string, BaseMap> = {
  washington: { src: "/report/washington.svg", aspect: "1000 / 665", south: 45.42, north: 49.12, west: -124.95, east: -116.75, towns: [] },
  yakima: {
    src: "/report/yakima.svg",
    aspect: "1000 / 833",
    south: 46.527,
    north: 46.722,
    west: -120.685,
    east: -120.344,
    towns: [
      { name: "Yakima", lat: 46.5962, lng: -120.5108 },
      { name: "Selah", lat: 46.6569, lng: -120.5303 },
      { name: "Union Gap", lat: 46.5557, lng: -120.4751 },
      { name: "Moxee", lat: 46.5557, lng: -120.3831 },
      { name: "Terrace Heights", lat: 46.6165, lng: -120.446, small: true },
    ],
  },
  ellensburg: {
    src: "/report/ellensburg.svg",
    aspect: "1000 / 826",
    south: 46.925,
    north: 47.08,
    west: -120.675,
    east: -120.4,
    towns: [{ name: "Ellensburg", lat: 46.9881, lng: -120.5478 }],
  },
};

/** Where a point sits on a base map, as CSS percentages. */
export const spot = (m: BaseMap, lat: number, lng: number) => ({
  left: `${(((lng - m.west) / (m.east - m.west)) * 100).toFixed(2)}%`,
  top: `${(((m.north - lat) / (m.north - m.south)) * 100).toFixed(2)}%`,
});
