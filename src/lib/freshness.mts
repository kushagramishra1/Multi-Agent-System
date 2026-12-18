import {sourceKey} from "./evidence.mts";
import {closingDate} from "./signals.mts";
import type {Source} from "./agents.mts";

export function checkNotice(url:string,signal:string,deadline:string,pages:Source[],day=new Date().toISOString().slice(0,10)){
 const page=pages.find(p=>sourceKey(url)&&sourceKey(p.url)===sourceKey(url));
 if(!page)return "Source unavailable in search";
 const text=page.title+" "+page.snippet;
 if(/\b(expired|cancelled|canceled|withdrawn|closed for bids|award notice|contract awarded|bidding closed|no longer accepting|submissions closed)\b/i.test(text))return "Closed or withdrawn";
 const current=closingDate(text);
 if((current&&current<=day)||(deadline&&deadline.slice(0,10)<=day))return "Deadline reached";
 if(deadline&&current!==deadline.slice(0,10))return "Recheck deadline or amendment";
 if(!signal||signal.length<8||!text.includes(signal)||/\b(amendment|corrigendum|revised scope|superseded)\b/i.test(text))return "Requirement changed or unconfirmed";
 return "Current excerpt";
}