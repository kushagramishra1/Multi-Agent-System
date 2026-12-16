import {markets,services,type Market,type Service} from "./services.ts";
export const intents=["Outsourcing","RFP or tender","Technology partner","Expansion","Any intent"] as const;
export type Filters={country:Market;industry:string;companyType:string;service:Service;buyingIntent:typeof intents[number];maxResults:number};
export function parseFilters(value:unknown){
  if(!value||typeof value!=="object"||Object.keys(value).sort().join()!=="buyingIntent,companyType,country,industry,maxResults,service")return null;
  const f=value as Filters;
  return markets.includes(f.country)&&services.includes(f.service)&&intents.includes(f.buyingIntent)
    &&[f.industry,f.companyType].every(s=>typeof s==="string"&&/^[\p{L}\p{N} &.-]{0,40}$/u.test(s))
    &&Number.isInteger(f.maxResults)&&f.maxResults>0&&f.maxResults<=10?f:null;
}
