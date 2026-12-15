import {
  providers,
  generateJson,
  providerFailure,
  ProviderError,
} from "@/lib/providers.mts";
import {
  outreachContext,
  outreachReady,
  prepareOutreach,
} from "@/lib/agents.mts";
import { sourceKey } from "@/lib/evidence.mts";
import { NextResponse } from "next/server";
import { services } from "@/lib/services";
import { verifyBearerUser, reserveCall } from "@/lib/server-auth";

type OutreachInput = {
  company?: unknown;
  sourceTitle?: unknown;
  sourceUrl?: unknown;
  evidence?: unknown;
  service?: unknown;
};

function isNonEmptyString(value: unknown, limit: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= limit
  );
}

export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth))
    return NextResponse.json({ error: auth.error }, { status: auth.status });

  const provider = providers().ai;
  if (!provider) {
    return NextResponse.json(
      {
        error:
          "Configure Gemini or OpenAI to generate suggestions. No message was sent.",
      },
      { status: 503 },
    );
  }

  const requestBody = await request.json().catch(() => null);
  const leadId = requestBody?.leadId;
  if (
    typeof leadId !== "string" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(leadId)
  ) {
    return NextResponse.json(
      { error: "Select a saved lead." },
      { status: 400 },
    );
  }

  // The user's token applies workspace RLS to the evidence lookup.
  const { data: lead, error } = await auth.db
    .from("leads")
    .select(
      "company_name,source_title,source_url,source_snippet,service,research_facts,research_hypothesis,lead_score,score_reasons,intelligence,next_action,status",
    )
    .eq("id", leadId)
    .abortSignal(AbortSignal.timeout(10000))
    .maybeSingle();
  if (error)
    return NextResponse.json(
      { error: "Could not load source evidence." },
      { status: 502 },
    );
  if (!lead)
    return NextResponse.json({ error: "Lead unavailable." }, { status: 404 });
  const input: OutreachInput = {
    company: lead.company_name,
    sourceTitle: lead.source_title,
    sourceUrl: lead.source_url,
    evidence: lead.source_snippet,
    service: lead.service,
  };

  if (
    !isNonEmptyString(input.company, 160) ||
    !isNonEmptyString(input.sourceTitle, 500) ||
    !isNonEmptyString(input.sourceUrl, 2048) ||
    !sourceKey(input.sourceUrl) ||
    !isNonEmptyString(input.evidence, 4000) ||
    typeof input.service !== "string" ||
    !services.includes(input.service as (typeof services)[number])
  ) {
    return NextResponse.json(
      {
        error:
          "Provide a company, source evidence, and a service from Kryntel's approved capabilities.",
      },
      { status: 400 },
    );
  }

  const format =
    [
      "LinkedIn message",
      "Follow-up",
      "Proposal outline",
      "Discovery call talking points",
    ].find((f) => f === requestBody.format) || "first-contact business email";

  if (requestBody.task === "review")
    return NextResponse.json(
      { error: "Refresh the dashboard to use research and qualification." },
      { status: 400 },
    );
  if (
    !outreachReady(lead.research_facts, lead.lead_score, lead.score_reasons) ||
    ["won", "lost"].includes(lead.status)
  )
    return NextResponse.json(
      {
        error:
          "Research and qualify an open opportunity before drafting. A score of 60+, service fit of 2+ and requirement evidence are required.",
      },
      { status: 409 },
    );
  try {
    const { data: history, error: historyError } = await auth.db
      .from("activity")
      .select("kind,created_at,due")
      .eq("lead_id", leadId)
      .in("kind", [
        "Sent",
        "Reply",
        "Positive reply",
        "Meeting",
        "Proposal",
        "Follow-up",
        "Completed",
      ])
      .order("created_at", { ascending: false })
      .limit(10);
    if (historyError)
      return NextResponse.json(
        { error: "Could not check communication history." },
        { status: 503 },
      );
    const limit = await reserveCall(auth.db, provider);
    if (limit) return limit;
    const generated = await prepareOutreach(generateJson, format, {
      ...outreachContext(
        input.company,
        input.service,
        lead.research_facts,
        lead.research_hypothesis,
        {
          score: lead.lead_score,
          reasons: lead.score_reasons,
          nextAction: lead.next_action,
          intel: lead.intelligence,
        },
      ),
      sourceTitle: input.sourceTitle,
      sourceUrl: input.sourceUrl,
      sourceEvidenceUntrusted: input.evidence,
      history,
    });
    return NextResponse.json({ ...generated, status: "draft" });
  } catch (error) {
    if (error instanceof Error && error.message === "Invalid draft")
      return providerFailure(
        new ProviderError(
          502,
          "The model returned an invalid draft. Review the evidence and try again.",
        ),
      );
    return providerFailure(error);
  }
}
