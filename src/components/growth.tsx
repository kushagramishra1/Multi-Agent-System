import { sourceLimits, defaultSources } from "@/lib/source-budget.mts";
import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import {profileFields} from "@/lib/v3/plan.mts";
import { fields, type Seller, type Options, type evaluate } from "@/lib/growth.mts";
import { services } from "@/lib/services";

export function SellerForm({ workspace,v3 }: { workspace: string;v3:boolean }) {
  const [profile, set] = useState<Seller | null>(null);
  const [message, status] = useState("Loading owner settings...");
  useEffect(() => {
    let active = true;
    const db = getSupabaseClient()!;
    void db
      .from("seller_profiles")
      .select("profile")
      .eq("workspace_id", workspace)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) status("Profile unavailable. Check migrations.");
        else {
          set(data?.profile ?? {});
          status("Only workspace owners can save changes.");
        }
      });
    return () => {
      active = false;
    };
  }, [workspace]);
  return (
    <details className="growth-profile">
      <summary>Seller business profile</summary>
      <p role="status">{message}</p>
      <p>
        Leave unknown values blank or enter unavailable or not applicable. Enter amounts in INR
        without separators.
      </p>
      {profile && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const updated = {...profile,...Object.fromEntries(new FormData(e.currentTarget))};
            const { error } = await getSupabaseClient()!
              .from("seller_profiles")
              .upsert({ workspace_id: workspace, profile:updated });
            status(
              error
                ? "Save failed. Check owner access and profile size."
                : "Profile saved for future runs.",
            );
          }}
        >
          {(v3?[...fields,...profileFields]:fields).map((key) => (
            <label className="field" key={key}>
              {key}
              {key === "Services" ? (
                <>
                  <small>Separate these services with commas</small>
                  <small>{services.join(", ")}</small>
                </>
              ) : null}
              {["Delivery capacity", "International delivery", "GST", "MSME", "GeM"].includes(
                key,
              ) ? (
                <select name={key} defaultValue={profile[key] ?? ""}>
                  <option value="">Unknown</option>
                  {["Yes", "No", "Unavailable", "Not applicable"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <input
                  name={key}
                  maxLength={700}
                  defaultValue={profile[key] ?? ""}
                  placeholder="Unknown"
                />
              )}
            </label>
          ))}
          <button className="button button-primary">Save profile</button>
          <p role="status">{message}</p>
        </form>
      )}
    </details>
  );
}

export function SourceLimit({
  value = defaultSources,
  onChange,
  label = "Source limit",
}: {
  value?: number;
  onChange: (limit: number) => void;
  label?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {sourceLimits.map((n) => (
          <option value={n} key={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DiscoveryControls({
  value,
  change,
}: {
  value: Options;
  change: (o: Options) => void;
}) {
  return (
    <div className="ops-grid search-segments">
      <label className="field">
        Sector
        <select
          value={value.sector}
          onChange={(e) => change({ ...value, sector: e.target.value as Options["sector"] })}
        >
          <option value="both">Both sectors</option>
          <option value="private">Private only</option>
          <option value="government">Government only</option>
        </select>
      </label>
      <label className="field">
        Target buyers
        <select
          value={value.target}
          onChange={(e) => change({ ...value, target: Number(e.target.value) })}
        >
          {[5, 10, 20].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {value.sector === "both" && (
        <label className="field">
          Private search share
          <select
            value={value.share ?? ""}
            onChange={(e) => change({ ...value, share: e.target.value === "" ? null : Number(e.target.value) })}
          >
            <option value="">No fixed split</option>
            {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((n) => (
              <option key={n} value={n}>
                {n}% private / {100 - n}% public
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        Eligibility
        <select
          value={Number(value.strict)}
          onChange={(e) => change({ ...value, strict: e.target.value === "1" })}
        >
          <option value="0">Check published terms</option>
          <option value="1">Also require deadline</option>
        </select>
      </label>
    </div>
  );
}

export function Progress({ workspace }: { workspace: string }) {
  const [rows, set] = useState<string[]>([]);
  useEffect(() => {
    const start = new Date().toISOString();
    const timer = setInterval(async () => {
      const { data } = await getSupabaseClient()!
        .from("activity")
        .select("detail")
        .eq("workspace_id", workspace)
        .eq("kind", "Agents")
        .gte("created_at", start)
        .order("created_at", { ascending: false })
        .limit(20);
      if (data)
        set(
          data
            .map((r) => r.detail)
            .filter((s) => !s.startsWith("Provider {"))
            .slice(0, 4),
        );
    }, 2500);
    return () => clearInterval(timer);
  }, [workspace]);
  return (
    <div className="progress-live">
      <div role="status"><progress aria-label="Discovery in progress"/> <strong>Discovery in progress</strong><p>{rows[0]??"Waiting for the first workspace update…"}</p></div>
      {!!rows.length&&<details><summary>View processing details</summary><ol>{rows.map((row,i)=><li key={i}>{row}</li>)}</ol></details>}
    </div>
  );
}

export function Assessment({
  info,
}: {
  info?: { growth?: ReturnType<typeof evaluate>; project?: string; signal?: string };
}) {
  const g = info?.growth;
  if (!g) return null;
  return (
    <details className="growth-score">
      <summary>
        {g.sector} / V3 {g.score} / {g.status.replaceAll("_", " ")}
      </summary>
      <p>{info?.project || info?.signal}</p>
      <p>
        {g.classification} · {g.coverage}% evidence coverage · {g.potential}
      </p>

      {g.checks.map((r, i) => (
        <p key={i}>
          {r.requirement} / {r.capability} / {r.comparison}
        </p>
      ))}
      {g.breakdown.map((r) => (
        <p key={r.criterion}>
          {r.criterion.replaceAll("_", " ")} ({r.weight}%){" "}{r.rating!==null&&<meter aria-label={r.criterion.replaceAll("_"," ")} min={0} max={4} value={r.rating}/>}
          {r.rating === null ? "Unknown" : r.rating + "/4"} {r.evidence}
        </p>
      ))}
      <small>Checked {g.checkedAt}</small>
    </details>
  );
}
