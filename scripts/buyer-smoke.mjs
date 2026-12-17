// Local only. Uses the application agents without writing to a CRM or sending mail.
import fs from "node:fs";
import {filterInstructions,parseFilters} from "../src/lib/filters.mts";
import {sessionProviders,ProviderError} from "../src/lib/providers.mts";
import {discoverLeads,qualifyOpportunity} from "../src/lib/agents.mts";
import {compose} from "../src/lib/grounded.mts";
import {qualificationScoreFor} from "../src/lib/qualification.mts";
import {assess} from "../src/lib/signals.mts";

const prompts=[
  "Find Indian startups looking for external AI development partners.",
  "Find healthcare companies in India with active workflow automation requirements.",
  "Find UK SaaS companies seeking outsourced software development teams.",
  "Find UAE manufacturing companies requiring digital transformation or process automation.",
  "Find software agencies seeking white-label development partnerships.",
  "Find educational institutions with active AI or software implementation tenders.",
  "Find companies with currently open RFPs for web or mobile application development.",
];
const day=new Date().toISOString().slice(0,10);
fs.mkdirSync(".benchmark",{recursive:true});
const path=".benchmark/usage-"+day+".json";
const usage=fs.existsSync(path)?JSON.parse(fs.readFileSync(path,"utf8")):{};
const reserve=async name=>{
  if((usage[name]??0)>=15) throw new ProviderError(429,"Local allowance exhausted");
  usage[name]=(usage[name]??0)+1;
  fs.writeFileSync(path,JSON.stringify(usage));
};
const env=process.env;
env.LLM_FALLBACK_PROVIDER="";
env.SEARCH_PROVIDER="Tavily";
env.SEARCH_FALLBACK_PROVIDER="Exa";
const report=".benchmark/buyer-smoke-"+day+".json";
const records=fs.existsSync(report)?JSON.parse(fs.readFileSync(report,"utf8")):{};
async function measure(id,name,run){
  if(records[id])return;
  env.LLM_PROVIDER=name;
  const start=Date.now();
  const calls=[];
  const tools=sessionProviders(id,async provider=>{await reserve(provider);calls.push(provider)});
  const result={calls};
  try{await run({...tools,version:"v2",log:async()=>{}},result)}
  catch(error){result.error=error instanceof ProviderError?error.status:"invalid output"}
  result.ms=Date.now()-start;
  records[id]=result;
  fs.writeFileSync(report,JSON.stringify(records,null,2));
  console.log(id,calls,result.ms,result.error??"OK");
}
for(const name of ["Gemini","Groq"]){
  await measure("fixture-"+name,name,async (tools,result)=>{
    const company="Fixture College", service="Software development";
    const snippet="Fixture College invites bids for a web application with annual maintenance and integration. Deadline 2099-12-01.";
    const pages=[{url:"https://college.example.org/",title:"Fixture College tender",snippet}];
    const q=await qualifyOpportunity(company,service,{summary:snippet,hypothesis:"Confirm delivery scope",intel:{pages}},tools);
    result.v2=q.score;
    result.v1=qualificationScoreFor(Object.fromEntries(q.reasons.map(r=>[r.criterion,r.rating])));
    const draft=await compose(tools.model,"first-contact business email",{company_name:company,service,
      score_reasons:[{criterion:"requirement_evidence",rating:4,source:pages[0].url,evidence:snippet}],intelligence:{pages}},[]);
    result.words=draft.body.trim().split(/\s+/).length;
  });
}
for(const [i,prompt] of prompts.entries()){
  await measure(String(i+1),i%2?"Groq":"Gemini",async (tools,result)=>{
    const f=parseFilters(await tools.model(filterInstructions,{prompt}));
    if(!f)throw Error("Invalid filters");
    result.filters=f;
    const query=[prompt,f.industry,f.companyType,f.buyingIntent==="Any intent"?"":f.buyingIntent].filter(Boolean).join(" ");
    const {sources,buyers}=await discoverLeads(query,f.country,f.service,[],tools,[],3);
    result.sources=sources.map(s=>({...s,...assess(s,f.service,f.country)}));
    result.buyers=buyers.map(b=>({company:b.company,signal:b.signal,url:b.source.url}));
  });
}
