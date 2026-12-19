import test from "node:test";
import assert from "node:assert/strict";
import { prospectReviews } from "../src/lib/prospect.mts";

const lead = {
  id: "a", company_name: "Example", service: "Business automation",
  status: "discovered", lead_score: 78, intelligence: { email: "team@example.org" },
};
function review(change = {}, kinds = [], drafts = []) {
  const events = kinds.map(kind => ({ lead_id: "a", kind }));
  return prospectReviews([{ ...lead, ...change }], drafts, events).get("a");
}

test("an unverified contact gets a review suggestion without claiming a meeting", () => {
  const r = review();
  assert.match(r.preview.body, /Example team/);
  assert.match(r.preview.body, /15-minute/);
  assert.equal(r.meeting, "Uncertain");
  assert.equal(r.sale, "Possible");
  assert.equal(review({ lead_score: 0 }).sale, "Low");
  assert.equal(review({ lead_score: null }).sale, "Uncertain");
});

test("public buyers get a supplier enquiry and existing private previews are retained", () => {
  const procurement = review({ company_name: "NHS Example" });
  assert.match(procurement.preview.body, /official supplier/);
  assert.doesNotMatch(procurement.preview.body, /15-minute/);
  const preview = { subject: "Existing", body: "Reviewed text" };
  assert.deepEqual(review({ intelligence: { ...lead.intelligence, preview } }).preview, preview);
});

test("no duplicate, blocked, expired or unaddressed introductions", () => {
  for (const kind of ["Preview rejected", "Contact rejected", "Mailbox hold", "Sent",
    "Negative reply", "Meeting", "Won", "Lost"]) {
    assert.equal(review({}, [kind]).preview, undefined, kind);
  }
  assert.equal(review({}, [], [{ lead_id: "a" }]).preview, undefined);
  assert.equal(review({ intelligence: {} }).preview, undefined);
  for (const deadline of ["Feb 27, 2020", "2020-02-27"]) {
    assert.equal(review({ intelligence: { ...lead.intelligence, deadline } }).preview, undefined);
  }
});

test("CRM outcomes override potential", () => {
  assert.equal(review({}, ["Positive reply"]).meeting, "Promising");
  assert.equal(review({}, ["Meeting"]).meeting, "Scheduled");
  assert.equal(review({}, ["Meeting completed", "Meeting"]).meeting, "Completed");
  assert.equal(review({ status: "won" }).sale, "Won");
  assert.equal(review({}, ["Lost"]).sale, "Lost");
});
