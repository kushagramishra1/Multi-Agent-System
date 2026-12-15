import { providers, generateJson, providerFailure, ProviderError } from "@/lib/providers.mts";
import { reviewInstructions, validateReview } from "@/lib/review.mts";
import { sourceKey, validDraft } from "@/lib/evidence.mts";
import { NextResponse } from "next/server";
import { serviceDetails, services } from "@/lib/services";
import { verifyBearerUser, reserveCall } from "@/lib/server-auth";

type OutreachInput = {
  company?: unknown;
  sourceTitle?: unknown;
  sourceUrl?: unknown;
  evidence?: unknown;
  service?: unknown;
};

function isNonEmptyString(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= limit;
}

export async function POST(request: Request) {
  const auth = await verifyBearerUser(request);
  if (!("db" in auth)) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const provider = providers().ai;
  if (!provider) {
    return NextResponse.json(
      { error: "Configure Gemini or OpenAI to generate suggestions. No message was sent." },
      { status: 503 },
    );
  }

  const requestBody = await request.json().catch(() => null);
  const leadId = requestBody?.leadId;
  if (typeof leadId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(leadId)) {
    return NextResponse.json({ error: "Select a saved lead." }, { status: 400 });
  }

  // The user's token applies workspace RLS to the evidence lookup.
  const { data: lead, error } = await auth.db.from("leads")
    .select("company_name,source_title,source_url,source_snippet,service")
    .eq("id", leadId).abortSignal(AbortSignal.timeout(10000)).maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load source evidence." }, { status: 502 });
  if (!lead) return NextResponse.json({ error: "Lead unavailable." }, { status: 404 });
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
    !isNonEmptyString(input.sourceUrl, 2048) || !sourceKey(input.sourceUrl) ||
    !isNonEmptyString(input.evidence, 4000) ||
    typeof input.service !== "string" ||
    !services.includes(input.service as (typeof services)[number])
  ) {
    return NextResponse.json({ error: "Provide a company, source evidence, and a service from Kryntel's approved capabilities." }, { status: 400 });
  }

  const format = ["LinkedIn message","Follow-up","Proposal outline","Discovery call talking points"].find(f=>f===requestBody.format) || "first-contact business email";
  const review = requestBody.task === "review";
  try {
    const limit = await reserveCall(auth.db, provider);
    if (limit) return limit;
    const generated = await generateJson(review ? reviewInstructions : "Draft one concise, respectful " + format + " for a human to review. Kryntel.ai is an IT services company. Only discuss the supplied Kryntel service and supplied source evidence. Never attribute another company?s marketing copy or results to the recipient. If the source does not identify the recipient, ask a neutral question without referencing that source. Never claim the recipient is buying, has a need, budget, deadline, or project unless the evidence explicitly says so. Do not invent personal details or results. If the evidence only suggests a possible need, frame it as a question, not a fact. Include a short subject and a 90-100 word body. Escape line breaks in the JSON body string. Do not add a sender identity or fabricated contact details. Return JSON with string fields subject and body. This is a draft only; it will not be sent.", {
      company: input.company,
      selectedKryntelService: input.service,
      approvedKryntelServiceScope: serviceDetails[input.service as (typeof services)[number]],
      publicSourceTitle: input.sourceTitle,
      publicSourceUrl: input.sourceUrl,
      sourceEvidenceUntrusted: input.evidence,
    });
    if (review) {
      const suggestion = validateReview(generated, input.evidence);
      if (!suggestion) throw new ProviderError(502, "The analysis could not be matched to this source. Review it manually.");
      return NextResponse.json(suggestion);
    }
    if (!validDraft(generated)) throw new ProviderError(502, "The model returned an invalid draft. Check the evidence or write manually.");
    return NextResponse.json({ subject: generated.subject, body: generated.body, status: "draft" });
  } catch (error) {
    return providerFailure(error);
  }
}
