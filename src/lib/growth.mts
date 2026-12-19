import type { Source } from "./agents.mts";
export type Sector = "private" | "government";
export type Options = { sector: Sector | "both"; share: number | null; target: number; strict: boolean };
export function options(value: Partial<Options> = {}): Options {
  return {
    sector: value.sector === "private" || value.sector === "government" ? value.sector : "both",
    share: value.share === null ? null : Number.isInteger(value.share) ? Math.min(90, Math.max(10, value.share!)) : 70,
    target: [5, 10, 20].includes(value.target!) ? value.target! : 5,
    strict: value.strict === true,
  };
}
export function plan(o: Options, total: number): [Options["sector"], number][] {
  if (o.sector !== "both" || o.share === null) return [[o.sector, total]];
  const n = Math.max(1, Math.min(total - 1, Math.round((total * o.share) / 100)));
  return [
    ["private", n],
    ["government", total - n],
  ];
}
export function sectorOf(s: Source): Sector {
  return /(?:^|\.)(gov(?:\.[a-z]{2})?|nic\.in|mil|govt\.nz)$/i.test(new URL(s.url).hostname) ||
    /\b(government of|public sector|municipal|city of|public university|ministry of|district council|state department|NHS|public authority|public hospital)\b/i.test(
      s.title + " " + s.snippet,
    )
    ? "government"
    : "private";
}
export function matchesSector(source: Source, sector: Options["sector"]) {
  return sector === "both" || sectorOf(source) === sector;
}

export function sectorQuery(topic: string, sector: Options["sector"], batch = 0) {
  if (sector === "both") {
    const terms = [
      '("seeking a vendor" OR "request for proposal" OR "looking for a partner")',
      "invitation to submit proposals",
      "seeking an implementation partner",
      "request for quotation",
      "looking for a service provider",
      "supplier registration opportunities",
      "seeking proposals from qualified vendors",
      "outsourcing requirements",
      "expression of interest",
      "accepting bids for services",
    ];
    return (terms[batch % terms.length] + " " + topic).slice(0, 400);
  }
  const intent =
    sector === "government"
      ? '(government OR municipality OR "public university") (tender OR "invites bids" OR RFP)'
      : '("seeking a vendor" OR "looking for" OR "outsource" OR "vendor onboarding" OR "implementation partner" OR "private RFP" OR "expanding" OR "hiring") (company OR startup) -site:gov.in -site:gov -tender';
  if (batch > 0) {
    const alternatives =
      sector === "government"
        ? [
            "public university supplier invitation",
            "public sector tender documents",
            "municipal procurement bid notice",
            "government vendor empanelment",
            "public institution RFP",
            "ministry request for proposal",
            "government hospital request for quotation",
            "public agency open vendor applications",
            "public utility technology procurement",
          ]
        : [
            "startup seeking external development partner",
            "company vendor onboarding redesign implementation",
            "private company request for proposals",
            "business expansion digital transformation seeking consultants",
            "outsourcing requirements service provider wanted",
            "startup hiring contract agency partner",
            "company seeking AI automation implementation provider",
            "commercial website redesign vendor proposals",
            "enterprise supplier onboarding software outsourcing",
          ];
    const focus = alternatives[(batch - 1) % alternatives.length];
    return (
      focus +
      " " +
      topic +
      (sector === "private" ? " -tender -site:gov.in -site:gov" : "")
    ).slice(0, 400);
  }
  return intent + " " + topic.slice(0, 399 - intent.length);
}
