import { useState, useEffect } from "react";
import {Mailbox} from "./mailbox";
import { getSupabaseClient } from "@/lib/supabase";
import { type Contact, displayContact } from "@/lib/contacts.mts";
import { sourceKey } from "@/lib/evidence.mts";
import {Schedules,type Preset} from "./schedules";
import { dailyReport,businessReport } from "@/lib/report.mts";

const providerNames = ["Tavily","Exa","Gemini","Groq"];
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
  preset?:Preset; inspect:(id:string)=>void;
  maxResults:number;
  growth:import("@/lib/growth.mts").Options;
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
  run_id?:string|null;
  campaign_id?:string|null;
  created_at: string;
  kind: string;
  lead_id: string | null;
  detail: string;
  amount: number | null;
  due: string | null;
};
const outcomes=["Negative reply","Meeting completed","Proposal accepted","Rejection reason"];
const kinds = [
  ...outcomes,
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
  query, growth,maxResults,preset,inspect,
  market,
  service,
  refresh,
}: Props) {
  const db = getSupabaseClient()!;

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
        {!activity&&view==="discovery"&&owner&&<Schedules key={preset?.token??workspace} workspace={workspace} user={user} providers={availableProviders} maxResults={maxResults} base={{query,growth,market,service}} preset={preset} events={events} inspect={inspect} refresh={refresh}/>}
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
                      const { error } = outcomes.includes(kind)?await db.rpc("record_outcome",{w:workspace,l:lead?.id,k:kind,note:data.get("note")||kind}):await db.rpc("record_event", {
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
