import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import { settings, type Settings } from "@/lib/command.mts";
import { options, type Options } from "@/lib/growth.mts";
import { markets, services } from "@/lib/services";
import { DiscoveryControls, SourceLimit } from "./growth";
import type { Entry } from "./operations";

type Search = {
  name: string;
  query: string;
  market: string;
  service: string;
  growth: Options;
  settings: Settings;
  zone: string;
  local_time: string;
};
type Campaign = Search & {
  id: string;
  enabled: boolean;
  providers: string[];
  next_run: string;
  last_run: string;
  state: string;
  checkpoint: string;
  attempts: number;
};
type Run = {
  id: string;
  schedule_id: string;
  started: string;
  finished: string;
  stage: string;
  state: string;
  config: Search;
  summary: {
    message?: string;
    qualified?: number;
    failed?: number;
    discovered?: number;
    deferred?: number;
  };
};
export type Preset = Partial<Search> & { token: string };
const date = (s: string) => (s ? new Date(s).toLocaleString() : "Pending");
export function Schedules({
  workspace,
  user,
  base,
  maxResults,
  providers,
  events,
  preset,
  inspect,
  refresh,
}: {
  workspace: string;
  user: string;
  maxResults: number;
  base: Pick<Search, "market" | "service" | "growth" | "query">;
  providers: string[];
  events: Entry[];
  preset?: Preset;
  inspect: (id: string) => void;
  refresh: () => void;
}) {
  const db = getSupabaseClient()!;
  const [override, set] = useState<Partial<Search>>(preset ?? {});
  const [editing, edit] = useState("");
  const [allowed, allow] = useState<string[]>([]);
  const [rows, list] = useState<Campaign[]>([]);
  const [history, runs] = useState<Run[]>([]);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [revision, bump] = useState(0);
  const form = {
    name: "",
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    local_time: "09:00",
    settings: settings({ maxResults }),
    ...base,
    ...override,
  };
  const f = form.settings;
  const needsTwoQueries = form.growth.sector === "both" && form.growth.share !== null && f.queries < 2;
  const change = (patch: Partial<Search>) => set({ ...override, ...patch });
  const filter = (patch: Partial<Settings>) => change({ settings: { ...f, ...patch } });
  const consent =
    allowed.some((p) => ["Tavily", "Exa"].includes(p)) &&
    allowed.some((p) => ["Gemini", "Groq"].includes(p));
  useEffect(() => {
    let active = true;
    async function load() {
      const [campaigns, logs] = await Promise.all([
        db
          .from("campaigns")
          .select("*")
          .eq("workspace_id", workspace)
          .order("created_at", { ascending: false }),
        db
          .from("scheduled_search_runs")
          .select("*")
          .eq("workspace_id", workspace)
          .order("started", { ascending: false }),
      ]);
      if (!active) return;
      if (campaigns.error || logs.error)
        say("Schedule history unavailable. Check database migrations.");
      else {
        list(campaigns.data);
        runs(logs.data);
      }
    }
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [workspace, revision, db]);
  async function run(
    action: () => PromiseLike<{ error: { message: string } | null }>,
    success: string,
  ) {
    wait(true);
    say("");
    try {
      const { error } = await action();
      if (error) throw Error(error.message);
      say(success);
      allow([]);
      edit("");
      set({});
      bump((v) => v + 1);
      refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : "Schedule operation failed.");
    } finally {
      wait(false);
    }
  }
  const config = {
    name: form.name.trim() || form.query.slice(0, 75),
    query: form.query.trim(),
    service: form.service,
    market: form.market,
    growth: form.growth,
    settings: f,
    local_time: form.local_time,
    zone: form.zone,
    providers: allowed,
  };
  function load(c: Campaign, duplicate: boolean) {
    edit(duplicate ? "" : c.id);
    allow([]);
    set({
      ...c,
      name: (duplicate ? "Copy of " : "") + (c.name || c.query),
      settings: settings(c.settings),
      growth: options(c.growth),
      local_time: c.local_time?.slice(0, 5) ?? "09:00",
    });
    document.getElementById("schedules")?.scrollIntoView();
  }
  const record = (r: Run) => {
    const log = events.filter((e) => e.run_id === r.id);
    const count = (kind: string) => log.filter((e) => e.kind === kind).length;
    return (
      <details key={r.id}>
        <summary>
          {date(r.started)} / {r.state} / {r.config.name || r.config.query}
        </summary>
        <p>
          {r.stage} / {r.finished ? date(r.finished) : "In progress"}
        </p>
        <p>{r.summary.message}</p>
        <p>
          {log.filter((e) => e.detail.startsWith("Searching ")).length} queries attempted ·{" "}
          {r.summary.discovered ?? 0} candidates · {count("Campaign lead")} new ·{" "}
          {count("Search evidence")} updated · {r.summary.qualified ?? 0} qualified ·{" "}
          {r.summary.failed ?? 0} failed · {r.summary.deferred ?? 0} deferred
        </p>
        <p>
          {count("Provider attempt")} provider calls reserved. Cost depends on provider quota and
          pricing.
        </p>
        {log.map((e) =>
          e.lead_id ? (
            <button key={e.id} className="crm-link" onClick={() => inspect(e.lead_id!)}>
              {e.kind} / {e.detail.slice(0, 90)}
            </button>
          ) : (
            <p key={e.id}>{e.detail}</p>
          ),
        )}
      </details>
    );
  };
  return (
    <section id="schedules" className="command">
      <h2>Scheduled Searches</h2>
      {history
        .filter((r) => r.finished && r.config.settings?.notify !== false)
        .slice(0, 1)
        .map((r) => (
          <p role="status" key={r.id}>
            {r.config.name} / {r.state} / {r.summary.message || r.stage}
          </p>
        ))}
      <p>
        Daily in your selected time zone. The server checks due searches each minute when the
        scheduler is enabled.
      </p>
      <div className="ops-grid">
        <label className="field">
          Schedule name
          <input
            maxLength={100}
            placeholder="Defaults to your search"
            value={form.name}
            onChange={(e) => change({ name: e.target.value })}
          />
        </label>
        <label className="field">
          Search instructions
          <textarea
            maxLength={240}
            value={form.query}
            onChange={(e) => change({ query: e.target.value })}
          />
        </label>
        <label className="field">
          Daily at
          <input
            type="time"
            value={form.local_time}
            onChange={(e) => change({ local_time: e.target.value })}
          />
        </label>
        <label className="field">
          Time zone
          <input
            list="zones"
            value={form.zone}
            onChange={(e) => change({ zone: e.target.value })}
          />
          <datalist id="zones">
            {["UTC", ...Intl.supportedValuesOf("timeZone")].map((z) => (
              <option key={z}>{z}</option>
            ))}
          </datalist>
        </label>
        <label className="field">
          Schedule country
          <select value={form.market} onChange={(e) => change({ market: e.target.value })}>
            {markets.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Schedule service
          <select value={form.service} onChange={(e) => change({ service: e.target.value })}>
            {services.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      <SourceLimit
        label="Scheduled source limit"
        value={f.maxResults}
        onChange={(maxResults) => filter({ maxResults })}
      />
      <p>
        Each scheduled query can return up to 10 sources. The query limit and provider quotas may
        reduce this total.
      </p>
      <DiscoveryControls value={form.growth} change={(growth) => change({ growth })} />
      <div className="ops-grid">
        {(
          [
            ["queries", "Queries", 4],
            ["buyers", "Candidate limit", 40],
            ["depth", "Deep research limit", 3],
            ["days", "Days until deadline", 365],
          ] as const
        ).map(([key, label, max]) => (
          <label className="field" key={key}>
            {label}
            <input
              type="number"
              min={key === "days" ? 0 : 1}
              max={max}
              value={f[key]}
              onChange={(e) =>
                filter({
                  [key]: Math.max(
                    key === "days" ? 0 : 1,
                    Math.min(max, Math.floor(+e.target.value)),
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
      <details>
        <summary>Search preferences</summary>
        <div className="ops-grid">
          {(
            [
              ["area", "Cities or regions"],
              ["industry", "Industries"],
              ["signals", "Buying signals"],
              ["min", "Minimum deal with currency"],
              ["max", "Maximum deal with currency"],
              ["size", "Company size"],
              ["sources", "Preferred sources"],
              ["custom", "Other filters"],
            ] as const
          ).map(([key, label]) => (
            <label className="field" key={key}>
              {label}
              <input
                maxLength={100}
                value={f[key]}
                onChange={(e) => filter({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </details>
      <label>
        <input
          type="checkbox"
          checked={f.active}
          onChange={(e) => filter({ active: e.target.checked })}
        />{" "}
        Skip expired opportunities
      </label>
      <label>
        <input
          type="checkbox"
          checked={f.notify}
          onChange={(e) => filter({ notify: e.target.checked })}
        />{" "}
        In-app notifications
      </label>
      <fieldset>
        <legend>Authorize a search provider and model</legend>
        {["Tavily", "Exa", "Gemini", "Groq"].map((p) => (
          <label key={p}>
            <input
              type="checkbox"
              disabled={!providers.includes(p)}
              checked={allowed.includes(p)}
              onChange={(e) =>
                allow(e.target.checked ? [...allowed, p] : allowed.filter((v) => v !== p))
              }
            />
            {p}
          </label>
        ))}
      </fieldset>
      {needsTwoQueries && (
        <p>A fixed sector split needs at least two queries.</p>
      )}
      <button
        className="button button-primary"
        disabled={
          busy ||
          !consent ||
          !config.query ||
          config.query.length > 240 ||
          !form.local_time ||
          !form.zone ||
          needsTwoQueries
        }
        onClick={() =>
          run(
            () =>
              editing
                ? db.from("campaigns").update(config).eq("id", editing).select().single()
                : db
                    .from("campaigns")
                    .insert({ ...config, user_id: user, workspace_id: workspace, enabled: true })
                    .select()
                    .single(),
            "Schedule saved.",
          )
        }
      >
        {editing ? "Save schedule" : "Schedule this search"}
      </button>
      {editing && (
        <button
          onClick={() => {
            edit("");
            set({});
            allow([]);
          }}
        >
          Cancel edit
        </button>
      )}
      <p role="status">{message}</p>
      {rows.map((c) => (
        <article key={c.id}>
          <strong>
            {c.name || c.query} / {c.enabled ? "Active" : "Paused"}
          </strong>
          <p>
            {c.query} · {c.market} · {c.service} · {c.local_time} {c.zone}
          </p>
          <p>
            Last {date(c.last_run)} · Next {c.enabled ? date(c.next_run) : "Paused"} · {c.state}
          </p>
          <p>
            {c.enabled && c.state === "queued"
              ? "Waiting for the next daily run or queued invocation."
              : c.checkpoint}
          </p>
          <div className="draft-actions">
            <button disabled={busy} onClick={() => load(c, false)}>
              Edit
            </button>
            <button disabled={busy} onClick={() => load(c, true)}>
              Duplicate
            </button>
            <button
              disabled={busy || !c.enabled || c.state === "running"}
              onClick={() =>
                run(
                  () => db.rpc("queue_search", { target: c.id }),
                  "Queued for the next worker tick.",
                )
              }
            >
              Run now
            </button>
            <button
              disabled={busy || (!c.enabled && !consent)}
              onClick={() =>
                run(
                  () =>
                    db
                      .from("campaigns")
                      .update(
                        c.enabled ? { enabled: false } : { enabled: true, providers: allowed },
                      )
                      .eq("id", c.id)
                      .select()
                      .single(),
                  c.enabled ? "Search paused." : "Search resumed.",
                )
              }
            >
              {c.enabled
                ? c.state === "running"
                  ? "Cancel and pause"
                  : "Pause search"
                : "Resume with selected providers"}
            </button>
            {c.state === "failed" && c.attempts < 3 && (
              <button
                disabled={busy}
                onClick={() =>
                  run(() => db.rpc("retry_campaign", { target: c.id }), "Retry queued.")
                }
              >
                Retry
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Delete this schedule and cancel any active work? History will remain.",
                  )
                )
                  void run(() => db.from("campaigns").delete().eq("id", c.id), "Schedule deleted.");
              }}
            >
              Delete
            </button>
          </div>
          {history
            .filter((r) => r.schedule_id === c.id)
            .slice(0, 1)
            .map(record)}
        </article>
      ))}
      <details>
        <summary>Execution history ({history.length})</summary>
        {history.map(record)}
      </details>
    </section>
  );
}
