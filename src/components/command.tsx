import { useEffect, useState, useRef } from "react";
import { actions, interpret, selectTargets, steps, type Action } from "@/lib/command.mts";
import { markets, services } from "@/lib/services";
import { getSupabaseClient } from "@/lib/supabase";
import { ready } from "@/lib/grounded.mts";
import type { Lead } from "./dashboard";
import type { Preset } from "./schedules";
import type { DiscoveryReport } from "@/lib/agents.mts";
import type { Options } from "@/lib/growth.mts";
import { defaultSources } from "@/lib/source-budget.mts";
import { DiscoveryControls, SourceLimit } from "./growth";

export type Plan = ReturnType<typeof interpret> & { selected?: string[] };
type Result = { id?: string; url?: string; name: string; detail: string; failed?: boolean };
type Task = {
  id: string;
  prompt: string;
  plan: Plan;
  status: string;
  stage: string;
  results: Result[];
  error?: string;
  started?: string;
  finished?: string;
  saved?: boolean;
  parent?: string;
};
export function Command({
  workspace,
  prompt,
  base,
  leads,
  discover,
  inspect,
  schedule,
  refresh,
  owner,
  restore,
}: {
  workspace: string;
  prompt: string;
  base: { market: string; service: string; growth: Options; maxResults: number };
  leads: Lead[];
  discover: (
    p: Plan,
    stop: () => boolean,
    checkpoint: (report: DiscoveryReport) => Promise<void>,
  ) => Promise<DiscoveryReport | undefined>;
  inspect: (id: string) => void;
  schedule: (preset: Preset) => void;
  refresh: () => void;
  owner: boolean;
  restore: (prompt: string) => void;
}) {
  const db = getSupabaseClient()!;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [current, choose] = useState<Task>();
  const [context, select] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const stopped = useRef(false);
  useEffect(() => {
    let live = true;
    void db
      .from("ai_tasks")
      .select("*")
      .eq("workspace_id", workspace)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error }) => {
        if (live) {
          if (error) warn("Task history unavailable. Check migrations.");
          else setTasks(data ?? []);
        }
      });
    return () => {
      live = false;
    };
  }, [db, workspace]);
  function display(t: Task) {
    choose(t);
    setTasks((rows) => [t, ...rows.filter((row) => row.id !== t.id)]);
  }
  async function update(t: Task) {
    const { plan, status, stage, results, error, started, finished, saved } = t;
    const { error: problem } = await db
      .from("ai_tasks")
      .update({
        plan,
        status,
        stage,
        results,
        error: error ?? null,
        started,
        finished,
        saved,
        ...(status === "queued" ? { approved_at: new Date().toISOString() } : {}),
      })
      .eq("id", t.id)
      .eq("workspace_id", workspace);
    if (problem) throw Error(problem.message);
    display(t);
  }
  const prior = tasks.find((t) => t.id === context);
  function resolve(r: Result) {
    return leads.find((l) => l.id === r.id || l.source_url === r.url);
  }
  async function prepare() {
    warn("");
    setBusy(true);
    try {
      const plan: Plan = interpret(prompt, base, !!prior);
      if (!plan.follow) {
        const {
          data: { session },
        } = await db.auth.getSession();
        if (!session) throw Error("Sign in again.");
        try {
          const response = await fetch("/api/filters", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + session.access_token,
            },
            body: JSON.stringify({ prompt, command: true }),
          });
          const suggestion = await response.json();
          if (response.ok && actions.includes(suggestion.action)) {
            if (
              plan.action === "CRM" &&
              ["Research", "Compare", "Report", "Discovery", "CRM"].includes(suggestion.action)
            ) {
              plan.action = suggestion.action;
              plan.steps = steps[plan.action];
            }
            if (plan.action === "Discovery") {
              if (markets.includes(suggestion.country)) plan.market = suggestion.country;
              if (services.includes(suggestion.service)) plan.service = suggestion.service;
            }
            for (const key of ["area", "industry", "signals"] as const)
              if (suggestion[key]) plan.filters[key] = suggestion[key];
          } else warn("Using local interpretation. Check the objective and filters.");
        } catch {
          warn("Model unavailable. Check the locally interpreted plan.");
        }
      }
      if (
        !prior &&
        /\b(their|them|these|those|previous)\b/i.test(prompt) &&
        plan.action !== "Discovery"
      )
        throw Error("Select the previous result set first.");
      if (plan.follow && prior)
        plan.volume = Number(prompt.match(/top (\d+)/i)?.[1]) || prior.results.length;
      const scope = plan.follow ? (prior?.results.flatMap((r) => resolve(r) ?? []) ?? []) : leads;
      plan.selected = plan.action === "Discovery" ? [] : selectTargets(plan, scope);
      const t: Task = {
        id: crypto.randomUUID(),
        prompt,
        plan,
        status: "awaiting approval",
        stage: "Review plan",
        results: [],
        parent: plan.follow ? context : undefined,
      };
      const { error } = await db.from("ai_tasks").insert({ ...t, workspace_id: workspace });
      if (error) throw Error(error.message);
      display(t);
    } catch (e) {
      warn(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function execute(task: Task) {
    const p = task.plan;
    if (
      p.action === "Outreach" &&
      !window.confirm(
        "Create new review drafts for selected verified leads? Saving a new version supersedes any earlier approval.",
      )
    )
      return;
    setBusy(true);
    warn("");
    stopped.current = false;
    let t: Task = {
      ...task,
      status: "queued",
      stage: "Approved",
      started: new Date().toISOString(),
      finished: undefined,
      error: undefined,
      results: task.results.filter((r) => !r.failed),
    };
    const done = (state: string) => ({
      ...t,
      status: state,
      stage: state,
      finished: new Date().toISOString(),
    });
    try {
      await update(t);
      t = { ...t, status: "running", stage: p.steps[0] };
      await update(t);
      if (p.action === "Discovery") {
        const previous = t.results;
        const report = await discover(
          p,
          () => stopped.current,
          async (batch) => {
            t = {
              ...t,
              stage: batch.sources.length + " sources reviewed",
              results: [
                ...previous,
                ...batch.outcomes.map((row) => ({
                  url: row.url,
                  name: row.company,
                  detail: row.message,
                  failed: row.status === "failed",
                })),
              ],
            };
            await update(t);
          },
        );
        if (!report) throw Error("Check provider configuration and session.");
      } else if (p.action === "Report") {
        t.results = [
          {
            name: "Workspace summary",
            detail:
              leads.length +
              " opportunities / " +
              leads.filter(ready).length +
              " verified / " +
              leads.filter((l) => l.status === "won").length +
              " won",
          },
        ];
      } else {
        const {
          data: { session },
        } = await db.auth.getSession();
        if (!session) throw Error("Sign in again.");
        for (const id of p.selected ?? []) {
          if (stopped.current) break;
          if (t.results.some((row) => row.id === id)) continue;
          const l = leads.find((row) => row.id === id);
          if (!l) continue;
          t = { ...t, stage: p.action + " / " + l.company_name };
          await update(t);
          const row: Result = {
            id,
            name: l.company_name,
            detail:
              l.service +
              " / " +
              l.status +
              " / score " +
              (l.intelligence?.growth?.score ?? l.lead_score ?? "unknown"),
          };
          try {
            if (!["Compare", "CRM"].includes(p.action)) {
              const draft = p.action === "Outreach";
              if (draft && !ready(l)) throw Error("Owner verification required");
              const response = await fetch(draft ? "/api/outreach" : "/api/agents", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: "Bearer " + session.access_token,
                },
                body: JSON.stringify({
                  leadId: id,
                  task:
                    p.action === "Contacts"
                      ? "contact"
                      : p.action === "Qualification"
                        ? "qualify"
                        : "research",
                }),
              });
              const out = await response.json();
              if (!response.ok) throw Error(out.error || "Request failed");
              if (draft) {
                const { error } = await db.from("outreach_drafts").insert({
                  workspace_id: workspace,
                  lead_id: id,
                  subject: out.subject,
                  body: out.body,
                });
                if (error) throw Error(error.message);
                row.detail = "Draft saved for review";
              } else
                row.detail =
                  out.message ||
                  (out.nextAction
                    ? out.nextAction +
                      " / " +
                      Object.entries(out.ratings ?? {})
                        .map(([name, value]) => name + " " + value)
                        .join(", ")
                    : out.summary);
            }
          } catch (e) {
            row.detail = String(e);
            row.failed = true;
          }
          t = { ...t, results: [...t.results, row] };
          await update(t);
        }
      }
      const failed = t.results.filter((r) => r.failed).length;
      t = done(
        stopped.current
          ? "cancelled"
          : failed
            ? failed === t.results.length
              ? "failed"
              : "partially completed"
            : "completed",
      );
      await update(t);
      select(t.id);
    } catch (e) {
      warn(String(e));
      await update({
        ...done(t.results.length ? "partially completed" : "failed"),
        error: String(e),
      }).catch(() => warn("Task interrupted. Review saved CRM records."));
    } finally {
      setBusy(false);
      refresh();
    }
  }
  const p = current?.plan;
  function patch(changes: Partial<Plan>) {
    if (current) choose({ ...current, plan: { ...current.plan, ...changes } });
  }
  const selectable = p && !["Report", "Discovery"].includes(p.action);
  return (
    <section className="command">
      <div className="draft-actions">
        <button
          className="button button-primary"
          disabled={busy || !prompt.trim() || prompt.length > 240}
          onClick={prepare}
        >
          Review plan
        </button>
        <label>
          Follow-up context{" "}
          <select value={context} onChange={(e) => select(e.target.value)}>
            <option value="">New task</option>
            {tasks
              .filter((t) => t.results.length)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.prompt.slice(0, 55)} ({t.results.length})
                </option>
              ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {current && p && (
        <article>
          <h3>{current.prompt}</h3>
          <p role="status">
            {current.status} / {current.stage} / {current.results.length} results
          </p>
          {current.parent && <p>Based on {tasks.find((t) => t.id === current.parent)?.prompt}</p>}
          <p>
            {current.started} {current.finished}
          </p>
          {current.error && <p>{current.error}</p>}
          {current.status === "awaiting approval" && (
            <div className="ops-grid">
              <label className="field">
                Objective
                <select
                  value={p.action}
                  onChange={(e) => {
                    const action = e.target.value as Action;
                    patch({ action, steps: steps[action] });
                  }}
                >
                  {actions.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              {p.action === "Discovery" && (
                <>
                  <label className="field">
                    Search plan
                    <textarea
                      maxLength={240}
                      value={p.prompt}
                      onChange={(e) => patch({ prompt: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Country
                    <select value={p.market} onChange={(e) => patch({ market: e.target.value })}>
                      {markets.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Service
                    <select value={p.service} onChange={(e) => patch({ service: e.target.value })}>
                      {services.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <SourceLimit
                    label="Plan source limit"
                    value={p.filters.maxResults}
                    onChange={(maxResults) => patch({ filters: { ...p.filters, maxResults } })}
                  />
                  <DiscoveryControls value={p.growth} change={(growth) => patch({ growth })} />
                </>
              )}
              {selectable && (
                <label className="field">
                  Confirm CRM records
                  <select
                    multiple
                    value={p.selected}
                    onChange={(e) =>
                      patch({ selected: Array.from(e.target.selectedOptions, (o) => o.value) })
                    }
                  >
                    {leads.map((l) => (
                      <option value={l.id} key={l.id}>
                        {l.company_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          {p.daily && (
            <p>
              Daily at {p.clock} in the schedule time zone. Confirm provider access in Scheduled
              Searches.
            </p>
          )}
          {p.action === "Discovery" && (
            <p>
              {[
                p.market,
                p.service,
                p.growth.sector,
                "Up to " + (p.filters.maxResults ?? defaultSources) + " sources",
                p.filters.area,
                p.filters.industry,
                p.filters.signals,
                p.filters.days ? p.filters.days + " days until closing" : "",
              ]
                .filter(Boolean)
                .join(" / ")}
            </p>
          )}
          <ol>
            {p.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p>
            No automatic sending.{" "}
            {p.action === "Discovery"
              ? "Requested " +
                p.volume +
                " / run target " +
                p.growth.target +
                ". Results depend on quota and evidence."
              : p.selected?.length + " selected."}
          </p>
          <div className="draft-actions">
            {busy ? (
              <button
                onClick={() => {
                  stopped.current = true;
                }}
              >
                Cancel after current step
              </button>
            ) : (
              <>
                {[
                  "awaiting approval",
                  "partially completed",
                  "failed",
                  "cancelled",
                  "running",
                ].includes(current.status) && (
                  <button
                    className="button button-primary"
                    disabled={(selectable && !p.selected?.length) || !p.prompt.trim()}
                    onClick={() => execute(current)}
                  >
                    {current.status !== "awaiting approval"
                      ? "Retry unfinished work"
                      : p.action === "Discovery"
                        ? "Run Discovery once"
                        : "Approve and run"}
                  </button>
                )}
                {owner && p.action === "Discovery" && (
                  <button
                    className="button button-outline"
                    onClick={() =>
                      schedule({
                        token: crypto.randomUUID(),
                        query: p.prompt,
                        market: p.market,
                        service: p.service,
                        local_time: p.clock,
                        settings: p.filters,
                        growth: p.growth,
                      })
                    }
                  >
                    Schedule daily
                  </button>
                )}
                <button
                  className="crm-link"
                  onClick={() =>
                    update({ ...current, saved: !current.saved }).catch((e) => warn(String(e)))
                  }
                >
                  {current.saved ? "Unsave task" : "Save task"}
                </button>
              </>
            )}
          </div>
          {current.results.map((r, i) => (
            <p key={i}>
              {resolve(r) ? (
                <button className="crm-link" onClick={() => inspect(resolve(r)!.id)}>
                  {r.name}
                </button>
              ) : (
                r.name
              )}{" "}
              / {r.detail}
            </p>
          ))}
        </article>
      )}
      <details>
        <summary>Recent and saved tasks ({tasks.length})</summary>
        {tasks.map((t) => (
          <button
            key={t.id}
            disabled={busy}
            className="crm-link"
            onClick={() => {
              choose(t);
              restore(t.prompt);
              select(t.id);
            }}
          >
            {t.saved ? "Saved / " : ""}
            {t.prompt} · {t.status}
          </button>
        ))}
      </details>
    </section>
  );
}
