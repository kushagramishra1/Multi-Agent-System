import { useState, useEffect } from "react";
import {Mailbox} from "./mailbox";
import { getSupabaseClient } from "@/lib/supabase";
import { type Contact, displayContact } from "@/lib/contacts.mts";
import { sourceKey } from "@/lib/evidence.mts";
import { buildDiscoverySearch } from "@/lib/discovery-query.mts";
import { dailyReport,businessReport } from "@/lib/report.mts";

const providerNames = ["Tavily","Exa","Gemini","Groq"];
type Campaign = {
  id:string; query:string; market:string; service:string; enabled:boolean;
  providers:string[]; last_run:string|null; state:string; checkpoint:string|null; attempts:number; last_success:string|null;
};
type Lead = {
  status:string;
  research_facts?:string|null;
  verified_by?:string|null;
  verified_until?:string|null;
  gate_reasons?:string[];
  revision?:number;
  id: string;
  company_name: string;
  source_url: string;
  next_action: string | null;
  lead_score: number | null;
  discovered_at: string;
  intelligence?: Contact & {
    project?: string;
    signal?: string;
    person?: string;
    pages?: { url: string; snippet: string }[];
  };
};
type Props = {
  view: string;
  events: Entry[];
  setEvents: (rows: Entry[]) => void;
  activity: { id: string; kind: string } | null;
  close: () => void;
  workspace: string;
  user: string;
  owner: boolean;
  founder:boolean;
  checkSource:(lead:string)=>Promise<string>;
  availableProviders:string[];
  leads: Lead[];
  drafts: { approved_contact?:string|null; revision?:number;superseded?:boolean; id: string; subject: string; lead_id: string; status: string }[];
  query: string;
  market: string;
  service: string;
  refresh: () => void;
};
export type Entry = {
  id: string;
  campaign_id?:string|null;
  created_at: string;
  kind: string;
  lead_id: string | null;
  detail: string;
  amount: number | null;
  due: string | null;
};
const kinds = [
  "Note",
  "Contact verified",
  "Contact rejected",
  "Project",
  "Sent",
  "Reply",
  "Positive reply",
  "Follow-up",
  "Completed",
  "Meeting",
  "Proposal",
  "Negotiation",
  "Won",
  "Lost",
  "Revenue",
  "Expense",
];
export function Operations({
  view,
  events,
  setEvents,
  activity,
  close,
  workspace,
  user,
  owner,
  founder,
  checkSource,
  availableProviders,
  leads,
  drafts,
  query,
  market,
  service,
  refresh,
}: Props) {
  const db = getSupabaseClient()!;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [allowed,setAllowed] = useState<string[]>([]);
  const canSchedule = allowed.some(p=>p==="Tavily"||p==="Exa") &&
    allowed.some(p=>p==="Gemini"||p==="Groq");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState(activity?.id ?? "");
  const [kind, setKind] = useState(activity?.kind ?? "Note");
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const lead = leads.find((l) => l.id === selected) ?? leads[0];
  const intel = lead?.intelligence;
  const history = events.filter((e) => e.lead_id === lead?.id);
  const details = displayContact(
    intel,
    history.find((row) => row.kind.startsWith("Contact ")),
  );
  const report = view==="reports"||activity?dailyReport(day, leads, events):{due:[],text:""};
  if(view==="reports")report.text+="\n\n"+businessReport(day,leads,events);
  useEffect(() => {
    let active = true;
    async function load() {
      const rows: Entry[] = [];
      for (let i = 0; ; i += 500) {
        const { data, error } = await db
          .from("activity")
          .select("*")
          .eq("workspace_id", workspace)
          .order("created_at", { ascending: false })
          .order("id")
          .range(i, i + 499);
        if (!active) return;
        if (error) {
          setMessage(error.message);
          return;
        }
        rows.push(...data);
        if (data.length < 500) break;
      }
      if (active) setEvents(rows);
      if (!owner) return;
      const result = await db.from("campaigns").select("*")
        .eq("workspace_id", workspace).order("id");
      if (active) {
        if(result.error) setMessage("Campaigns unavailable. Check the automation migration.");
        else setCampaigns(result.data);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [workspace, db, leads, drafts, setEvents, owner]);
  async function execute(action: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await action());
      refresh();
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : "Request failed. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const attempted=useState(()=>new Set<string>())[0];
  useEffect(()=>{
    if(!founder||view!=="followups"||activity)return;
    async function prepare(){
      const due=dailyReport(new Date().toISOString().slice(0,10),leads,events).due;
      for(const reminder of due.slice(0,5)){
        const target=reminder.lead_id;
        if(!target||attempted.has(target+reminder.created_at)||!leads.some(l=>l.id===target&&l.status==="contacted"))continue;
        attempted.add(target+reminder.created_at);
        const issue=await checkSource(target);
        if(issue){setMessage(issue);continue}
        const result=await db.rpc("prepare_due",{w:workspace,target});
        if(result.error)setMessage("Review contact, permissions and evidence before following up.");
        if(result.data===1){setMessage("Follow-up prepared for founder approval.");refresh()}
      }
    }
    void prepare();
  },[activity,attempted,checkSource,db,events,founder,leads,refresh,view,workspace]);
  const config = {
    workspace_id: workspace,
    user_id: user,
    query: query.trim(),
    market,
    service,
  };
  return (
    <div className={activity ? "modal-backdrop" : ""}>
      <section
        className={
          activity ? "modal operations crm-activity" : "panel operations"
        }
        hidden={
          !activity && !["discovery", "sources", "reports","followups"].includes(view)
        }
      >
        {!activity&&view==="followups"&&<p>Due reminders use CRM history. Check replies before approving any draft.</p>}
        {activity && (
          <button
            type="button"
            className="modal-close"
            disabled={busy}
            onClick={close}
          >
            ×
          </button>
        )}
        {!activity && view === "discovery" && (
          <>
            {owner && (
              <div>
                <h3>Daily research</h3>
                <p>Queue the current search for the 03:00 UTC hour (08:30–09:29 IST). Each campaign requests recent results and scores up to three new buyers, subject to time and daily quotas.</p>
                <p><strong>{market} &middot; {service}</strong> &middot; {query || "Enter a search above"}</p>
                <fieldset>
                  <legend>Allow these providers to process the query and public evidence</legend>
                  <div className="ops-row">
                    {providerNames.map(name=><label key={name}>
                      <input type="checkbox" disabled={!availableProviders.includes(name)} checked={allowed.includes(name)}
                        onChange={e=>setAllowed(e.target.checked?[...allowed,name]:allowed.filter(n=>n!==name))}/> {name}{!availableProviders.includes(name) && " (unavailable)"}
                    </label>)}
                  </div>
                  <p>Choose at least one configured search provider (Tavily or Exa) and one model (Gemini or Groq). No buyer contact, platform login or commercial decision is automated.</p>
                  <button className="button button-primary"
                    disabled={busy || !canSchedule || !query.trim() || query.length>240 || !buildDiscoverySearch(query,market,service)}
                    onClick={()=>execute(async()=>{
                      const {error,data}=await db.from("campaigns").insert({...config,enabled:true,providers:allowed}).select().single();
                      if(error) throw Error(error.code==="23505"?"This search already exists. Resume it below.":error.message);
                      setCampaigns(rows=>[...rows,data]);
                      setAllowed([]);
                      return "Daily research authorized.";
                    })}>Schedule this search</button>
                </fieldset>
                {campaigns.map(c=><article key={c.id}>
                  <strong>{c.market} &middot; {c.service}</strong> &middot; {c.query}
                  <p>{c.enabled?"Active":"Paused"} &middot; {c.providers?.join(", ")||"Choose providers above"} &middot; Last started {c.last_run?new Date(c.last_run).toLocaleString():"Never"}</p>
                  <p>State · {c.state} · Attempts {c.attempts} · Last success {c.last_success?new Date(c.last_success).toLocaleString():"None"}</p>
                  {c.enabled && c.state==="queued" ? (
                    <p>Waiting for the next daily run (08:30–09:29 IST).</p>
                  ) : c.checkpoint && <p>{c.checkpoint}</p>}
                  {c.enabled && (c.state==="failed"||c.state==="running") && c.attempts<3 &&
                    <button className="button button-outline" disabled={busy} onClick={()=>execute(async()=>{
                      const {error}=await db.rpc("retry_campaign",{target:c.id});
                      if(error)throw Error("Only failed runs or runs interrupted for five minutes can be requeued.");
                      return "Queued for the next authorized worker invocation. Saved opportunities are skipped.";
                    })}>Requeue failed or interrupted search</button>}
                  <button className="button button-outline" disabled={busy||(!c.enabled&&!canSchedule)}
                    onClick={()=>execute(async()=>{
                      const change=c.enabled?{enabled:false}:{enabled:true,providers:allowed};
                      const {error,data}=await db.from("campaigns").update(change).eq("workspace_id",workspace).eq("id",c.id).select().single();
                      if(error) throw Error(error.message);
                      setCampaigns(rows=>rows.map(row=>row.id===c.id?data:row));
                      setAllowed([]);
                      return c.enabled?"Search paused.":"Search resumed with selected providers. It will run on the daily schedule.";
                    })}>{c.enabled?"Pause search":"Resume with selected providers"}</button>
                </article>)}
              </div>
            )}
          </>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {activity && (
          <details open={!!activity}>
            <summary>
              Activity & opportunities · {report.due.length} follow-ups due
            </summary>
            <div className="ops-grid">
              <div>
                <label className="field">
                  Company
                  <select
                    value={lead?.id || ""}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {leads.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.company_name}
                      </option>
                    ))}
                  </select>
                </label>
                {founder&&lead&&<Mailbox key={lead.id} workspace={workspace} lead={lead.id} email={details.verified?details.email:undefined}/>}
                {intel && Object.keys(intel).length > 0 && (
                  <article>
                    <b>Agent findings · verify against sources</b>
                    {Object.entries(intel).filter(([key])=>key!=="decisions").map(([key, value]) =>
                      typeof value === "string" && value ? (
                        <p key={key}>
                          <strong>{key}</strong> · {value}
                        </p>
                      ) : null,
                    )}
                    {intel.pages?.map((page) => (
                      <details key={page.url}>
                        <summary>
                          {sourceKey(page.url)
                            ? new URL(page.url).hostname
                            : "Source"}
                        </summary>
                        <p>{page.snippet}</p>
                        {sourceKey(page.url) && (
                          <a href={page.url} target="_blank" rel="noreferrer">
                            Open evidence ↗
                          </a>
                        )}
                      </details>
                    ))}
                  </article>
                )}
                {owner&&lead&&intel?.pages?.length&&!history.some(e=>e.kind==="Company identity")?
                  <details><summary>Confirm company identity</summary>
                   <form onSubmit={e=>{
                    e.preventDefault();
                    const form=new FormData(e.currentTarget);
                    void execute(async()=>{
                      const {error}=await db.rpc("link_company",{l:lead.id,existing_lead:form.get("existing")||null,source:form.get("source")});
                      if(error)throw Error(error.message);
                      refresh();return "Company identity linked. Opportunities remain separate.";
                    });
                   }}>
                    <label className="field">Official page naming this business
                     <select name="source">{intel.pages.map(p=><option key={p.url}>{p.url}</option>)}</select>
                    </label>
                    <label className="field">Same legal entity
                     <select name="existing"><option value="">Use exact name and domain or create a new record</option>
                      {leads.filter(l=>events.some(e=>e.lead_id===l.id&&e.kind==="Company identity")).map(l=><option key={l.id} value={l.id}>{l.company_name} · {l.source_url}</option>)}
                     </select>
                    </label>
                    <label><input type="checkbox" required/> I verified the legal entity and domain. Subsidiaries remain separate.</label>
                    <button type="submit" disabled={busy}>Confirm identity</button>
                   </form>
                  </details>:null}
                <form
                  key={lead?.id + "-" + kind}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const data = new FormData(form);
                    void execute(async () => {
                      if(kind==="Sent"&&lead){
                        const issue=await checkSource(lead.id);
                        if(issue)throw Error(issue);
                      }
                      const { error } = await db.rpc("record_event", {
                        w: workspace,
                        l: kind === "Expense" && !data.has("allocate") ? null : lead?.id,
                        k: kind,
                        note: [...data.entries()]
                          .filter(
                            ([key, value]) =>
                              value &&
                              !["date", "amount", "draft","allocate"].includes(key),
                          )
                          .map(([key, value]) =>
                            key === "note" ? value : key + " - " + value,
                          )
                          .join(" | "),
                        d: data.get("date") || null,
                        money_inr: data.get("amount") || null,
                        draft: data.get("draft") || null,
                      });
                      if (error) throw Error(error.message);
                      form.reset();
                      setKind("Note");
                      if (activity) close();
                      return "Activity recorded";
                    });
                  }}
                >
                  <label className="field">
                    Record activity
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value)}
                    >
                      {kinds.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {(kind.startsWith("Contact") || kind === "Project") && (
                    <>
                      <label className="field">
                        Permitted public source
                        <input
                          name="Source"
                          defaultValue={
                            kind.startsWith("Contact")
                              ? details.contactSource ||
                                details.contactPage ||
                                ""
                              : ""
                          }
                          type="url"
                          required
                          pattern="https?://.+"
                          maxLength={700}
                        />
                      </label>
                      {(kind === "Project"
                        ? [
                            "Project title",
                            "Required skills",
                            "Published budget",
                            "Proposal approach",
                          ]
                        : ["Professional name", "Role", "Business contact"]
                      ).map((name, index) => (
                        <label className="field" key={name}>
                          {name === "Professional name"
                            ? "Professional name or department"
                            : name}
                          <input
                            name={name}
                            defaultValue={
                              kind.startsWith("Contact")
                                ? [
                                    details.person,
                                    details.role,
                                    details.email ||
                                      details.phone ||
                                      details.contactPage,
                                  ][index] || ""
                                : ""
                            }
                            required={index === 0}
                            maxLength={200}
                            placeholder={index ? "Leave empty if unknown" : ""}
                          />
                        </label>
                      ))}
                    </>
                  )}
                  {kind === "Sent" && (
                    <label className="field">
                      Approved version sent externally
                      <select name="draft" required>
                        <option value="">Choose an approved draft</option>
                        {drafts
                          .filter(
                            (d) =>
                              d.lead_id === lead?.id && !!d.approved_contact && d.approved_contact===history.find(row=>row.kind.startsWith("Contact "))?.id && !d.superseded && d.revision===lead?.revision && d.status === "approved",
                          )
                          .map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.subject} · {d.id.slice(0, 6)}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {kind==="Expense"&&lead&&<label><input type="checkbox" name="allocate"/> Attribute this expense only to {lead.company_name}</label>}
                  {kind==="Expense" && <label className="field">Provider
                    <select name="Provider"><option value="">Other expense</option>
                    {providerNames.map(p=><option key={p}>{p}</option>)}</select>
                  </label>}
                  {kind==="Sent" && !details.verified && <p>Have the owner verify the recipient and authorized channel before recording a send.</p>}
                  {kind==="Contact verified" && <>
                    <label className="field">Verification method
                      <select name="Method" required defaultValue=""><option value="">Choose method</option><option>Issuer procurement notice</option><option>Official business directory</option><option>Official contact page</option></select>
                    </label>
                    <label><input type="checkbox" name="Identity" value="checked" required/> Buyer identity checked</label>
                    <label><input type="checkbox" name="Role" value="checked"/> Professional role independently checked</label>
                    <label><input type="checkbox" name="Domain" value="checked"/> Official domain checked</label>
                    <label><input type="checkbox" name="Permission" value="confirmed" required/> I verified the recipient and permission to use this channel.</label>
                    <p>Mailbox ownership remains unconfirmed. Never guess an address.</p></>}
                  {["Revenue", "Expense"].includes(kind) && (
                    <label className="field">
                      Amount in INR
                      <input
                        required
                        type="number"
                        name="amount"
                        min="0.01"
                        step="0.01"
                      />
                    </label>
                  )}
                  {["Meeting", "Follow-up", "Project"].includes(kind) && (
                    <label className="field">
                      {kind === "Project"
                        ? "Published deadline if available"
                        : "Date"}
                      <input
                        name="date"
                        type="date"
                        required={kind !== "Project"}
                      />
                    </label>
                  )}
                  <label className="field">
                    {kind.startsWith("Contact")
                      ? "Verification method and result"
                      : kind === "Project"
                        ? "Project scope and suitability"
                        : kind === "Expense"
                          ? "Provider and billing reference"
                          : "Details or outcome"}
                    <textarea name="note" required maxLength={3000} rows={3} />
                  </label>
                  <button
                    className="button button-primary"
                    disabled={busy || (!lead && kind !== "Expense") || (kind==="Sent"&&!details.verified)}
                  >
                    Save activity
                  </button>
                </form>
              </div>
              <div>
                <h3>Company history</h3>
                {history
                  .filter((e) => e.kind === "Project")
                  .map((e) => (
                    <p key={e.id}>
                      <strong>
                        {!e.due
                          ? "Deadline unknown"
                          : e.due < new Date().toISOString().slice(0, 10)
                            ? "Past deadline"
                            : "Due " + e.due}
                      </strong>{" "}
                      ? {e.detail}
                    </p>
                  ))}
                {!history.length && <p>No recorded events yet.</p>}
                {history.map((e) => (
                  <p key={e.id}>
                    <b>{e.kind}</b> · {e.created_at.slice(0, 10)} · {e.detail}{" "}
                    {e.due} {e.amount && "₹" + e.amount}
                  </p>
                ))}
              </div>
            </div>
          </details>
        )}
        {!activity && view === "reports" && (
          <details open>
            <summary>Daily report & validation log</summary>
            <div className="ops-row">
              <label>
                UTC date{" "}
                <input
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <a
                download={"kryntel-" + day + ".txt"}
                href={
                  "data:text/plain;charset=utf-8," +
                  encodeURIComponent(report.text)
                }
              >
                Download report ↓
              </a>
            </div>
            <pre>{report.text}</pre>
          </details>
        )}
        {!activity && ["sources", "discovery"].includes(view) && (
          <details open={view === "sources"}>
            <summary>Agent run history</summary>
            {events
              .filter((e) => e.kind === "Agents")
              .slice(0, 50)
              .map((e) => (
                <p key={e.id}>
                  {new Date(e.created_at).toLocaleString()} · {e.detail}
                </p>
              ))}
          </details>
        )}
      </section>
    </div>
  );
}
