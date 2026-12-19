import { sourceKey, sourceMentionsCompany } from "./evidence.mts";
import type { Source, Tools } from "./agents.mts";

export const contactInstructions =
  "Include contactIndex (zero-based index in pages), person, role, email and phone. Select one public business contact for this buyer from one page. Prefer the procurement office, project enquiries or a founder, co-founder, CEO, CTO, CIO, IT head, engineering head, product head, procurement manager, agency owner or business owner, then a general business inbox or office phone. A shared mailbox does not require a named person or role. Copy fields exactly including punctuation. Never combine unrelated people and channels, guess addresses, or use personal details, third-party directory contacts, seller details or portal support. If no channel is published, prefer the buyer's own contact page. Leave missing fields empty.";

export function businessEmail(value?: string) {
  return value &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) &&
    !/@(gmail|hotmail|outlook|yahoo|icloud|protonmail)\./i.test(value) &&
    !/^no[-_.]?reply@/i.test(value)
    ? value
    : "";
}

function contactPage(page: Source) {
  return (
    /\b(contact us|contact details|contact information|business enquiries|supplier registration|get in touch|vendor registration)\b/i.test(
      page.title,
    ) ||
    /\/(contact(-us)?|contactus|enquiries|supplier-registration|vendor-registration)([./?#-]|$)/i.test(
      new URL(page.url).pathname,
    )
  );
}
function associated(company: string, page: Source) {
  return (
    Boolean(sourceKey(page.url)) &&
    sourceMentionsCompany(company, page.title, page.snippet, page.url) &&
    !/(^|\.)(linkedin\.com|facebook\.com|zoominfo\.com|rocketreach\.co|apollo\.io)$/i.test(
      new URL(page.url).hostname,
    )
  );
}

export async function contactPages(
  company: string,
  market: string,
  tools: Tools,
) {
  const pages = await tools.search(
    {
      purpose: "contact",
      query:
        '"' +
        company +
        '" official "contact us" procurement office business enquiries email phone',
    },
    market,
  );
  return pages
    .filter((page) => associated(company, page))
    .sort((a, b) => Number(contactPage(b)) - Number(contactPage(a)));
}

export function publicContact(
  company: string,
  pages: Source[],
  response: Record<string, unknown>,
) {
  const selected =
    typeof response.contactIndex === "number" &&
    Number.isInteger(response.contactIndex)
      ? pages[response.contactIndex]
      : undefined;
  const page = selected && associated(company, selected) ? selected : undefined;
  const text = page ? page.title + "\n" + page.snippet : "";
  const quote = (v: unknown) =>
    typeof v === "string" &&
    v.trim().length >= 2 &&
    v.length <= 160 &&
    text.includes(v.trim())
      ? v.trim()
      : "";
  const role = quote(response.role);
  const person = role ? quote(response.person) : "";
  const candidate = businessEmail(quote(response.email));
  const email =
    candidate &&
    text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)?.includes(candidate)
      ? candidate
      : "";
  const number = quote(response.phone);
  const phone =
    /^\+?[\d ()-]{7,28}$/.test(number) &&
    /^\d{7,15}$/.test(number.replace(/\D/g, "")) &&
    text
      .split(/\r?\n|[;|]/)
      .some(
        (line) =>
          line.includes(number) &&
          /\b(phone|office|tel|telephone|call|switchboard|landline)\b/i.test(
            line,
          ),
      )
      ? number
      : "";
  const route =
    page && (email || phone || contactPage(page))
      ? page
      : pages.find((p) => associated(company, p) && contactPage(p));
  const evidence = route || (person ? page : undefined);
  return {
    person,
    role,
    email,
    phone,
    contactSource:
      page && (person || email || phone) ? page.url : (route?.url ?? ""),
    contactPage: route && contactPage(route) ? route.url : "",
    contactEvidence: evidence ? evidence.title + "\n" + evidence.snippet : "",
  };
}

export async function rankedContacts(company:string,pages:Source[],response:Record<string,unknown>,
  check?: (domain:string)=>Promise<string>) {
  const selected=publicContact(company,pages,response);
  const candidates=pages.flatMap((page,contactIndex)=>{
    if(!associated(company,page))return [];
    const text=page.title+"\n"+page.snippet;
    const emails=text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)??[];
    return [...emails.slice(0,10),""].flatMap(email=>{
      const chosen=contactIndex===response.contactIndex && selected.email===email;
      if(email&&/\b(ignore (previous|all)|system prompt|portal support|third.party directory)\b/i.test(text))return [];
      const info=chosen?selected:publicContact(company,[page],{contactIndex:0,email});
      if(email&&!info.email || !hasRoute(info)&&!info.person)return [];
      const domain=info.email.split("@")[1]?.toLowerCase();
      const host=new URL(page.url).hostname.toLowerCase();
      const aligned=!!domain&&(host===domain||host.endsWith("."+domain));
      if(!chosen&&email&&(!aligned||! /^(procurement|tenders?|bids?|business|info|contact|enquiries|partners?|sales|office)@/i.test(email)))return [];
      const supported=!!info.person&&!!info.role&&text.split(/[;|\n]/).some(line=>
        line.includes(info.person)&&line.includes(info.role)&&(!email||line.includes(email)));
      const priority=(aligned?4:0)+(/^(procurement|bids?|tenders?)@/i.test(email)?3:0)+
        (supported?3:0)+(chosen?1:0)+(info.email||info.phone?2:0);
      return [{...info,person:supported?info.person:"",role:supported?info.role:"",
        aligned,supported,priority,domain}];
    });
  }).sort((a,b)=>b.priority-a.priority);
  const seen=new Set<string>();
  const lookups=new Map<string,Promise<string>>();
  const unique=candidates.filter(c=>{
    const key=(c.email||c.phone.replace(/\D/g,"")||c.contactPage||c.person).toLowerCase();
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).slice(0,5);
  const contactCandidates=await Promise.all(unique.map(async c=>{
    if(c.domain&&check&&!lookups.has(c.domain))lookups.set(c.domain,check(c.domain).catch(()=>"MX unconfirmed"));
    return {...c,mx:c.domain?await lookups.get(c.domain)??"MX unchecked":"",checkedAt:new Date().toISOString()};
  }));
  const primary=contactCandidates[0];
  return {...(primary?{person:primary.person,role:primary.role,email:primary.email,phone:primary.phone,
    contactSource:primary.contactSource,contactPage:primary.contactPage,contactEvidence:primary.contactEvidence}:publicContact(company,pages,{})),contactCandidates};
}

export type Contact = Partial<ReturnType<typeof publicContact>> & {
  contactCandidates?:Awaited<ReturnType<typeof rankedContacts>>["contactCandidates"];
};
export function hasRoute(info?: Contact) {
  return Boolean(info?.email || info?.phone || info?.contactPage);
}

export function displayContact(
  info?: Contact,
  event?: { kind: string; detail: string },
): Contact & { verified?: boolean; rejected?: boolean; detail?: string } {
  if (event?.kind === "Contact rejected") return { rejected: true };
  if (event?.kind === "Contact verified") {
    const field = (label: string) =>
      event.detail
        .split(" | ")
        .find((entry) => entry.startsWith(label + " - "))
        ?.slice(label.length + 3) || "";
    const channel = field("Business contact");
    const email = businessEmail(channel);
    const contactPage = sourceKey(channel) ? channel : "";
    return {
      person: field("Professional name"),
      role: field("Role"),
      email,
      contactPage,
      phone: !email && !contactPage ? channel : "",
      contactSource: field("Source"),
      verified: true,
      detail: event.detail,
    };
  }
  return { ...info, verified: false };
}
