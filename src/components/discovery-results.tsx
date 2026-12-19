import { ContactDetails } from "./contact-details";
import type { DiscoveryReport } from "@/lib/agents.mts";

type Props = {
  report: DiscoveryReport;
  open: (
    view:
      "contacts" | "qualification" | "research" | "outreach" | "development",
  ) => void;
};

export function DiscoveryResults({ report, open }: Props) {
  const { sources, outcomes, deferred } = report;
  return (
    <section className="run-results" aria-label="Agent results">
      <h3 role="status">{report.message}</h3>
      {!!outcomes.length&&<div className="progress-counts">
        <div><strong>{outcomes.length}</strong>Buyer results</div>
        <div><strong>{outcomes.filter(r=>r.status==="scored").length}</strong>Scored</div>
        <div><strong>{outcomes.filter(r=>r.status==="scored"&&r.qualified).length}</strong>Qualified</div>
        <div><strong>{outcomes.filter(r=>r.status==="scored"&&r.drafted).length}</strong>Drafted</div>
        <div><strong>{outcomes.filter(r=>r.status==="failed").length}</strong>Failed</div>
      </div>}
      {!outcomes.length && (
        <p>
          Try a specific hiring request, tender or project announcement. Guides,
          service ads and existing prospects are skipped.
        </p>
      )}
      {outcomes.map((row) => (
        <article key={row.url}>
          <div>
            <h4>{row.company}</h4>
            {row.status === "scored" && (
              <strong className={row.qualified ? "ready" : ""}>
                {row.score}/100 ·{" "}
                {row.qualified ? "Qualified" : "Further research"}
              </strong>
            )}
          </div>
          <a href={row.url} target="_blank" rel="noreferrer">
            {row.signal} ↗
          </a>
          <p role={row.status === "failed" ? "alert" : undefined}>
            {row.message}
          </p>
          {row.status === "scored" && (
            <>
              <div className="discovery-contact">
                <ContactDetails info={row.contact} />
              </div>
              <p>{row.nextAction}</p>
              <div>
                <button
                  className="button button-outline"
                  onClick={() => open("contacts")}
                >
                  View contacts
                </button>
                <button
                  className="button button-outline"
                  onClick={() => open("qualification")}
                >
                  Review scores
                </button>
                <button
                  className="button button-outline"
                  onClick={() =>
                    open(
                      row.qualified
                        ? row.drafted
                          ? "outreach"
                          : "development"
                        : "research",
                    )
                  }
                >
                  {row.qualified
                    ? row.drafted
                      ? "View outreach"
                      : "Retry draft"
                    : "Review research"}
                </button>
              </div>
            </>
          )}
        </article>
      ))}
      {deferred > 0 && (
        <p>
          {deferred} more potential buyers found. Repeat this search to process
          additional companies.
        </p>
      )}
      {sources.length > 0 && (
        <details>
          <summary>Public sources reviewed ({sources.length})</summary>
          {sources.map((source) => (
            <article key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.title} ↗
              </a>
              <p>{source.snippet}</p>
            </article>
          ))}
        </details>
      )}
    </section>
  );
}
