"use client";
import { useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";
import type { ProviderData } from "@/lib/v3/management";
export function ProviderSettings({ workspace }: { workspace: string }) {
  const [data, set] = useState<ProviderData>(),
    [busy, loading] = useState(false),
    [notice, show] = useState("");
  async function refresh(test?: string) {
    loading(true);
    show("");
    try {
      const session = (await getSupabaseClient()!.auth.getSession()).data.session;
      if (!session) throw Error();
      const res = await fetch("/api/v3", {
        method: "POST",
        headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ workspace, action: "providers", test }),
      });
      const body = await res.json();
      if (!res.ok) {
        show(body.error || "Unable to load settings");
        return;
      }
      set(body);
      show(body.message);
    } catch {
      show("Unable to load provider settings.");
    } finally {
      loading(false);
    }
  }
  return (
    <details
      className="provider-panel"
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !busy) void refresh();
      }}
    >
      <summary>Provider management</summary>
      <p>
        UTC month · V3 reservations against app limits. Latency, errors and reported tokens cover
        measured requests. Tests may use free credits.
      </p>
      <button type="button" disabled={busy} onClick={() => refresh()}>
        Refresh
      </button>
      <p role="status">{busy ? "Checking…" : notice}</p>
      {data?.providers.map((p) => (
        <details key={p.name}>
          <summary>
            <b>{p.name === "Overpass" ? "OpenStreetMap" : p.name}</b>
            <small>
              {!p.configured ? "Missing configuration" : !p.available ? "Disabled" : p.connection}
            </small>
          </summary>
          <dl>
            {Object.entries({
              Configuration: !p.configured
                ? "Missing"
                : p.available
                  ? "Configured"
                  : "Configured · disabled",
              Connection: p.connection,
              Model: p.model || "—",
              Today: (p.today ?? "—") + " / " + p.daily,
              Month: (p.month ?? "—") + " / " + p.monthly,
              "Plan credits left": p.remaining ?? "Unavailable",
              "Last success": p.success ? new Date(p.success).toLocaleString() : "—",
              "Mean latency": p.latency == null ? "—" : p.latency + " ms",
              "Error rate": p.errors == null ? "—" : p.errors + "%",
              "Reported tokens": p.tokens ?? "—",
              Fallback: p.fallback || "None enabled",
            }).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            disabled={busy || (!p.available && p.name !== "Reoon")}
            onClick={() => refresh(p.name)}
          >
            {p.name === "Reoon" ? "Test with mock" : "Test connection"}
          </button>
        </details>
      ))}
    </details>
  );
}
