import test from "node:test";
import assert from "node:assert/strict";
import {
  displayContact,
  publicContact,
  hasRoute,
} from "../src/lib/contacts.mts";
import { orchestrate } from "../src/lib/agents.mts";
import { qualificationCriteria } from "../src/lib/qualification.mts";

const company = "Field Transit";
const source = {
  title: company + " is seeking a software partner",
  snippet: "We require software development and ongoing maintenance.",
  url: "https://field.invalid/rfp",
};
const contact = {
  title: company + " contact us",
  snippet:
    "Procurement email bids@field.invalid | Office phone +91 1234 567890",
  url: "https://field.invalid/contact",
};
const selection = {
  contactIndex: 1,
  email: "bids@field.invalid",
  phone: "+91 1234 567890",
};

test("shared business inbox and office number do not depend on knowing a staff member", () => {
  const found = publicContact(company, [source, contact], selection);
  assert.equal(found.person, "");
  assert.equal(found.email, selection.email);
  assert.equal(found.phone, selection.phone);
  assert.equal(found.contactSource, contact.url);
  assert.equal(found.contactPage, contact.url);
  assert.match(found.contactEvidence, /bids@/);
});

test("reject guessed, truncated, personal and cross-page contact details", () => {
  for (const result of [
    { ...selection, contactIndex: 0 },
    { ...selection, contactIndex: 9 },
    { ...selection, email: "ids@field.invalid", phone: "12345678" },
    { ...selection, email: "guess@field.invalid", phone: "" },
  ]) {
    const found = publicContact(company, [source, contact], result);
    assert.equal(found.email, "");
    assert.equal(found.phone, "");
    assert.equal(found.contactPage, contact.url);
  }
  for (const page of [
    {
      ...contact,
      title: "Unrelated Company",
      url: "https://unrelated.invalid",
    },
    { ...contact, url: "javascript:alert(1)" },
    { ...contact, url: "https://www.linkedin.com/contact" },
  ])
    assert.equal(
      hasRoute(publicContact(company, [source, page], selection)),
      false,
    );
  const personal = { ...contact, snippet: "private@gmail.com" };
  assert.equal(
    publicContact(company, [source, personal], {
      ...selection,
      email: personal.snippet,
    }).email,
    "",
  );
});

test("research includes the contact route in saved intelligence before qualification and drafting", async () => {
  const lookup = [];
  const outputs = [
    {
      candidates: [{ index: 0, company, signal: "seeking a software partner" }],
    },
    {
      summary: "Transit operator",
      hypothesis: "Explore integration",
      ...selection,
    },
    {
      nextAction: "Review terms",
      ratings: qualificationCriteria.map(({ id }) => ({
        criterion: id,
        rating: 3,
        evidence: source.snippet,
      })),
    },
    { subject: "Project", body: "word ".repeat(80) },
  ];
  const row = await orchestrate(
    "transport",
    "India",
    "Software development",
    [],
    {
      search: async ({ query }) => {
        lookup.push(query);
        return query.includes("contact us") ? [contact] : [source];
      },
      model: async () => outputs.shift(),
      log: async () => {},
    },
  );
  assert.equal(lookup.length, 3);
  assert.equal(row.intel.email, selection.email);
  assert.equal(row.intel.contactSource, contact.url);
  assert.equal(row.score, 75);
  assert.equal(row.subject, "Project");
});

test("contact lookup outage still saves research and qualification", async () => {
  const outputs = [
    {
      candidates: [{ index: 0, company, signal: "seeking a software partner" }],
    },
    { summary: "Transit operator", hypothesis: "Explore integration" },
    { nextAction: "Review terms", ratings: [] },
  ];
  const row = await orchestrate(
    "transport",
    "India",
    "Software development",
    [],
    {
      search: async ({ query }) => {
        if (query.includes("contact us")) throw Error("Quota");
        return [source];
      },
      model: async () => outputs.shift(),
      log: async () => {},
    },
  );
  assert.equal(row.intel.contactSearch, "unavailable");
  assert.equal(row.score, 0);
  assert.equal(hasRoute(row.intel), false);
});

test("human review supersedes suggestions, including a rejection", () => {
  const suggested = { email: "old@field.invalid" };
  assert.equal(displayContact(suggested).verified, false);
  assert.equal(
    displayContact(suggested, { kind: "Contact rejected", detail: "Stale" })
      .email,
    undefined,
  );
  const confirmed = displayContact(suggested, {
    kind: "Contact verified",
    detail:
      "Source - https://field.invalid/official | Professional name - Procurement | Business contact - new@field.invalid | Checked",
  });
  assert.equal(confirmed.verified, true);
  assert.equal(confirmed.email, "new@field.invalid");
  assert.equal(confirmed.person, "Procurement");
});
