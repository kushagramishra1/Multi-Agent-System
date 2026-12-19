"use client";

import {ReviewWorkspace} from "./review-workspace";
import {Acquisition} from "./acquisition";
import { ContactDetails } from "./contact-details";
import { displayContact } from "@/lib/contacts.mts";
import { DiscoveryResults } from "./discovery-results";
import { outreachReady, type DiscoveryReport } from "@/lib/agents.mts";
import {Crm,type View} from "./crm";
import {prospectReviews} from "@/lib/prospect.mts";
import {estimate} from "@/lib/conversion.mts";
import {Command,type Plan} from "./command";
import type {Preset} from "./schedules";
import {options} from "@/lib/growth.mts";
import {sourcePrompt,defaultSources} from "@/lib/source-budget.mts";
import {runDiscoveryBatches} from "@/lib/discovery-batches.mts";
import {Assessment,DiscoveryControls,Progress,SourceLimit} from "./growth";
import { Operations,type Entry } from "./operations";
import { ready } from "@/lib/grounded.mts";
import { intents,parseFilters } from "@/lib/filters.mts";
import { qualificationCriteria, qualificationScoreFor,priority,rubrics } from "@/lib/qualification.mts";
import { sourceKey, sourceMentionsCompany } from "@/lib/evidence.mts";
import { FormEvent, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { AuthDialog } from "./auth-dialog";
import { getSupabaseClient } from "@/lib/supabase";
import { markets, services, type Service } from "@/lib/services";

type LeadStatus =
  | "discovered"
  | "under_research"
  | "qualified"
  | "awaiting_approval"
  | "contacted"
  | "reply_received"
  | "meeting_scheduled"
  | "proposal_submitted"
  | "negotiation"
  | "won"
  | "lost";

type Intelligence = {growth?:ReturnType<typeof import("@/lib/growth.mts").evaluate>;preview?:{subject:string;body:string};eligibilityReview?:string; decisions?:string} & Partial<Awaited<ReturnType<typeof import("@/lib/agents.mts").qualifyOpportunity>>["intel"]>;

export type Lead = {
  id: string;
  workspace_id: string;
  last_verified_at?:string|null; revision?:number; verified_until?:string|null; verified_by?:string|null; gate_reasons?:string[];confidence?:string;
  company_name: string;
  intelligence?: Intelligence;
  description: string;
  country: string | null;
  service: Service;
  research_facts: string | null;
  research_hypothesis: string | null;
  source_url: string;
  source_title: string;
  source_snippet: string;
  discovered_at: string;
  status: LeadStatus;
  lead_score: number | null;
  score_reasons: ScoreReason[];
  next_action: string | null;
};

type ScoreReason = {
  source?: string;
  criterion: string;
  rating: number;
  evidence: string;
};

export type Draft = {
  id: string;
  lead_id: string;
  approved_contact?:string|null;
  superseded?:boolean;revision?:number;
  subject: string;
  body: string;
  status: "draft" | "approved";
  created_at: string;
};

// Capture the link type before Supabase consumes the callback fragment.
const recoveryLink = typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
const recoveryKey = "kryntel.passwordRecovery";
const supabase = getSupabaseClient();

async function checkSource(lead:string){
  try{
    const session=(await supabase!.auth.getSession()).data.session;
    const response=await fetch("/api/recheck",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session!.access_token},body:JSON.stringify({lead})});
    if(response.ok)return "";
    return (await response.json()).error||"Recheck failed";
  }catch{return "Could not recheck public evidence"}
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function hostFromUrl(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Icon({
  name,
  size = 18,
}: {
  name: "grid" | "search" | "mail" | "arrow";
  size?: number;
}) {
  const paths: Record<typeof name, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[name]}
    </svg>
  );
}

function MetricCard({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: string;
  note: string;
  accent: string;
}) {
  return (
    <article className="metric-card">
      <div className={`metric-icon ${accent}`}><Icon name="grid" size={17} /></div>
      <p className="metric-label">{label}</p>
      <div className="metric-bottom"><strong>{value}</strong><span>{note}</span></div>
    </article>
  );
}

type Providers = { v3:import("@/lib/v3/config.mts").Flags; available:string[]; version:"v1"|"v2"; search: string | null; ai: string | null };
type Suggestion = NonNullable<ReturnType<typeof import("@/lib/review.mts").validateReview>> & {intelligence: Intelligence;sources:Record<string,string>};

export function Dashboard({ providers }: { providers: Providers }) {
  const [user, setUser] = useState<User | null>(null);
  const [resetUser, setResetUser] = useState<string | null>(null);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const id = session?.user.id;
      if (id && (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && recoveryLink))) {
        sessionStorage.setItem(recoveryKey, id);
      }
      if (!id || sessionStorage.getItem(recoveryKey) !== id) sessionStorage.removeItem(recoveryKey);
      setResetUser(sessionStorage.getItem(recoveryKey));
      if (!session) setPasswordChanged(false);
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  if (user?.email && resetUser === user.id) {
    return <AuthDialog key={user.id} recoveryEmail={user.email} onClose={() => {
      sessionStorage.removeItem(recoveryKey);
      setResetUser(null);
      setPasswordChanged(true);
    }} />;
  }
  // Isolate search results, open editors and pending state updates by account.
  return <>
    {passwordChanged && <div className="notice notice-success" role="status">
      Password updated. You are signed in.
      <button className="button button-small" onClick={() => setPasswordChanged(false)}>Dismiss</button>
    </div>}
    <Workspace key={user?.id ?? "guest"} user={user} authLoading={authLoading} providers={providers} />
  </>;
}

function Workspace({ user, authLoading, providers }: { user: User | null; authLoading: boolean; providers: Providers }) {
  const searchConfigured = Boolean(providers.search);
  const [analysing, setAnalysing] = useState(false);
  const [reviewIntel,setReviewIntel]=useState<Intelligence>({});
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [owner, setOwner] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [facts, setFacts] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const userId = user?.id;
  const [usageRefresh, setUsageRefresh] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [view,setView]=useState<View>("opportunities");
  const [founder,setFounder]=useState(false);
  const [handoff,setHandoff]=useState("");
  const [events,setEvents]=useState<Entry[]>([]);
  const [activity,setActivity]=useState<{id:string;kind:string}|null>(null);
  function refresh(){setLoadAttempt(n=>n+1);setUsageRefresh(n=>n+1)}
  const reviews = useMemo(() => prospectReviews(leads, drafts, events), [leads, drafts, events]);
  const suggestions = leads.filter(l => reviews.get(l.id)?.preview);
  function openDraft(lead:Lead){
    const preview = reviews.get(lead.id)?.preview;
    setSelectedLead(lead);setFormat("Email");setDraftSubject(preview?.subject??"");setDraftBody(preview?.body??"");setDraftError("");setDraftSaved(false)
  }
  const [topic, setQuery] = useState("");
  const [location,setLocation]=useState("");
  const [opportunityType,setOpportunityType]=useState("Any");
  const [freshness,setFreshness]=useState(0);
  const [industry,setIndustry]=useState("");
  const [companyType,setCompanyType]=useState("");
  const [intent,setIntent]=useState("Any intent");
  const [preset,setPreset]=useState<Preset>();
  const [growth,setGrowth]=useState(()=>options());
  const [maxResults,setMaxResults]=useState<number>(defaultSources);
  const [extracting,setExtracting]=useState(false);
  const [preview,setPreview]=useState("");
  const [reason,setReason]=useState("");
  const [today,setToday]=useState(0);
  const [decisions,setDecisions]=useState<Record<string,{decision:string;reason:string}>>({});
  const [eligibility,setEligibility]=useState("Unknown");
  const [until,setUntil]=useState("");
  const [feedback,setFeedback]=useState("");
  async function extract(){
    if(!supabase||!user){setAuthOpen(true);return}
    setExtracting(true);setPreview("");setSearchError("");
    try{
      const {limit}=sourcePrompt(topic);
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw Error("Sign in to extract filters.");
      const r=await fetch("/api/filters",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({prompt:topic})});
      const data=await r.json();
      const filters=parseFilters(data);
      if(!r.ok||!filters)throw Error(data.error||"Review the search manually.");
      setLocation(filters.location??"");setOpportunityType(filters.opportunityType??"Any");setFreshness(filters.freshnessDays??0);
      setIndustry(filters.industry);setCompanyType(filters.companyType);setService(filters.service);
      setMarket(filters.country);setIntent(filters.buyingIntent);
      if(limit!==undefined)setMaxResults(limit);
      setPreview("Filters extracted. Review the fields below before searching.");
    }catch(e){setSearchError(messageFrom(e))}finally{setExtracting(false);setUsageRefresh(n=>n+1)}
  }
  const query=[topic,location,industry,companyType,intent==="Any intent"?"":intent,
    opportunityType==="Any"?"":opportunityType, freshness?"last "+freshness+" days":""]
    .map(v=>v.trim()).filter((v,i,parts)=>!!v&&!parts.slice(0,i).some(p=>p.toLowerCase().includes(v.toLowerCase()))).join(" ");
  const [market, setMarket] = useState<(typeof markets)[number]>("India");
  const [service, setService] = useState<Service>(services[0]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [report, setReport] = useState<DiscoveryReport | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [draftSubject, setDraftSubject] = useState("");
  const [format,setFormat]=useState("Email");
  const [draftBody, setDraftBody] = useState("");
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [draftError, setDraftError] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [qualifyingLead, setQualifyingLead] = useState<Lead | null>(null);
  const [qualificationRatings, setQualificationRatings] = useState<Record<string, number>>({});
  const [qualificationEvidence, setQualificationEvidence] = useState<Record<string, string>>({});
  const [evidenceSources,setEvidenceSources]=useState<Record<string,string|undefined>>({});
  const [qualificationAction, setQualificationAction] = useState("");
  const [qualificationError, setQualificationError] = useState("");
  const [savingQualification, setSavingQualification] = useState(false);

  useEffect(() => {
    if (!supabase || !userId) return;
    const client = supabase;
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = window.setTimeout(() => {
      controller.abort();
      setLoadError("Workspace loading timed out. Check your connection and try again.");
      setDataLoading(false);
    }, 15000);

    async function loadWorkspace(accountId: string) {
      setDataLoading(true);
      setLoadError("");
      const membership = await client.from("workspace_members")
        .select("workspace_id,role").eq("user_id", accountId)
        .order("created_at").limit(1).abortSignal(signal).maybeSingle();
      if (signal.aborted) return;
      if (membership.error) throw new Error("Could not check workspace membership. Try signing in again.");
      if (!membership.data) throw new Error("No workspace is linked to this account. Contact your administrator.");

      const id = membership.data.workspace_id as string;
      async function loadRows(table:"leads"|"outreach_drafts"|"activity") {
        const rows=[];
        for(let i=0; ; i+=500){
          const result=await client.from(table).select("*").eq("workspace_id",id)
            .order("created_at",{ascending:false}).order("id").range(i,i+499).abortSignal(signal);
          if(result.error) throw new Error("Could not load "+table);
          rows.push(...result.data);
          if(result.data.length<500) return rows;
        }
      }
      const [leadRows, draftRows, activityRows, founderResult] = await Promise.all([
        loadRows("leads"),loadRows("outreach_drafts"),loadRows("activity"),
        client.rpc("is_founder",{w:id}).abortSignal(signal),
      ]);
      if (signal.aborted) return;
      setFounder(founderResult.data===true);
      setOwner(membership.data.role === "owner");
      setWorkspaceId(id);
      setEvents(activityRows as Entry[]);
      setLeads(leadRows as Lead[]);
      setDrafts(draftRows as Draft[]);
    }

    void loadWorkspace(userId).catch((error) => {
      if (!signal.aborted) setLoadError(messageFrom(error));
    }).finally(() => {
      window.clearTimeout(timeout);
      if (!signal.aborted) setDataLoading(false);
    });
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [userId, loadAttempt]);

  const qualifiedCount = leads.filter((lead) =>
    ["qualified", "awaiting_approval", "contacted", "reply_received", "meeting_scheduled", "proposal_submitted", "negotiation", "won"].includes(lead.status),
  ).length;
  const highPriorityCount = leads.filter((lead) => (lead.intelligence?.growth?.score??lead.lead_score??0) >= 80).length;
  const wonCount = leads.filter((lead) => lead.status === "won").length;
  const meetingCount = events.filter(event=>event.kind==="Meeting").length;
  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setDataError(`Could not sign out: ${error.message}`);
  }

  async function discover(plan:Plan,stop:()=>boolean,checkpoint:(report:DiscoveryReport)=>Promise<void>) {
    const {prompt:query,market,service,growth}=plan;
    const limit=plan.filters.maxResults??defaultSources;
    if (!supabase || !user) {
      setAuthOpen(true);
      setAuthMessage("Sign in to search the public web with your workspace.");
      return;
    }
    if (!searchConfigured || !providers.ai || !workspaceId || searching) return;
    setSearching(true);
    setSearchError("");
    setReport(null);
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session || session.user.id !== user.id) throw new Error(sessionError?.message ?? "Sign in again before searching.");
      return await runDiscoveryBatches(growth,limit,stop,async(sourcePage,remaining)=>{
        const response = await fetch("/api/agents", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body:JSON.stringify({workspace_id:workspaceId,query,market,service,maxResults:limit,growth,remaining,sourcePage,settings:{...plan.filters,active:false}}),
        });
        const payload=await response.json().catch(()=>null);
        if(!response.ok||!Array.isArray(payload?.sources)||!Array.isArray(payload?.outcomes)){
          throw new Error(payload?.error||"Agent run interrupted. Check Opportunities before retrying.");
        }
        return payload;
      },async report=>{setReport(report);await checkpoint(report)});
    } catch (error) {
      setSearchError(messageFrom(error));throw error;
    } finally {
      setSearching(false);
      refresh();
    }
  }

  function inspectLead(id:string) {
    const lead=leads.find(row=>row.id===id);
    if(lead)openQualification(lead);
  }

  function conversionDetails(lead:Lead) {
    const review = reviews.get(lead.id);
    if (!review) return null;
    return <>
      <p><strong>Meeting potential</strong> {review.meeting} / <strong>Sale potential</strong> {review.sale}</p>
      <p>{review.reason}</p>
      {lead.intelligence?.growth && <details><summary>Historical conversion rates for similar leads</summary>
      {estimate(lead,leads,events).map(line=><p key={line}>{line}</p>)}
    </details>}</>;
  }

  async function canUseDraft(draft:Draft,recipient:string){
    if(!supabase)return false;
    const issue=await checkSource(draft.lead_id);
    if(issue){setDataError(issue);return false}
    const valid=await supabase.rpc("can_open_draft",{target:draft.id,recipient});
    if(valid.data!==true)setDataError("Approval or contact changed. Check activity and refresh.");
    return valid.data===true;
  }

  function openQualification(lead: Lead) {
    if(!lead.research_facts&&["discovered","under_research","qualified","awaiting_approval"].includes(lead.status))setView("research");
    setSuggestion(null);
    setDecisions({});setEligibility("Unknown");setToday(new Date().getTime());setFeedback("");setUntil("");setReason("");
    setReviewIntel({...lead.intelligence,pages:lead.intelligence?.pages?.length?lead.intelligence.pages:[{title:lead.source_title,snippet:lead.source_snippet,url:lead.source_url,published_at:null}]});
    const reasons = lead.score_reasons ?? [];
    setQualificationRatings(Object.fromEntries(reasons.map((item) => [item.criterion, item.rating])));
    setQualificationEvidence(Object.fromEntries(reasons.map((item) => [item.criterion, item.evidence])));
    setEvidenceSources(Object.fromEntries(reasons.map(item=>[item.criterion,item.source])));
    setFacts(lead.research_facts ?? "");
    setHypothesis(lead.research_hypothesis ?? "");
    setQualificationAction(lead.next_action ?? "");
    setQualificationError("");
    setQualifyingLead(lead);
  }

  const qualificationScore = qualificationScoreFor(qualificationRatings,providers.version);

  async function suggestReview() {
    if (!supabase || !qualifyingLead || analysing) return;
    setAnalysing(true);
    setQualificationError("");
    setSuggestion(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user.id !== user?.id) throw new Error("Sign in again before reviewing.");
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ task: view==="research"?"research":view==="qualification"?"qualify":"review", leadId: qualifyingLead.id }),
      });
      setUsageRefresh(value => value + 1);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Analysis unavailable.");
      if(view==="research"){
        setReviewIntel(payload.intelligence);
        setFacts(payload.summary);
        setHypothesis(payload.hypothesis);
      }else setSuggestion(payload);
    } catch (error) {
      setQualificationError(messageFrom(error));
    } finally {
      setAnalysing(false);
    }
  }

  async function saveQualification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || analysing || !qualifyingLead || !workspaceId) return;
    if(view==="research"){
      if(!facts.trim()){setQualificationError("Enter the company research summary.");return;}
      setSavingQualification(true);
      const {error}=await supabase.from("leads").update({research_facts:facts.trim(),research_hypothesis:hypothesis.trim()||null,intelligence:reviewIntel,status:"under_research",lead_score:null,score_reasons:[],next_action:"Review qualification and service fit",updated_at:new Date().toISOString()}).eq("id",qualifyingLead.id).eq("workspace_id",workspaceId).in("status",["discovered","under_research","qualified","awaiting_approval"]).select("id").single();
      setSavingQualification(false);
      if(error){setQualificationError("Cannot replace research for this stage. Refresh and check Opportunities.");return}
      setQualifyingLead(null);setView("qualification");setHandoff(qualifyingLead.company_name+" research saved. Review the score and supporting evidence next.");refresh();return;
    }
    const reasons = qualificationCriteria.map((item) => ({
      criterion: item.id,
      rating: qualificationRatings[item.id] ?? 0,
      evidence: (qualificationEvidence[item.id] ?? "").trim(),
      source: qualificationRatings[item.id] ? reviewIntel.pages?.filter(page=>[page.title,page.snippet].join("\n").includes(qualificationEvidence[item.id]?.trim()))
        .sort((a,b)=>Number(b.url===evidenceSources[item.id])-Number(a.url===evidenceSources[item.id]))[0]?.url : undefined,
    }));
    const missingEvidence = reasons.find((item) => item.rating > 0 && (!item.source||item.evidence.length<8));
    if (missingEvidence) {
      setQualificationError("Use exact quotes of 8 or more characters from a saved source for every positive rating.");
      return;
    }
    if (!facts.trim()) {
      setQualificationError("Complete the company research summary before scoring.");
      return;
    }
    if (!qualificationAction.trim()) {
      setQualificationError("Add a practical next action based on the reviewed evidence.");
      return;
    }
    if (until && (eligibility!=="Eligible"||reasons.some(r=>r.rating>0&&!decisions[r.criterion]?.decision))) {
      setQualificationError("Confirm eligibility and review each positive claim first.");
      return;
    }
    const stage = outreachReady(facts,qualificationScore,reasons,!!until)?"qualified":"under_research";
    const changeStage=["qualified","under_research","discovered"].includes(qualifyingLead.status)?{status:stage as LeadStatus}:{};
    setSavingQualification(true);
    setQualificationError("");
    if(until){
      const issue=await checkSource(qualifyingLead.id);
      if(issue){setSavingQualification(false);setQualificationError(issue);return}
    }
    const { data: reviewed, error } = await supabase
      .from("leads")
      .update({
        ...changeStage,intelligence: {...reviewIntel,version:providers.version,eligibilityReview:eligibility,decisions:JSON.stringify(decisions)}, verified_until:until||null,review_reason:reason.trim()||null, research_facts: facts.trim() || null, research_hypothesis: hypothesis.trim() || null, lead_score: qualificationScore,
        score_reasons: reasons,
        next_action: qualificationAction.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", qualifyingLead.id)
      .eq("workspace_id", qualifyingLead.workspace_id).eq("revision",qualifyingLead.revision??0)
      .select("id,status,verified_by,verified_until,gate_reasons").single();
    setSavingQualification(false);
    if (error) {
      setQualificationError("Check your new review reason, original sources, deadline and owner role. Refresh before retrying.");
      return;
    }
    refresh();
    setQualifyingLead(null);
    setView(ready(reviewed)?"outreach":"research");
    setHandoff(ready(reviewed)?qualifyingLead.company_name+" verified. Review the draft or prepare one manually if no safe excerpt was available. Founder approval is required.":qualifyingLead.company_name+" needs further research. Check the requirement evidence, service fit and score.");
  }

  async function generateDraft() {
    if (!supabase || !selectedLead) return;
    setGeneratingDraft(true);
    setDraftError("");
    setDraftSaved(false);
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session || session.user.id !== user?.id) {
      setGeneratingDraft(false);
      setDraftError(sessionError?.message ?? "Sign in again before generating a draft.");
      return;
    }
    try {
      const response = await fetch("/api/outreach", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ leadId: selectedLead.id, format }),
      });
      setUsageRefresh(value => value + 1);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `Draft generation failed (${response.status}).`);
      setDraftSubject(payload.subject as string);
      setDraftBody(payload.body as string);
    } catch (error) {
      setDraftError(messageFrom(error));
    } finally {
      setGeneratingDraft(false);
    }
  }

  async function saveDraft() {
    if (!supabase || !selectedLead || !workspaceId || !draftSubject.trim() || !draftBody.trim()) return;
    setDraftError("");
    setSavingDraft(true);
    const { data, error } = await supabase
      .from("outreach_drafts")
      .insert({
        workspace_id: workspaceId,
        lead_id: selectedLead.id,
        subject: draftSubject.trim(),
        body: draftBody.trim(),
      })
      .select("*")
      .single();
    setSavingDraft(false);
    if (error) {
      setDraftError("Could not save this version. Refresh and check qualification and approval status.");
      return;
    }
    setDrafts(current=>[data as Draft,...current.map(d=>d.lead_id===selectedLead.id?{...d,superseded:true}:d)]);
    setDraftSaved(true);setHandoff("");setView("outreach");
    setSelectedLead(null);
  }

  async function approveDraft(draft: Draft) {
    if (!supabase || !owner || !founder || reviewing || draft.status !== "draft") return;
    if (!window.confirm("As founder, approve this exact draft for the verified contact? Check sources, permission, tax, eligibility and contract terms personally. Nothing will be sent.")) return;
    setReviewing(true);
    setDataError("");
    const issue=await checkSource(draft.lead_id);
    if(issue){setReviewing(false);setDataError(issue);return}
    const { data, error } = await supabase.rpc("approve_draft", { draft_id: draft.id });
    setReviewing(false);
    if (error || data !== true) {
      setDataError("Could not approve this version. Refresh and check workspace ownership.");
      return;
    }
    refresh();
    setDraftSaved(false);setHandoff("Founder approval recorded. Any permitted outreach is manual. Log the outcome and next follow-up.");
  }

  return (
    <>
    <Crm v3={providers.v3.enabled} campaigns={founder&&providers.v3.CAMPAIGN_PLANNER} inbox={founder&&providers.v3.INBOX_SYNC&&providers.v3.V3_OUTREACH} pipeline={founder&&providers.v3.SALES_PIPELINE} reviews={reviews} view={view} go={v=>{setView(v);setHandoff("");setDraftSaved(false);setDataError("");setActivity(null)}} leads={leads} drafts={drafts} events={events} workspace={workspaceId} email={user?.email} loading={dataLoading||authLoading}
      refresh={refresh} auth={()=>user?signOut():setAuthOpen(true)} review={openQualification} draft={openDraft}
      activity={(id,kind)=>setActivity({id,kind})}
      alerts={<>
          {!supabase && <div className="notice notice-warn"><strong>Workspace credentials are not configured.</strong> Sign-in, discovery, CRM persistence, and drafts are unavailable until Supabase URL and publishable key are set. Search and AI require separate server keys.</div>}
          {handoff&&!draftSaved&&<div className="notice notice-success" role="status">{handoff}</div>}
          {draftSaved && <div className="notice notice-success" role="status">Draft saved. It has not been sent.</div>}
          {loadError && <div className="notice notice-error" role="alert">
            {loadError} <button className="button button-outline" onClick={() => setLoadAttempt(n => n + 1)}>Retry workspace</button>
          </div>}
          {dataError && <div className="notice notice-error" role="alert">{dataError}</div>}

      </>}>
          {view === "reports" && (
            <section className="metrics-grid" aria-label="Workspace metrics">
              <MetricCard label="Saved prospects" value={user && workspaceId && !dataLoading ? String(leads.length) : "—"} note={user ? "Source-backed records" : "Sign in to view"} accent="mint" />
              <MetricCard label="Qualified" value={user && workspaceId && !dataLoading ? String(qualifiedCount) : "—"} note="Qualified or further along" accent="lavender" />
              <MetricCard label="High priority" value={user && workspaceId && !dataLoading ? String(highPriorityCount) : "—"} note="Evidence-based score ≥ 80" accent="peach" />
              <MetricCard label="Meetings / won" value={user && workspaceId && !dataLoading ? `${meetingCount} / ${wonCount}` : "—"} note="Recorded outcomes" accent="blue" />
            </section>
          )}

          {workspaceId && userId && view === "reports" && <div className="panel report-detail"><dl>
            <div><dt>Verified for drafting</dt><dd>{leads.filter(ready).length}</dd></div>
            <div><dt>Drafts awaiting approval</dt><dd>{drafts.filter(d=>!d.superseded&&d.status==="draft"&&leads.some(l=>l.id===d.lead_id&&d.revision===l.revision&&ready(l))).length}</dd></div>
            <div><dt>Below threshold</dt><dd>{leads.filter(l=>l.lead_score!==null&&l.lead_score<60).length}</dd></div>
            <div><dt>Lost</dt><dd>{leads.filter(l=>l.status==="lost").length}</dd></div>
            <div><dt>Approved drafts</dt><dd>{drafts.filter(d=>!d.superseded&&d.status==="approved"&&leads.some(l=>l.id===d.lead_id&&d.revision===l.revision)).length}</dd></div>
          </dl><Evaluation workspace={workspaceId}/></div>}
          {workspaceId && userId && view === "reports" &&
            <UsageSummary userId={userId} refresh={usageRefresh} providers={providers} />}

          {workspaceId && founder && providers.v3.enabled && ["reports","discovery","outreach","opportunities"].includes(view) &&
            <Acquisition key={workspaceId} workspace={workspaceId} flags={providers.v3} view={view} leads={leads} drafts={drafts} events={events} refresh={refresh} review={openQualification}/>}
          {view === "discovery" && (
            <section className="discovery-card">
              <div className="section-heading discovery-heading">
                <div><div className="section-icon"><Icon name="search" /></div><div><h2>Search for clients</h2><p>Find buyers, research each company and score the opportunity automatically.</p></div></div>
              </div>
              {(!searchConfigured || !providers.ai) && <p className="notice notice-warn" role="status">
                Automatic discovery requires both search and AI to be configured.
              </p>}
              <div className="prompt-search">
                <label className="field"><span>Search by prompt</span>
                  <textarea value={topic} rows={3} maxLength={240}
                    onChange={e=>{setQuery(e.target.value);setPreview("")}}
                    placeholder="Find private hospitals in the UAE looking for a workflow automation partner. Check 50 sources."/>
                </label>
                <div className="examples" aria-label="Example searches">
                {[["Schools in Delhi","Find private schools in Delhi NCR seeking admission automation."],["Healthcare in Canada","Find clinics in Canada seeking an online booking system."],["UK tenders","Find UK public tenders for software development."]].map(([name,prompt])=><button key={name} type="button" onClick={()=>{setQuery(prompt);setPreview("")}}>{name}</button>)}
                </div>
                <p>Describe the buyers and what they need. Review the plan before starting a search.</p>
                <div className="ops-grid search-segments">
                <label className="field"><span>Market</span><select value={market} onChange={(event) => setMarket(event.target.value as (typeof markets)[number])}>{markets.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="field"><span>Kryntel service</span><select value={service} onChange={(event) => setService(event.target.value as Service)}>{services.map((item) => <option key={item}>{item}</option>)}</select></label>
                  <SourceLimit value={maxResults} onChange={setMaxResults}/>
                </div>
                <p>Source limit controls how many public results to check. Target buyers controls how many to research. Larger searches can use more quota.</p>
              </div>
              <DiscoveryControls value={growth} change={setGrowth} />
              <div className="draft-actions"><button className="crm-link" onClick={()=>setQuery("Compare saved leads by service fit and intent")}>Compare leads</button><button className="crm-link" onClick={()=>setQuery("Find buyers looking for software development every day at 9 AM")}>Daily search at 9 AM</button></div>
              <details><summary>Advanced filters</summary>
              <div className="draft-actions filter-actions">
                {["Find Indian startups actively looking for outsourced AI development services","UK hospitals seeking workflow automation tenders"].map(example=><button className="crm-link" key={example} onClick={()=>{setQuery(example);setPreview("")}}>{example}</button>)}
              </div>
              <div className="draft-actions filter-actions">
                <button className="button button-outline" disabled={extracting||searching||!topic.trim()} onClick={extract}>{extracting?"Extracting...":"Preview AI filters"}</button>
                <span role="status">{preview||"Enter a request above or choose an example. Manual filters also work."}</span>
              </div>
              <div className="ops-grid search-segments">
                <label className="field"><span>Buying intent</span><select value={intent} onChange={e=>setIntent(e.target.value)}>{intents.map(v=><option key={v}>{v}</option>)}</select></label>
                <label className="field"><span>Industry</span><input maxLength={40} placeholder="e.g. Healthcare" value={industry} onChange={e=>setIndustry(e.target.value)}/></label>
                <label className="field"><span>Location</span><input maxLength={40} value={location} onChange={e=>setLocation(e.target.value)} placeholder="City or region"/></label>
                <label className="field"><span>Opportunity type</span><select value={opportunityType} onChange={e=>setOpportunityType(e.target.value)}>
                  {["Any","Project","Partnership","Company prospect"].map(t=><option key={t}>{t}</option>)}
                </select></label>
                <label className="field"><span>Published within days (0 for default)</span><input type="number" min={0} max={365} step={1} value={freshness} onChange={e=>setFreshness(Math.min(365,Math.max(0,Math.floor(Number(e.target.value)))))} /></label>
                <label className="field"><span>Company type</span><input maxLength={40} placeholder="e.g. SaaS startup" value={companyType} onChange={e=>setCompanyType(e.target.value)}/></label>
              </div>
              </details>
              {searching&&workspaceId&&<Progress workspace={workspaceId}/>}
              {workspaceId?<Command key={workspaceId} workspace={workspaceId} owner={owner} prompt={query} base={{market,service,growth,maxResults}} leads={leads} discover={discover} refresh={refresh}
                restore={setQuery} inspect={inspectLead}
                schedule={value=>{setPreset(value);requestAnimationFrame(()=>document.getElementById("schedules")?.scrollIntoView())}}/>:<button className="button button-primary" onClick={()=>setAuthOpen(true)}>Sign in to plan</button>}
              <div className="discovery-disclaimer"><span>i</span><p>Research runs in batches of three. Results depend on evidence and quota. Owners verify the buyer before approval. Keep combined filters within 240 characters. Nothing is sent automatically.</p></div>
              {searchError && <div className="inline-error" role="alert">{searchError}</div>}
              {searching && <div role="status" className="search-loading"><span className="spinner" /> Checking sources, researching buyers and scoring opportunities. This can take a few minutes.</div>}
              {report && <DiscoveryResults report={report} open={setView} />}
            </section>
          )}

          {workspaceId && userId && <Operations maxResults={maxResults} preset={preset} inspect={inspectLead} growth={growth} checkSource={checkSource} founder={founder} availableProviders={providers.available} view={view} events={events} activity={activity} close={()=>setActivity(null)} key={workspaceId+"-"+(activity?.id??"")} workspace={workspaceId} user={userId} owner={owner} leads={leads} drafts={drafts} query={query} service={service} market={market} refresh={()=>{setLoadAttempt(n=>n+1);setUsageRefresh(n=>n+1)}}/>}

          {view === "outreach" && (
            <section className="panel pipeline-panel">
              <div className="section-heading pipeline-heading"><div><div className="section-icon section-icon-peach"><Icon name="mail" /></div><div><h2>Review outreach</h2><p>{providers.v3.EMAIL_SENDING?"Review every message. Gmail requires separate approval.":"All drafts require human review. External sending is not enabled."}</p></div></div></div>
              {user && !dataLoading && !loadError && suggestions.length > 0 && <div className="draft-list">
                <p>Suggested drafts are unsaved. Potential reflects fit and recorded activity. Only logged outcomes confirm meetings and sales.</p>
                {suggestions.map(l => {
                  const review = reviews.get(l.id)!;
                  const editable = !review.procurement && ready(l) && outreachReady(l.research_facts,l.lead_score,l.score_reasons);
                  return <article className="draft-card" key={l.id}>
                <strong>{l.company_name} / {review.procurement ? "Procurement enquiry for review only" : "Suggested draft"}</strong>
                <Assessment info={l.intelligence} />{conversionDetails(l)}
                <ContactDetails info={l.intelligence} event={review.contact}/>
                <h3>{review.preview?.subject}</h3><p className="draft-body">{review.preview?.body}</p>
                <button className="button button-outline" onClick={()=>editable?openDraft(l):openQualification(l)}>{editable?"Edit draft":review.procurement?"Review requirements":"Verify opportunity"}</button>
                <button className="crm-link" onClick={async()=>{const result=await supabase?.rpc("record_outcome",{w:workspaceId,l:l.id,k:"Preview rejected",note:"Preview rejected"});if(result?.error)setDataError("Unable to reject preview");else refresh()}}>Reject preview</button>
              </article>})}</div>}
              {!user ? <EmptyState title="Sign in to manage drafts" text="Drafts are private to your workspace." action={() => setAuthOpen(true)} /> : dataLoading ? <div className="empty-inline">Loading drafts…</div> : loadError ? <div className="empty-inline">Drafts unavailable</div> : drafts.length === 0 && suggestions.length === 0 ? <EmptyState title="No drafts yet" text="Check for an active opportunity with a business contact and no prior outreach or holds." action={() => setView("contacts")} actionLabel="Review contacts" /> : <ReviewWorkspace key={workspaceId} drafts={drafts} leads={leads}>{drafts.map((draft) => {
                const linkedLead = leads.find((lead) => lead.id === draft.lead_id);
                const verification=events.find(row=>row.lead_id===draft.lead_id && row.kind.startsWith("Contact "));
                const recipient=displayContact(linkedLead?.intelligence,verification);
                const hold=events.some(row=>row.lead_id===draft.lead_id&&row.kind==="Mailbox hold");
                const eligible=!hold && linkedLead && !draft.superseded && draft.revision===linkedLead.revision && ready(linkedLead) && outreachReady(linkedLead.research_facts,linkedLead.lead_score,linkedLead.score_reasons) && !["won","lost"].includes(linkedLead.status);
                return <article className="draft-card" key={draft.id}><div className="draft-card-top"><div><span className="draft-tag">{draft.superseded||draft.revision!==linkedLead?.revision?"SUPERSEDED":draft.status === "approved" ? "APPROVED" : "DRAFT"} · {draft.id.slice(0,6)}</span><h3>{draft.subject}</h3></div><span className="draft-date">{formatDate(draft.created_at)}</span></div><p className="draft-company">{linkedLead?.company_name ?? "Saved prospect"}</p>{linkedLead&&<details className="review-context"><summary>Company and contact details · Fit {linkedLead.lead_score??"—"}</summary><Assessment info={linkedLead.intelligence}/>{conversionDetails(linkedLead)}<ContactDetails info={linkedLead.intelligence} event={verification} /><button className="crm-link" onClick={()=>setView("contacts")}>View contacts</button></details>}<p className="draft-body">{draft.body}</p><a className="source-link" href={linkedLead && sourceKey(linkedLead.source_url) ? linkedLead.source_url : undefined} target="_blank" rel="noreferrer">{linkedLead ? "Review source" : "Source unavailable"} <Icon name="arrow" size={13} /></a>
                  {eligible && draft.status === "approved" && <div className="draft-actions">
                    {recipient.verified && draft.approved_contact && draft.approved_contact===verification?.id ? <>
                      <button className="button button-outline" onClick={async()=>{if(verification&&await canUseDraft(draft,verification.id)){
                        try{await navigator.clipboard.writeText(draft.subject+"\n\n"+draft.body)}
                        catch{setDataError("Clipboard access is unavailable. Check browser permissions.")}
                      }}}>Copy approved draft</button>
                      {recipient.email && <button className="button button-outline" onClick={async()=>{
                        if(!recipient.email||!await canUseDraft(draft,verification.id))return;
                        window.location.href="mailto:"+encodeURIComponent(recipient.email).replace("%40","@")+"?subject="+encodeURIComponent(draft.subject)+"&body="+encodeURIComponent(draft.body);
                      }}>Open in email app</button>}
                      <button className="button button-primary" onClick={()=>setActivity({id:draft.lead_id,kind:"Sent"})}>Record manual send</button>
                      <span>Use only the authorized, verified channel. Confirm commercial terms separately.</span>
                    </> : <span>Verify channel permission in Contacts and obtain fresh founder approval on a new copy.</span>}
                  </div>}
                  {!eligible && <p>{hold?"Mailbox reply pending review. Outreach blocked.":"Complete research and qualification for an open opportunity to enable outreach."}</p>}
                  {eligible && linkedLead && <div className="draft-actions">
                    <button className="button button-outline" onClick={() => {
                      setSelectedLead(linkedLead);
                      setDraftSubject(draft.subject);
                      setDraftBody(draft.body);
                      setDraftError("");
                      setDraftSaved(false);
                    }}>Edit a copy</button>
                    {draft.status==="draft" && (!founder ? <span>Only the designated founder can approve outreach.</span>
                      : !recipient.verified || !verification?.detail.includes(" | Permission - confirmed | ") ?
                      <span>Verify contact and channel permission in Contacts first.</span> :
                      <button className="button button-primary" disabled={reviewing || !sourceKey(linkedLead.source_url)} onClick={() => approveDraft(draft)}>Approve for {recipient.email||recipient.contactPage||recipient.phone}</button>)}
                  </div>}
                </article>;
              })}</ReviewWorkspace>}
            </section>
          )}

    </Crm>
      {authOpen && <AuthDialog initialMessage={authMessage} onClose={() => { setAuthOpen(false); setAuthMessage(""); }} />}

      {selectedLead && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { if (!generatingDraft && !savingDraft) setSelectedLead(null); } }}><section className="modal draft-modal" role="dialog" aria-modal="true" aria-labelledby="draft-title"><button className="modal-close" disabled={generatingDraft || savingDraft} onClick={() => setSelectedLead(null)} aria-label="Close">×</button><p className="eyebrow">HUMAN-REVIEWED OUTREACH</p><h2 id="draft-title">Prepare outreach</h2><p className="modal-subtitle">For {selectedLead.company_name} · based on this <a href={sourceKey(selectedLead.source_url) ? selectedLead.source_url : undefined} target="_blank" rel="noreferrer">public source</a>.</p>{!sourceMentionsCompany(selectedLead.company_name,selectedLead.source_title,selectedLead.source_snippet,selectedLead.source_url) && <p className="notice notice-warn">Check the recipient. The source from {hostFromUrl(selectedLead.source_url)} does not mention {selectedLead.company_name} by name. Verify the company before using this draft.</p>}<div className="draft-evidence"><b>Source evidence</b><p>{selectedLead.source_snippet}</p></div><label className="field">Format<select value={format} onChange={e=>setFormat(e.target.value)}>{["Email","LinkedIn message","Follow-up","Proposal outline","Discovery call talking points"].map(f=><option key={f}>{f}</option>)}</select></label><div className="draft-actions"><button className="button button-outline" onClick={generateDraft} disabled={!providers.ai || generatingDraft || savingDraft}>{generatingDraft ? <><span className="spinner" /> Generating</> : "Generate with AI"}</button><span>{providers.ai ? "Company and public source evidence go to " + providers.ai + ". Verify every claim." : "AI unavailable. Write a draft manually."}</span></div>{draftError && <div className="inline-error" role="alert">{draftError}</div>}
        {draftError && format==="Email" && !draftSubject && !draftBody && <button type="button" className="button button-outline" onClick={()=>{
          setDraftSubject("A question about "+selectedLead.service.toLowerCase());
          setDraftBody(`Hello,\n\nIs ${selectedLead.service.toLowerCase()} a priority for your team at ${selectedLead.company_name}? I work with Kryntel.ai and would like to understand what you are working on before suggesting an approach.\n\nWould a short conversation next week be useful? If a colleague handles this area, I would appreciate an introduction.\n\nThank you for your time.`);
          setDraftError("");
        }}>Use a basic email template without AI</button>}<label className="field draft-edit-field"><span>Subject</span><input disabled={generatingDraft || savingDraft} value={draftSubject} onChange={(event) => setDraftSubject(event.target.value)} placeholder="Generate a draft or write your own" maxLength={250} /></label><label className="field draft-edit-field"><span>Message</span><textarea rows={7} disabled={generatingDraft || savingDraft} value={draftBody} onChange={(event) => setDraftBody(event.target.value)} placeholder="Write or edit a personalised introduction grounded in the source evidence." maxLength={5000} /></label><div className="draft-modal-footer"><span>Draft only · no sending integration</span><button className="button button-primary" onClick={saveDraft} disabled={generatingDraft || savingDraft || !draftSubject.trim() || !draftBody.trim() || !workspaceId}>Save draft</button></div></section></div>}

      {qualifyingLead && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!analysing && !savingQualification && event.target === event.currentTarget) setQualifyingLead(null); }}><section className="modal qualification-modal" role="dialog" aria-modal="true" aria-labelledby="qualification-title"><button className="modal-close" disabled={analysing || savingQualification} onClick={() => setQualifyingLead(null)} aria-label="Close">×</button><p className="eyebrow">{view==="research"?"COMPANY RESEARCH":"EVIDENCE-BASED QUALIFICATION"}</p><h2 id="qualification-title">{view==="research"?"Research":"Score"} {qualifyingLead.company_name}</h2><p className="modal-subtitle">{view==="research"?"Review the evidence and separate facts from hypotheses. Saving research resets prior ratings.":"Rate each criterion from 0 to 4 and cite evidence for every positive rating."} <a href={sourceKey(qualifyingLead.source_url) ? qualifyingLead.source_url : undefined} target="_blank" rel="noreferrer">Review the source ↗</a></p>{view!=="research"&&<div className="qualification-score"><span>Opportunity score ({providers.version})</span><strong>{qualificationScore}<small> / 100</small></strong></div>}<form onSubmit={saveQualification}>
        <div className="draft-evidence">
        <b>{priority(qualificationScore)} | Evidence confidence: {qualifyingLead.confidence??"Unverified"}</b>
        <Assessment info={qualifyingLead.intelligence}/>{conversionDetails(qualifyingLead)}<p>Outreach: {ready(qualifyingLead)?"Ready for human review":qualifyingLead.gate_reasons?.join(", ")||"Verify identity, dates and requirement"}</p>
        <p>V1 {qualificationScoreFor(qualificationRatings)} / V2 {qualificationScoreFor(qualificationRatings,"v2")} | Signal: {reviewIntel.strength??"Unknown"}</p>
        <p>Submission deadline {reviewIntel.deadline || "unknown"}. Check the original notice for the exact cutoff and any amendments.</p>
        <p>{reviewIntel.support} {reviewIntel.contradiction&&<a href={sourceKey(reviewIntel.contradiction)?reviewIntel.contradiction:undefined} target="_blank" rel="noreferrer">Check possible closure</a>}</p>
        <b>Source excerpt</b><p>{qualifyingLead.source_snippet}</p>
        {reviewIntel.pages?.map(p=><details key={p.url}><summary>{p.title} | {p.published_at||"Date unknown"}</summary><p>{p.snippet}</p><a href={sourceKey(p.url)?p.url:undefined} target="_blank" rel="noreferrer">Check source</a></details>)}
        <label className="field">Lead feedback<select value="" onChange={async e=>{
          const category=e.target.value;if(!category||!supabase)return;
          const {error}=await supabase.from("lead_feedback").insert({workspace_id:workspaceId,lead_id:qualifyingLead.id,category});
          setFeedback(error?"Feedback unavailable.":"Recorded: "+category)
        }}><option value="">Record feedback</option>{["Relevant lead","Irrelevant lead","Incorrect company information","Incorrect buying signal","Weak evidence","Expired opportunity","Incorrect outreach"].map(v=><option key={v}>{v}</option>)}</select></label><span role="status">{feedback}</span></div>
        {providers.ai && <div className="draft-actions">
          <button type="button" className="button button-outline" disabled={analysing || savingQualification} onClick={suggestReview}>
            {analysing ? "Analysing..." : view==="research"?"Research company":view==="qualification"?"Qualify opportunity":"Run research and qualification"}
          </button>
          <span>Shares public evidence with {providers.ai}. Review suggestions before saving.</span>
        </div>}
        {suggestion && <section className="draft-evidence">
          <b>AI suggestions for {qualifyingLead.service} &middot; verify against the source</b>
          <p>Summary &middot; {suggestion.summary}</p>
          <p>{suggestion.ratings.service_fit >= 2
            ? "Suggested service " + qualifyingLead.service
            : "Insufficient evidence to recommend the selected service."}</p>
          <p>Hypothesis &middot; {suggestion.hypothesis}</p>
          <p>Next action &middot; {suggestion.nextAction}</p>
          <p>Suggested score &middot; {qualificationScoreFor(suggestion.ratings,providers.version)} / 100</p>
          {qualificationCriteria.map(({ id, label }) => suggestion.ratings[id] ?
            <p key={id}>{label} &middot; {suggestion.ratings[id]}/4 &middot; {suggestion.evidence[id]}</p> : null)}
          <button type="button" className="button button-outline" disabled={savingQualification} onClick={() => {
            setReviewIntel(suggestion.intelligence);
            setFacts(suggestion.summary);
            setHypothesis(suggestion.hypothesis);
            setQualificationAction(suggestion.nextAction);
            setQualificationRatings(suggestion.ratings);
            setQualificationEvidence(suggestion.evidence);
            setEvidenceSources(suggestion.sources);
            setSuggestion(null);
          }}>Replace form with suggestions for review</button>
        </section>}
        <section className="draft-evidence">
          <b>2. Company research</b>
          {(suggestion?.intelligence??reviewIntel).pages?.map(page=><details key={page.url}>
            <summary>{page.title||page.url}</summary><p>{page.snippet}</p>
            {sourceKey(page.url)&&<a href={page.url} target="_blank" rel="noreferrer">Review source</a>}
          </details>)}
        </section>
        <label className="field draft-edit-field">Research summary · verify against the original sources
          <textarea maxLength={2000} value={facts} onChange={event => setFacts(event.target.value)} />
        </label>
        <label className="field draft-edit-field">Opportunity hypothesis · unverified
          <textarea maxLength={1000} value={hypothesis} onChange={event => setHypothesis(event.target.value)} />
        </label>
        {view==="research"?<>
          {qualificationError&&<p role="alert" className="inline-error">{qualificationError}</p>}
          <button className="button button-primary" disabled={savingQualification||analysing}>Save research and continue to qualification</button></>:<>
        <section className="draft-evidence"><b>3. Qualification and opportunity</b>
          <p>Service recommendation: {(suggestion?.intelligence??reviewIntel).recommended || "Pending evidence"}</p>
          <ContactDetails info={suggestion?.intelligence??reviewIntel} event={events.find(row=>row.lead_id===qualifyingLead.id && row.kind.startsWith("Contact "))} />
          <p>Suggested role: {(suggestion?.intelligence??reviewIntel).target || "Identify the decision-maker"}</p>
          <p>Follow-up: {(suggestion?.intelligence??reviewIntel).followUp || "Review the next action"}</p>
        </section>
        <label className="field">Review reason (required for every owner review)<input value={reason} minLength={8} maxLength={500} required onChange={e=>setReason(e.target.value)} /></label>
        {owner && <label className="field">Bidder eligibility after checking the latest source, geography, restrictions and scope
          <select value={eligibility} onChange={e=>setEligibility(e.target.value)}>
            <option>Unknown</option><option>Eligible</option><option>Ineligible</option>
          </select>
        </label>}
        {owner&&<label className="field">I verified the company, all claims and open vendor requirement against original sources. Valid through (earlier of deadline or 30 days, leave blank if uncertain)<input type="date" min={new Date(today).toISOString().slice(0,10)} max={new Date(today+30*86400000).toISOString().slice(0,10)} value={until} onChange={e=>setUntil(e.target.value)} /></label>}
        <div className="criteria-list">{qualificationCriteria.map((item) => <div className="criterion" key={item.id}><label htmlFor={`rating-${item.id}`}>{item.label}<meter aria-label={item.label+" rating"} value={qualificationRatings[item.id]??0} max={4} min={0}/><small style={{display:"block"}}>{rubrics[qualificationCriteria.indexOf(item)]}</small></label><select id={`rating-${item.id}`} value={qualificationRatings[item.id] ?? 0} onChange={(event) => setQualificationRatings((current) => ({ ...current, [item.id]: Number(event.target.value) }))}><option value={0}>0 · No evidence</option><option value={1}>1 · Weak signal</option><option value={2}>2 · Partial evidence</option><option value={3}>3 · Strong evidence</option><option value={4}>4 · Explicit requirement</option></select>{(qualificationRatings[item.id] ?? 0) > 0 && <input aria-label={`${item.label} source evidence`} value={qualificationEvidence[item.id] ?? ""} onChange={(event) => setQualificationEvidence((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Exact excerpt from the linked source" maxLength={500} required />}
        {owner && <div>
          <select aria-label={item.label+" decision"} value={decisions[item.id]?.decision||""}
            onChange={e=>{
              const decision=e.target.value;
              setDecisions(previous=>{
                const next={...previous};
                if(!decision) delete next[item.id];
                else next[item.id]={decision,reason:""};
                return next;
              });
              if(decision==="Reject")setQualificationRatings(prev=>({...prev,[item.id]:0}));
            }}>
            <option value="">Pending review</option><option>Approve</option><option>Correct</option><option>Reject</option>
          </select>
          {decisions[item.id] && <input required minLength={8} maxLength={500} placeholder="Reason for this decision" aria-label={item.label+" reason"}
            value={decisions[item.id].reason} onChange={e=>setDecisions(prev=>({...prev,[item.id]:{...prev[item.id],reason:e.target.value}}))}/>}
        </div>}</div>)}</div><label className="field qualification-next"><span>Recommended next action</span><input value={qualificationAction} onChange={(event) => setQualificationAction(event.target.value)} placeholder="e.g. Review project details and identify the appropriate contact" maxLength={500} required /></label>{qualificationError && <div className="inline-error" role="alert">{qualificationError}</div>}<div className="qualification-modal-footer"><p>{providers.version} rubric. Owner verification expires automatically.</p><button className="button button-primary" disabled={analysing || savingQualification}>{savingQualification ? "Saving…" : "Save qualification"}</button></div></>}</form></section></div>}
    </>
  );
}

function EmptyState({
  title,
  text,
  action,
  actionLabel = "Sign in to continue",
}: {
  title: string;
  text: string;
  action?: () => void;
  actionLabel?: string;
}) {
  return <div className="empty-state"><div className="empty-icon"><Icon name="search" size={20} /></div><h3>{title}</h3><p>{text}</p>{action && <button className="button button-outline" onClick={action}>{actionLabel} <Icon name="arrow" size={14} /></button>}</div>;
}

function UsageSummary({ userId, refresh, providers }: { userId: string; refresh: number; providers: Providers }) {
  const [summary, setSummary] = useState("Checking your provider usage...");
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const controller = new AbortController();
    async function load() {
      const today = new Date().toISOString().slice(0, 10);
      const { data, error } = await client.from("provider_usage").select("provider,attempts")
        .eq("user_id", userId).eq("usage_day", today).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) {
        setSummary("Provider usage unavailable.");
        return;
      }
      const counts = [...new Set([providers.search, providers.ai,...data.map(row=>row.provider)])].filter(Boolean).map(name => {
        const attempts = data.find(row => row.provider === name)?.attempts ?? 0;
        return name + " " + attempts + "/15";
      });
      setSummary("Your attempts on " + today + " (UTC) · " + counts.join(" · ") + ". Shared limits also apply.");
    }
    void load();
    return () => controller.abort();
  }, [userId, refresh, providers.search, providers.ai]);
  return <p className="usage-summary" role="status">{summary}</p>;
}

function Evaluation({workspace}:{workspace:string}){
 const [summary,setSummary]=useState("Not evaluated");
 useEffect(()=>{
   let active=true;
   void supabase?.from("evaluation_runs").select("experiment,metrics,sample_size").eq("workspace_id",workspace).eq("split","test").order("created_at",{ascending:false}).limit(1).maybeSingle().then(({data,error})=>{
     if(!active)return;
     setSummary(error?"Evaluation unavailable":data?"Experiment "+data.experiment+" | n="+data.sample_size+" | "+["accuracy","precision","recall","f1"].map(k=>typeof data.metrics[k]==="number"?Math.round(data.metrics[k]*100)+"%":"Not evaluated").join(" / "):"Not evaluated");
   });
   return ()=>{active=false};
 },[workspace]);
 return <p>Accuracy / precision / recall / F1: {summary}</p>;
}
