import {normalize} from "./signals.mts";
import {sourceKey} from "./evidence.mts";
export type Candidate={id:string;company:string;buyerId:string;ocid:string;title:string;url:string;split:string;expectedRelevant:boolean|null;expectedPriority:string|null;reviewer:string;rationale:string;excerpt:string};
export type Prediction={id:string;predicted:boolean|null;elapsedMs:number;calls:number;evidenceValid?:boolean;outreachAccurate?:boolean;hallucinated?:boolean};
export function checkSplit(rows:Candidate[]){
 const seen=new Set<string>();
 for(const row of rows){
  const ids=[row.id,row.buyerId,normalize(row.company),row.ocid,normalize(row.title),sourceKey(row.url)];
  ids.forEach((k,i)=>{
    const key=i+":"+k;
    if(!k||seen.has(key))throw Error("Missing or duplicate identity at "+row.id);
    seen.add(key);
  });
 }
}
export function metrics(labels:Candidate[],results:Prediction[]){
 const group=new Map(results.map(r=>[r.id,r]));
 if(group.size!==results.length)throw Error("Duplicate predictions");
 if(!labels.length||group.size!==labels.length||labels.some(l=>!group.has(l.id)))throw Error("Incomplete predictions");
 let tp=0,tn=0,fp=0,fn=0,abstain=0;
 const errors:string[]=[];
 for(const l of labels){
  const p=group.get(l.id)!;
  if(typeof l.expectedRelevant!=="boolean"||!l.reviewer.trim()||!l.rationale.trim()||!l.excerpt.trim()||
   !["High priority","Medium priority","Low priority","Not relevant"].includes(l.expectedPriority??""))throw Error("Independent review required for "+l.id);
  if(![true,false,null].includes(p.predicted)||!Number.isFinite(p.elapsedMs)||p.elapsedMs<0||!Number.isInteger(p.calls)||p.calls<0)throw Error("Invalid prediction");
  if(p.predicted!==l.expectedRelevant)errors.push(l.id);
  if(p.predicted===null)abstain++;
  else if(p.predicted){if(l.expectedRelevant)tp++;else fp++;}
  else if(l.expectedRelevant)fn++;else tn++;
 }
 const ratio=(a:number,b:number)=>b?a/b:null;
 const quality=(key:"outreachAccurate"|"evidenceValid"|"hallucinated")=>ratio(results.filter(p=>p[key]===true).length,results.filter(p=>typeof p[key]==="boolean").length);
 const audited=(key:string)=>{
  const values=results.map(p=>Reflect.get(p,key)).filter(v=>typeof v==="boolean");
  return ratio(values.filter(Boolean).length,values.length);
 };
 const n=labels.length;
 const z=1.96, rate=(tp+tn)/n, scale=1+z*z/n;
 const center=(rate+z*z/(2*n))/scale;
 const half=z*Math.sqrt(rate*(1-rate)/n+z*z/(4*n*n))/scale;
 const accuracy95=[Math.max(0,center-half),Math.min(1,center+half)];
 return {n,accuracy95,tp,tn,fp,fn,abstain,accuracy:(tp+tn)/n,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),
 f1:ratio(2*tp,2*tp+fp+fn),falsePositiveRate:ratio(fp,fp+tn),falseNegativeRate:ratio(fn,fn+tp),
 abstentionRate:abstain/n,duplicateRate:(results.length-n)/results.length,evidenceValidity:quality("evidenceValid"),
 hallucinationRate:quality("hallucinated"),outreachFactualAccuracy:quality("outreachAccurate"),calls:results.reduce((n,p)=>n+p.calls,0),
 eligibilityErrorRate:audited("eligibilityError"),expiryErrorRate:audited("expiryError"),contactRelevanceAccuracy:audited("contactRelevant"),
 meanMs:results.reduce((n,p)=>n+p.elapsedMs,0)/results.length,errors};
}
