import type {Source} from "./agents.mts";
import {markets,services} from "./services.ts";

export const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()
  .replace(/( (pvt|limited|ltd|private|llc|inc|plc|corp))+$/,"");
const matches=[/\b(ai|ml|rag|chatbot|llm|machine learning|artificial intelligence)\b/i,
  /software|application|portal|web|saas|development|platform/i,
  /cloud|moderni[sz]|transformation|consulting|integration/i,/automat|processing|workflow/i,/partner|outsourc|white.label|maintenance/i];
export function assess(source:Source,service:string,market:string){
  const text=source.title+" "+source.snippet;
  const deadline=text.match(/(?:deadline|closing date|due by|closes)\s*:?\s*(\d{4}-\d\d-\d\d|\d{1,2} [a-z]+ \d{4})/i)?.[1];
  const expired=!!deadline&&Date.parse(deadline)+86400000<=Date.now()||/\b(expired|closed for bids|contract awarded|cancelled|no longer accepting|submissions closed)\b/i.test(text);
  const reference=text.match(/\b(?:rfp|tender|notice)\s*(?:no\.?|id|ref|#|:)\s*([\w/-]{5,})/i)?.[1]?.toLowerCase();
  const strength=/\b(rfp|tender|invites bids|request for proposals?|seeking to outsource|outsourcing requirement)\b/i.test(text)?4:
    /(?:seeks?|seeking|requests?|requires?|looking for|needs?).{0,65}(vendor|provider|partner|supplie|agency)/i.test(text)?3:
    /project|launch|expan|initiative/i.test(text)?2:/hiring|vacancy|recruit/i.test(text)?1:0;
  const conflict=markets.slice(1).some(m=>text.toLowerCase().includes(m.toLowerCase()))&&market!=="Any market"&&!text.toLowerCase().includes(market.toLowerCase());
  const irrelevant=matches.some(r=>r.test(text))&&!matches[services.findIndex(s=>s===service)]?.test(text);
  const reject=expired||conflict||irrelevant||/we (offer|provide|sell)|top \d+ agencies|company directory|hire our|ignore previous instructions/i.test(text);
  return {reject,reference,expired,strength:["Insufficient","Weak","Moderate","Strong","Very strong"][strength],rank:strength};
}
export function rankSource(s:Source){
  const trusted=/\.(gov|gov\.uk|gov\.in|nic\.in|gov\.au)$/i.test(new URL(s.url).hostname);
  const fresh=s.pageAge&&Date.parse(s.pageAge)>Date.now()-90*86400000;
  return assess(s,"","Any market").rank*4+Number(trusted)*2+Number(!!fresh);
}

export function corroboration(company:string,pages:Source[],service:string,market:string){
  const hosts=new Set<string>();
  let contradiction="";
  for(const page of pages){
    if(!normalize(page.title+" "+page.snippet).includes(normalize(company)))continue;
    const check=assess(page,service,market);
    if(check.expired) contradiction=page.url;
    if(!check.reject && check.rank>=3)hosts.add(new URL(page.url).hostname.replace(/^www\./,""));
  }
  return {contradiction,support:hosts.size>1?"Multiple domains mention demand":hosts.size?"Single domain":"No corroborating demand"};
}
