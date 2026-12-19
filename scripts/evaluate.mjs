import fs from "node:fs";
import {checkSplit,metrics} from "../src/lib/evaluation.mts";
const split=process.argv[2]??"development";
if(!["development","validation","test"].includes(split))throw Error("Invalid split");
const load=f=>JSON.parse(fs.readFileSync(f,"utf8"));
const labels=load(".benchmark/review-validated.json");
checkSplit(labels);
if(labels.length<100||["development","validation","test"].some((s,i)=>labels.filter(l=>l.split===s).length!==labels.length*[.6,.2,.2][i]))throw Error("Require 100+ reviews in 60/20/20 splits");
for(const experiment of ["A","B","C","D"]){
 const rows=load(".benchmark/"+split+"-"+experiment+".json");
 const report=metrics(labels.filter(l=>l.split===split),rows);
 if(split==="test")delete report.errors;
 console.log(experiment,JSON.stringify(report));
}
