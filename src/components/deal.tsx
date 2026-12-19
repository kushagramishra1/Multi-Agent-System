import { feedback, fields, stages, type Deal } from "@/lib/v3/deals.mts";
export function DealForm({
  history,
  save,
  busy,
  stage,
  members,
}: {
  history: Deal[];
  stage: string;
  members: string[];
  busy: boolean;
  save: (value: object) => void;
}) {
  const last = history[0];
  return (
    <details>
      <summary>Sales stage · {stage}</summary>
      <form
        key={last?.created_at ?? "new"}
        onSubmit={(e) => {
          e.preventDefault();
          const { stage, assignee, ...detail } = Object.fromEntries(new FormData(e.currentTarget));
          save({ stage, assignee, detail });
        }}
      >
        <div className="campaign-fields">
          <label className="field">
            Stage
            <select name="stage" defaultValue={stage}>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Assigned member
            <select name="assignee" defaultValue={last?.assignee ?? ""}>
              <option value="">Unassigned</option>
              {members.map((id) => (
                <option key={id}>{id}</option>
              ))}
            </select>
          </label>
          {fields.map((key) => (
            <label key={key} className="field">
              {key}
              {key === "feedback" ? (
                <select name={key} defaultValue={last?.detail[key] ?? ""}>
                  <option value="">Choose feedback</option>
                  {feedback.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              ) : (
                <input
                  name={key}
                  type={key.endsWith("date") ? "date" : "text"}
                  maxLength={500}
                  defaultValue={last?.detail[key] ?? ""}
                />
              )}
            </label>
          ))}
        </div>
        <p>Use a three-letter currency code. Include an outcome reason for won or lost deals.</p>
        <button disabled={busy} className="button button-outline">
          Save sales update
        </button>
      </form>
      {history.map((d) => (
        <p key={d.created_at}>
          {d.created_at.slice(0, 10)} · {d.stage} · {d.detail.notes}
        </p>
      ))}
    </details>
  );
}
