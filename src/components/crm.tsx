"use client";
import {Welcome, Overview, Skeleton} from "./workspace-overview";
import {House,PanelLeftClose,PanelLeftOpen,Compass,ArrowRight} from "lucide-react";
import {qualificationCriteria} from "@/lib/qualification.mts";
import {ProviderSettings} from "./provider-settings";
import {SellerForm,Assessment} from "./growth";
import { useState, useEffect, type ReactNode } from "react";
import {
  Target,
  Building2,
  ContactRound,
  Bookmark,
  CalendarCheck,
  Mail,
  Database,
  FileChartColumn,
  Search,
  ScanSearch,
  ListChecks,
  Send,
  ChevronRight,
  SlidersHorizontal,
  LayoutGrid,
  Rows3,
  Check,

  LogOut,
  RefreshCw,
  Plus,
  Download,
  ShieldCheck,
  CalendarClock,
  Menu,
  X,
  ArrowUpRight,
  Inbox,
  ArrowDownUp,
} from "lucide-react";
import { ContactDetails } from "./contact-details";
import type { Reviews } from "@/lib/prospect.mts";
import { displayContact, hasRoute } from "@/lib/contacts.mts";
import { AgentArt } from "./agent-art";
import type { Lead, Draft } from "./dashboard";
import type { Entry } from "./operations";
import { services, markets } from "@/lib/services";
import { getSupabaseClient } from "@/lib/supabase";
import { sourceKey } from "@/lib/evidence.mts";
import { ready } from "@/lib/grounded.mts";
import { outreachReady } from "@/lib/agents.mts";

const screens = {
  opportunities: [
    "Opportunities",
    Target,
    "Find potential buyers, review the evidence and plan your next conversation.",
  ],
  companies: [
    "Companies",
    Building2,
    "Explore company profiles, research and source evidence.",
  ],
  contacts: [
    "Contacts",
    ContactRound,
    "Check decision-makers and verify public business contact details.",
  ],
  saved: [
    "Saved",
    Bookmark,
    "Revisit opportunities bookmarked in your workspace.",
  ],
  outreach: [
    "Outreach",
    Mail,
    "Edit drafts and review the exact version before sending it externally.",
  ],
  followups: [
    "Follow-ups",
    CalendarCheck,
    "Manage upcoming reminders and overdue conversations.",
  ],
  discovery: [
    "Find your next client",
    Search,
    "Tell Kryntel who you’re looking for. Review the plan before searching.",
  ],
  research: [
    "Company research",
    ScanSearch,
    "Review products, business activity and possible needs against public sources.",
  ],
  qualification: [
    "Lead qualification",
    ListChecks,
    "Check the evidence for all seven ratings and decide who to approach.",
  ],
  development: [
    "Ready for outreach",
    Send,
    "Prepare communication for eligible prospects and record the results.",
  ],
  sources: [
    "Sources",
    Database,
    "Inspect original pages, research coverage and agent runs.",
  ],
  reports: [
    "Reports",
    FileChartColumn,
    "Track activity, provider usage, expenses and revenue.",
  ],
} as const;
export type View = keyof typeof screens;
const accents = ["Indigo","Ember", "Pine", "Iris"] as const;
type Appearance = {
  accent: (typeof accents)[number];
  compact: boolean;
  cards: boolean;
};
const defaults: Appearance = { accent: "Indigo", compact: false, cards: false };
const sidebar:[string,View[]][]=[
 ["Workspace",["discovery","opportunities","companies","contacts","saved"]],
 ["Review",["research","qualification","development"]],
 ["Engagement",["outreach","followups"]],
 ["Insights",["reports","sources"]]
];
const aliases:Partial<Record<View,string>>={discovery:"Discover",research:"Research",qualification:"Qualification",development:"Ready to draft",reports:"Analytics"};
const groups: [string, View[]][] = [
  [
    "Workspace",
    [
      "opportunities",
      "companies",
      "contacts",
      "saved",
      "outreach",
      "followups",
    ],
  ],
  ["AI agents", ["discovery", "research", "qualification", "development"]],
  ["Management", ["sources", "reports"]],
];
const label = (s: string) =>
  s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
function opportunityScore(l:Lead){
  return l.intelligence?.growth?.score??l.lead_score;
}
const eligible = (l: Lead) =>
  !["lost", "won"].includes(l.status) &&
  ready(l) && outreachReady(l.research_facts, l.lead_score, l.score_reasons);
const country = (l: Lead) =>
  l.country ||
  markets.slice(1).find((m) => l.description.startsWith(m + " ")) ||
  "";
const pretty = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const shortService = [
  "AI & ML",
  "Software development",
  "IT consulting",
  "Automation",
  "Outsourcing",
];
type Props = {
  view: View;
  go: (v: View) => void;
  leads: Lead[];
  drafts: Draft[];
  v3: boolean;
  campaigns:boolean;inbox:boolean;pipeline:boolean;
  reviews: Reviews;
  events: Entry[];
  workspace: string | null;
  email?: string;
  loading: boolean;
  refresh: () => void;
  auth: () => void;
  review: (l: Lead) => void;
  draft: (l: Lead) => void;
  activity: (id: string, kind: string) => void;
  children: ReactNode;
  alerts: ReactNode;
};
export function Crm({
  view,
  go,
  leads,
  drafts,
  reviews,
  v3,campaigns,inbox,pipeline,
  events,
  workspace,
  email,
  loading,
  refresh,
  auth,
  review,
  draft,
  activity,
  children,
  alerts,
}: Props) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, []);
  const [collapsed,collapse]=useState(false);
  const [queueOnly,focusList]=useState(false);
  const home=view==="opportunities"&&!queueOnly;
  const [profilePage,section]=useState("Overview");
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [prefs, setPrefs] = useState(defaults);
  const [memoryOnly, setMemoryOnly] = useState(false);
  useEffect(() => {
    const restore = setTimeout(() => {
      try {
        const data = JSON.parse(
          localStorage.getItem("kryntel.appearance") || "null",
        );
        if (data && accents.includes(data.accent))
          setPrefs({
            accent: data.accent,
            compact: data.compact === true,
            cards: data.cards === true,
          });
      } catch {
        setMemoryOnly(true);
      }
    }, 0);
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(false);
        setSettings(false);
      }
    }
    document.addEventListener("keydown", escape);
    return () => {
      clearTimeout(restore);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function change(patch: Partial<Appearance>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem("kryntel.appearance", JSON.stringify(next));
    } catch {
      setMemoryOnly(true);
    }
  }
  const [adding, setAdding] = useState(false);
  const [selectedProfile, selectProfile] = useState<Lead | null>(null);
  function setProfile(lead:Lead|null){section("Overview");selectProfile(lead)}
  const profile =
    leads.find((l) => l.id === selectedProfile?.id) ?? selectedProfile;
  const [finding, setFinding] = useState("");
  const [lookup, setLookup] = useState({ id: "", message: "" });
  async function findContact(lead: Lead) {
    const client = getSupabaseClient();
    if (!client || finding) return;
    setFinding(lead.id);
    setLookup({
      id: lead.id,
      message: "Looking for a public business channel…",
    });
    try {
      const session = (await client.auth.getSession()).data.session;
      if (!session) throw Error("Sign in again to search for contacts.");
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ task: "contact", leadId: lead.id }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.message)
        throw Error(data?.error || "Contact search interrupted. Retry later.");
      setLookup({ id: lead.id, message: data.message });
      if (data.saved) refresh();
    } catch (error) {
      setLookup({
        id: lead.id,
        message:
          error instanceof Error ? error.message : "Contact search failed.",
      });
    } finally {
      setFinding("");
    }
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({
    q: "",
    country: "",
    service: "",
    stage: "",
    more: "",
  });
  const [sort, setSort] = useState(false);
  const [limit, setLimit] = useState(20);
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const client = getSupabaseClient();
    if (!workspace || !client) return;
    let active = true;
    void client
      .from("bookmarks")
      .select("lead_id")
      .eq("workspace_id", workspace)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError("Could not load your saved opportunities.");
        else setSaved(data.map((row) => row.lead_id));
      });
    return () => {
      active = false;
    };
  }, [workspace, leads]);
  async function toggle(id: string) {
    const client = getSupabaseClient();
    if (!client || !workspace || saving) return;
    setSaving(true);
    const remove = saved.includes(id);
    const { error } = await (remove
      ? client
          .from("bookmarks")
          .delete()
          .eq("workspace_id", workspace)
          .eq("lead_id", id)
      : client
          .from("bookmarks")
          .insert({ workspace_id: workspace, lead_id: id }));
    setSaving(false);
    if (error) {
      setError("Could not update your bookmark. Please refresh.");
      return;
    }
    setSaved((current) =>
      remove ? current.filter((i) => i !== id) : [...current, id],
    );
  }
  const today = new Date(now).toISOString().slice(0, 10);
  const byCompany = new Map(leads.map((l) => [l.id, l]));
  const reminders = events
    .filter(
      (e) =>
        e.kind === "Follow-up" &&
        e.due &&
        e.lead_id &&
        byCompany.has(e.lead_id) &&
        !events.some(
          (c) =>
            c.lead_id === e.lead_id &&
            ["Completed","Reply","Positive reply","Contact rejected","Meeting","Won","Lost","Mailbox hold"].includes(c.kind) &&
            c.created_at > e.created_at,
        ),
    )
    .sort((a, b) => a.due!.localeCompare(b.due!));
  const contact = (l: Lead) =>
    events.find((e) => e.lead_id === l.id && e.kind.startsWith("Contact "));
  const contacts = leads.filter(
    (l) =>
      l.lead_score != null ||
      l.intelligence?.person ||
      hasRoute(l.intelligence) ||
      contact(l),
  );
  const records = contacts.filter(
    (l) =>
      hasRoute(displayContact(l.intelligence, contact(l))) ||
      displayContact(l.intelligence, contact(l)).person,
  );
  const active = leads.filter((l) => !["won", "lost"].includes(l.status));
  const pinned = leads.filter((l) => saved.includes(l.id));
  const ready = leads.filter(eligible);
  const lists: Partial<Record<View, Lead[]>> = {
    opportunities: active,
    companies: leads,
    contacts,
    saved: pinned,
    research: active.filter(
      (l) =>
        !eligible(l) &&
        [
          "discovered",
          "under_research",
          "qualified",
          "awaiting_approval",
        ].includes(l.status),
    ),
    qualification: active.filter((l) => l.research_facts),
    development: ready,
    sources: leads,
    followups: reminders.map((r) => byCompany.get(r.lead_id!)!),
  };
  const counts: Partial<Record<View, number>> = {
    opportunities: active.length,
    companies: leads.length,
    contacts: contacts.length,
    saved: pinned.length,
    outreach: drafts.length + [...reviews.values()].filter(r => r.preview).length,
    followups: reminders.length,
  };
  const [title, , subtitle] = screens[view];
  const lastScan = events.find(
    (e) => e.kind === "Agents" && e.detail.startsWith("Discovery"),
  )?.created_at;
  const scan =
    lastScan ||
    leads
      .map((l) => l.discovered_at)
      .sort()
      .at(-1);
  const due = reminders.filter((e) => e.due! <= today);
  const rows = (lists[view] ?? [])
    .map((l, i) => ({
      l,
      reminder: view === "followups" ? reminders[i] : null,
      contact: contact(l),
      deadline:
        events.find((e) => e.kind === "Project" && e.lead_id === l.id && e.due)
          ?.due || l.intelligence?.deadline,
    }))
    .filter(
      ({ l, contact, reminder }) =>
        (!filters.q ||
          [
            l.company_name,
            l.source_title,
            l.intelligence?.location,l.intelligence?.industry,l.intelligence?.opportunityType,
            l.intelligence?.project,
            l.intelligence?.person,
            l.intelligence?.email,
            l.intelligence?.phone,
            l.intelligence?.role,
            l.intelligence?.contactPage,
            l.research_facts,
            l.source_url,
            contact?.detail,
            reminder?.detail,
          ]
            .join(" ")
            .toLowerCase()
            .includes(filters.q.toLowerCase())) &&
        (!filters.country || country(l) === filters.country) &&
        (!filters.service || l.service === filters.service) &&
        (!filters.stage || filters.stage === l.status) &&
        (!filters.more ||
          (filters.more === "ready"
            ? eligible(l)
            : filters.more === "high"
              ? (opportunityScore(l) ?? 0) >= 80
              : filters.more === "pending"
                ? !l.research_facts
                : filters.more==="saved"?saved.includes(l.id)
                : filters.more==="contact_needed"?l.intelligence?.growth?.potential==="Contact needed"
                : filters.more===l.intelligence?.growth?.status||filters.more===l.intelligence?.growth?.sector)),
    );
  if (sort)
    rows.sort((a, b) => (opportunityScore(b.l) ?? -1) - (opportunityScore(a.l) ?? -1));
  function navigate(v: View,overview=false) {
    focusList(!overview);
    setSettings(false);
    go(v);
    setMenu(false);
    setProfile(null);
    setFilters({ q: "", country: "", service: "", stage: "", more: "" });
    setLimit(20);
    setSort(false);
    setError("");
    window.scrollTo(0, 0);
  }
  function download() {
    const csv = [
      [
        "Company",
        "Country or market",
        "Service",
        "Score",
        "Stage",
        "Deadline",
        "Source",
        "Contact",
        "Business email",
        "Office phone",
        "Contact page",
        "Contact source",
        "Review",
        "Reminder",
        "Due",
      ],
      ...rows.map(({ l, deadline, contact, reminder }) => [
        l.company_name,
        country(l),
        l.service,
        l.lead_score,
        l.status,
        deadline,
        l.source_url,
        displayContact(l.intelligence, contact).person,
        contact?.kind==="Contact verified"?displayContact(l.intelligence, contact).email:"",
        contact?.kind==="Contact verified"?displayContact(l.intelligence, contact).phone:"",
        displayContact(l.intelligence, contact).contactPage,
        displayContact(l.intelligence, contact).contactSource,
        contact?.kind || "Unverified",
        reminder?.detail,
        reminder?.due,
      ]),
    ]
      .map((row) =>
        row
          .map(
            (x) =>
              '"' +
              String(x ?? "")
                .replace(/^(\s*[=+@-])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = view + "-" + today + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const stats = [
    ["Open opportunities", active.length, Target, "opportunities"],
    ["Ready for drafting", ready.length, ShieldCheck, "development"],
    ["Contact records", records.length, ContactRound, "contacts"],
    ["Due or overdue", due.length, CalendarClock, "followups"],
  ] as const;
  const filter = (
    field: "country" | "service" | "stage" | "more",
    placeholder: string,
    choices: string[],
    names?: string[],
  ) => (
    <select
      aria-label={placeholder}
      value={filters[field]}
      onChange={(e) => setFilters({ ...filters, [field]: e.target.value })}
    >
      <option value="">{placeholder}</option>
      {choices.map((v, i) => (
        <option value={v} key={v}>
          {names?.[i] || label(v)}
        </option>
      ))}
    </select>
  );
  const shortcuts=[
    ...(campaigns?[{name:"Campaigns",target:"discovery" as const,id:"campaign-discovery",Icon:CalendarClock}]:[]),
    ...(inbox?[{name:"Inbox",target:"outreach" as const,id:"campaign-inbox",Icon:Inbox}]:[]),
    ...(pipeline?[{name:"Pipeline",target:"opportunities" as const,id:"campaign-opportunities",Icon:Rows3}]:[])
  ];
  function shortcut({target,id}:typeof shortcuts[number]){
    navigate(target);
    requestAnimationFrame(()=>{
      const el=document.getElementById(id);
      if(el instanceof HTMLDetailsElement)el.open=true;
      el?.scrollIntoView({block:"start"});
      el?.focus({preventScroll:true});
    })
  }
  const add = () => (workspace ? setAdding(true) : auth());
  const actionLabel =
    view === "contacts"
      ? "Record contact"
      : view === "followups"
        ? "Add follow-up"
        : "Add company";
  return (
    <div
      className="crm-shell"
      data-collapsed={collapsed}
      data-view={home?"home":view}
      data-accent={prefs.accent}
      data-density={prefs.compact ? "compact" : "regular"}
      data-layout={prefs.cards ? "cards" : "table"}
    >
      {(menu || settings) && (
        <button
          className="flyout-shade"
          aria-label="Close options"
          onClick={() => {
            setSettings(false);
            setMenu(false);
          }}
        />
      )}
      <a className="skip" href="#workspace-main">Skip to content</a>
      <aside className="rail">
        <button className="desk-logo" aria-label="Kryntel.ai home" onClick={()=>navigate("opportunities",true)}>
          <svg aria-hidden="true" viewBox="0 0 36 36" width="32" height="32" fill="currentColor"><path d="M2 4h8v28H2zm12 13L24 4h10L23 17zm0 2h9l11 13H24z"/></svg>
          <span>Kryntel<span>.ai</span></span>
        </button>
        <nav aria-label="Workspace">
        {sidebar.map(([heading,items],index)=><section key={heading}>
          <h2>{heading}</h2>
          {!index&&<button title="Home" aria-label="Home" aria-current={home?"page":undefined} onClick={()=>navigate("opportunities",true)}><House size={18}/><span>Home</span></button>}
          {items.map(v=>{
            const Icon=screens[v][1],name=aliases[v]??screens[v][0];
            const badge=v==="followups"?due.length:v==="outreach"?drafts.filter(d=>d.status==="draft"&&!d.superseded).length:0;
            return <button key={v} title={name} aria-label={collapsed?name:undefined} aria-current={!home&&v===view?"page":undefined} onClick={()=>navigate(v)}>
              <Icon size={18}/><span>{name}</span>{workspace&&!!badge&&<small>{" "}{badge}</small>}
            </button>
          })}
          {shortcuts.filter(s=>index===(s.target==="discovery"?0:2)).map(s=><button title={s.name} aria-label={s.name} key={s.id} onClick={()=>shortcut(s)}><s.Icon size={18}/><span>{s.name}</span></button>)}
        </section>)}
        </nav>
        <button className="rail-foot" title={collapsed?"Expand sidebar":"Collapse sidebar"} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} onClick={()=>collapse(!collapsed)}>
        {collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}<span>Collapse sidebar</span></button>
      </aside>
      <header className="desk-top">
        <div className="desk-inner">
          <button
            className="desk-logo"
            aria-label="Kryntel.ai home"
            onClick={() => {
              setSettings(false);
              navigate("opportunities",true);
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 36 36"
              width="32"
              height="32"
              fill="currentColor"
            >
              <path d="M2 4h8v28H2zm12 13L24 4h10L23 17zm0 2h9l11 13H24z" />
            </svg>
            <span>
              Kryntel<span>.ai</span>
            </span>
          </button>
          <div className="crumb"><Compass size={17}/> Workspace <ChevronRight size={14}/> <b>{home?"Home":aliases[view]??title}</b></div>
          <button
            aria-label="Open navigation"
            aria-expanded={menu}
            className="desk-more"
            onClick={() => {
              setMenu(!menu);
              setSettings(false);
            }}
          >

            <Menu className="mobile-bars" size={21} />
          </button>
          <div className="desk-actions">
            {workspace && (
              <button
                className="tool"
                aria-label="Refresh workspace"
                title="Refresh workspace"
                onClick={refresh}
                disabled={loading}
              >
                <RefreshCw
                  size={17}
                  className={loading ? "animate-spin" : ""}
                />
              </button>
            )}
            <button
              className="tool"
              aria-expanded={settings}
              aria-label="Settings"
              title="Settings"
              onClick={() => {
                setSettings(!settings);
                setMenu(false);
              }}
            >
              <SlidersHorizontal size={18} />
            </button>
            {email ? (
              <button
                className="desk-avatar"
                aria-label="Account and navigation"
                title={email}
                onClick={() => {
                  setSettings(false);
                  setMenu(!menu);
                }}
              >
                {email[0].toUpperCase()}
              </button>
            ) : (
              <button disabled={loading} className="desk-login" onClick={auth}>
                Sign in
              </button>
            )}
          </div>
          {menu && (
            <div className="desk-flyout desk-directory" role="dialog" aria-modal="true" aria-label="Navigation">
              <button className="drawer-home" onClick={()=>setMenu(false)}><X size={17}/> Close navigation</button>
              <button className="drawer-home" onClick={()=>navigate("opportunities",true)}><House size={17}/> Home</button>
              {shortcuts.map(s=><button className="drawer-home" key={s.id} onClick={()=>shortcut(s)}><s.Icon size={17}/>{s.name}</button>)}
              <nav aria-label="All pages">
                {groups.map(([name, links]) => (
                  <section key={name}>
                    <h2>{name}</h2>
                    {links.map((v) => {
                      const [text, Icon] = screens[v];
                      return (
                        <button
                          key={v}
                          aria-current={!home&&view === v ? "page" : undefined}
                          onClick={() => navigate(v)}
                        >
                          <Icon size={16} />
                          {text}
                          {workspace && counts[v] != null && (
                            <small>{counts[v]}</small>
                          )}
                        </button>
                      );
                    })}
                  </section>
                ))}
              </nav>
              <div className="desk-user">
                <span>{email || "Workspace preview"}</span>
                <button
                  onClick={() => {
                    setMenu(false);
                    auth();
                  }}
                >
                  {email && <LogOut size={15} />}
                  {email ? "Sign out" : "Sign in"}
                </button>
              </div>
            </div>
          )}
          {settings && (
            <section
              className="desk-flyout desk-settings" role="dialog" aria-modal="true"
              aria-label="Workspace settings"
            >
              <header>
                <strong>Settings</strong>
                <button
                  onClick={() => setSettings(false)}
                  aria-label="Close settings"
                >
                  <X size={18} />
                </button>
              </header>
              {workspace&&v3&&<ProviderSettings workspace={workspace} key={"providers-"+workspace}/>}
              {workspace&&<SellerForm v3={v3} key={workspace} workspace={workspace}/>}<h2>Accent color</h2>
              <div>
                {accents.map((accent) => (
                  <button
                    key={accent}
                    data-accent={accent}
                    aria-pressed={prefs.accent === accent}
                    onClick={() => change({ accent })}
                  >
                    <i>{prefs.accent === accent && <Check size={14} />}</i>
                    {accent}
                  </button>
                ))}
              </div>
              <h2>Desktop layout</h2>
              <div>
                <button
                  aria-pressed={!prefs.cards}
                  onClick={() => change({ cards: false })}
                >
                  <Rows3 size={17} />
                  Table
                </button>
                <button
                  aria-pressed={prefs.cards}
                  onClick={() => change({ cards: true })}
                >
                  <LayoutGrid size={17} />
                  Cards
                </button>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={prefs.compact}
                  onChange={(e) => change({ compact: e.target.checked })}
                />{" "}
                Compact spacing
              </label>
              <footer>
                {memoryOnly ? "Session only" : "Saved in this browser"}
                <button onClick={() => change(defaults)}>Reset</button>
              </footer>
            </section>
          )}
        </div>
      </header>
      <main id="workspace-main" tabIndex={-1} className="crm-main">
        <div className="crm-content">
          {home&&<Welcome email={email} go={navigate}/>}
          {!home&&<header className="crm-title">
            <div>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
            <div>
              {lists[view] && (
                <button
                  className="button button-outline"
                  disabled={!rows.length}
                  onClick={download}
                >
                  <Download size={16} />
                  Export
                </button>
              )}
              <button
                className="button button-outline"
                onClick={() =>
                  leads.length && (view === "contacts" || view === "followups")
                    ? activity(
                        leads[0].id,
                        view === "contacts" ? "Contact verified" : "Follow-up",
                      )
                    : add()
                }
              >
                <Plus size={17} />
                {leads.length ? actionLabel : "Add company"}
              </button>
            </div>
          </header>}
          {alerts}
          {error && !adding && (
            <p role="alert" className="notice notice-error">
              {error}
            </p>
          )}
          {home&&<>
            <section className="kpis" aria-label="Workspace summary">
             {stats.map(([text,n,Icon,v])=><button key={text} onClick={()=>navigate(v)}>
              <span><Icon size={19}/></span><small>{text}</small><strong>{workspace&&!loading?n:"—"}</strong><ArrowRight size={15}/>
             </button>)}
            </section>
            <Overview workspace={workspace} email={email} loading={loading} leads={leads} events={events} go={navigate} showLead={setProfile}
            pending={drafts.filter(d=>d.status==="draft"&&!d.superseded).length} due={due.length} reviewCount={lists.research?.length??0} settings={()=>setSettings(true)} auth={auth}/>
          </>}
          {(view === "opportunities" || groups[1][1].includes(view)) && (
            <section aria-label="AI agents" className="agent-area">
              <header>
                <h2>Client workflow</h2>
                {scan && (
                  <button
                    onClick={() => navigate("sources")}
                    title="View sources"
                    className={now - Date.parse(scan) > 3600000 ? "stale" : ""}
                  >
                    {lastScan ? "Last scan" : "Latest discovery"} ·{" "}
                    {new Date(scan).toLocaleString("en-GB", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    IST <ChevronRight size={14} />
                  </button>
                )}
              </header>
              <nav className="agent-ribbon" aria-label="Agent workflow">
                {groups[1][1].map((v, i) => (
                  <button
                    key={v}
                    aria-current={view === v ? "page" : undefined}
                    onClick={() => navigate(v)}
                  >
                    <AgentArt step={i} />
                    <strong>
                      {
                        ["Discovery", "Research", "Qualification", "Outreach"][
                          i
                        ]
                      }
                    </strong>
                    <small>
                      {
                        [
                          "Run agents",
                          "Review research",
                          "Review scores",
                          "View eligible leads",
                        ][i]
                      }{" "}
                      <ArrowUpRight size={14} />
                    </small>
                  </button>
                ))}
              </nav>
              {view !== "opportunities" && (
                <div className="agent-path">
                  <button onClick={() => navigate("research")}>
                    Needs evidence? Research again
                  </button>
                  <span>Qualified</span>
                  <ChevronRight size={14} />
                  <button onClick={() => navigate("outreach")}>
                    Founder approval
                  </button>
                  <ChevronRight size={14} />
                  <button onClick={() => navigate("followups")}>
                    Follow-ups
                  </button>
                  <ChevronRight size={14} />
                  <button
                    onClick={() =>
                      leads.length
                        ? activity(leads[0].id, "Meeting")
                        : navigate("opportunities")
                    }
                  >
                    Meetings, proposals & outcomes
                  </button>
                </div>
              )}
            </section>
          )}
          {home&&<header className="crm-title queue-title"><h2>Open opportunities</h2><div>
           <button className="button button-outline" disabled={!rows.length} onClick={download}><Download size={16}/> Export</button>
           <button className="button button-outline" onClick={add}><Plus size={16}/> Add company</button>
          </div></header>}
          {lists[view] && (
            <section className="crm-panel">
              <div className="crm-filters">
                <label>
                  <Search size={18} />
                  <input
                    aria-label="Search records"
                    value={filters.q}
                    placeholder="Search companies, projects, people..."
                    onChange={(e) =>
                      setFilters({ ...filters, q: e.target.value })
                    }
                  />
                </label>
                {filter("country", "Country", [
                  ...new Set([
                    ...markets.slice(1),
                    ...leads.map(country).filter(Boolean),
                  ]),
                ])}
                {filter("service", "Service", [...services])}
                {filter("stage", "Stage", [
                  ...new Set(leads.map((l) => l.status)),
                ])}
                {filter(
                  "more",
                  "More filters",
                  ["ready","high","pending","saved","private","government","ELIGIBLE","NEEDS_VERIFICATION","INELIGIBLE","EXPIRED","contact_needed"],
                  [
                    "Outreach ready",
                    "Score 80+",
                    "Needs research",
                    "Bookmarked","Private","Government","Eligible","Needs verification","Ineligible","Expired","Contact needed",
                  ],
                )}
                <div className="desk-switch">
                  <button
                    aria-label="Table view"
                    title="Table view"
                    aria-pressed={!prefs.cards}
                    onClick={() => change({ cards: false })}
                  >
                    <Rows3 size={17} />
                  </button>
                  <button
                    aria-label="Card view"
                    title="Card view"
                    aria-pressed={prefs.cards}
                    onClick={() => change({ cards: true })}
                  >
                    <LayoutGrid size={17} />
                  </button>
                </div>
              </div>
              <div className="card-sort">
                <span>
                  {rows.length} {rows.length === 1 ? "record" : "records"}
                </span>
                <button onClick={() => setSort(!sort)} aria-pressed={sort}>
                  <ArrowDownUp size={14} />
                  {sort ? "Highest fit first" : "Sort by fit"}
                </button>
              </div>
              <div className="crm-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>
                        {view === "contacts"
                          ? "Contact"
                          : view === "followups"
                            ? "Reminder"
                            : view === "sources"
                              ? "Source"
                              : "Company or request"}
                      </th>
                      <th>
                        {view === "contacts" ? "Business channel" : "Country"}
                      </th>
                      <th>Service</th>
                      <th>
                        <button onClick={() => setSort(!sort)}>
                          Fit <ArrowDownUp size={12} />
                        </button>
                      </th>
                      <th>{view === "contacts" ? "Verification" : "Stage"}</th>
                      {view === "contacts" && <th>Potential</th>}
                      <th>{view === "followups" ? "Due" : "Deadline"}</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .slice(0, limit)
                      .map(({ l, reminder, contact, deadline }) => {
                        const route = displayContact(l.intelligence, contact);
                        const reviewInfo = reviews.get(l.id);
                        const primary =
                          reminder?.detail ||
                          (view === "contacts"
                            ? route.person || l.company_name
                            : view === "sources"
                              ? l.source_title
                              : view === "opportunities"
                                ? l.intelligence?.project
                                : null) ||
                          l.company_name;
                        return (
                          <tr key={reminder?.id || l.id} data-stage={l.status} onClick={e=>{if(!(e.target as Element).closest("button,a,input,select,label"))setProfile(l)}}>
                            <td>
                              <div className="crm-name">
                                <button
                                  aria-label={
                                    (saved.includes(l.id)
                                      ? "Unsave "
                                      : "Save ") + l.company_name
                                  }
                                  disabled={saving}
                                  onClick={() => toggle(l.id)}
                                >
                                  <Bookmark
                                    size={16}
                                    fill={
                                      saved.includes(l.id)
                                        ? "var(--accent)"
                                        : "none"
                                    }
                                  />
                                </button>
                                <button onClick={() => setProfile(l)}>
                                  <strong>{primary}</strong>
                                  <small>
                                    {view === "contacts"
                                      ? primary === l.company_name
                                        ? route.role ||
                                          (eligible(l)
                                            ? "Qualified"
                                            : "Review opportunity")
                                        : l.company_name
                                      : primary === l.company_name
                                        ? l.intelligence?.industry ||
                                          l.source_title
                                        : l.company_name}
                                  </small>
                                </button>
                              </div>
                            </td>
                            {view === "contacts" ? (
                              <td
                                data-label="Business channel"
                                className="channel-cell"
                              >
                                {route.email && <span>{route.email}</span>}
                                {route.phone && <span>{route.phone}</span>}
                                {route.contactPage &&
                                  sourceKey(route.contactPage) && (
                                    <a
                                      href={route.contactPage}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Contact page ↗
                                    </a>
                                  )}
                                {!hasRoute(route) && (
                                  <span>Contact needed</span>
                                )}
                                {route.contactSource &&
                                  route.contactSource !== route.contactPage &&
                                  sourceKey(route.contactSource) && (
                                    <a
                                      href={route.contactSource}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Source ↗
                                    </a>
                                  )}
                                {lookup.id === l.id && (
                                  <small role="status">{lookup.message}</small>
                                )}
                              </td>
                            ) : (
                              <td data-label="Country">
                                {country(l) || "—"}
                                {!l.country && country(l) && (
                                  <small>Search market</small>
                                )}
                              </td>
                            )}
                            <td data-label="Service">
                              <span className="crm-service">
                                {shortService[services.indexOf(l.service)] ||
                                  l.service}
                              </span>
                            </td>
                            <td data-label="Fit">
                              <Assessment info={l.intelligence}/>
                              <div className="crm-fit" title="Qualification score out of 100">
                                {opportunityScore(l) !== null && (
                                  <i
                                    style={{
                                      background:
                                        "conic-gradient(var(--accent) " +
                                        opportunityScore(l) +
                                        "%,var(--line) 0)",
                                    }}
                                  />
                                )}
                                {opportunityScore(l) ?? "—"}
                              </div>
                            </td>
                            <td
                              data-label={
                                view === "contacts" ? "Verification" : "Stage"
                              }
                            >
                              <span
                                className={
                                  "crm-stage " +
                                  ((
                                    view === "contacts"
                                      ? route.verified
                                      : eligible(l)
                                  )
                                    ? "ready"
                                    : "")
                                }
                              >
                                {view === "contacts"
                                  ? contact?.kind ||
                                    (hasRoute(route)
                                      ? "Needs review"
                                      : "Missing")
                                  : label(l.status)}
                              </span>
                            </td>
                            {view === "contacts" && <td data-label="Potential">
                              <details>
                                <summary style={{cursor:"pointer"}}>Meeting {reviewInfo?.meeting}<br/>Sale {reviewInfo?.sale}</summary>
                                <small>{reviewInfo?.reason}</small>
                              </details>
                            </td>}
                            <td data-label={reminder ? "Due" : "Deadline"}>
                              {reminder?.due
                                ? pretty(reminder.due)
                                : deadline || "—"}
                            </td>
                            <td>
                              <button
                                className="crm-link"
                                onClick={() =>
                                  reminder
                                    ? activity(l.id, "Completed")
                                    : view === "contacts"
                                      ? !hasRoute(route) && !contact
                                        ? findContact(l)
                                        : setProfile(l)
                                      : view === "development"
                                        ? draft(l)
                                        : view === "sources"
                                          ? setProfile(l)
                                          : review(l)
                                }
                              >
                                {reminder
                                  ? "Complete"
                                  : view === "contacts"
                                    ? !hasRoute(route) && !contact
                                      ? finding === l.id
                                        ? "Searching…"
                                        : "Find contact"
                                      : "Review"
                                    : view === "development"
                                      ? "Draft"
                                      : view === "qualification"
                                        ? "Score"
                                        : view === "sources"
                                          ? "Inspect"
                                          : view === "research"
                                            ? "Research"
                                            : "Review"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {!rows.length && (
                <div className="crm-empty">
                  {loading?<Skeleton/>:<Inbox size={29} />}
                  <strong>
                    {loading
                      ? "Loading workspace…"
                      : !email
                        ? "Sign in to view your workspace"
                        : lists[view]?.length
                          ? "No matching records"
                          : "No " + title.toLowerCase() + " records yet"}
                  </strong>
                  {!loading && (
                    <button
                      className="crm-link"
                      onClick={() =>
                        !email
                          ? auth()
                          : lists[view]?.length
                            ? navigate(view)
                            : navigate(
                                view === "qualification"
                                  ? "research"
                                  : view === "development"
                                    ? "qualification"
                                    : "discovery",
                              )
                      }
                    >
                      {!email
                        ? "Sign in"
                        : lists[view]?.length
                          ? "Clear filters"
                          : view === "qualification"
                            ? "Research companies"
                            : view === "development"
                              ? "Qualify leads"
                              : "Discover leads"}{" "}
                      <ArrowUpRight size={15} />
                    </button>
                  )}
                </div>
              )}
              {rows.length > 0 && (
                <footer>
                  Showing {Math.min(limit, rows.length)} of {rows.length}
                  {rows.length > limit && (
                    <button
                      className="crm-link"
                      onClick={() => setLimit(limit + 20)}
                    >
                      Show more
                    </button>
                  )}
                </footer>
              )}
            </section>
          )}
          {children}
        </div>
      </main>
      {profile && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfile(null);
          }}
        >
          <section
            className="modal crm-profile"
            role="dialog"
            aria-label="Company profile"
          >
            <button aria-label="Close company profile" className="modal-close" onClick={() => setProfile(null)}>
              <X size={18} />
            </button>
            <h2>{profile.company_name}</h2>
            <p>
              {profile.service} · {label(profile.status)}
            </p>
            <div className="profile-tags"><span>Fit {opportunityScore(profile)??"—"} / 100</span><span>{profile.intelligence?.growth?.status?.replaceAll("_"," ")??"Eligibility unknown"}</span><span>{eligible(profile)?"Ready to draft":"Review needed"}</span></div>
            <nav className="profile-tabs" aria-label="Company details">{["Overview","Research","Contacts","Qualification","Outreach","Activity"].map(page=><button key={page} aria-pressed={profilePage===page} onClick={()=>section(page)}>{page}</button>)}</nav>
            {profilePage==="Overview"&&<>
            <h3>Company</h3><p>{[profile.intelligence?.industry,profile.intelligence?.location||profile.country].filter(Boolean).join(" · ")||profile.company_name}</p>
            <h3>Why this lead</h3><p>{profile.intelligence?.project||profile.source_snippet}</p>
            <h3>Potential need · unconfirmed</h3><p>{profile.research_hypothesis||"Review the source to confirm the need."}</p>
            <h3>Suggested contact</h3><p>{displayContact(profile.intelligence,contact(profile)).person||profile.intelligence?.target||"No decision-maker confirmed"}</p>
            </>}
            {profilePage==="Qualification"&&<>
              <h3>Lead quality</h3><p>Fit reflects qualification criteria. It does not predict a sale.</p>
              {qualificationCriteria.map(({id,label})=>{const row=profile.score_reasons?.find(r=>r.criterion===id);return <div className="criterion" key={id}><b>{label}</b><span>{row?.rating??"—"} / 4</span><meter aria-label={label} min={0} max={4} value={row?.rating??0}/><p>{row?.evidence||"Missing evidence"}</p></div>})}
            </>}
            {profilePage==="Outreach"&&<><h3>Outreach history</h3>{drafts.filter(d=>d.lead_id===profile.id).map(d=><article key={d.id}><strong>{d.subject} · {d.superseded?"Superseded":d.status}</strong><p className="draft-body">{d.body}</p></article>)}<button className="crm-link" onClick={()=>navigate("outreach")}>Open outreach review <ArrowRight size={16}/></button></>}
            {profilePage==="Activity"&&<><h3>Activity history</h3>{events.filter(e=>e.lead_id===profile.id).map(e=><p key={e.id}>{pretty(e.created_at)} · {e.kind} <br/>{e.detail}</p>)}{!events.some(e=>e.lead_id===profile.id)&&<p>No activity recorded yet.</p>}</>}
            {profilePage==="Research"&&<>
            <h3>Source excerpt</h3>
            <p>{profile.source_snippet}</p>
            {profile.research_facts && <><h3>Research summary &middot; check against evidence</h3><p>{profile.research_facts}</p></>}
            <h3>{profile.intelligence?.opportunityType || "Company prospect"}</h3>
            <p>Opportunity {profile.id} · {profile.intelligence?.reference||"Issuer reference unknown"}</p>
            <p>{profile.intelligence?.project||"No specific project confirmed"}</p>
            <p>Location · {profile.intelligence?.location||profile.country||"Unknown"} · Search market {profile.intelligence?.market||"Unknown"}</p>
            <p>Skills · {profile.intelligence?.skills||"Unknown"}</p>
            <p>Published budget · {profile.intelligence?.budget||"Unknown"} · Currency {profile.intelligence?.currency||"Unknown"}</p>
            <p>Published · {profile.intelligence?.pages?.[0]?.published_at||"Unknown"} · Deadline {profile.intelligence?.deadline||"Unknown"}</p>
            <p>Bidder eligibility · {profile.intelligence?.eligibility||"Unknown"} · Geography {profile.intelligence?.geography||"Unknown"} · Procurement {profile.intelligence?.procurement||"Unknown"}</p>
            <p>Suggested approach · {profile.intelligence?.approach||"Review scope before proposing"}</p>
            <p>Evidence · {profile.confidence||"Unverified"} · {profile.gate_reasons?.join(", ")||"Check expiry, channel and founder approval"}</p>
            <p>Last verified {profile.last_verified_at||"Unknown"} · Eligibility {profile.intelligence?.eligibilityReview||"Unknown"} · Valid through {profile.verified_until||"Not verified"} · Research {profile.intelligence?.researchedAt||"Unknown"}</p>
            <a
              href={sourceKey(profile.source_url) || undefined}
              target="_blank"
              rel="noreferrer"
            >
              {profile.source_title} ↗
            </a>
            {profile.research_hypothesis && (
              <>
                <h3>Unverified opportunity hypothesis</h3>
                <p>{profile.research_hypothesis}</p>
              </>
            )}
            </>}
            {profilePage==="Contacts"&&<>
            <h3>Business contact</h3>
            <p>{contact(profile)?.kind || "Candidate only"} · Mailbox ownership unconfirmed</p>
            <p>Suggested role · {profile.intelligence?.target||"Unknown"} · Confirm authority over the proposed work.</p>
            <p>Last contact review · {contact(profile)?.created_at||"No review"}</p>
            <ContactDetails
              info={profile.intelligence}
              event={contact(profile)}
            />
            {lookup.id === profile.id && <p role="status">{lookup.message}</p>}
            <div className="crm-actions">
              {!contact(profile) && !hasRoute(profile.intelligence) && (
                <button
                  className="button button-outline"
                  disabled={!!finding}
                  onClick={() => findContact(profile)}
                >
                  {finding === profile.id ? "Searching…" : "Find contact"}
                </button>
              )}
              <button
                className="button button-outline"
                onClick={() => {
                  setProfile(null);
                  activity(profile.id, "Contact verified");
                }}
              >
                Record verification
              </button>
            </div>
            </>}
            {!!profile.gate_reasons?.length&&<p className="notice notice-warn">{profile.gate_reasons.join(" · ")}</p>}
            <h3>Next action</h3>
            <p>
              {profile.next_action ||
                "Research the company and verify the evidence."}
            </p>
            <div className="crm-actions">
              <button
                className="button button-primary"
                onClick={() => {
                  setProfile(null);
                  review(profile);
                }}
              >
                Research & score
              </button>
              <button
                className="button button-outline"
                onClick={() => {
                  setProfile(null);
                  activity(profile.id, "Note");
                }}
              >
                Activity & history
              </button>
              {eligible(profile) && (
                <button
                  className="button button-outline"
                  onClick={() => {
                    setProfile(null);
                    draft(profile);
                  }}
                >
                  Draft message
                </button>
              )}
            </div>
          </section>
        </div>
      )}
      {adding && (
        <div className="modal-backdrop">
          <form
            className="modal crm-profile"
            role="dialog"
            aria-label="Add company"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const value = (k: string) => String(form.get(k) || "").trim();
              const client = getSupabaseClient();
              if (!workspace || !client) return;
              if (
                !sourceKey(value("url")) ||
                !value("company") ||
                !value("evidence")
              )
                return setError(
                  "Enter a company, public source URL and evidence.",
                );
              if (
                leads.some(
                  (l) =>
                    l.company_name.trim().toLowerCase() ===
                    value("company").toLowerCase(),
                )
              )
                return setError("That company is already in the workspace.");
              setBusy(true);
              const { error } = await client.from("leads").insert({
                workspace_id: workspace,
                company_name: value("company"),
                country: value("country") || null,
                service: value("service"),
                description: "Manual entry",
                source_url: value("url"),
                source_title: value("title") || value("company"),
                source_snippet: value("evidence"),
                discovered_at: new Date().toISOString(),
              });
              setBusy(false);
              if (error)
                return setError(
                  error.code === "23505"
                    ? "That source is already saved."
                    : error.message,
                );
              setError("");
              setAdding(false);
              refresh();
              navigate("companies");
            }}
          >
            <button
              type="button"
              disabled={busy}
              className="modal-close" aria-label="Close add company"
              onClick={() => {
                setAdding(false);
                setError("");
              }}
            >
              <X size={18} />
            </button>
            <h2>Add company</h2>
            <label className="field">
              Company name
              <input name="company" maxLength={160} required />
            </label>
            <label className="field">
              Country
              <input name="country" maxLength={80} />
            </label>
            <label className="field">
              Service
              <select name="service">
                {services.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Public source URL
              <input name="url" type="url" required maxLength={2048} />
            </label>
            <label className="field">
              Source title
              <input name="title" maxLength={500} />
            </label>
            <label className="field">
              Evidence
              <textarea name="evidence" rows={3} required maxLength={4000} />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="button button-primary" disabled={busy}>
              {busy ? "Saving…" : "Save company"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
