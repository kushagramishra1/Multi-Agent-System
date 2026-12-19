"use client";
import { DealForm } from "./deal";
import { stages, type Deal } from "@/lib/v3/deals.mts";
import { Dispatch, type Delivery } from "./dispatch";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { markets, services } from "@/lib/services";
import { templates, type Plan } from "@/lib/v3/plan.mts";
import type { Flags, catalog } from "@/lib/v3/config.mts";
import type { Job, Run } from "@/lib/v3/runtime";
import { exportRows, report } from "@/lib/v3/report.mts";
import type { Lead, Draft } from "./dashboard";
import type { Entry } from "./operations";

type Props = {
  workspace: string;
  flags: Flags;
  view: string;
  leads: Lead[];
  events: Entry[];
  drafts: Draft[];
  refresh: () => void;
  review: (l: Lead) => void;
};
type Snapshot = {
  deals?: Deal[];
  members?: string[];
  outbox?: Delivery[];
  replies?: {
    lead_id: string;
    created_at: string;
    classification: { category: string; action: string; response: string };
  }[];
  history: Run[];
  run?: string;
  rows: Job[];
  daily?: number;
  usage: {
    provider: string;
    calls: number;
    last_success?: string;
    last_error?: string;
    rate_limited?: boolean;
  }[];
};
type Settings = { providers: ReturnType<typeof catalog>; regions: string[]; max: number };
const labels: Record<string, string> = {
  name: "Campaign name",
  query: "Search brief",
  count: "Requested leads",
  threshold: "Minimum score",
  business: "Business profiles (%)",
  intent: "Buying intent (%)",
  government: "Procurement (%)",
  budgetMin: "Minimum budget",
  budgetMax: "Maximum budget",
  roles: "Decision-maker roles",
  requirements: "Mandatory requirements",
};
export function Acquisition({ workspace, view, flags, leads, drafts, events, refresh, review }: Props) {
  const [prompt, setPrompt] = useState("");
  const [plan, setPlan] = useState<Plan>();
  const [settings, configure] = useState<Settings>();
  const [data, setData] = useState<Snapshot>({ history: [], rows: [], usage: [] });
  const [busy, setBusy] = useState(false);
  const [message, show] = useState("Loading campaigns…");
  const [file, upload] = useState<File>();
  const [selected, select] = useState<string[]>([]);
  const [qualified, filter] = useState(false);
  const [query, search] = useState("");
  const [sort, order] = useState(false);
  const [board, toggle] = useState(false);
  const stop = useRef(false);
  const api = useCallback(
    async (action: string, options: object = {}) => {
      const session = (await getSupabaseClient()!.auth.getSession()).data.session;
      if (!session) throw Error("Sign in again");
      const res = await fetch("/api/v3", {
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ workspace, action, ...options }),
      });
      const reply = await res.json();
      if (!res.ok) throw Error(reply.error || "Campaign unavailable");
      return reply;
    },
    [workspace],
  );
  useEffect(() => {
    let live = true;
    void api("settings")
      .then((s) => {
        if (live) configure(s);
        return api("list");
      })
      .then((d) => {
        if (live) {
          setData(d);
          show("");
        }
      })
      .catch((e) => {
        if (live) show(e.message);
      });
    return () => {
      live = false;
      stop.current = true;
    };
  }, [api]);
  const run = data.history.find((r) => r.id === data.run);
  const stats = report(data.rows, leads, events, drafts);
  const jobs = data.rows.filter(
    (j) =>
      j.result.leadId &&
      (!qualified || j.result.review?.qualified) &&
      (!query || j.result.company?.toLowerCase().includes(query.toLowerCase())),
  );
  if (sort) jobs.sort((a, b) => (b.result.review?.score ?? 0) - (a.result.review?.score ?? 0));
  function stageOf(job: Job) {
    const id = job.result.leadId;
    const manual = data.deals?.find((d) => d.lead_id === id);
    const reply = data.replies?.find((d) => d.lead_id === id)?.classification.category;
    const status = leads.find((l) => l.id === id)?.status.replaceAll("_", " ");
    return (
      manual?.stage ??
      (reply === "UNSUBSCRIBE"
        ? "Unsubscribed"
        : reply === "INTERESTED"
          ? "Interested"
          : reply
            ? "Replied"
            : data.outbox?.some((o) => o.lead_id === id && o.state === "accepted")
              ? "Contacted"
              : (stages.find((s) => s.toLowerCase() === status) ?? "Needs review"))
    );
  }
  async function act(action: string, opts: Record<string, unknown> = {}) {
    setBusy(true);
    show("");
    stop.current = false;
    try {
      let id = data.run;
      if (action === "plan") {
        const result = await api("plan", { prompt });
        setPlan({
          ...result.plan,
          sector: flags.PRIVATE_DISCOVERY ? result.plan.sector : "government",
          frequency: flags.AUTOMATED_DISCOVERY ? result.plan.frequency : "once",
        });
        show(result.method);
        return;
      }
      if (action === "start") {
        if (file && file.size > 450000) throw Error("Choose an OSM JSON file smaller than 450 KB.");
        const elements = file ? JSON.parse(await file.text()).elements : undefined;
        if (file && !Array.isArray(elements))
          throw Error("Select a JSON extract with an elements array.");
        id = (await api(action, { plan, elements })).run;
        setPlan(undefined);
        select([]);
      } else if (action === "switch") {
        id = String(opts.run);
        select([]);
      } else if (action !== "next") {
        const result = await api(action, { run: id, ...opts });
        if (result.message) show(result.message);
      }
      setData(await api("list", { run: id }));
      if (["start", "next", "resume"].includes(action)) {
        for (let i = 0; i < 105 && !stop.current; i++) {
          const step = await api("next", { run: id });
          if (step.idle) break;
          setData(await api("list", { run: id }));
        }
        refresh();
      }
    } catch (e) {
      show(e instanceof Error ? e.message : "Try again later");
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const csv = exportRows(jobs.filter((j) => !selected.length || selected.includes(j.id)));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "campaign.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const choices: Record<string, readonly string[]> = {
    sector: flags.PRIVATE_DISCOVERY ? ["both", "private", "government"] : ["government"],
    market: markets,
    service: services,
    frequency: flags.AUTOMATED_DISCOVERY ? ["once", "daily", "weekly"] : ["once"],
  };
  const advanced = [
    "size",
    "budgetMin",
    "budgetMax",
    "currency",
    "threshold",
    "exclusions",
    "roles",
    "requirements",
    "tone",
    "language",
    "signals",
  ];
  const title =
    view === "discovery"
      ? "Campaign planner"
      : view === "reports"
        ? "Campaign performance"
        : view === "outreach"
          ? "Sequence review"
          : "Campaign pipeline";
  if (
    (view === "opportunities" && !flags.SALES_PIPELINE) ||
    (view === "reports" && !flags.V3_ANALYTICS) ||
    (view === "outreach" && !flags.V3_OUTREACH) ||
    (view === "discovery" && !flags.CAMPAIGN_PLANNER)
  )
    return null;
  return (
    <section className="panel acquisition" tabIndex={-1} id={"campaign-" + view} aria-label={title}>
      <h2>{title}</h2>
      {view === "discovery" && (
        <>
          <label className="field">
            What kind of clients are you looking for?
            <textarea
              rows={3}
              maxLength={240}
              placeholder="Find 20 private schools in Delhi NCR that need admission automation"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </label>
          <div className="examples">
            {[
              ["Private schools", "Find 20 private schools in Delhi NCR that need admission automation"],
              [
                "Software buyers",
                "Find Canadian companies seeking a vendor for custom software development",
              ],
              ["Public procurement", "Find government tenders for web development in India"],
            ].map(([name, brief]) => (
              <button type="button" key={name} onClick={() => setPrompt(brief)}>
                {name}
              </button>
            ))}
          </div>
          <div className="draft-actions">
            <select
              aria-label="Campaign template"
              defaultValue=""
              onChange={(e) => setPrompt("Find 20 organizations seeking " + e.target.value)}
            >
              <option value="" disabled>
                Choose a template
              </option>
              {templates.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <button
              className="button button-primary"
              disabled={busy || !prompt.trim()}
              onClick={() => act("plan")}
            >
              Preview campaign
            </button>
          </div>
          <p>
            Planning shares the brief and service settings with enabled AI providers. Review the
            suggested fields before searching.
          </p>
          {plan && (
            <fieldset disabled={busy}>
              <legend>Review search settings</legend>
              {[false, true].map((extra) => {
                const fields = (
                  <div className="campaign-fields">
                    {Object.entries(plan)
                      .filter(([k]) => k !== "freeOnly" && advanced.includes(k) === extra)
                      .map(([k, v]) => (
                        <label className="field" key={k}>
                          {labels[k] ?? k.charAt(0).toUpperCase() + k.slice(1)}
                          {choices[k] ? (
                            <select
                              value={String(v)}
                              onChange={(e) => setPlan({ ...plan, [k]: e.target.value })}
                            >
                              {choices[k].map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type={typeof v === "number" ? "number" : "text"}
                              value={String(v)}
                              onChange={(e) =>
                                setPlan({
                                  ...plan,
                                  [k]: typeof v === "number" ? Number(e.target.value) : e.target.value,
                                })
                              }
                            />
                          )}
                        </label>
                      ))}
                  </div>
                );
                return extra ? (
                  <details key="advanced">
                    <summary>Advanced campaign preferences</summary>
                    {fields}
                  </details>
                ) : (
                  <section key="essential">{fields}</section>
                );
              })}
              <p>
                Allocation must total 100%. Budget 0 means unknown. Free-only mode. Up to {plan.count}{" "}
                companies. Business profiles use a configured map region or semantic search. Check
                provider usage in Settings.
              </p>
              {flags.PRIVATE_DISCOVERY && (
                <label className="field">
                  Optional OpenStreetMap JSON extract · regions{" "}
                  {settings?.regions.join(", ") || "not configured"}
                  <input type="file" accept=".json" onChange={(e) => upload(e.target.files?.[0])} />
                </label>
              )}
              <button className="button button-primary" onClick={() => act("start")}>
                Start discovery
              </button>
              {plan.frequency !== "once" && (
                <p>
                  Repeats {plan.frequency} after completion. Requires the V3 worker. Pause here to stop
                  future searches.
                </p>
              )}
            </fieldset>
          )}
          <details>
            <summary>Provider settings</summary>
            {settings?.providers.map((p) => {
              const usage = data.usage.find((u) => u.provider === p.name);
              const status = !p.available
                ? p.configured
                  ? "Check free-tier consent"
                  : "Disabled or missing configuration"
                : usage?.rate_limited
                  ? "Rate limited"
                  : (usage?.last_error ??
                    (usage && usage.calls >= (data.daily ?? Infinity)
                      ? "Daily budget reached"
                      : "Configured"));
              return (
                <p key={p.name}>
                  {p.name} / {status} / {usage?.calls ?? 0} reservations today
                  {usage?.last_success && " / last success " + usage.last_success}
                </p>
              );
            })}
            <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
          </details>
        </>
      )}
      <p role="status">{busy ? "Processing…" : message}</p>
      {view === "outreach" && flags.EMAIL_SENDING && (
        <button
          className="crm-link"
          onClick={() => {
            if (confirm("Stop all V3 sending for this workspace?")) void act("emergency");
          }}
        >
          Emergency stop
        </button>
      )}
      {view === "outreach" && flags.INBOX_SYNC && (
        <details className="reply-list" id="campaign-inbox" tabIndex={-1}>
          <summary>Inbox · {data.replies?.length ?? 0} recent replies</summary>
          {data.replies?.map((r, i) => (
            <article key={i}>
              <strong>
                {leads.find((l) => l.id === r.lead_id)?.company_name ?? "Saved prospect"}{" "}
                <b>{r.classification.category.replaceAll("_", " ")}</b>
              </strong>
              <p>{r.classification.action}</p>
              {r.classification.response && (
                <blockquote>
                  <b>Suggested reply · unsent</b>
                  <p>{r.classification.response}</p>
                </blockquote>
              )}
            </article>
          ))}
        </details>
      )}
      {run ? (
        <>
          <div className="campaign-info">
            <h3>{run.plan.name}</h3>
            <span>{run.state}</span>
            <small>
              Created {run.created_at.slice(0, 10)} · {run.plan.market} · {run.plan.frequency}
            </small>
          </div>
          <div className="draft-actions">
            <select
              aria-label="Saved campaign"
              value={run.id}
              disabled={busy}
              onChange={(e) => act("switch", { run: e.target.value })}
            >
              {data.history.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.plan.name} · {r.created_at.slice(0, 10)}
                </option>
              ))}
            </select>
            {run.state === "active" && (
              <>
                <button className="button button-outline" disabled={busy} onClick={() => act("next")}>
                  Process pending
                </button>
                <button
                  className="button button-outline"
                  onClick={() => {
                    stop.current = true;
                    void api("pause", { run: run.id })
                      .then(() => api("list", { run: run.id }))
                      .then(setData)
                      .catch((e) => show(e.message));
                  }}
                >
                  Pause
                </button>
              </>
            )}
            {run.state === "paused" && (
              <button className="button button-outline" disabled={busy} onClick={() => act("resume")}>
                Resume
              </button>
            )}
            {run.state !== "cancelled" && (
              <button
                className="crm-link"
                disabled={busy}
                onClick={() => {
                  if (confirm("Cancel this campaign?")) void act("cancel");
                }}
              >
                Cancel campaign
              </button>
            )}
          </div>
          <p>
            {stats.companies} companies · {stats.contacts} public emails · {stats.opportunities}{" "}
            opportunities ·{" "}
            <strong>
              {stats.qualified} of {run.plan.count} requested leads qualified
            </strong>
          </p>
          <div className="progress-counts" aria-label="Campaign processing" role="status">
            {["pending", "working", "done", "skipped", "dead"].map((s, i) => (
              <div key={s}>
                <strong>{data.rows.filter((j) => j.state === s).length}</strong>
                {["Pending", "In progress", "Completed", "Skipped", "Failed"][i]}
              </div>
            ))}
          </div>
          {stats.qualified < run.plan.count && (
            <p>
              Needs your attention · {stats.opportunities - stats.qualified} opportunities below
              threshold or awaiting evidence. Review pending jobs and provider limits for the remaining
              shortfall.
            </p>
          )}
          <details open={data.rows.some((j) => j.state === "dead")}>
            <summary>View processing details</summary>
            {data.rows
              .filter((j) => j.state !== "done" && j.state !== "skipped")
              .map((j) => (
                <p key={j.id}>
                  {j.kind} · {j.state} {j.last_error}{" "}
                  {j.state === "dead" && (
                    <button
                      className="crm-link"
                      disabled={busy}
                      onClick={() => act("retry", { job: j.id })}
                    >
                      Retry
                    </button>
                  )}
                </p>
              ))}
            {!data.rows.some((j) => j.state !== "done" && j.state !== "skipped") && (
              <p>No pending or failed tasks.</p>
            )}
          </details>
          {view === "reports" && (
            <>
              <div className="rate-grid">
                {Object.entries(stats.rates).map(([k, v]) => (
                  <p key={k}>
                    {k}
                    <strong>{v}</strong>
                  </p>
                ))}
              </div>
              <p>Recorded revenue (INR) · {stats.revenue ?? "Unavailable"}</p>
              <details>
                <summary>Qualified per group</summary>
                {stats.groups.map(([k, v]) => (
                  <p key={k}>
                    {k} · {v}
                  </p>
                ))}
              </details>
            </>
          )}
          <div className="draft-actions">
            <input
              aria-label="Search campaign results"
              placeholder="Search results"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                select([]);
              }}
            />
            <button className="crm-link" onClick={() => order(!sort)}>
              {sort ? "Original order" : "Sort by score"}
            </button>
            <label>
              <input
                type="checkbox"
                checked={qualified}
                onChange={(e) => {
                  filter(e.target.checked);
                  select([]);
                }}
              />{" "}
              Qualified only
            </label>
            {flags.EMAIL_VERIFICATION && selected.length > 0 && (
              <button
                className="crm-link"
                disabled={busy || selected.length > 20}
                onClick={() => act("routing", { selected })}
              >
                Check routing for {selected.length} selected (max 20, no API credits)
              </button>
            )}
            <button className="crm-link" onClick={download} disabled={!jobs.length}>
              Export {selected.length || "all"} CSV
            </button>
            {flags.SALES_PIPELINE && (
              <button className="crm-link" onClick={() => toggle(!board)}>
                {board ? "List view" : "Board view"}
              </button>
            )}
          </div>
          <div className={board ? "campaign-board" : "draft-list"}>
            {[...new Set(jobs.map((j) => (board ? stageOf(j) : "Results")))].map((stage) => (
              <div key={stage}>
                <h3>{stage.replaceAll("_", " ")}</h3>
                {jobs.map((j) => {
                  const r = j.result,
                    l = leads.find((l) => l.id === r.leadId);
                  const draft = drafts.find(
                    (d) => d.lead_id === r.leadId && !d.superseded && d.status === "approved",
                  );
                  const deliveries = data.outbox?.filter((o) => o.job_id === j.id) ?? [];
                  if (board && stageOf(j) !== stage) return null;
                  return (
                    <article className="draft-card" key={j.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selected.includes(j.id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selected, j.id]
                                : selected.filter((id) => id !== j.id),
                            )
                          }
                        />{" "}
                        <strong>{r.company}</strong>
                      </label>
                      <p>
                        {r.review?.eligibility ?? "Awaiting research"} · {r.review?.score ?? "Unscored"}{" "}
                        · {r.review?.priority}
                      </p>
                      <p>
                        {[r.industry, r.location, r.address, r.person, r.role]
                          .filter(Boolean)
                          .join(" / ")}
                      </p>
                      <p>
                        {r.summary} {r.site?.status} {r.site?.booking} {r.depth}
                        {r.corroboration?.support && " · " + r.corroboration.support}
                        {r.corroboration?.contradiction && " · Conflicting evidence requires review"}
                      </p>
                      <a className="crm-link" href={r.source} target="_blank" rel="noreferrer">
                        Review source
                      </a>
                      {l && (
                        <button className="crm-link" onClick={() => review(l)}>
                          Review opportunity
                        </button>
                      )}
                      {view === "opportunities" && flags.SALES_PIPELINE && (
                        <DealForm
                          members={data.members ?? []}
                          stage={stageOf(j)}
                          busy={busy}
                          history={data.deals?.filter((d) => d.lead_id === r.leadId) ?? []}
                          save={(v) => act("deal", { job: j.id, ...v })}
                        />
                      )}
                      {r.review && (
                        <details>
                          <summary>Evidence and eligibility</summary>
                          {r.review.signals.map((s, i) => (
                            <p key={i}>
                              <a href={s.source} target="_blank" rel="noreferrer">
                                {s.strength}
                              </a>{" "}
                              · {s.evidence} · {s.at.slice(0, 10)}
                            </p>
                          ))}
                          {r.review.checks.map((c, i) => (
                            <p key={i}>
                              {c.requirement} · {c.comparison}
                            </p>
                          ))}
                          {r.review.breakdown.map((c) => (
                            <p key={c.id}>
                              {c.label} · {c.score}/{c.max} · {c.evidence || c.reason}
                            </p>
                          ))}
                        </details>
                      )}
                      {r.contacts?.map((c) => (
                        <p key={c.email}>
                          <a href={c.source} target="_blank" rel="noreferrer">
                            {c.email}
                          </a>{" "}
                          · {c.kind}
                        </p>
                      ))}
                      {r.verification && (
                        <p>
                          {r.verification.email} · {r.verification.status} · {r.verification.reason}
                        </p>
                      )}
                      {flags.EMAIL_VERIFICATION && !!r.contacts?.length && (
                        <button
                          className="crm-link"
                          disabled={busy}
                          onClick={() => act("verify", { job: j.id })}
                        >
                          Verify email (up to 1 check)
                        </button>
                      )}
                      {flags.V3_OUTREACH && r.draft && (
                        <details>
                          <summary>Suggested sequence · review required</summary>
                          <p>{r.draft.subjects.join(" / ")}</p>
                          <p className="draft-body">{r.draft.intro}</p>
                          {r.draft.followups.map((m) => (
                            <p className="draft-body" key={m.day}>
                              Day {m.day} · {m.body}
                            </p>
                          ))}
                          <p>{r.draft.connection}</p>
                          <p>{r.draft.next}</p>
                        </details>
                      )}
                      {view === "outreach" && flags.EMAIL_SENDING && (
                        <>
                          {deliveries.map((d) => (
                            <p key={d.step}>
                              Step {d.step + 1} ? {d.state}
                            </p>
                          ))}
                          {draft && r.verification?.status === "VERIFIED" && r.review?.qualified && (
                            <Dispatch
                              job={j}
                              workspace={workspace}
                              draft={draft}
                              outbox={deliveries}
                              live={flags.live}
                              follow={flags.FOLLOWUPS}
                              reload={() => act("switch", { run: run.id })}
                            />
                          )}
                          {deliveries.some((o) => o.state === "approved") && (
                            <button className="crm-link" onClick={() => act("stop", { job: j.id })}>
                              Stop sequence
                            </button>
                          )}
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        </>
      ) : (
        !busy && <p>No saved campaigns.</p>
      )}
    </section>
  );
}
