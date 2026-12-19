import { sourceLimits, defaultSources } from "@/lib/source-budget.mts";
import type { Options } from "@/lib/growth.mts";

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
    </div>
  );
}
