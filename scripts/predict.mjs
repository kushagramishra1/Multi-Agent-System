// Run privately after independent review. Never pass labels or reviewer notes to a provider.
import fs from "node:fs";
import {createHash} from "node:crypto";
import {sessionProviders} from "../src/lib/providers.mts";
import {orchestrate} from "../src/lib/agents.mts";
import {qualificationScoreFor,gates} from "../src/lib/qualification.mts";
import {checkSplit} from "../src/lib/evaluation.mts";
import {normalize} from "../src/lib/signals.mts";
import {services} from "../src/lib/services.ts";
const [split,experiment]=process.argv.slice(2);
if(!["development","validation","test"].includes(split)||!["A","B","C","D"].includes(experiment))throw Error("Specify split and A/B/C/D");
const load=file=>JSON.parse(fs.readFileSync(file,"utf8"));
const filename=exp=>".benchmark/"+split+"-"+exp+".json";
const labels=load(fs.existsSync(".benchmark/review-validated.json")?".benchmark/review-validated.json":".benchmark/review.json");
checkSplit(labels);
const benchmark=load("benchmark/candidates.json");
const rows=benchmark.filter(r=>r.split===split);
if(labels.length!==benchmark.length||benchmark.some(r=>!labels.some(l=>l.id===r.id&&l.split===r.split&&l.url===r.url&&l.reviewer&&l.rationale&&typeof l.expectedRelevant==="boolean"&&l.expectedPriority)))throw Error("Complete and freeze independent review first");
const service=process.env.BENCHMARK_SERVICE||"Software development";
if(!services.includes(service))throw Error("Unsupported scope");
const env=process.env;
env.SEARCH_PROVIDER=experiment==="D"?env.BEST_RESEARCH_PROVIDER:experiment==="C"?"exa":"tavily";
env.LLM_PROVIDER=experiment==="D"?"groq":"gemini";
env.LLM_FALLBACK_PROVIDER=env.SEARCH_FALLBACK_PROVIDER="";
if(!["tavily","exa"].includes(env.SEARCH_PROVIDER)||![env.LLM_PROVIDER,env.SEARCH_PROVIDER].every(p=>env[p.toUpperCase()+"_API_KEY"]))throw Error("Missing configured provider");
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const file=filename(experiment);
const results=fs.existsSync(file)?load(file):[];
const day=".benchmark/usage-"+new Date().toISOString().slice(0,10)+".json";
const usage=fs.existsSync(day)?load(day):{};
const reserve=async name=>{
 if((usage[name]??0)>=15)throw Error("Daily benchmark limit reached");
 usage[name]=(usage[name]??0)+1;
 fs.writeFileSync(day,JSON.stringify(usage));
};
for(const {id,company,title} of rows){
 if(results.some(p=>p.id===id))continue;
 const start=Date.now();
 let calls=0;
 const provider=sessionProviders("evaluation",async name=>{await reserve(name);calls++});
 const search=async(q,market)=>{
  const key=".benchmark/"+digest([env.SEARCH_PROVIDER,q,market])+".json";
  if(fs.existsSync(key))return load(key);
  const data=await provider.search(q,market);
  fs.writeFileSync(key,JSON.stringify(data));return data;
 };
 let reasons=null;
 if(experiment==="B"){
  const baseline=load(filename("A")).find(r=>r.id===id);
  if(!baseline||baseline.service!==service)throw Error("Complete A for this scope first");
  reasons=baseline.reasons;
 }else{
  const result=await orchestrate((company+" "+title).slice(0,175),"United Kingdom",service,[],{
    search,model:provider.model,log:async()=>{},version:experiment==="A"?"v1":"v2"
  });
  if(result&&normalize(result.company)===normalize(company))reasons=result.reasons;
 }
 const score=reasons?qualificationScoreFor(Object.fromEntries(reasons.map(r=>[r.criterion,r.rating])),experiment==="A"?"v1":"v2"):null;
 // Predict relevance before owner identity approval. Never draft from benchmark rows.
 const predicted=reasons?gates(score,reasons,true,false).length===0:null;
 results.push({id,service,reasons,score,predicted,calls,elapsedMs:Date.now()-start});
 fs.writeFileSync(file,JSON.stringify(results,null,2));
}
