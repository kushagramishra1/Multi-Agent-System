"use client";

import { outreachReady } from "@/lib/agents.mts";
import {Crm,type View} from "./crm";
import { Operations,type Entry } from "./operations";
import { qualificationCriteria, qualificationScoreFor } from "@/lib/qualification.mts";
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

type Intelligence = Partial<Awaited<ReturnType<typeof import("@/lib/agents.mts").qualifyOpportunity>>["intel"]>;

export type Lead = {
  id: string;
  workspace_id: string;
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
  criterion: string;
  rating: number;
  evidence: string;
};

type DiscoveryResult = {
  title: string;
  url: string;
  snippet: string;
  pageAge: string | null;
};

export type Draft = {
  id: string;
  lead_id: string;
  subject: string;
  body: string;
  status: "draft" | "approved";
  created_at: string;
};

const stages: { value: LeadStatus; label: string }[] = [
  { value: "discovered", label: "Discovered" },
  { value: "under_research", label: "Under research" },
  { value: "qualified", label: "Qualified" },
  { value: "awaiting_approval", label: "Awaiting approval" },
  { value: "contacted", label: "Contacted" },
  { value: "reply_received", label: "Reply received" },
  { value: "meeting_scheduled", label: "Meeting scheduled" },
  { value: "proposal_submitted", label: "Proposal submitted" },
  { value: "negotiation", label: "Negotiation" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
];

// Capture the link type before Supabase consumes the callback fragment.
const recoveryLink = typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
const recoveryKey = "kryntel.passwordRecovery";
const supabase = getSupabaseClient();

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
  name: "grid" | "search" | "users" | "mail" | "plus" | "arrow" | "chevron";
  size?: number;
}) {
  const paths: Record<typeof name, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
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

type Providers = { search: string | null; ai: string | null };
type Suggestion = NonNullable<ReturnType<typeof import("@/lib/review.mts").validateReview>> & {intelligence: Intelligence};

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
  const [handoff,setHandoff]=useState("");
  const [events,setEvents]=useState<Entry[]>([]);
  const [activity,setActivity]=useState<{id:string;kind:string}|null>(null);
  function refresh(){setLoadAttempt(n=>n+1);setUsageRefresh(n=>n+1)}
  function openDraft(lead:Lead){
    setSelectedLead(lead);setFormat("Email");setDraftSubject("");setDraftBody("");setDraftError("");setDraftSaved(false)
  }
  const [topic, setQuery] = useState("");
  const [industry,setIndustry]=useState("");
  const [companyType,setCompanyType]=useState("");
  const query=[topic,industry,companyType].map(v=>v.trim()).filter(Boolean).join(" ");
  const [market, setMarket] = useState<(typeof markets)[number]>("India");
  const [service, setService] = useState<Service>(services[0]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResults, setSearchResults] = useState<DiscoveryResult[]>([]);
  const [search, setSearch] = useState<{ query: string; market: string; service: Service; date: string } | null>(null);
  const [savingUrl, setSavingUrl] = useState("");
  const [pipelineQuery, setPipelineQuery] = useState("");
  const [band,setBand]=useState("All scores");

  const [statusFilter, setStatusFilter] = useState<"all" | LeadStatus>("all");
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
      const [leadResponse, draftResponse] = await Promise.all([
        client.from("leads").select("*").eq("workspace_id", id).order("created_at", { ascending: false }).abortSignal(signal),
        client.from("outreach_drafts").select("*").eq("workspace_id", id).order("created_at", { ascending: false }).abortSignal(signal),
      ]);
      if (signal.aborted) return;
      if (leadResponse.error) throw new Error("Could not load the lead pipeline.");
      if (draftResponse.error) throw new Error("Could not load outreach drafts.");
      setOwner(membership.data.role === "owner");
      setWorkspaceId(id);
      setLeads(leadResponse.data as Lead[]);
      setDrafts(draftResponse.data as Draft[]);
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
  const highPriorityCount = leads.filter((lead) => lead.lead_score !== null && lead.lead_score >= 80).length;
  const wonCount = leads.filter((lead) => lead.status === "won").length;
  const meetingCount = leads.filter((lead) => lead.status === "meeting_scheduled").length;
  const term = pipelineQuery.trim().toLowerCase();
  const filteredLeads = leads.filter(lead =>
    (statusFilter === "all" || lead.status === statusFilter) &&
    (band==="All scores" || band===(lead.lead_score===null?"Unscored":lead.lead_score>=80?"High":lead.lead_score>=60?"Medium":lead.lead_score>=40?"Low":"Not relevant")) &&

    (!term || [lead.company_name, lead.country, lead.description, lead.service, lead.source_url,
      lead.source_title, lead.source_snippet, lead.research_facts, lead.intelligence?.location, lead.intelligence?.industry, lead.intelligence?.project, lead.intelligence?.person].some(field => field?.toLowerCase().includes(term)))
  );
  const sourceUrls = useMemo(() => new Set(leads.map((lead) => sourceKey(lead.source_url))), [leads]);

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setDataError(`Could not sign out: ${error.message}`);
  }

  async function discover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !user) {
      setAuthOpen(true);
      setAuthMessage("Sign in to search the public web with your workspace.");
      return;
    }
    // The discovery route verifies membership separately from loading CRM records.
    if (!searchConfigured || searching) return;
    setSearching(true);
    setSearchError("");
    setSearchResults([]);
    setSearch(null);
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) throw new Error(sessionError?.message ?? "Sign in again before searching.");
      const response = await fetch("/api/discover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ query, market, service }),
      });
      setUsageRefresh(value => value + 1);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || `Discovery failed (${response.status}).`);
      setSearchResults(payload.results as DiscoveryResult[]);
      setSearch({ query, market, service, date: payload.discoveredAt });
    } catch (error) {
      setSearchError(messageFrom(error));
    } finally {
      setSearching(false);
    }
  }

  async function saveLead(result: DiscoveryResult, companyName: string) {
    if (!supabase || !user || !workspaceId) {
      setAuthOpen(true);
      setAuthMessage("Sign in to save source-backed prospects to your workspace.");
      return;
    }
    if (!search) return;
    if (!companyName.trim()) {
      setSearchError("Enter the company name after reviewing the source before saving it.");
      return;
    }
    if(leads.some(l=>l.company_name.toLowerCase()===companyName.trim().toLowerCase())){
      setSearchError("Company already saved. Add another opportunity in Activity.");
      return;
    }
    setSavingUrl(result.url);
    setSearchError("");
    const { data, error } = await supabase
      .from("leads")
      .insert({
        workspace_id: workspaceId,
        company_name: companyName.trim(),
        country: null,
        service: search.service,
        description: [search.market, search.query.trim()].join(" · "),
        source_url: result.url,
        source_title: result.title,
        source_snippet: result.snippet,
        discovered_at: search.date,
      })
      .select("*")
      .single();
    if (error) {
      setSearchError(error.code === "23505" ? "This source is already saved in the workspace." : `Could not save this lead: ${error.message}`);
    } else {
      setLeads((current) => [data as Lead, ...current]);
    }
    setSavingUrl("");
  }

  async function updateStatus(lead: Lead, status: LeadStatus) {
    if (!supabase) return;
    if(["qualified","awaiting_approval"].includes(status)&&!outreachReady(lead.research_facts,lead.lead_score,lead.score_reasons)){
      setDataError("Complete research, evidence and qualification first. Leads below 60 require further research.");return;
    }
    const outcome:Partial<Record<LeadStatus,string>>={contacted:"Sent",reply_received:"Reply",meeting_scheduled:"Meeting",proposal_submitted:"Proposal",negotiation:"Negotiation",won:"Won",lost:"Lost"};
    if(outcome[status]){setActivity({id:lead.id,kind:outcome[status]!});return;}
    if (lead.lead_score === null && !["discovered", "under_research", "lost"].includes(status)) {
      setDataError("Score this lead against the source before advancing its stage.");
      return;
    }
    setDataError("");
    const { error } = await supabase
      .from("leads")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", lead.id)
      .eq("workspace_id", lead.workspace_id)
      .select("id").single();
    if (error) setDataError(`Could not update pipeline status: ${error.message}`);
    else setLeads((current) => current.map((item) => item.id === lead.id ? { ...item, status } : item));
  }

  function openQualification(lead: Lead) {
    if(!lead.research_facts&&["discovered","under_research","qualified","awaiting_approval"].includes(lead.status))setView("research");
    setSuggestion(null);
    setReviewIntel(lead.intelligence??{});
    const reasons = lead.score_reasons ?? [];
    setQualificationRatings(Object.fromEntries(reasons.map((item) => [item.criterion, item.rating])));
    setQualificationEvidence(Object.fromEntries(reasons.map((item) => [item.criterion, item.evidence])));
    setFacts(lead.research_facts ?? "");
    setHypothesis(lead.research_hypothesis ?? "");
    setQualificationAction(lead.next_action ?? "");
    setQualificationError("");
    setQualifyingLead(lead);
  }

  const qualificationScore = qualificationScoreFor(qualificationRatings);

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
      if(error){setQualificationError("Cannot replace research for this stage. Refresh and check the pipeline.");return}
      setQualifyingLead(null);setView("qualification");setHandoff(qualifyingLead.company_name+" research saved. Review the score and supporting evidence next.");refresh();return;
    }
    const reasons = qualificationCriteria.map((item) => ({
      criterion: item.id,
      rating: qualificationRatings[item.id] ?? 0,
      evidence: (qualificationEvidence[item.id] ?? "").trim(),
      source: qualificationRatings[item.id] ? reviewIntel.pages?.find(page=>[page.title,page.snippet].join("\n").includes(qualificationEvidence[item.id]?.trim()))?.url : undefined,
    }));
    const missingEvidence = reasons.find((item) => item.rating > 0 && !item.evidence);
    if (missingEvidence) {
      setQualificationError("Add the source evidence supporting every rating above zero.");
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
    const stage = outreachReady(facts,qualificationScore,reasons)?"qualified":"under_research";
    const changeStage=["qualified","under_research","discovered"].includes(qualifyingLead.status)?{status:stage as LeadStatus}:{};
    setSavingQualification(true);
    setQualificationError("");
    const { error } = await supabase
      .from("leads")
      .update({
        ...changeStage,intelligence: reviewIntel, research_facts: facts.trim() || null, research_hypothesis: hypothesis.trim() || null, lead_score: qualificationScore,
        score_reasons: reasons,
        next_action: qualificationAction.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", qualifyingLead.id)
      .eq("workspace_id", qualifyingLead.workspace_id)
      .select("id").single();
    setSavingQualification(false);
    if (error) {
      setQualificationError(`Could not save qualification: ${error.message}`);
      return;
    }
    setLeads((current) => current.map((lead) =>
      lead.id === qualifyingLead.id
        ? { ...lead,...changeStage, intelligence:reviewIntel, research_facts: facts.trim() || null, research_hypothesis: hypothesis.trim() || null, lead_score: qualificationScore, score_reasons: reasons, next_action: qualificationAction.trim() }
        : lead,
    ));
    setQualifyingLead(null);
    setView(stage==="qualified"?"development":"research");
    setHandoff(stage==="qualified"?qualifyingLead.company_name+" qualified at "+qualificationScore+"/100. Prepare a draft for founder approval.":qualifyingLead.company_name+" needs further research. Check the requirement evidence, service fit and score.");
  }

  async function generateDraft() {
    if (!supabase || !selectedLead) return;
    setGeneratingDraft(true);
    setDraftError("");
    setDraftSaved(false);
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session) {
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
      setDraftError(`Could not save this draft: ${error.message}`);
      return;
    }
    setDrafts((current) => [data as Draft, ...current]);
    setDraftSaved(true);setHandoff("");setView("outreach");
    setSelectedLead(null);
  }

  async function approveDraft(draft: Draft) {
    if (!supabase || !owner || reviewing || draft.status !== "draft") return;
    if (!window.confirm("Approve this exact draft after checking its claims against the source? Nothing will be sent.")) return;
    setReviewing(true);
    setDataError("");
    const { data, error } = await supabase.rpc("approve_draft", { draft_id: draft.id });
    setReviewing(false);
    if (error || data !== true) {
      setDataError("Could not approve this version. Refresh and check workspace ownership.");
      return;
    }
    setDrafts(current => current.map(item => item.id === draft.id ? { ...item, status: "approved" } : item));
    setDraftSaved(false);setHandoff("Approved. Send the approved version externally, record the send and schedule a follow-up.");
  }

  return (
    <>
    <Crm view={view} go={v=>{setView(v);setHandoff("");setDraftSaved(false);setDataError("");setActivity(null)}} leads={leads} drafts={drafts} events={events} workspace={workspaceId} email={user?.email} loading={dataLoading||authLoading}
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
              <MetricCard label="Qualified" value={user && workspaceId && !dataLoading ? String(qualifiedCount) : "—"} note="Moved by your team" accent="lavender" />
              <MetricCard label="High priority" value={user && workspaceId && !dataLoading ? String(highPriorityCount) : "—"} note="Evidence-based score ≥ 80" accent="peach" />
              <MetricCard label="Meetings / won" value={user && workspaceId && !dataLoading ? `${meetingCount} / ${wonCount}` : "—"} note="Recorded outcomes" accent="blue" />
            </section>
          )}

          {workspaceId && userId && view === "reports" &&
            <UsageSummary userId={userId} refresh={usageRefresh} providers={providers} />}

          {view === "discovery" && (
            <section className="discovery-card">
              <div className="section-heading discovery-heading">
                <div><div className="section-icon"><Icon name="search" /></div><div><h2>Discover opportunities</h2><p>Search public web pages for a real, reviewable signal.</p></div></div>
                <span className="provider-badge">{providers.search || "Search offline"}</span>
              </div>
              {!searchConfigured && <p className="notice notice-warn" role="status">
                Web search is unavailable. An administrator must configure Tavily or Brave and redeploy.
              </p>}
              <div className="ops-grid search-segments">
                <label className="field"><span>Industry</span><input maxLength={40} placeholder="e.g. Healthcare" value={industry} onChange={e=>setIndustry(e.target.value)}/></label>
                <label className="field"><span>Company type</span><input maxLength={40} placeholder="e.g. SaaS startup" value={companyType} onChange={e=>setCompanyType(e.target.value)}/></label>
              </div>
              <form className="discovery-form" onSubmit={discover}>
                <label className="field search-field"><span>What are you looking for?</span><div className="input-with-icon"><Icon name="search" size={18} /><input value={topic} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. startup hiring for an AI implementation partner" maxLength={158} /></div></label>
                <label className="field"><span>Market</span><select value={market} onChange={(event) => setMarket(event.target.value as (typeof markets)[number])}>{markets.map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="field"><span>Kryntel service</span><select value={service} onChange={(event) => setService(event.target.value as Service)}>{services.map((item) => <option key={item}>{item}</option>)}</select></label>
                <button className="button button-primary search-button" disabled={!supabase || !searchConfigured || authLoading || searching || !query.trim()}>{searching ? <><span className="spinner" /> Searching</> : <>Search the web <Icon name="arrow" size={15} /></>}</button>
              </form>
              <div className="discovery-disclaimer"><span>i</span><p>Results are public pages—not verified buying intent. Review each source before saving or qualifying a prospect. This does not scrape LinkedIn or collect private contact details.</p></div>
              {searchError && <div className="inline-error" role="alert">{searchError}</div>}
              {searching && <div className="search-loading"><span className="spinner" /> Searching the public web for source pages…</div>}
              {!searching && search && (
                <div className="results-block">
                  <div className="results-header"><div><h3>Search results</h3><span>{searchResults.length} public source{searchResults.length === 1 ? "" : "s"} · searched {formatDate(search.date)}</span></div><span className="results-caveat">Not yet qualified</span></div>
                  {searchResults.length === 0 ? <div className="empty-inline">No results were returned for this search. Try another query or market.</div> : <div className="result-list">{searchResults.map((result) => <SearchResultCard key={result.url} result={result} duplicate={sourceUrls.has(sourceKey(result.url))} canSave={Boolean(workspaceId)} saving={savingUrl === result.url} onSave={saveLead} />)}</div>}
                </div>
              )}
            </section>
          )}

          {workspaceId && userId && <Operations view={view} events={events} setEvents={setEvents} activity={activity} close={()=>setActivity(null)} key={workspaceId+"-"+(activity?.id??"")} workspace={workspaceId} user={userId} owner={owner} leads={leads} drafts={drafts} query={query} service={service} market={market} refresh={()=>{setLoadAttempt(n=>n+1);setUsageRefresh(n=>n+1)}}/>}

          {view === "leads" && (
            <section className="panel pipeline-panel">
              <div className="section-heading pipeline-heading">
                <div><div className="section-icon section-icon-blue"><Icon name="users" /></div><div><h2>Company stages</h2><p>Only saved records from your workspace are shown.</p></div></div>
                <div className="table-actions"><label className="filter-label" htmlFor="status-filter">Status</label><select id="status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "all" | LeadStatus)}><option value="all">All statuses</option>{stages.map((stage) => <option value={stage.value} key={stage.value}>{stage.label}</option>)}</select></div>
              </div>
              {workspaceId && leads.length > 0 && <div className="pipeline-filters">
                <label className="field">Search saved leads
                  <input type="search" placeholder="Company, market, service or source" value={pipelineQuery}
                    onChange={event => setPipelineQuery(event.target.value)} />
                </label>
                <label className="field">Score band<select value={band} onChange={e=>setBand(e.target.value)}>{["All scores","High","Medium","Low","Not relevant","Unscored"].map(b=><option key={b}>{b}</option>)}</select></label>

              </div>}
              {!user ? <EmptyState title="Your CRM starts with real evidence" text="Sign in to save reviewed search results. The pipeline is empty until you add source-backed prospects." action={() => setAuthOpen(true)} /> : dataLoading ? <div className="empty-inline">Loading workspace records…</div> : loadError ? <div className="empty-inline">Pipeline unavailable</div> : filteredLeads.length === 0 ? <EmptyState title={leads.length ? "No prospects match these filters" : "No prospects saved yet"} text={leads.length ? "Clear the search or adjust your filters." : "Run a public web search above, review the source, then save an opportunity to start your pipeline."} /> : <div className="lead-list">{filteredLeads.map((lead) => <LeadRow key={lead.id} lead={lead} onStatus={updateStatus} onDraft={() => { setSelectedLead(lead); setDraftSubject(""); setDraftBody(""); setDraftError(""); setDraftSaved(false); }} onQualify={() => openQualification(lead)} />)}</div>}
            </section>
          )}

          {view === "outreach" && (
            <section className="panel pipeline-panel">
              <div className="section-heading pipeline-heading"><div><div className="section-icon section-icon-peach"><Icon name="mail" /></div><div><h2>Outreach drafts</h2><p>All drafts require human review. External sending is not enabled.</p></div></div></div>
              {!user ? <EmptyState title="Sign in to manage drafts" text="Drafts are private to your workspace." action={() => setAuthOpen(true)} /> : dataLoading ? <div className="empty-inline">Loading drafts…</div> : loadError ? <div className="empty-inline">Drafts unavailable</div> : drafts.length === 0 ? <EmptyState title="No drafts yet" text="Open a saved prospect and use “Draft message” to create a source-grounded email for review." action={() => setView("discovery")} actionLabel="Open pipeline" /> : <div className="draft-list">{drafts.map((draft) => {
                const linkedLead = leads.find((lead) => lead.id === draft.lead_id);
                const eligible=linkedLead && outreachReady(linkedLead.research_facts,linkedLead.lead_score,linkedLead.score_reasons) && !["won","lost"].includes(linkedLead.status);
                return <article className="draft-card" key={draft.id}><div className="draft-card-top"><div><span className="draft-tag">{draft.status === "approved" ? "APPROVED" : "DRAFT"} · {draft.id.slice(0,6)}</span><h3>{draft.subject}</h3></div><span className="draft-date">{formatDate(draft.created_at)}</span></div><p className="draft-company">{linkedLead?.company_name ?? "Saved prospect"}</p><p className="draft-body">{draft.body}</p><a className="source-link" href={linkedLead && sourceKey(linkedLead.source_url) ? linkedLead.source_url : undefined} target="_blank" rel="noreferrer">{linkedLead ? "Review source" : "Source unavailable"} <Icon name="arrow" size={13} /></a>
                  {eligible && draft.status === "approved" && <div className="draft-actions"><a className="button button-outline" href={"mailto:?subject="+encodeURIComponent(draft.subject)+"&body="+encodeURIComponent(draft.body)}>Open in email app</a><button className="button button-primary" onClick={()=>setActivity({id:draft.lead_id,kind:"Sent"})}>Record send</button><span>Verify the recipient, send manually, then log Sent in Activity.</span></div>}
                  {!eligible && <p>Complete research and qualification for an open opportunity to enable outreach.</p>}
                  {eligible && linkedLead && draft.status === "draft" && <div className="draft-actions">
                    <button className="button button-outline" onClick={() => {
                      setSelectedLead(linkedLead);
                      setDraftSubject(draft.subject);
                      setDraftBody(draft.body);
                      setDraftError("");
                      setDraftSaved(false);
                    }}>Edit a copy</button>
                    {owner && <button className="button button-primary" disabled={reviewing || !sourceKey(linkedLead.source_url)} onClick={() => approveDraft(draft)}>Approve draft</button>}
                  </div>}
                </article>;
              })}</div>}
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

      {qualifyingLead && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!analysing && !savingQualification && event.target === event.currentTarget) setQualifyingLead(null); }}><section className="modal qualification-modal" role="dialog" aria-modal="true" aria-labelledby="qualification-title"><button className="modal-close" disabled={analysing || savingQualification} onClick={() => setQualifyingLead(null)} aria-label="Close">×</button><p className="eyebrow">{view==="research"?"COMPANY RESEARCH":"EVIDENCE-BASED QUALIFICATION"}</p><h2 id="qualification-title">{view==="research"?"Research":"Score"} {qualifyingLead.company_name}</h2><p className="modal-subtitle">{view==="research"?"Review the evidence and separate facts from hypotheses. Saving research resets prior ratings.":"Rate each criterion from 0 to 4 and cite evidence for every positive rating."} <a href={sourceKey(qualifyingLead.source_url) ? qualifyingLead.source_url : undefined} target="_blank" rel="noreferrer">Review the source ↗</a></p>{view!=="research"&&<div className="qualification-score"><span>Current rubric score</span><strong>{qualificationScore}<small> / 100</small></strong></div>}<form onSubmit={saveQualification}>
        <div className="draft-evidence"><b>Source excerpt</b><p>{qualifyingLead.source_snippet}</p></div>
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
          <p>Suggested score &middot; {qualificationScoreFor(suggestion.ratings)} / 100</p>
          {qualificationCriteria.map(({ id, label }) => suggestion.ratings[id] ?
            <p key={id}>{label} &middot; {suggestion.ratings[id]}/4 &middot; {suggestion.evidence[id]}</p> : null)}
          <button type="button" className="button button-outline" disabled={savingQualification} onClick={() => {
            setReviewIntel(suggestion.intelligence);
            setFacts(suggestion.summary);
            setHypothesis(suggestion.hypothesis);
            setQualificationAction(suggestion.nextAction);
            setQualificationRatings(suggestion.ratings);
            setQualificationEvidence(suggestion.evidence);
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
        <label className="field draft-edit-field">Company summary · review facts against the sources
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
          <p>Contact: {(suggestion?.intelligence??reviewIntel).target || "Identify the decision-maker"}</p>
          <p>Follow-up: {(suggestion?.intelligence??reviewIntel).followUp || "Review the next action"}</p>
        </section>
        <div className="criteria-list">{qualificationCriteria.map((item) => <div className="criterion" key={item.id}><label htmlFor={`rating-${item.id}`}>{item.label}</label><select id={`rating-${item.id}`} value={qualificationRatings[item.id] ?? 0} onChange={(event) => setQualificationRatings((current) => ({ ...current, [item.id]: Number(event.target.value) }))}><option value={0}>0 · No evidence</option><option value={1}>1 · Weak signal</option><option value={2}>2 · Partial evidence</option><option value={3}>3 · Strong evidence</option><option value={4}>4 · Explicit requirement</option></select>{(qualificationRatings[item.id] ?? 0) > 0 && <input aria-label={`${item.label} source evidence`} value={qualificationEvidence[item.id] ?? ""} onChange={(event) => setQualificationEvidence((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Evidence note from the linked source" maxLength={500} required />}</div>)}</div><label className="field qualification-next"><span>Recommended next action</span><input value={qualificationAction} onChange={(event) => setQualificationAction(event.target.value)} placeholder="e.g. Review project details and identify the appropriate contact" maxLength={500} required /></label>{qualificationError && <div className="inline-error" role="alert">{qualificationError}</div>}<div className="qualification-modal-footer"><p>Equal-weight rubric · score is calculated from your ratings, not AI-generated.</p><button className="button button-primary" disabled={analysing || savingQualification}>{savingQualification ? "Saving…" : "Save qualification"}</button></div></>}</form></section></div>}
    </>
  );
}

function SearchResultCard({
  result,
  duplicate,
  saving,
  canSave,
  onSave,
}: {
  result: DiscoveryResult;
  duplicate: boolean;
  saving: boolean;
  canSave: boolean;
  onSave: (result: DiscoveryResult, companyName: string) => void;
}) {
  const [companyName, setCompanyName] = useState("");
  return <article className="result-card"><div className="result-source"><div className="source-favicon">{hostFromUrl(result.url).slice(0, 1).toUpperCase()}</div><div><span>{hostFromUrl(result.url)}</span><span>{result.pageAge ? ` · indexed ${result.pageAge}` : ""}</span></div></div><a className="result-title" href={result.url} target="_blank" rel="noreferrer">{result.title}<Icon name="arrow" size={13} /></a><p className="result-snippet">{result.snippet}</p><div className="result-save-row"><label className="field result-company-field"><span>Company (confirm from source)</span><input value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Enter verified company name" maxLength={160} /></label>{duplicate ? <span className="already-saved">Already saved</span> : <button className="button button-outline save-button" onClick={() => onSave(result, companyName)} disabled={!canSave || saving || !companyName.trim()}><Icon name="plus" size={15} />{!canSave ? "Workspace required" : saving ? "Saving…" : "Save prospect"}</button>}</div></article>;
}

function LeadRow({
  lead,
  onStatus,
  onDraft,
  onQualify,
}: {
  lead: Lead;
  onStatus: (lead: Lead, status: LeadStatus) => void;
  onDraft: () => void;
  onQualify: () => void;
}) {
  const ready = outreachReady(lead.research_facts, lead.lead_score,lead.score_reasons) && !["won","lost"].includes(lead.status);
  return <article className="lead-row"><div className="lead-main"><span className="lead-avatar">{lead.company_name.slice(0, 1).toUpperCase()}</span><div className="lead-content"><div className="lead-title-line"><h3>{lead.company_name}</h3><span className="service-chip">{lead.service}</span></div><p>{lead.research_facts ? "Reviewed facts · " + lead.research_facts : "Source excerpt · " + lead.source_snippet}</p>
      {lead.research_hypothesis && <p>Hypothesis · {lead.research_hypothesis}</p>}
      <div className="agent-progress"><span>1. Discovered</span><span>{lead.research_facts?"2. Researched":"2. Research needed"}</span><span>3. {lead.lead_score===null?"Unscored":lead.lead_score>=80?"High":lead.lead_score>=60?"Medium":lead.lead_score>=40?"Low":"Not relevant"}</span><span>{ready?"4. Outreach eligible":"4. Outreach on hold"}</span></div>
      {lead.intelligence?.target&&<p>Approach {lead.intelligence.target} ? {lead.intelligence.recommended || lead.service}</p>}
      {lead.next_action && <p>Next · {lead.next_action}</p>}<div className="lead-meta"><a href={sourceKey(lead.source_url) ? lead.source_url : undefined} target="_blank" rel="noreferrer">{lead.source_title} <Icon name="arrow" size={12} /></a><span>{hostFromUrl(lead.source_url)}</span><span>Found {formatDate(lead.discovered_at)}</span></div></div></div><div className="lead-controls"><div className="score-pill">{lead.lead_score === null ? <><span>—</span><small>unscored</small></> : <><b>{lead.lead_score}</b><small>/ 100</small></>}</div><select aria-label={`Pipeline status for ${lead.company_name}`} className={`status-select status-${lead.status}`} value={lead.status} onChange={(event) => onStatus(lead, event.target.value as LeadStatus)}>{stages.map((stage) => <option value={stage.value} key={stage.value}>{stage.label}</option>)}</select><button className="draft-row-button research-button" onClick={onQualify} title="Research and qualify company" aria-label={`Qualify ${lead.company_name}`}><span className="score-edit-label">{lead.research_facts?"Score":"Research"}</span></button><button className="draft-row-button" onClick={onDraft} disabled={!ready} title={ready?"Create an outreach draft":"Research and qualify first. Requires 60+, service fit 2+ and requirement evidence."} aria-label={`Create a draft for ${lead.company_name}`}><Icon name="mail" size={15} /></button></div></article>;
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
      const counts = [providers.search, providers.ai].filter(Boolean).map(name => {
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
