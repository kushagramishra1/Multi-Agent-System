import {readFileSync} from "node:fs";
import {assess} from "../src/lib/signals.mts";
console.log("CACHED PUBLIC NOTICES · 2026-12-17 · no live search or CRM writes");
for (const row of JSON.parse(readFileSync("benchmark/pitch-cases.json","utf8"))) {
  const result=assess({...row,snippet:"Deadline "+row.deadline},"","Any market");
  console.log(row.company,row.title,row.deadline,result.expired?"Closed":"Review required",row.review,row.url);
}
