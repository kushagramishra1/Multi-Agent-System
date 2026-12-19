import {
  ArrowRight,
  CalendarClock,
  ChevronRight,
  Clock3,
  FilePenLine,
  Mail,
  MessageSquare,
  ScanSearch,
  Settings2,
  Sparkles,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";
import type { View } from "./crm";
import type { Lead } from "./dashboard";
import type { Entry } from "./operations";

function Flight() {
  return (
    <svg className="flight" aria-hidden="true" viewBox="0 0 580 208" preserveAspectRatio="xMaxYMax meet">
      <defs>
        <linearGradient id="far" x1="0" x2="1">
          <stop stopColor="#eef2ff" />
          <stop offset="1" stopColor="#cad4ff" />
        </linearGradient>
        <linearGradient id="near">
          <stop stopColor="#e8edff" />
          <stop offset="1" stopColor="#8896f4" />
        </linearGradient>
      </defs>
      <circle cx="437" cy="123" r="92" fill="#dfe5ff" />
      <circle cx="437" cy="123" r="68" fill="#f9faff" />
      <path
        fill="url(#far)"
        d="M0 208Q80 186 128 162L198 125 240 144 318 101 395 147 492 88 580 127V208Z"
      />
      <path fill="#b2bff8" d="M254 208L384 134 412 146 491 88 472 130 512 147 580 115V208Z" />
      <path fill="url(#near)" d="M48 208L233 154 298 170 370 142 448 163 580 122V208Z" />
      <path fill="#717ee3" d="M287 208Q405 186 472 170T580 154V208Z" />
      <path fill="#5362cc" d="M394 208Q498 172 580 187V208Z" />
      <path
        stroke="#fff"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        d="M152 67h67m-36-8h18m327-12h37M290 28h31"
      />
      <path
        d="M54 144C161 151 251 86 203 81S161 160 333 93"
        fill="none"
        stroke="#6568d9"
        strokeWidth="2"
        strokeDasharray="5 6"
        strokeLinecap="round"
      />
      <g transform="translate(323 65) rotate(-13)">
        <path fill="#5155df" d="M0 11L130 0 68 81 51 43Z" />
        <path fill="#3434a5" d="M51 43L130 0 40 63Z" />
        <path fill="#8e99ff" d="M37 29L130 0 51 43 40 63Z" />
        <path fill="#666ff5" d="M0 11L130 0 37 29Z" />
        <path fill="#fff" d="M0 11L130 0 37 29 34 27 113 4 6 14Z" />
      </g>
      <path
        fill="#6c74df"
        d="M278 53l2 7 7 2-7 2-2 7-2-7-7-2 7-2zm210-29 2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
      />
    </svg>
  );
}
type Props = {
  email?: string;
  workspace: string | null;
  loading: boolean;
  go: (v: View) => void;
  leads: Lead[];
  events: Entry[];
  showLead: (l: Lead) => void;
  pending: number;
  due: number;
  reviewCount: number;
  settings: () => void;
  auth: () => void;
};
export function Welcome({ email, go }: { email?: string; go: Props["go"] }) {
  const first = email?.split("@")[0].split(/[._+-]/)[0];
  return (
    <section className="welcome">
      <Flight />
      <div>
        <h1>
          {first ? "Welcome back, " + first[0].toUpperCase() + first.slice(1) : "Find your next client"}
        </h1>
        <p>
          {email
            ? "Here’s what needs your attention today."
            : "Discover potential buyers, review their needs and prepare outreach."}
        </p>
        <button className="button button-primary" onClick={() => go("discovery")}>
          <Sparkles size={17} />
          Find new clients
          <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}
export function Overview({
  workspace,
  loading,
  leads,
  events,
  pending,
  due,
  reviewCount,
  go,
  showLead,
  settings,
  auth,
  email,
}: Props) {
  const recent = events
    .filter((e) => e.kind !== "Agents" && leads.some((l) => l.id === e.lead_id))
    .slice(0, 3);
  const actions: [LucideIcon, string, number | undefined, () => void][] = [];
  if (!email) actions.push([UserRoundCheck, "Sign in to your workspace", undefined, auth]);
  if (email && !leads.length && workspace)
    actions.push([Settings2, "Review your company profile", undefined, settings]);
  if (pending) actions.push([FilePenLine, "Review outreach drafts", pending, () => go("outreach")]);
  if (due) actions.push([CalendarClock, "Check due follow-ups", due, () => go("followups")]);
  if (reviewCount)
    actions.push([ScanSearch, "Research open opportunities", reviewCount, () => go("research")]);
  if (!actions.length)
    actions.push([ScanSearch, "Start a new search", undefined, () => go("discovery")]);
  return (
    <section className="overview-grid">
      <article>
        <h2>Needs your attention</h2>
        {loading ? (
          <Skeleton />
        ) : (
          actions.map(([Icon, title, count, click]) => (
            <button key={title} onClick={click}>
              <span className="mini">
                <Icon size={17} />
              </span>
              <b>{title}</b>
              {count !== undefined && <strong>{count}</strong>}
              <ChevronRight size={16} />
            </button>
          ))
        )}
      </article>
      <article>
        <h2>Recent activity</h2>
        {loading ? (
          <Skeleton />
        ) : recent.length ? (
          recent.map((e) => {
            const l = leads.find((row) => row.id === e.lead_id)!;
            const Icon = e.kind.includes("reply")
              ? MessageSquare
              : e.kind === "Meeting"
                ? CalendarClock
                : e.kind === "Sent"
                  ? Mail
                  : Clock3;
            return (
              <button onClick={() => showLead(l)} key={e.id}>
                <span className="mini">
                  <Icon size={16} />
                </span>
                <b>
                  {l.company_name} <span>· {e.kind}</span>
                </b>
                <time dateTime={e.created_at}>
                  {new Date(e.created_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </time>
              </button>
            );
          })
        ) : (
          <p className="quiet">
            Your recent activity will appear here as you review leads and record conversations.
          </p>
        )}
      </article>
    </section>
  );
}
export function Skeleton() {
  return (
    <div className="loading-lines" role="status" aria-label="Loading workspace">
      <i />
      <i />
      <i />
    </div>
  );
}
