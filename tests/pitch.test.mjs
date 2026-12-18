import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {mailRecord,seal,openSeal,classify} from "../src/lib/mail.mts";
import {rankedContacts} from "../src/lib/contacts.mts";
import {checkNotice} from "../src/lib/freshness.mts";
import {sourceFunnel} from "../src/lib/report.mts";
import {assess} from "../src/lib/signals.mts";
import {execFileSync} from "node:child_process";

test("ciphertext is bound to its owner, workspace and lead",()=>{
 const key=randomBytes(32);
 const data=seal({refresh:"private"},key,"w-u-l");
 assert.equal(openSeal(data,key,"w-u-l").refresh,"private");
 assert.throws(()=>openSeal(data,key,"w-v-l"));
 assert.throws(()=>openSeal(data.slice(0,-3),key,"w-u-l"));
});
test("ignore unrelated messages and discard snippets",()=>{
 const m={id:"one",threadId:"two",labelIds:[],internalDate:"123456789",snippet:"Please remove me",payload:{headers:[{name:"From",value:"Someone <a@office.invalid>"}]}};
 assert.equal(mailRecord(m,"b@office.invalid"),null);
 const record=mailRecord(m,"a@office.invalid");
 assert.equal(record.suggestion,"Do not contact");
 assert.equal("snippet" in record,false);
 assert.equal(classify("Not interested in this"),"Negative");
 assert.equal(classify("Automatic reply"),"Out of office");
});
test("public procurement channels outrank generic contacts and share DNS lookup",async()=>{
 const page={title:"Field Transit contact us",url:"https://field.invalid/contact",snippet:"info@field.invalid bids@field.invalid bids@field.invalid other@gmail.com"};
 let calls=0;
 const result=await rankedContacts("Field Transit",[page],{},async()=>{calls++;return "MX published"});
 assert.equal(result.email,"bids@field.invalid");
 assert.equal(result.contactCandidates.filter(c=>c.email).length,2);
 assert.equal(calls,1);
 assert.equal(result.contactCandidates[0].supported,false);
});
test("require same source, active dates and unchanged buying signal",()=>{
 const page={url:"https://field.invalid/1",title:"Notice",snippet:"Agency requests software. Deadline 2030-05-05"};
 const check=pages=>checkNotice(page.url,"Agency requests software","2030-05-05",pages,"2030-01-01");
 assert.equal(check([page]),"Current excerpt");
 assert.match(check([]),/unavailable/);
 assert.match(check([{...page,title:"Cancelled"}]),/Closed/);
 assert.match(check([{...page,snippet:"Different requirement. Deadline 2030-05-05"}]),/changed/);
 assert.match(check([{...page,snippet:"Agency requests software. Deadline 2030-01-01"}]),/Deadline/);
});
test("category listings cannot establish an individual procurement opportunity",()=>{
 for(const slug of ["software-development","software-development-tenders"])
 assert.equal(assess({url:"https://example.org/tenders/"+slug,title:"Software development",snippet:"Agency invites bids for software"},"Software development","Any market").reject,true);
});
test("source attribution counts leads and orders replies after sends",()=>{
 const l={company_name:"Field",id:"a",source_url:"https://field.invalid/project",intelligence:{provider:"Tavily"}};
 const events=["Reply","Sent","Sent","Positive reply","Positive reply"].map((kind,i)=>({lead_id:"a",created_at:"2026-12-10T00:00:0"+i,kind}));
 const text=sourceFunnel("2026-12-18",[l],events,[l]).join("\n");
 assert.match(text,/Provider · Tavily/);
 assert.match(text,/sent 1 · replies 1 .*positive 1/);
 assert.match(text,/per qualified Not evaluated/);
});
test("frozen evidence hash and buyer identities remain stable",()=>{
 assert.match(execFileSync(process.execPath,["scripts/frozen.mjs","audit"],{encoding:"utf8"}),/100 distinct records/);
});