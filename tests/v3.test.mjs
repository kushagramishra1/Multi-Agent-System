import test from "node:test";
import assert from "node:assert/strict";
import {flags,readProvider} from "../src/lib/v3/config.mts";
import {parseCampaign,validatePlan,allocate} from "../src/lib/v3/plan.mts";

test("V3 defaults off and staging never enables live mail",()=>{
  assert.equal(flags({ENABLE_EMAIL_SENDING:"true"}).EMAIL_SENDING,false);
  assert.equal(flags({ENABLE_V3:"true",ENABLE_EMAIL_SENDING:"true",ENABLE_INBOX_SYNC:"true",
    V3_DRY_RUN:"false",V3_LIVE_SENDING:"true",VERCEL_ENV:"preview"}).live,false);
});
test("free reads fall back after exhausted quota and deduplicate",async()=>{
 let n=0;
 const p={name:"local",configured:true,request:async()=>++n};
 const run=()=>readProvider("a","same",{},[{...p,name:"empty",remaining:0},p],async()=>{});
 assert.deepEqual(await Promise.all([run(),run()]),[1,1]);
 await assert.rejects(readProvider("b","same",{},[p],async()=>{throw Error("quota")}));
});
test("validated campaign and balanced search allocation",()=>{
 const p=parseCampaign("Find 30 private schools in Delhi NCR that need AI chatbots");
 assert.equal(p.location,"Delhi NCR");
 assert.equal(p.industry,"education");
 assert.equal(p.count,30);
 assert.deepEqual(allocate({...p,sector:"both"},true),[12,9,9]);
 assert.deepEqual(allocate({...p,sector:"government"},false),[0,0,30]);
 for(const change of [{count:1000},{sector:"x"},{sql:"execute"},{freeOnly:false},{intent:44}])
  assert.throws(()=>validatePlan({...p,...change}));
});
