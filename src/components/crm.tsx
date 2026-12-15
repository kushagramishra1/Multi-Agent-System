"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  Target,
  Building2,
  ContactRound,
  Bookmark,
  CalendarCheck,
  ChartNoAxesCombined,
  Mail,
  Database,
  FileChartColumn,
  Search,
  ScanSearch,
  ListChecks,
  Send,
  ChevronRight,
  Clock3,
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
import type { Lead, Draft } from "./dashboard";
import type { Entry } from "./operations";
import { services, markets } from "@/lib/services";
import { getSupabaseClient } from "@/lib/supabase";
import { sourceKey } from "@/lib/evidence.mts";
import { outreachReady } from "@/lib/agents.mts";

const screens = {
  opportunities: [
    "Opportunities",
    Target,
    "Review current requests and check buyer evidence before reaching out.",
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
  leads: [
    "Pipeline",
    ChartNoAxesCombined,
    "Move opportunities from discovery to a recorded outcome.",
  ],
  discovery: [
    "Lead discovery",
    Search,
    "Find new buyers by market, industry, company type and service.",
  ],
  research: [
    "Company research",
    ScanSearch,
    "Review products, business activity and possible needs against public sources.",
  ],
  qualification: [
    "Lead qualification & opportunity",
    ListChecks,
    "Check the evidence for all seven ratings and decide who to approach.",
  ],
  development: [
    "Outreach & business development",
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
      "leads",
    ],
  ],
  ["AI agents", ["discovery", "research", "qualification", "development"]],
  ["Management", ["sources", "reports"]],
];
const label = (s: string) =>
  s.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const eligible = (l: Lead) =>
  !["lost", "won"].includes(l.status) &&
  outreachReady(l.research_facts, l.lead_score, l.score_reasons);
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
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const [profile, setProfile] = useState<Lead | null>(null);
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
            ["Completed", "Won", "Lost"].includes(c.kind) &&
            c.created_at > e.created_at,
        ),
    )
    .sort((a, b) => a.due!.localeCompare(b.due!));
  const contact = (l: Lead) =>
    events.find((e) => e.lead_id === l.id && e.kind.startsWith("Contact "));
  const contacts = leads.filter(
    (l) => l.intelligence?.person || l.intelligence?.email || contact(l),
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
    outreach: drafts.length,
    followups: reminders.length,
    leads: leads.length,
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
            l.intelligence?.project,
            l.intelligence?.person,
            l.intelligence?.email,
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
              ? (l.lead_score ?? 0) >= 80
              : filters.more === "pending"
                ? !l.research_facts
                : saved.includes(l.id))),
    );
  if (sort)
    rows.sort((a, b) => (b.l.lead_score ?? -1) - (a.l.lead_score ?? -1));
  function navigate(v: View) {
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
        contact?.detail || l.intelligence?.person,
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
                .replace(/^([\\s]*[=+@-])/, "'$1")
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
    ["Ready for outreach", ready.length, ShieldCheck, "development"],
    ["Contact records", contacts.length, ContactRound, "contacts"],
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
  const add = () => (workspace ? setAdding(true) : auth());
  const actionLabel =
    view === "contacts"
      ? "Record contact"
      : view === "followups"
        ? "Add follow-up"
        : "Add company";
  return (
    <div className="crm-shell">
      {menu && (
        <button
          className="crm-shade"
          aria-label="Close menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"crm-sidebar" + (menu ? " visible" : "")}>
        <button className="crm-logo" onClick={() => navigate("opportunities")}>
          <svg width="35" height="35" viewBox="0 0 36 36">
            <rect width="36" height="36" rx="10" fill="#4567fa" />
            <path fill="white" d="M8 8h5v20H8zm6 10 9-10h6l-9 10 9 10h-6z" />
          </svg>
          <span>
            kryntel<span>.ai</span>
          </span>
        </button>
        <nav>
          {groups.map(([heading, items]) => (
            <section key={heading}>
              <h2>{heading}</h2>
              {items.map((v) => {
                const [name, Icon] = screens[v];
                return (
                  <button
                    key={v}
                    aria-current={view === v ? "page" : undefined}
                    onClick={() => navigate(v)}
                  >
                    <Icon size={17} />
                    <span>{name}</span>
                    {counts[v] != null && workspace && (
                      <small>{counts[v]}</small>
                    )}
                  </button>
                );
              })}
            </section>
          ))}
        </nav>
        <div className="crm-account">
          <i />
          <div>
            <strong>
              {workspace ? "Team workspace" : "Workspace preview"}
            </strong>
            <small title={email}>{email || "Sign in to view your CRM"}</small>
          </div>
          <button onClick={auth}>{email ? "Sign out" : "Sign in"}</button>
        </div>
      </aside>
      <main className="crm-main">
        <header className="crm-bar">
          <button
            className="crm-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Menu size={21} />
          </button>
          <div>
            Workspace <ChevronRight size={15} /> <b>{title}</b>
          </div>
          <section>
            {scan && (
              <span>
                <Clock3 size={16} />{" "}
                {lastScan ? "Last scan" : "Latest discovery"}{" "}
                {new Date(scan).toLocaleString("en-GB", {
                  timeZone: "Asia/Kolkata",
                })}{" "}
                IST
              </span>
            )}
            <button
              className="button button-outline"
              disabled={loading}
              onClick={workspace ? refresh : auth}
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              {email ? "Refresh" : "Sign in"}
            </button>
          </section>
        </header>
        <div className="crm-content">
          <header className="crm-title">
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
                className="button button-primary"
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
          </header>
          {alerts}
          {error && !adding && (
            <p role="alert" className="notice notice-error">
              {error}
            </p>
          )}
          {view === "opportunities" && (
            <>
              {scan && now - Date.parse(scan) > 3600000 && (
                <button
                  className="crm-warning"
                  onClick={() => navigate("sources")}
                >
                  The latest discovery is over an hour old. Check sources before
                  reaching out. <ChevronRight size={15} />
                </button>
              )}
              <section className="crm-stats">
                {stats.map(([text, n, Icon, v]) => (
                  <button key={text} onClick={() => navigate(v)}>
                    <i>
                      <Icon size={22} />
                    </i>
                    <div>
                      {text}
                      <b>{workspace && !loading ? n : "—"}</b>
                    </div>
                  </button>
                ))}
              </section>
            </>
          )}
          {[
            "discovery",
            "research",
            "qualification",
            "development",
            "leads",
          ].includes(view) && (
            <section className="crm-flow" aria-label="Acquisition workflow">
              {groups[1][1].map((v, i) => (
                <button
                  className={view === v ? "current" : ""}
                  key={v}
                  onClick={() => navigate(v)}
                >
                  {i + 1}.{" "}
                  {["Discover", "Research", "Qualify", "Draft outreach"][i]}
                </button>
              ))}
              <ChevronRight size={15} />
              <button onClick={() => navigate("outreach")}>
                Founder approval
              </button>
              <p>
                Below 60 or missing evidence? Return to research. After
                approval, record the send, then track follow-up → meeting →
                proposal → won or lost.
              </p>
            </section>
          )}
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
                  ["ready", "high", "pending", "saved"],
                  [
                    "Outreach ready",
                    "Score 80+",
                    "Needs research",
                    "Bookmarked",
                  ],
                )}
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
                      <th>Country</th>
                      <th>Service</th>
                      <th>
                        <button onClick={() => setSort(!sort)}>
                          Fit <ArrowDownUp size={12} />
                        </button>
                      </th>
                      <th>{view === "contacts" ? "Verification" : "Stage"}</th>
                      <th>{view === "followups" ? "Due" : "Deadline"}</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows
                      .slice(0, limit)
                      .map(({ l, reminder, contact, deadline }) => {
                        const primary =
                          reminder?.detail ||
                          (view === "contacts"
                            ? l.intelligence?.person ||
                              contact?.detail ||
                              l.intelligence?.email
                            : view === "sources"
                              ? l.source_title
                              : view === "opportunities"
                                ? l.intelligence?.project
                                : null) ||
                          l.company_name;
                        return (
                          <tr key={reminder?.id || l.id}>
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
                                      saved.includes(l.id) ? "#3160ee" : "none"
                                    }
                                  />
                                </button>
                                <button onClick={() => setProfile(l)}>
                                  <strong>{primary}</strong>
                                  <small>
                                    {primary === l.company_name
                                      ? l.intelligence?.industry ||
                                        l.source_title
                                      : l.company_name}
                                  </small>
                                </button>
                              </div>
                            </td>
                            <td data-label="Country">
                              {country(l) || "—"}
                              {!l.country && country(l) && (
                                <small>Search market</small>
                              )}
                            </td>
                            <td data-label="Service">
                              <span className="crm-service">
                                {shortService[services.indexOf(l.service)] ||
                                  l.service}
                              </span>
                            </td>
                            <td data-label="Fit">
                              <div className="crm-fit">
                                {l.lead_score !== null && (
                                  <i
                                    style={{
                                      background:
                                        "conic-gradient(#3767fc " +
                                        l.lead_score +
                                        "%,#e6ecf7 0)",
                                    }}
                                  />
                                )}
                                {l.lead_score ?? "—"}
                              </div>
                            </td>
                            <td
                              data-label={
                                view === "contacts" ? "Verification" : "Stage"
                              }
                            >
                              <span
                                className={
                                  "crm-stage " + (eligible(l) ? "ready" : "")
                                }
                              >
                                {view === "contacts"
                                  ? contact?.kind || "Unverified"
                                  : label(l.status)}
                              </span>
                            </td>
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
                                      ? activity(l.id, "Contact verified")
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
                                    ? "Verify"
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
                  <Inbox size={29} />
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
            <button className="modal-close" onClick={() => setProfile(null)}>
              <X size={18} />
            </button>
            <h2>{profile.company_name}</h2>
            <p>
              {profile.service} · {label(profile.status)}
            </p>
            <h3>Evidence</h3>
            <p>{profile.research_facts || profile.source_snippet}</p>
            <a
              href={sourceKey(profile.source_url) || undefined}
              target="_blank"
              rel="noreferrer"
            >
              {profile.source_title} ↗
            </a>
            {profile.research_hypothesis && (
              <>
                <h3>Opportunity hypothesis</h3>
                <p>{profile.research_hypothesis}</p>
              </>
            )}
            <h3>Contact</h3>
            <p>
              {[
                profile.intelligence?.person,
                profile.intelligence?.role,
                profile.intelligence?.email,
              ]
                .filter(Boolean)
                .join(" · ") ||
                contact(profile)?.detail ||
                "No confirmed details"}
            </p>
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
              className="modal-close"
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
