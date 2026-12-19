import { useState, type ReactNode } from "react";
import type { Draft, Lead } from "./dashboard";

export function ReviewWorkspace({
  drafts,
  leads,
  children,
}: {
  drafts: Draft[];
  leads: Lead[];
  children: ReactNode[];
}) {
  const [query, search] = useState("");
  const [status, filter] = useState("");
  const [choice, choose] = useState("");
  const rows = drafts
    .map((draft, index) => {
      const lead = leads.find((l) => l.id === draft.lead_id);
      const state =
        draft.superseded || draft.revision !== lead?.revision
          ? "Superseded"
          : draft.status === "approved"
            ? "Approved"
            : "Draft";
      return { draft, index, state, company: lead?.company_name ?? "Saved prospect" };
    })
    .filter(
      (r) =>
        (!status || r.state === status) &&
        (r.company + " " + r.draft.subject).toLowerCase().includes(query.trim().toLowerCase()),
    );
  const selected = rows.find((r) => r.draft.id === choice) ?? rows[0];
  if (!drafts.length) return null;
  return (
    <section className="review-workspace" aria-label="Saved drafts">
      <div className="review-index">
        <label className="field">
          Search drafts
          <input
            type="search"
            placeholder="Company or subject"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <label className="field">
          Approval status
          <select value={status} onChange={(e) => filter(e.target.value)}>
            <option value="">All versions</option>
            {["Draft", "Approved", "Superseded"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <div className="review-items">
          {rows.map((row) => (
            <button
              key={row.draft.id}
              aria-pressed={row === selected}
              onClick={() => choose(row.draft.id)}
            >
              <strong>{row.company}</strong>
              <span>{row.draft.subject}</span>
              <small>
                {row.state} · {row.draft.created_at.slice(0, 10)}
              </small>
            </button>
          ))}
        </div>
      </div>
      {selected ? children[selected.index] : <p role="status">No drafts match these filters.</p>}
    </section>
  );
}
