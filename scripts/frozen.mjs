import fs from "node:fs";
import {createHash} from "node:crypto";
import {checkSplit,metrics} from "../src/lib/evaluation.mts";
import {qualificationScoreFor,gates} from "../src/lib/qualification.mts";
import {qualifyOpportunity} from "../src/lib/agents.mts";
import {sessionProviders} from "../src/lib/providers.mts";

const read=f=>JSON.parse(fs.readFileSync(f,"utf8"));
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const rows=read("benchmark/candidates.json");
checkSplit(rows);
const splits=["development","validation","test"];
const fingerprint={version:"UK-2026-12-18-v1",sha256:hash(rows),splits:Object.fromEntries(splits.map(split=>[split,rows.filter(r=>r.split===split).map(r=>r.id)]))};
if(rows.length!==100||rows.some(r=>!r.excerpt.trim()||!r.company.trim()||!r.url.endsWith("/"+r.id)||!splits.includes(r.split))||
 splits.some((s,i)=>fingerprint.splits[s].length!==[60,20,20][i]))throw Error("Evidence audit failed");
const [op="audit",split]=process.argv.slice(2);
const manifest="benchmark/frozen-v1.json";
if(op==="freeze")fs.writeFileSync(manifest,JSON.stringify(fingerprint,null,2)+"\n",{flag:"wx"});
if(hash(read(manifest))!==hash(fingerprint))throw Error("Frozen evidence changed");
console.log(fingerprint.version,rows.length,"distinct records",rows.filter(r=>r.deadline&&r.deadline.slice(0,10)<"2026-12-18").length,"past deadline");
if(["freeze","audit"].includes(op))process.exit(0);
if(!splits.includes(split))throw Error("Choose split");
fs.mkdirSync(".benchmark",{recursive:true});
const batch=rows.filter(r=>r.split===split);
const path=".benchmark/frozen-v1-"+split+".json";
const records=fs.existsSync(path)?read(path):[];
if(op==="rate"){
 if(process.env.FREE_TIER_ONLY!=="true")throw Error("Require free tier");
 process.env.LLM_PROVIDER="Gemini";process.env.LLM_FALLBACK_PROVIDER="";
 const usage=".benchmark/usage-"+new Date().toISOString().slice(0,10)+".json";
 const counts=fs.existsSync(usage)?read(usage):{};
 for(const r of batch){
  if(records.some(p=>p.id===r.id))continue;
  if(counts.Gemini>=15)break;
  let calls=0;
  const tools=sessionProviders(r.id,async name=>{
   if(name!=="Gemini"||(counts[name]??0)>=15)throw Error("Daily limit reached");
   calls++;counts[name]=(counts[name]??0)+1;fs.writeFileSync(usage,JSON.stringify(counts));
  });
  const started=Date.now();
  const pages=[{url:r.url,title:r.title,snippet:r.excerpt}];
  const result=await qualifyOpportunity(r.company,"Software development",{summary:r.title,hypothesis:"Check the public requirement",intel:{pages}}, {...tools,version:"v2"});
  records.push({id:r.id,sha256:hash(r),reasons:result.reasons,calls,elapsedMs:Date.now()-started});
  fs.writeFileSync(path,JSON.stringify(records,null,2));
 }
 console.log(records.length,"rated");process.exit(0);
}
if(op!=="compare")throw Error("Unknown operation");
const labels=read(".benchmark/review-validated.json");
checkSplit(labels);
if(labels.length!==rows.length||rows.some(r=>!labels.some(l=>l.id===r.id&&["company","ocid","buyerId","title","excerpt","url","published","deadline","split"].every(k=>r[k]===l[k]))))throw Error("Label mismatch");
if(records.length!==batch.length||batch.some(r=>!records.some(p=>p.id===r.id&&p.sha256===hash(r))))throw Error("Incomplete frozen predictions");
const truth=labels.filter(r=>r.split===split);
const reports={};
for(const version of ["v1","v2"]){
 const predictions=records.map(({id,reasons,calls,elapsedMs})=>{
  const score=qualificationScoreFor(Object.fromEntries(reasons.map(r=>[r.criterion,r.rating])),version);
  return {id,calls,elapsedMs,predicted:!gates(score,reasons,true,false).length};
 });
 const result=metrics(truth,predictions);
 if(split==="test")delete result.errors;
 else result.errors=result.errors.map(id=>({id,type:truth.find(r=>r.id===id).expectedRelevant?"FN":"FP"}));
 reports[version]=result;
}
if(split==="test")fs.writeFileSync(".benchmark/test-v1-report.json",JSON.stringify(reports),{flag:"wx"});
console.log(JSON.stringify(reports,null,2));