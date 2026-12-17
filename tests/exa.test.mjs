import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ProviderError, providers, sessionProviders } from "../src/lib/providers.mts";
import { rankSource, corroboration } from "../src/lib/signals.mts";

const env = process.env;
Object.assign(env, { SEARCH_PROVIDER:"exa", EXA_API_KEY:"test-exa", TAVILY_API_KEY:"test-tavily" });
delete env.SEARCH_FALLBACK_PROVIDER;
const row = {title:"Example tender",url:"https://example.org",highlights:["Example requests proposals","Closing date pending"]};

test("free-only gate and fresh company evidence", async t=>{
  env.EXA_FREE_ONLY_CONFIRMED="false";
  assert.equal(providers().search,"Tavily");
  env.EXA_FREE_ONLY_CONFIRMED="true";
  const calls=[];
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(url,"https://api.exa.ai/search");
    assert.equal(init.headers["x-api-key"],"test-exa");
    assert.ok(init.signal instanceof AbortSignal);
    const body=JSON.parse(init.body);
    assert.ok(body.objective.includes("India"));
    assert.deepEqual(body.contents,{highlights:true,maxAgeHours:0});
    assert.ok(!init.body.includes("test-exa"));
    return Response.json({results:[row,{...row,url:row.url+"#same"},{...row,url:"https://other.org"}]});
  });
  const session=sessionProviders("fresh",async name=>calls.push(name));
  const pages=await session.search({query:"Example",purpose:"company"},"India");
  assert.deepEqual(calls,["Exa"]);
  assert.equal(pages.length,2);
  assert.equal(pages[0].snippet,row.highlights.join("\n…\n"));
  // A syndicated copy is not independent corroboration.
  assert.equal(corroboration("Example",pages,"Software development","India").support,"Single domain");
  const distinct={...pages[1],snippet:"Example invites bids for a software platform"};
  assert.equal(corroboration("Example",[pages[0],distinct],"Software development","India").support,"Multiple domains mention demand");
});

test("different tender references and partial buyer names cannot corroborate a notice",()=>{
  const pages=[
    {title:"Example",snippet:"Tender ID ABC123",url:"https://example.org"},
    {title:"Example",snippet:"Tender ID XYZ789 cancelled",url:"https://other.org"},
    {title:"Exampleton",snippet:"Tender ID ABC123",url:"https://third.org"},
  ];
  assert.deepEqual(corroboration("Example",pages,"Software development","India"),
    {support:"Single domain",contradiction:""});
});

test("Exa failures fall back once, quota service errors fail closed",async t=>{
  env.EXA_FREE_ONLY_CONFIRMED="true";
  let failure;
  t.mock.method(globalThis,"fetch",async url=>url.includes("exa.ai") ? failure()
    : Response.json({results:[{...row,content:"Tavily evidence"}]}));
  for(const [i,fn] of [
    ()=>new Response(null,{status:402}), ()=>new Response(null,{status:503}),
    ()=>{throw new DOMException("timeout","TimeoutError")}, ()=>Response.json({results:[{}]}),
    ()=>Response.json({results:[]}), ()=>Response.json(null), ()=>new Response("invalid")
  ].entries()){
    failure=fn;
    const calls=[];
    const session=sessionProviders("failure"+i,async name=>calls.push(name));
    assert.equal((await session.search({query:"buyer"},"India"))[0].snippet,"Tavily evidence");
    assert.deepEqual(calls,["Exa","Tavily"]);
  }
  for(const status of [429,503]){
    const calls=[];
    const session=sessionProviders("quota"+status,async name=>{
      calls.push(name);
      if(name==="Exa") throw new ProviderError(status,"quota");
    });
    const result=session.search({query:"buyer"},"India");
    if(status===429) assert.equal((await result)[0].snippet,"Tavily evidence");
    else await assert.rejects(result,{status});
    assert.deepEqual(calls,status===429?["Exa","Tavily"]:["Exa"]);
  }
});

test("same 100 public notices preserve evidence, dates and ranking across both wire formats",async t=>{
  const rows=JSON.parse(readFileSync("benchmark/candidates.json","utf8"));
  assert.equal(rows.length,100);
  env.EXA_FREE_ONLY_CONFIRMED="true";
  env.SEARCH_FALLBACK_PROVIDER="";
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    const start=Number(JSON.parse(init.body).query);
    return Response.json({results:rows.slice(start,start+10).map(({title,url:link,excerpt,published})=>({
      title,url:link,publishedDate:published,...(url.includes("exa.ai")?{highlights:[excerpt]}:{content:excerpt})
    }))});
  });
  for(let i=0;i<rows.length;i+=10){
    const results=[];
    for(const provider of ["exa","tavily"]){
      env.SEARCH_PROVIDER=provider;
      const session=sessionProviders("replay",async ()=>{});
      const pages=await session.search({query:String(i)},"United Kingdom");
      assert.deepEqual(pages.map(p=>p.snippet),rows.slice(i,i+10).map(r=>r.excerpt));
      results.push(pages.sort((a,b)=>rankSource(b)-rankSource(a)));
    }
    assert.deepEqual(results[0],results[1]);
  }
});
