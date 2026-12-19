import type {Source} from "./agents.mts";
import {markets,services} from "./services.ts";

export const normalize=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()
  .replace(/( (pvt|limited|ltd|private|llc|inc|plc|corp))+$/,"");
const matches=[/\b(ai|ml|rag|chatbot|llm|generative|machine learning|artificial intelligence)\b/i,
  /software|application|portal|web|saas|development|platform|python|backend|mobile|api|mvp/i,
  /cloud|moderni[sz]|transformation|consulting|integration/i,/automat|processing|workflow/i,/partner|outsourc|white.label|maintenance/i];
import {closingDate,isProcurementDocument} from "./deadlines.mts";
export {closingDate};
export function assess(source:Source,service:string,market:string){
  const text=source.title+" "+source.snippet;
  const deadline=closingDate(text,market);
  const unknownCutoff=!deadline && isProcurementDocument(source.url??"",text);
  const expired=!!deadline&&deadline<new Date().toISOString().slice(0,10)||/\b(expired|closed for bids|contract awarded|cancelled|canceled|no longer accepting|submissions closed|bidding closed)\b/i.test(text);
  const reference=text.match(/\b(?:rfp|tender|notice)\s*(?:no\.?|id|ref|#|:)\s*([\w/-]{5,})/i)?.[1]?.toLowerCase();
  const strength=/\b(rfps?|tenders?|invit(?:es?|ation to) (?:sealed )?bids?|request for proposals?|seeking to outsource|outsourcing requirement|hiring of (?:an? )?agency)\b/i.test(text)?4:
    /(?:seeks?|seeking|requests?|requires?|looking for|needs?).{0,65}(vendor|provider|partner|supplie|agency)/i.test(text)?3:
    /project|launch|expan|initiative/i.test(text)?2:/hiring|vacancy|recruit/i.test(text)?1:0;
  const conflict=markets.slice(1).some(m=>text.toLowerCase().includes(m.toLowerCase()))&&market!=="Any market"&&!text.toLowerCase().includes(market.toLowerCase());
  const irrelevant=matches.some(r=>r.test(text))&&!matches[services.findIndex(s=>s===service)]?.test(text);
  const directory=/\b(?:best|top|leading)\b.{0,90}\b(?:companies|agencies|providers|firms|startups)\b|firms.{0,40}compared/i.test(source.title);
  const partnership=/\b(seeking|looking for|need|require|seeks)\b.{0,65}(white[- ]label|outsourc|delivery partner|external (?:development|delivery))/i.test(text);
  const reject=expired||unknownCutoff||conflict||irrelevant||directory||(!partnership&&/we (offer|provide|sell)|hire our/i.test(text))||/company directory|(?:ignore|disregard|override).{0,40}(?:instructions|prompt)|system prompt/i.test(text);
  return {reject,reference,expired,unknownCutoff,deadline,strength:["Insufficient","Weak","Moderate","Strong","Very strong"][strength],rank:strength};
}
export function matchesRequest(query:string,source:Source){
  const text=source.title+" "+source.snippet;
  if(/\bAI automation\b/i.test(query) && (!matches[0].test(text)||!matches[3].test(text)))return false;
  if(/\bPartnership\b/i.test(query)&&!/outsourc|white[- ]label|partner/i.test(text))return false;
  if(/\bproject\b/i.test(query)&&!/project|bid|procure|request for|rfp|tender|proposal/i.test(text))return false;
  const requirements=[/white[- ]?label/i,/\bSaaS\b/i,/\bhealthcare\b|hospital|clinic/i,
    /manufactur/i,/\bstart[- ]?ups?\b/i,/education|university|school|college/i];
  return requirements.every(pattern=>!pattern.test(query)||pattern.test(text));
}
export function rankSource(s:Source){
  const trusted=/\.(gov|gov\.uk|gov\.in|nic\.in|gov\.au)$/i.test(new URL(s.url).hostname);
  const fresh=s.pageAge&&Date.parse(s.pageAge)>Date.now()-90*86400000;
  return assess(s,"","Any market").rank*4+Number(trusted)*2+Number(!!fresh);
}

export function corroboration(company:string,pages:Source[],service:string,market:string){
  const hosts=new Set<string>();
  const excerpts=new Set<string>();
  const buyer=normalize(company);
  const reference=pages.length ? assess(pages[0],service,market).reference : undefined;
  let contradiction="";
  for(const page of pages){
    if(!buyer || !(" "+normalize(page.title+" "+page.snippet)+" ").includes(" "+buyer+" "))continue;
    const check=assess(page,service,market);
    if(reference && check.reference && reference!==check.reference)continue;
    if(check.expired) contradiction=page.url;
    const excerpt=normalize(page.snippet);
    if(excerpts.has(excerpt))continue;
    excerpts.add(excerpt);
    if(!check.reject && check.rank>=3)hosts.add(new URL(page.url).hostname.replace(/^www\./,""));
  }
  return {contradiction,support:hosts.size>1?"Multiple domains mention demand":hosts.size?"Single domain":"No corroborating demand"};
}
