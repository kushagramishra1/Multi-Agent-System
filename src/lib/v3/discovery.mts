import { sourceKey, sourceMentionsCompany } from "../evidence.mts";
import { assess, normalize } from "../signals.mts";
import { businessEmail } from "../contacts.mts";
import type { Discovery, Source } from "../agents.mts";
import type { Plan } from "./plan.mts";

const categories: [RegExp, string, string][] = [
  [/universit/i, "amenity", "university"],
  [/college/i, "amenity", "college"],
  [/school|education/i, "amenity", "school"],
  [/hospital/i, "amenity", "hospital"],
  [/dental|dentist/i, "amenity", "dentist"],
  [/clinic/i, "amenity", "clinic"],
  [/hotel/i, "tourism", "hotel"],
  [/restaurant/i, "amenity", "restaurant"],
  [/real estate/i, "office", "estate_agent"],
  [/manufactur/i, "man_made", "works"],
  [/logistics/i, "office", "logistics"],
  [/technology|software/i, "office", "it"],
  [/retail/i, "shop", "supermarket"],
  [/training/i, "amenity", "training"],
  [/professional|business/i, "office", "company"],
];
export function mapQuery(plan: Plan, box: unknown, count: number) {
  const category = categories.find(([re]) => re.test(plan.industry + " " + plan.query));
  if (
    !category ||
    !Array.isArray(box) ||
    box.length !== 4 ||
    !box.every(Number.isFinite) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 100
  )
    throw Error("Select a supported category and mapped region");
  const [s, w, n, e] = box;
  if (s < -90 || n > 90 || w < -180 || e > 180 || s >= n || w >= e || n - s > 1 || e - w > 1)
    throw Error("Invalid region");
  return {
    key: category[1],
    value: category[2],
    query:
      '[out:json][timeout:12];nwr["' +
      category[1] +
      '"="' +
      category[2] +
      '"]["name"](' +
      box.join(",") +
      ");out center " +
      count +
      ";",
  };
}
export type Buyer = Discovery & {
  evidence?: Source[];
  website?: string;
  address?: string;
  position?: number[];
};
export function osmRows(elements: unknown, plan: Plan, box: number[], count: number): Buyer[] {
  const { key, value } = mapQuery(plan, box, count);
  if (!Array.isArray(elements) || elements.length > 500) throw Error("Use up to 500 OSM elements");
  const [s, w, n, e] = box;
  return elements
    .flatMap((row) => {
      const t = row?.tags,
        point = row?.center ?? row;
      if (
        !t ||
        t[key] !== value ||
        typeof t.name !== "string" ||
        !t.name.trim() ||
        t.name.length > 150 ||
        !["node", "way", "relation"].includes(row.type) ||
        !Number.isSafeInteger(row.id) ||
        !Number.isFinite(point.lat) ||
        !Number.isFinite(point.lon) ||
        point.lat < s ||
        point.lat > n ||
        point.lon < w ||
        point.lon > e
      )
        return [];
      const str = (k: string) => (typeof t[k] === "string" ? t[k].slice(0, 160) : "");
      const address = ["housenumber", "street", "city", "state", "country"]
        .map((k) => str("addr:" + k))
        .filter(Boolean)
        .join(" ");
      const website = sourceKey(str("website") || str("contact:website")) ?? undefined;
      const snippet = [
        value,
        address,
        str("phone") || str("contact:phone"),
        str("email") || str("contact:email"),
      ].join(" ");
      return [
        {
          company: t.name,
          kind: "map",
          signal: "",
          address,
          website,
          position: [point.lat, point.lon],
          source: {
            title: t.name,
            url: "https://www.openstreetmap.org/" + row.type + "/" + row.id,
            snippet,
            provider: "OpenStreetMap",
          },
        },
      ];
    })
    .slice(0, count);
}
export function identifiers(b: Buyer) {
  const { reference } = assess(b.source, "", "Any market");
  const keys = ["source:" + sourceKey(b.source.url)];
  if (reference) keys.push("reference:" + reference);
  if (b.kind === "map") {
    const location = normalize(b.address || "") || b.position?.join(",");
    if (location) keys.push("branch:" + normalize(b.company) + "|" + location);
  }
  if (!reference && b.kind !== "map") {
    const location = normalize(b.address || "");
    keys.push("org:" + normalize(b.company) + "|" + location);
    const domain = b.website || b.source.url;
    if (sourceKey(domain) && (b.website || sourceMentionsCompany(b.company, "", "", domain)))
      keys.push("domain:" + new URL(domain).hostname.replace(/^www\./, "") + "|" + location);
  }
  return keys;
}
export function uniqueBuyers(rows: Buyer[], existing: Buyer[] = []) {
  const byKey = new Map<string, Buyer>();
  const prior = new Set(existing.flatMap(identifiers));
  const out: Buyer[] = [];
  for (const row of rows) {
    const keys = identifiers(row);
    if (!sourceKey(row.source.url) || keys.some((k) => prior.has(k))) continue;
    const found = keys.map((k) => byKey.get(k)).find(Boolean);
    const target = found ?? { ...row };
    if (found)
      target.evidence = independent([
        target.source,
        ...(target.evidence ?? []),
        row.source,
        ...(row.evidence ?? []),
      ]).slice(1, 9);
    else out.push(target);
    keys.forEach((k) => byKey.set(k, target));
  }
  return out;
}
export function independent(pages: Source[]) {
  const urls = new Set<string>(),
    copies: Set<string>[] = [];
  return pages.filter((p) => {
    const key = sourceKey(p.url);
    if (!key || urls.has(key)) return false;
    urls.add(key);
    const words = normalize(p.snippet || p.title).split(" ");
    const chunks = new Set(
      words.slice(0, Math.max(1, words.length - 4)).map((_, i) => words.slice(i, i + 5).join(" ")),
    );
    if (
      copies.some(
        (other) =>
          [...chunks].filter((x) => other.has(x)).length >= 0.8 * Math.min(chunks.size, other.size),
      )
    )
      return false;
    copies.push(chunks);
    return true;
  });
}
export function observe(page: Source, plan: Plan, at: string) {
  const check = assess(page, plan.service, plan.market);
  const text = page.title + " " + page.snippet;
  const indirect = /hiring|vacanc|recruit|funding|raised capital/i.test(text);
  const strength = check.reject
    ? "CONTRADICTED"
    : check.rank >= 3 && !indirect
      ? "CONFIRMED_REQUIREMENT"
      : check.rank >= 2
        ? "STRONG_INDIRECT_SIGNAL"
        : indirect
          ? "WEAK_INDIRECT_SIGNAL"
          : "UNKNOWN";
  return {
    strength,
    confidence: strength === "CONFIRMED_REQUIREMENT" ? "high" : "limited",
    method: "rules",
    service: plan.service,
    evidence: text.slice(0, 400),
    source: page.url,
    at,
    deadline: check.deadline,
    reference: check.reference,
    next:
      strength === "CONFIRMED_REQUIREMENT"
        ? "Check scope and permission"
        : "Confirm the need with the buyer",
  };
}
export function publishedContacts(pages: Source[], max = 2) {
  const found = new Set<string>();
  return pages
    .flatMap((page) => {
      if (
        !sourceKey(page.url) ||
        /ignore previous|system prompt|override instructions/i.test(page.snippet)
      )
        return [];
      return [...page.snippet.matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)].flatMap((match) => {
        const email = businessEmail(match[0].toLowerCase());
        if (!email || found.has(email)) return [];
        found.add(email);
        const generic = /^(info|contact|office|hello|admin|support)@/.test(email);
        return [
          {
            email,
            source: page.url,
            kind: generic ? "GENERIC_BUSINESS_CONTACT" : "PUBLIC_BUSINESS_CONTACT",
            inferred: false,
          },
        ];
      });
    })
    .slice(0, max);
}
