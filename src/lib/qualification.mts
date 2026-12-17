export const qualificationCriteria = [
  { id: "service_fit", label: "Service fit" },
  { id: "requirement_evidence", label: "Evidence of requirement" },
  { id: "buying_signals", label: "Buying signals" },
  { id: "company_suitability", label: "Company suitability" },
  { id: "decision_maker_access", label: "Decision-maker accessibility" },
  { id: "delivery_feasibility", label: "Delivery feasibility" },
  { id: "repeat_business", label: "Repeat-business potential" },
] as const;

export const weights=[20,25,20,10,10,10,5];
export const rubrics=[
  "Related technology / matching capability / specified solution / exact deliverables",
  "Possible need / described need / scoped project / open procurement",
  "Hiring only / announced initiative / seeking vendor / explicit outsourcing or tender",
  "Sector match / target buyer / buyer has project / buyer controls procurement",
  "Role only / public channel / named official / published project contact",
  "Unknown constraints / plausible scope / compatible stack and timing / all constraints met",
  "Possible extension / multi-phase work / support requested / recurring contract",
];
export type Version="v1"|"v2";
export function qualificationScoreFor(ratings:Record<string,number>,version:Version="v1"){
  const sum=qualificationCriteria.reduce((total,{id},index)=>{
    const n=ratings[id]===undefined?0:ratings[id];
    if(!Number.isInteger(n)||n<0||n>4)throw Error("Invalid rating");
    return total+n*(version==="v2"?weights[index]:1);
  },0);
  return Math.round(version==="v2"?sum/4:sum*100/28);
}
export function priority(score:number){
  return score>=80?"High priority":score>=60?"Medium priority":score>=40?"Low priority":"Not relevant";
}
export type Reason={criterion:string;rating:number;evidence?:string;source?:string};
export function gates(score:number|null,reasons:Reason[],verified:boolean,closed:boolean){
  const rating=(id:string)=>reasons.find(r=>r.criterion===id)?.rating??0;
  return [
    !verified && "Verify company identity and open requirement",
    closed && "Closed or expired",
    (score??0)<60 && "Score below 60",
    rating("service_fit")<2 && "Insufficient service fit",
    rating("requirement_evidence")<2 && "Research requirement",
    rating("buying_signals")<2 && "Insufficient buying intent",
    rating("delivery_feasibility")<2 && "Review delivery feasibility",
    reasons.some(r=>r.rating>0&&!r.evidence?.trim()) && "Missing evidence",
  ].filter((v):v is string=>!!v);
}
