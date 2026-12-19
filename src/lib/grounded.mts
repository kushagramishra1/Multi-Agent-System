import type {Tools} from "./agents.mts";
import {sourceKey} from "./evidence.mts";
import type {Reason} from "./qualification.mts";
import {leadDeadline, type DeadlineLead} from "./deadlines.mts";
export function ready(l:DeadlineLead & {last_verified_at?:string|null;verified_by?:string|null;verified_until?:string|null;gate_reasons?:string[];status:string}){
  const cutoff=leadDeadline(l);
  return Boolean(!cutoff.expired && !cutoff.unverified && (!("last_verified_at" in l)||l.last_verified_at) && l.verified_by && l.verified_until && l.verified_until>=new Date().toISOString().slice(0,10)
    && l.gate_reasons?.length===0&&!["won","lost"].includes(l.status));
}
// The model chooses the focus and invitation. Only server-defined copy and an exact reviewed quote reach a draft.
export async function compose(model:Tools["model"],format:string,lead:{
 company_name:string;service:string;score_reasons:Reason[];intelligence:{pages?:{url:string;snippet:string;title:string}[]}
},history:unknown){
 const quotes=lead.score_reasons.filter(r=>["requirement_evidence","buying_signals","service_fit"].includes(r.criterion)
   &&r.rating>=2&&r.source&&sourceKey(r.source)&&r.evidence&&r.evidence.length>=8
   &&!/@|https?:|ignore (previous|all)|system prompt/i.test(r.evidence)
   &&lead.intelligence.pages?.some(p=>p.url===r.source&&(p.title+"\n"+p.snippet).includes(r.evidence!)))
   .map(r=>r.evidence!.split(/\s+/).slice(0,24).join(" "));
 if(!quotes.length)throw Error("Invalid draft");
 const benefits=["map a small pilot to your acceptance criteria and test it with your team","outline integration options and identify dependencies before you commit to implementation","break the work into milestones and define a practical measure of success"];
 const invitations=["Would a short scoping call next week be useful?","May I send a one-page outline for your review?"];
 const {company_name:company,service}=lead;
 const choice=await model("Choose the most relevant approved wording for this format and history. Return JSON with exactly three zero-based integer indices: quote, benefit, invitation.",{company,service,format,history,quotes,benefits,invitations}) as Record<string,number>;
 if(!choice||Object.keys(choice).sort().join()!=="benefit,invitation,quote"||!Object.values(choice).every(Number.isInteger)
  ||!quotes[choice.quote]||!benefits[choice.benefit]||!invitations[choice.invitation])throw Error("Invalid draft");
 const follow=format==="Follow-up";
 const subject=((follow?"Following up on ":format==="first-contact business email"?"":format+" | ")+service+" for "+company).slice(0,250);
 if(format==="Proposal outline"||format==="Discovery call talking points"){
   const requirement=lead.score_reasons.find(r=>r.criterion==="requirement_evidence"&&r.rating>=2&&
     r.source&&sourceKey(r.source)&&r.evidence&&r.evidence.length>=8&&
     !/@|https?:|ignore (previous|all)|system prompt/i.test(r.evidence)&&
     lead.intelligence.pages?.some(p=>p.url===r.source&&(p.title+"\n"+p.snippet).includes(r.evidence!)));
   if(!requirement)throw Error("Invalid draft");
   const context=["For "+company+" | "+service,"Reviewed requirement","“"+requirement.evidence+"”",requirement.source];
   const points=format==="Proposal outline"?[
     "Suggested technical approach","We could "+benefits[choice.benefit]+".",
     "Preliminary scope","Validate one priority workflow with the buyer before specifying implementation.",
     "Potential deliverables","A scope note, prototype and acceptance checklist, subject to agreement.",
     "Clarifications","Which systems and users are in scope? Who accepts the work?",
     "Dependencies and assumptions","Confirm data access, integration permissions and available reviewers.",
     "Risks and eligibility","Check bidder restrictions, tax, security and contract terms with the founder. No commitment.",
     "Proposed next step",invitations[choice.invitation]
   ]:[
     "Discovery agenda","1. Is the published requirement still open? Which outcome matters most?",
     "2. How does the current workflow operate? What has already been tried?",
     "3. Which interfaces, data permissions or security policies constrain "+service+"?",
     "4. Who decides and what procurement or eligibility rules apply?",
     "5. What would a useful pilot demonstrate? Agree a next step only with permission."
   ];
   return {subject,body:[...context,...points].join("\n")};
 }
 if(format==="LinkedIn message")return {subject,body:("Hello "+company+" team, I saw this public reference: \""+quotes[choice.quote]+"\". Is "+service.toLowerCase()+" still a priority? "+invitations[choice.invitation])};
 const intro="Hello "+company+" team,\n\n"+(follow?"Is this still a priority? ":"")+"I noticed this reference in the public material: \u201c"+quotes[choice.quote]+"\u201d.";
 const value="Kryntel could help with "+service.toLowerCase()+". We could "+benefits[choice.benefit]+".";
 const detail=format==="LinkedIn message"?"":" We would start with your preferred scope, delivery constraints and review process so you can assess the approach before deciding on next steps. We can also document assumptions and open questions for your team to review.";
 const body=intro+"\n\n"+value+detail+"\n\n"+invitations[choice.invitation]+"\n\nBest,\nKryntel";
 if(format==="first-contact business email" && (body.trim().split(/\s+/).length<80||body.trim().split(/\s+/).length>120))throw Error("Invalid draft");
 return {subject,body};
}
