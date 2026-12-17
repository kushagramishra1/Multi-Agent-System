// Known-notice retrieval only. Never send review labels, URLs or private data.
import fs from "node:fs";
import { sessionProviders, providers } from "../src/lib/providers.mts";
import { sourceKey } from "../src/lib/evidence.mts";
import { normalize } from "../src/lib/signals.mts";

const env=process.env;
const names=["Tavily","Exa"];
env.SEARCH_FALLBACK_PROVIDER="";
for(const name of names){
  env.SEARCH_PROVIDER=name;
  if(providers().search!==name) throw Error("Check free-only configuration for "+name);
}
const load=file=>JSON.parse(fs.readFileSync(file,"utf8"));
const dev=load("benchmark/candidates.json").filter(r=>r.split==="development");
const rows=[true,false].flatMap(flag=>dev.filter(r=>r.digital===flag).slice(0,5));
fs.mkdirSync(".benchmark",{recursive:true});
const day=".benchmark/usage-"+new Date().toISOString().slice(0,10)+".json";
const usage=fs.existsSync(day)?load(day):{};
if(names.some(n=>(usage[n]??0)+rows.length>15)) throw Error("Insufficient daily benchmark quota");
const reserve=async name=>{
  usage[name]=(usage[name]??0)+1;
  fs.writeFileSync(day,JSON.stringify(usage));
};
const stats=Object.fromEntries(names.map(name=>[name,{queries:0,noticeHits:0,buyerMentions:0,totalMs:0}]));
for(const {id,company,title,url} of rows){
  const query=(company+" "+title).slice(0,175);
  for(const name of names){
    env.SEARCH_PROVIDER=name;
    const start=Date.now();
    const pages=await sessionProviders("compare-"+id,reserve).search({query},"United Kingdom");
    const s=stats[name];
    s.totalMs+=Date.now()-start;
    s.queries++;
    s.noticeHits+=Number(pages.some(p=>sourceKey(p.url)===sourceKey(url)));
    s.buyerMentions+=Number(pages.some(p=>normalize(p.title+" "+p.snippet).includes(normalize(company))));
  }
}
console.log(JSON.stringify(stats,null,2));
