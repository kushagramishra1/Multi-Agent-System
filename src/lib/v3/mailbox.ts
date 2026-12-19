import { flags } from "@/lib/v3/config.mts";
import { deliver } from "@/lib/v3/delivery";
import { service, ensure, runtime } from "@/lib/v3/runtime";
import { classifyReply } from "@/lib/v3/mail.mts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Envelope } from "./mail.mts";
import { mailRecord, openSeal, seal } from "@/lib/mail.mts";
import { businessEmail, displayContact } from "@/lib/contacts.mts";
import { randomBytes, createHash, randomUUID } from "node:crypto";

const permission = "https://www.googleapis.com/auth/gmail.readonly";
const fail = (message: string, status = 400) => Response.json({ message }, { status });
async function google(url: string, init: RequestInit) {
  const result = await fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw Error("Google request failed");
  return result.json();
}

type Input = {
  lead: string;
  workspace: string;
  action: string;
  code?: string;
  state?: string;
  days?: number;
  sendGrant?: boolean;
  envelope?: Envelope;
};
export async function mailboxAction(
  auth: { db: SupabaseClient; userId: string },
  originUrl: string,
  input: Input,
  background?: string,
) {
  const db = auth.db;
  const features = flags();
  const { lead, workspace, action, code, state, days, sendGrant, envelope } = input;
  if (background && action !== "sync" && action !== "dispatch") return fail("Invalid worker action");
  if (
    typeof lead !== "string" ||
    typeof workspace !== "string" ||
    !(/^[\da-f-]{36}$/i.test(lead) && /^[\da-f-]{36}$/i.test(workspace))
  )
    return fail("Select a lead");
  const delivery = ["approveEnvelope", "dispatch"].includes(action);
  const canSend =
    features.EMAIL_SENDING && features.INBOX_SYNC && !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  if ((delivery || sendGrant) && !canSend) return fail("Sending disabled");
  if (!background) {
    const founder = await db.rpc("is_founder", { w: workspace });
    if (founder.data !== true) return fail("Founder access required", 403);
  }
  const ids = { user_id: auth.userId, workspace_id: workspace, lead_id: lead };
  const scope = JSON.stringify(ids);
  const connections = () => db.from("mail_connections");
  const { data: row, error } = await connections().select("*").match(ids).maybeSingle();
  if (error) return fail("Mailbox migration required", 503);
  const {
    GMAIL_CLIENT_ID: client_id,
    GMAIL_CLIENT_SECRET: client_secret,
    MAIL_KEY,
    NEXT_PUBLIC_APP_URL: origin,
  } = process.env;
  const key = Buffer.from(MAIL_KEY ?? "", "base64");
  if (
    !client_id ||
    !client_secret ||
    key.length !== 32 ||
    !origin ||
    new URL(originUrl).origin !== new URL(origin).origin ||
    process.env.GMAIL_STANDARD_ONLY !== "true"
  )
    return fail("Gmail disabled. Configure OAuth, encryption and Standard tier first.", 503);
  const redirect_uri = new URL("/api/mail", origin).href;
  try {
    const token = (params: Record<string, string>) =>
      google("https://oauth2.googleapis.com/token", {
        method: "POST",
        body: new URLSearchParams({ client_id, client_secret, ...params }),
      });
    if (action === "status") {
      const history = await db
        .from("mail_events")
        .select("thread_id,happened_at,suggestion")
        .match(ids)
        .order("created_at", { ascending: false })
        .limit(15);
      if (history.error) throw Error();
      const sender = row && canSend ? openSeal(row.sealed, key, scope).sender : undefined;
      return Response.json({
        canSend,
        sender,
        connected: !!row,
        paused: row?.paused,
        history: history.data,
        message: row
          ? (row.paused ? "Paused" : "Connected") + " · Last sync " + (row.synced_at ?? "Never")
          : "Disconnected",
      });
    }
    if (action === "disconnect" && row) {
      const { refresh } = openSeal(row.sealed, key, scope);
      const result = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        body: new URLSearchParams({ token: refresh }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);
      if ((await connections().delete().match(ids)).error) throw Error();
      return Response.json({
        message: result?.ok
          ? "Disconnected and grant revoked"
          : "Disconnected locally. Remove the grant in your Google account.",
      });
    }
    if (row && ["pause", "resume"].includes(action)) {
      if (
        (
          await connections()
            .update({ paused: action === "pause" })
            .match(ids)
        ).error
      )
        throw Error();
      return Response.json({ message: action === "pause" ? "Paused" : "Resumed" });
    }
    const { data: contact } = await db
      .from("activity")
      .select("kind,detail")
      .eq("workspace_id", workspace)
      .eq("lead_id", lead)
      .in("kind", ["Contact verified", "Contact rejected"])
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1)
      .maybeSingle();
    const email = businessEmail(displayContact(undefined, contact ?? undefined).email);
    if (!email || !contact?.detail.includes(" | Permission - confirmed | "))
      return fail("Verify a published business email and channel permission first.");
    if (action === "authorize" && !row && [7, 30].includes(days ?? 0)) {
      const verifier = randomBytes(48).toString("base64url");
      const requested =
        sendGrant === true ? permission + " https://www.googleapis.com/auth/gmail.send" : permission;
      const state = seal(
        { email, days, requested, verifier, expires: Date.now() + 600000 },
        key,
        scope + ":oauth",
      );
      const params = new URLSearchParams({
        client_id,
        redirect_uri,
        response_type: "code",
        access_type: "offline",
        prompt: "consent",
        scope: requested,
        state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      });
      return Response.json({ state, url: "https://accounts.google.com/o/oauth2/v2/auth?" + params });
    }
    if (action === "exchange" && !row && typeof code === "string") {
      const grant = openSeal(state!, key, scope + ":oauth");
      if (grant.email !== email || grant.expires < Date.now()) return fail("Start authorization again");
      const result = await token({
        grant_type: "authorization_code",
        code,
        redirect_uri,
        code_verifier: grant.verifier,
      });
      const requested = grant.requested ?? permission;
      if (
        !result.refresh_token ||
        result.scope.split(" ").sort().join(" ") !== requested.split(" ").sort().join(" ")
      )
        throw Error();
      const sends = requested !== permission;
      if (sends && !canSend) throw Error();
      const sender = sends
        ? (
            await google("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
              headers: { Authorization: "Bearer " + result.access_token },
            })
          ).emailAddress
        : undefined;
      const sealed = seal(
        { email, sender, refresh: result.refresh_token, days: grant.days },
        key,
        scope,
      );
      if ((await connections().insert({ ...ids, sealed })).error) throw Error();
      return Response.json({ message: "Connected" });
    }
    if ((action !== "sync" && !delivery) || !row || row.paused) return fail("Connection inactive");
    const grant = openSeal(row.sealed, key, scope);
    if (email !== grant.email) return fail("Recipient changed. Disconnect and authorize again.");
    const access = await token({ grant_type: "refresh_token", refresh_token: grant.refresh });
    if (delivery && (envelope?.step ?? 0) > 0 && grant.days !== 30)
      return fail("Follow-ups require consent for a 30-day lookback.");
    if (
      delivery &&
      (!grant.sender ||
        grant.sender !==
          (
            await google("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
              headers: { Authorization: "Bearer " + access.access_token },
            })
          ).emailAddress)
    )
      return fail("Reconnect with explicit sending permission.");
    const messages = (suffix: string) =>
      google("https://gmail.googleapis.com/gmail/v1/users/me/messages" + suffix, {
        headers: { Authorization: "Bearer " + access.access_token },
      });
    const query = new URLSearchParams({
      q: "{from:" + email + " to:" + email + "} newer_than:" + grant.days + "d",
      maxResults: "25",
    });
    const list = await messages("?" + query);
    const rows = [];
    for (const item of list.messages ?? []) {
      const message = await messages(
        "/" +
          encodeURIComponent(item.id) +
          "?format=full&fields=id,threadId,labelIds,internalDate,snippet,payload(headers)",
      );
      const event = mailRecord(message, email);
      if (event) {
        rows.push({ ...ids, ...event });
        if (
          features.INBOX_SYNC &&
          event.suggestion !== "Outbound" &&
          process.env.SUPABASE_SERVICE_ROLE_KEY
        ) {
          const reply = classifyReply(message.snippet ?? "");
          const admin = service();
          if (reply.suppress)
            ensure(
              await admin.from("v3_suppression").upsert({
                workspace_id: workspace,
                recipient: email.toLowerCase(),
                reason: reply.category,
              }),
            );
          ensure(
            await admin
              .from("v3_outbox")
              .update({ state: "stopped", updated_at: new Date().toISOString() })
              .match({ workspace_id: workspace, lead_id: lead, state: "approved" }),
          );
          if (reply.category === "UNKNOWN" && process.env.V3_AI_REPLY_CLASSIFICATION === "true") {
            const old = await admin
              .from("v3_replies")
              .select("message_id")
              .match({ ...ids, message_id: event.message_id })
              .maybeSingle();
            if (!old.data && !old.error) {
              const excerpt = String(message.snippet ?? "")
                .slice(0, 350)
                .replace(/\S+@\S+|https?:\/\/\S+|\d+/gi, "[removed]");
              const suggestion = await runtime(admin, workspace)
                .gateway.ai(
                  "reply",
                  "Return JSON {category:string}. Choose INTERESTED, NOT_INTERESTED, MEETING_REQUEST, OBJECTION, REQUEST_FOR_INFORMATION or UNKNOWN.",
                  { excerpt },
                )
                .catch(() => null);
              if (suggestion)
                Object.assign(reply, {
                  category: suggestion.category,
                  confidence: "AI suggestion. Review required.",
                });
            }
          }
          ensure(
            await admin.from("v3_replies").upsert(
              {
                ...ids,
                message_id: event.message_id,
                thread_id: event.thread_id,
                classification: reply,
              },
              { ignoreDuplicates: true },
            ),
          );
        }
      }
    }
    if (!list.nextPageToken)
      rows.push({
        ...ids,
        message_id: randomUUID(),
        thread_id: "-",
        happened_at: new Date().toISOString(),
        suggestion: "Sync",
      });
    if (rows.length && (await db.from("mail_events").upsert(rows, { ignoreDuplicates: true })).error)
      throw Error();
    if (list.nextPageToken) throw Error();
    if (
      (
        await connections()
          .update({ synced_at: new Date().toISOString() })
          .match(ids)
          .eq("paused", false)
      ).error
    )
      throw Error();
    if (delivery)
      return await deliver(
        db,
        ids,
        action,
        envelope!,
        access.access_token,
        email,
        grant.sender,
        background,
      );
    return Response.json({ message: "Sync complete" });
  } catch {
    if (row && !background && (action === "sync" || delivery))
      await connections().update({ paused: true }).match(ids);
    return fail(
      "Mailbox operation incomplete. Check the 25-message limit and Google grant before reconnecting.",
      502,
    );
  }
}
