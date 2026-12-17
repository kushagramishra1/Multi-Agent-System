import test from "node:test";
import assert from "node:assert/strict";
import {metrics,checkSplit} from "../src/lib/evaluation.mts";
import {gates,priority,qualificationScoreFor,qualificationCriteria} from "../src/lib/qualification.mts";
import {parseFilters} from "../src/lib/filters.mts";
import {sourceKey} from "../src/lib/evidence.mts";
import {assess,normalize} from "../src/lib/signals.mts";
import {sessionProviders} from "../src/lib/providers.mts";
import {compose,ready} from "../src/lib/grounded.mts";
import {readFileSync} from "node:fs";
const reasons=qualificationCriteria.map(({id})=>({criterion:id,rating:4,evidence:"Example requires a software vendor",source:"https://example.org/"}));
test("V2 scores and band edges",()=>{
 for(const n of [0,2,4])assert.equal(qualificationScoreFor(Object.fromEntries(reasons.map(r=>[r.criterion,n])),"v2"),n*25);
 assert.equal(qualificationScoreFor({service_fit:4,requirement_evidence:3},"v2"),39);
 for(const n of [5,1.3,-1,NaN,null,"4"])assert.throws(()=>qualificationScoreFor({service_fit:n},"v2"));
 assert.deepEqual([39,40,59,60,79,80].map(priority),["Not relevant","Low priority","Low priority","Medium priority","Medium priority","High priority"]);
});
test("every gate applies independently",()=>{
 assert.deepEqual(gates(60,reasons,true,false),[]);
 for(const i of [0,1,2,5])assert.ok(gates(90,reasons.map((r,j)=>i===j?{...r,rating:1}:r),true,false).length);
 assert.equal(gates(59,[{...reasons[0],evidence:""}],false,true).length,7);
 assert.ok(!ready({status:"qualified",verified_until:"2000-01-01",verified_by:"x",gate_reasons:[]}));
});
test("reject unknown filters and unsafe sources",()=>{
 const valid={country:"India",industry:"Technology",companyType:"Startup",buyingIntent:"Outsourcing",service:"AI and machine learning",maxResults:10};
 assert.deepEqual(parseFilters(valid),valid);
 for(const invalid of [{tool:"send"},{industry:"<script>"},{maxResults:11},{service:"anything"}])assert.equal(parseFilters({...valid,...invalid}),null);
 for(const url of ["http://localhost/","https://127.1","http://[::1]","http://169.254.169.254","https://admin:pw@example.org"])assert.equal(sourceKey(url),null);
});
test("intent, expiry and company normalization",()=>{
 const check=snippet=>assess({title:"Opportunity",snippet},"Software development","India");
 assert.ok(check("RFP deadline 2020-01-01").reject);
 assert.ok(check("Canada software tender").reject);
 assert.equal(check("Hiring engineers").strength,"Weak");
 assert.equal(normalize("Example Pvt. Ltd."),"example");
});
test("reserve fallback attempts, coalesce and scope caches",async t=>{
 process.env.TAVILY_API_KEY="primary";
 process.env.EXA_API_KEY="fallback";
 process.env.EXA_FREE_ONLY_CONFIRMED="true";
 const calls=[];
 t.mock.method(globalThis,"fetch",async url=>url.includes("tavily")?new Response(null,{status:429}):Response.json({results:[{url:"https://example.org",title:"Example",text:"Example requests proposals"}]}));
 const session=user=>sessionProviders(user,async p=>{calls.push(p)});
 const search=()=>session("one").search({query:"UK"},"United Kingdom");
 await Promise.all([search(),search()]);await search();
 await session("two").search({query:"UK"},"United Kingdom");
 assert.deepEqual(calls,["Tavily","Exa","Tavily","Exa"]);
});
test("grounded copy uses approved choices only",async()=>{
 const lead={company_name:"Example",service:"Software development",score_reasons:reasons,intelligence:{pages:[{title:"Example",url:reasons[0].source,snippet:reasons[0].evidence}]}};
 for(const format of ["first-contact business email","LinkedIn message","Follow-up"]){
 const draft=await compose(async()=>({quote:0,benefit:1,invitation:1}),format,lead,[]);
 assert.ok(draft.body.includes(reasons[0].evidence));
 if(format.startsWith("first"))assert.ok(draft.body.trim().split(/\s+/).length>=80);
 }
 await assert.rejects(compose(async()=>({quote:99,benefit:1,invitation:0}),"Email",lead,[]));
});
test("unlabeled candidates have disjoint identities and fixed splits",()=>{
 const rows=JSON.parse(readFileSync("benchmark/candidates.json"));
 checkSplit(rows);
 assert.deepEqual(["development","validation","test"].map(s=>rows.filter(r=>r.split===s).length),[60,20,20]);
 assert.throws(()=>checkSplit([...rows,rows[0]]));
});
test("metrics include abstentions in accuracy and leave missing evidence audits null",()=>{
 const labels=[true,false,true,false,true].map((expectedRelevant,id)=>({id,expectedRelevant,expectedPriority:"Low priority",reviewer:"fixture",rationale:"fixture",excerpt:"fixture"}));
 const result=metrics(labels,[true,false,false,true,null].map((predicted,id)=>({predicted,id,calls:0,elapsedMs:1})));
 assert.equal(result.accuracy,.4);assert.equal(result.f1,.5);assert.equal(result.abstentionRate,.2);assert.equal(result.evidenceValidity,null);
});

test("strict live qualification keeps the selected page even with identical excerpts",async()=>{
 const {qualifyOpportunity}=await import("../src/lib/agents.mts");
 const pages=["a","b"].map(host=>({url:"https://"+host+".example.org",title:"Title",snippet:"Acme requires a software vendor"}));
 const research={intel:{pages},summary:"Acme",hypothesis:"Check fit"};
 const run=row=>qualifyOpportunity("Acme","Software development",research,{version:"v2",model:async()=>({ratings:[row],nextAction:"Check source"})});
 const row={criterion:"service_fit",rating:4,excerptId:1};
 const value=await run(row);
 assert.equal(value.reasons[0].source,pages[1].url);
 assert.equal(value.score,20);
 for(const bad of [{...row,excerptId:5},{...row,evidence:"Acme requires a software vendor"},{...row,excerptId:"0"}])await assert.rejects(run(bad));
});
