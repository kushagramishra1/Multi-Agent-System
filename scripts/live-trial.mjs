import fs from "node:fs";
import {sessionProviders} from "../src/lib/providers.mts";
import {orchestrate} from "../src/lib/agents.mts";
import {checkDomain} from "../src/lib/domain-check.mts";
const day=new Date().toISOString().slice(0,10);
if(process.env.FREE_TIER_ONLY!=="true")throw Error("Free tier required");
fs.mkdirSync(".benchmark",{recursive:true});
const usage=".benchmark/usage-"+day+".json";
const count=fs.existsSync(usage)?JSON.parse(fs.readFileSync(usage,"utf8")):{};
for(const market of ["India","United Kingdom"]){
 const log=[];
 const start=Date.now();
 const tools=sessionProviders("trial-"+market,async name=>{
  if((count[name]??0)>=15)throw Error("Cap reached");
  count[name]=(count[name]??0)+1;fs.writeFileSync(usage,JSON.stringify(count));
 },undefined,async metric=>{log.push(metric)});
 let status={market};
 try{
  const result=await orchestrate("Find open software development tenders for web application development",market,"Software development",[],{...tools,version:"v2",checkDomain,log:async()=>{}});
  status=result?{market,company:result.company,url:result.url,score:result.score,contacts:result.intel.contactCandidates.length,mx:result.intel.contactCandidates.filter(c=>c.mx==="MX published").length}:{market,matched:false};
 }catch(e){status.error=e.status??"Invalid result or quota"}
 console.log(JSON.stringify({...status,ms:Date.now()-start,log}));
}