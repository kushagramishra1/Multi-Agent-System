const reportProviders = ["Tavily", "Exa", "Gemini", "Groq"] as const;

type Lead = {
  id: string;
  status?: string;
  research_facts?:string|null;
  score_reasons?:{criterion:string;rating:number}[];
  verified_by?: string|null;
  verified_until?: string|null;
  gate_reasons?: string[];
  company_name: string;
  source_url: string;
  next_action: string | null;
  lead_score: number | null;
  discovered_at: string;
  intelligence?: {
    project?: string;
    provider?:string;
    sourceType?:string;
    market?:string;
    opportunityType?:string;
    signal?: string;
    person?: string;
    deadline?: string;
  };
};
type Entry = {
  created_at: string;
  campaign_id?: string|null;
  kind: string;
  lead_id: string | null;
  detail: string;
  amount: number | null;
  due: string | null;
};
export function dailyReport(day: string, leads: Lead[], events: Entry[]) {
  const today = events.filter((e) => e.created_at.startsWith(day));
  const due = events.filter(
    (e) =>
      e.kind === "Follow-up" &&
      e.due &&
      e.due <= day &&
      e.created_at.slice(0, 10) <= day &&
      !events.some(
        (c) =>
          c.lead_id === e.lead_id &&
          ["Completed","Reply","Positive reply","Contact rejected","Meeting","Won","Lost","Mailbox hold"].includes(c.kind) &&
          c.created_at > e.created_at &&
          c.created_at.slice(0, 10) <= day,
      ),
  );
  const company = (e: Entry) =>
    leads.find((l) => l.id === e.lead_id)?.company_name || "Workspace";
  const fresh = leads.filter((l) => l.discovered_at.startsWith(day));
  const totals = (kind: string) =>
    today
      .filter((e) => e.kind === kind)
      .reduce((a, e) => a + (e.amount || 0), 0)
      .toFixed(2);
  const campaigns = new Map<string,string>();
  const origin = new Map<string,string>();
  for (const e of events) {
    if (!e.campaign_id || e.created_at.slice(0,10)>day) continue;
    if (e.kind==="Campaign run") campaigns.set(e.campaign_id,e.detail);
    if (e.kind==="Campaign lead" && e.lead_id) origin.set(e.lead_id,e.campaign_id);
  }
  const performance = [...campaigns].map(([id,label])=>{
    const rows=today.filter(e=>e.campaign_id===id || (e.lead_id && origin.get(e.lead_id)===id));
    const count=(...kinds:string[])=>rows.filter(e=>kinds.includes(e.kind)).length;
    return label+" \u00b7 runs "+count("Campaign run")+" \u00b7 attempts "+count("Provider attempt")+
      " \u00b7 new buyers "+count("Campaign lead")+" \u00b7 drafts "+count("Draft")+" \u00b7 sent "+count("Sent")+
      " \u00b7 replies "+count("Reply","Positive reply")+" \u00b7 meetings "+count("Meeting")+" \u00b7 wins "+count("Won");
  });
  const attempts=today.filter(e=>e.kind==="Agents"&&e.detail.startsWith("Provider ")).flatMap(e=>{
    try{return [JSON.parse(e.detail.slice(9))]}catch{return []}
  });
  const lines = [
    "Kryntel · " + day + " UTC",
    "New companies " +
      fresh.length +
      " · Project signals " +
      fresh.filter((l) => l.intelligence?.project).length +
      " · Contact candidates " +
      fresh.filter((l) => l.intelligence?.person).length,
    [
      "Contact verified",
      "Project",
      "Draft",
      "Approved",
      "Sent",
      "Reply",
      "Positive reply",
      "Meeting",
      "Proposal",
      "Won",
      "Lost",
    ]
      .map((k) => k + " " + today.filter((e) => e.kind === k).length)
      .join(" · "),
    "Revenue ₹" + totals("Revenue") + " · Expenses ₹" + totals("Expense"),
    "",
    "Campaign activity by original search",
    ...(performance.length?performance:["No scheduled research recorded"]),
    "",
    "Discovery provider responses (interactive and scheduled)",
    ...reportProviders.map(name=>{
      const rows=attempts.filter(r=>r?.name===name);
      return name+" · completed "+rows.filter(r=>r.status===200).length+
        " · errors "+rows.filter(r=>r.status!==200).length+" · rate limits "+rows.filter(r=>r.status===429).length+
        " · retries "+rows.filter(r=>r.retry>0).length+" · total ms "+rows.reduce((n,r)=>n+Number(r.ms||0),0);
    }),
    "",
    "Scheduled attempts and recorded workspace provider expenses (INR)",
    ...reportProviders.map(provider=>{
      const charges=today.filter(e=>e.kind==="Expense"&&e.detail.startsWith("Provider - "+provider+" | "));
      const attempts=today.filter(e=>e.kind==="Provider attempt"&&e.detail===provider).length;
      return provider+" \u00b7 attempts "+attempts+" \u00b7 cost "+(charges.length?
        charges.reduce((sum,e)=>sum+(e.amount??0),0).toFixed(2):"unreported");
    }),
    "",
    "Follow-ups due (" + due.length + ")",
    ...due.map((e) => company(e) + " · " + e.due + " · " + e.detail),
    "",
    "New prospects and current scores",
    ...fresh.map(
      (l) =>
        l.company_name +
        " · " +
        (l.lead_score ?? "Unscored") +
        " · " +
        (l.intelligence?.signal ? l.intelligence.signal+" \u00b7 " : "") + l.source_url,
    ),
    "",
    "Owner-verified opportunities by score (current records, valid on report date)",
    ...leads
      .filter(l=>l.discovered_at.slice(0,10)<=day && (l.lead_score??0)>=60 && l.verified_by &&
        l.verified_until && l.verified_until>=day && l.gate_reasons?.length===0 &&
        !["won","lost"].includes(l.status??""))
      .sort((a, b) => b.lead_score! - a.lead_score!)
      .map(
        (l) =>
          (l.lead_score! >= 80 ? "High" : "Medium") +
          " · " +
          l.company_name +
          " · " +
          (l.intelligence?.signal ? l.intelligence.signal+" \u00b7 " : "") + l.source_url +
          " · " +
          (l.next_action||"Review evidence")+" · "+(l.score_reasons??[]).filter(r=>r.rating>=2).map(r=>r.criterion+" "+r.rating+"/4").join(", "),
      ),
    "",
    "Activity by source",
    ...today
      .filter((e) => e.kind !== "Agents")
      .map((e) => {
        const url = leads.find((l) => l.id === e.lead_id)?.source_url;
        return (
          (url ? new URL(url).hostname : "General") +
          " · " +
          company(e) +
          " · " +
          e.kind +
          " · " +
          e.detail +
          (e.amount ? " ₹" + e.amount : "") +
          (e.due ? " · " + e.due : "")
        );
      }),
  ];
  return { due, text: lines.join("\n") };
}

// Selection is a UTC discovery cohort. Outcomes are events recorded during the window.
export function businessReport(day:string,leads:Lead[],events:Entry[]){
  if(!day)return "";
  const start=new Date(Date.parse(day+"T00:00:00Z")-29*86400000).toISOString().slice(0,10);
  const within=(value:string)=>value.slice(0,10)>=start&&value.slice(0,10)<=day;
  const rows=events.filter(e=>within(e.created_at));
  const cohort=leads.filter(l=>within(l.discovered_at));
  const count=(kind:string)=>rows.filter(e=>e.kind===kind).length;
  const qualified=cohort.filter(l=>l.verified_by && l.verified_until && l.verified_until>=day &&
    l.gate_reasons?.length===0 && (l.lead_score??0)>=60);
  const money=(kind:string)=>rows.filter(e=>e.kind===kind).reduce((n,e)=>n+Number(e.amount||0),0);
  const paid=new Set(rows.filter(e=>e.kind==="Revenue"&&e.amount&&e.lead_id&&
    leads.some(l=>l.id===e.lead_id&&l.status==="won")).map(e=>e.lead_id));
  const contacts=new Map<string,string>();
  for(const e of [...events].sort((a,b)=>a.created_at.localeCompare(b.created_at))){
    if(e.lead_id&&e.kind.startsWith("Contact ")&&e.created_at.slice(0,10)<=day)contacts.set(e.lead_id,e.kind);
  }
  const source=(l:Lead)=>{try{return new URL(l.source_url).hostname}catch{return "Unknown"}};
  function breakdown(get:(l:Lead)=>string){
    const groups=new Map<string,Set<string>>();
    for(const l of leads){
      const label=get(l);
      if(!groups.has(label))groups.set(label,new Set());
      groups.get(label)!.add(l.id);
    }
    return Array.from(groups,([label,ids])=>{
      const sent=new Set(rows.filter(e=>e.kind==="Sent"&&e.lead_id&&ids.has(e.lead_id)).map(e=>e.lead_id));
      const positive=new Set(rows.filter(e=>e.kind==="Positive reply"&&sent.has(e.lead_id)).map(e=>e.lead_id));
      return label+" · new "+cohort.filter(l=>ids.has(l.id)).length+" · contacted "+sent.size+
        " · positive "+positive.size+" · "+(sent.size?(100*positive.size/sent.size).toFixed(1)+"%":"no conversion sample");
    });
  }
  return [
    "30 days · "+start+" through "+day+" UTC · actual / target",
    "Research completed on new records "+new Set(cohort.filter(l=>l.research_facts).map(l=>l.company_name.toLowerCase())).size+" / 200–300",
    "New records with verified qualification "+qualified.length+" / 50–75",
    "Verified project opportunities "+qualified.filter(l=>l.intelligence?.project).length+" / 20–30",
    "Draft versions "+count("Draft")+" / 50+ · Approvals "+count("Approved")+" / 40–50",
    "Positive replies "+count("Positive reply")+" / 5–10 · Meetings recorded "+count("Meeting")+" / 3–5",
    "Proposals "+count("Proposal")+" / 1–3 · Negotiations "+count("Negotiation"),
    "Won "+count("Won")+" · Lost "+count("Lost")+" · Won with revenue "+paid.size+" / 1",
    "Revenue INR "+money("Revenue").toFixed(2)+" · Expenses INR "+money("Expense").toFixed(2),
    "Verified contacts across workspace "+[...contacts.values()].filter(v=>v==="Contact verified").length,
    "Current research and verification applied to discovery cohort. Counts include revisions.",
    "Positive response among leads with a recorded send in the same window",
    "By search market",...breakdown(l=>l.intelligence?.market||"Unknown"),"By original source",...breakdown(source),
    "Discovery cohort · outcomes through report date · distinct opportunities",
    ...sourceFunnel(day,cohort,events,qualified),
  ].join("\n");
}

export function sourceFunnel(day:string,cohort:Lead[],events:Entry[],qualified:Lead[]){
  const lines:string[]=[];
  const missing="Not evaluated";
  const rate=(n:number,d:number)=>d?(100*n/d).toFixed(1)+"%":missing;
  const dimensions:Record<string,(l:Lead)=>string>={
    Source:l=>{try{return new URL(l.source_url).hostname}catch{return "Unknown"}},
    Category:l=>l.intelligence?.sourceType||"Unclassified",
    Provider:l=>l.intelligence?.provider||"Unknown"
  };
  for(const [label,key] of Object.entries(dimensions)){
    for(const group of new Set(cohort.map(key))){
      const ids=new Set(cohort.filter(l=>key(l)===group).map(l=>l.id));
      const rows=events.filter(e=>e.lead_id&&ids.has(e.lead_id)&&e.created_at.slice(0,10)<=day)
        .sort((a,b)=>a.created_at.localeCompare(b.created_at));
      const count=(...kinds:string[])=>new Set(rows.filter(e=>kinds.includes(e.kind)).map(e=>e.lead_id)).size;
      const contacts=new Map<string|null,string>();
      const sent=new Set<string|null>(),replies=new Set<string|null>(),positive=new Set<string|null>();
      for(const e of rows){
        if(e.kind.startsWith("Contact "))contacts.set(e.lead_id,e.kind);
        if(e.kind==="Sent")sent.add(e.lead_id);
        if(sent.has(e.lead_id)&&["Reply","Positive reply"].includes(e.kind))replies.add(e.lead_id);
        if(sent.has(e.lead_id)&&e.kind==="Positive reply")positive.add(e.lead_id);
      }
      const money=(k:string)=>rows.filter(e=>e.kind===k).reduce((sum,e)=>sum+Number(e.amount||0),0);
      const q=new Set(qualified.filter(l=>ids.has(l.id)).map(l=>l.id)).size;
      const cost=money("Expense");
      const winners=new Set(cohort.filter(l=>ids.has(l.id)&&l.status==="won"&&rows.some(e=>e.lead_id===l.id&&e.kind==="Won")).map(l=>l.company_name.trim().toLowerCase()));
      lines.push(label+" · "+group+" · discovered "+ids.size+" · qualified "+q+" ("+rate(q,ids.size)+")",
        "Contacts verified "+[...contacts.values()].filter(k=>k==="Contact verified").length+" · approved "+count("Approved")+" · sent "+sent.size+
        " · replies "+replies.size+" ("+rate(replies.size,sent.size)+") · positive "+positive.size+" ("+rate(positive.size,sent.size)+")",
        ["Meeting","Proposal","Negotiation","Won"].map(k=>k+" "+count(k)+" ("+rate(count(k),ids.size)+")").join(" · "),
        "INR revenue "+(money("Revenue")||missing)+" · recorded expenses "+(cost||missing)+" · per qualified "+(q&&cost?(cost/q).toFixed(2):missing)+
        " · per winning company "+(winners.size&&cost?(cost/winners.size).toFixed(2):missing));
    }
  }
  return lines;
}
