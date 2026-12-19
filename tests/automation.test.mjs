import test from "node:test";
import assert from "node:assert/strict";
import {dailyReport} from "../src/lib/report.mts";
import {sessionProviders} from "../src/lib/providers.mts";

test("scheduled discovery requests recent results and never falls back without consent",async t=>{
  Object.assign(process.env,{SEARCH_PROVIDER:"tavily",SEARCH_FALLBACK_PROVIDER:"exa",
    EXA_FREE_ONLY_CONFIRMED:"true",EXA_API_KEY:"fixture",TAVILY_API_KEY:"fixture",FREE_TIER_ONLY:"true"});
  const sent=[],reserved=[];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    sent.push([url,JSON.parse(init.body)]);
    return Response.json({results:[]});
  });
  const search={query:"software tender",discovery:{topic:"software",service:"Software development"}};
  const tools=sessionProviders("campaign",async name=>{reserved.push(name)},["Tavily"]);
  await tools.search(search,"India");
  assert.deepEqual(reserved,["Tavily"]);
  assert.equal(sent.length,1);
  assert.equal(sent[0][1].start_date,new Date(Date.now()-30*86400000).toISOString().slice(0,10));
  await assert.rejects(tools.model("test",{}),/unavailable/);
  const blocked=sessionProviders("campaign",async()=>assert.fail(),[]);
  await assert.rejects(blocked.search(search,"India"),/unavailable/);
  assert.equal(sent.length,1);
});

test("daily reporting attributes later outcomes to the originating campaign and separates cost from attempts",()=>{
  const events=[
    ["01","Campaign run","India / software",null,"a"],
    ["01","Campaign lead","Example","1","a"],
    ["02","Provider attempt","Tavily",null,"a"],
    ["02","Expense","Provider - Gemini | receipt",null,null,25],
    ["02","Positive reply","Interested","1"],
    ["03","Won","Later","1"]
  ].map(([day,kind,detail,lead_id,campaign_id,amount])=>({
    created_at:"2026-12-"+day+"T10:00:00Z",kind,detail,lead_id,campaign_id,amount
  }));
  const lead={id:"1",company_name:"Example",discovered_at:"2026-12-01",source_url:"https://example.org",
    lead_score:90,status:"qualified",gate_reasons:[],verified_until:"2026-12-10"};
  const report=dailyReport("2026-12-02",[lead],events).text;
  assert.match(report,/India \/ software .*attempts 1 .*replies 1 .*wins 0/);
  assert.match(report,/Tavily .*attempts 1 .*cost unreported/);
  assert.match(report,/Gemini .*attempts 0 .*cost 25.00/);
  assert.doesNotMatch(report,/High .*Example/);
  assert.match(dailyReport("2026-12-02",[{...lead,verified_by:"owner"}],events).text,/High .*Example/);
});

test("proposal and call plan use a cited requirement, never the hypothesis",async()=>{
  const {compose}=await import("../src/lib/grounded.mts");
  const evidence="Example requests a portal",source="https://example.org/notice";
  const lead={company_name:"Example",service:"Software development",
    score_reasons:[{criterion:"requirement_evidence",rating:3,source,evidence}],
    intelligence:{pages:[{title:"Example",snippet:evidence,url:source}]}};
  const choose=async()=>({quote:0,benefit:0,invitation:0});
  for(const format of ["Proposal outline","Discovery call talking points"]){
    const draft=await compose(choose,format,lead,[]);
    assert.ok(draft.body.includes(source)&&draft.body.includes(evidence));
    assert.match(draft.body,format.startsWith("Proposal")?/Dependencies and assumptions/:/Discovery agenda/);
  }
  lead.score_reasons[0].criterion="service_fit";
  await assert.rejects(compose(choose,"Proposal outline",lead,[]));
});

test("filter review supports Indian cities and bounded dates, rejects injected operations",async()=>{
 const {parseFilters}=await import("../src/lib/filters.mts");
 const base={companyType:"Startup",industry:"Technology",country:"India",service:"AI and machine learning",buyingIntent:"Technology partner",maxResults:50,freshnessDays:30,opportunityType:"Partnership"};
 for(const location of ["Mumbai","Pune","Bengaluru","Hyderabad","Delhi NCR","Ahmedabad","Chennai"])
   assert.equal(parseFilters({...base,location}).location,location);
 assert.equal(parseFilters({...base,freshnessDays:999}),null);
 assert.equal(parseFilters({...base,send:true}),null);
});

test("30-day reporting uses activity, caps conversion by distinct sent buyers and excludes future events",async()=>{
 const {businessReport}=await import("../src/lib/report.mts");
 const leads=[{id:"a",company_name:"Example",status:"won",discovered_at:"2026-12-02",source_url:"https://example.org",intelligence:{market:"India"}}];
 const events=["Sent","Positive reply","Positive reply","Won","Revenue","Meeting"].map((kind,i)=>({kind,lead_id:"a",created_at:i===5?"2026-12-25":"2026-12-12",amount:kind==="Revenue"?100:null}));
 const output=businessReport("2026-12-17",leads,events);
 assert.match(output,/India .*100.0%/);
 assert.match(output,/Meetings recorded 0/);
 assert.match(output,/Revenue INR 100.00/);
});
