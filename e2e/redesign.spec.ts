import { test, expect } from "@playwright/test";
test("workspace navigation, company review and mobile draft search", async ({ page: p }) => {
  p.setDefaultTimeout(15000);
  const id = "00000000-0000-4000-8000-000000000001";
  const user = {
    id,
    email: "maya@example.invalid",
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  };
  const leads = [
    "Northstar Learning",
    "Cedar Health",
    "Atlas Logistics",
    "Vertex Systems",
    "Aspen College",
    "Harbor Design",
  ].map((company_name, i) => ({
    company_name,
    id: id.slice(0, -1) + (i + 2),
    workspace_id: id,
    country: ["India", "Canada", "United States"][i % 3],
    service: ["Automation", "Software development", "AI & ML"][i % 3],
    source_title: company_name + " project brief",
    description: "Published project",
    source_snippet: i === 3 ? "Proposal Deadline: 05/31/2026" : company_name + " is seeking a partner for workflow automation.",
    source_url: "https://example.org/project/" + i,
    discovered_at: "2026-12-15T08:00:00Z",
    status: [
      "qualified",
      "awaiting_approval",
      "under_research",
      "discovered",
      "meeting_scheduled",
      "contacted",
    ][i],
    lead_score: [86, 78, 54, null, 88, 74][i],
    score_reasons: [{ criterion: "service_fit", rating: 3, evidence: "workflow automation" }],
    research_facts: i === 3 ? null : "The organization published a request for automation services.",
    research_hypothesis: "A pilot could be useful.",
    intelligence: {
      person: ["Jamie Chen", "Avery Singh", "Alex Evans"][i],
      email: "team" + i + "@example.org",
      industry: "Technology",
      role: "Director",
      location: "Head office",
      pages: [],
    },
  }));
  const activity = ["Follow-up", "Meeting", "Note", "Positive reply"].map((kind, i) => ({
    id: id + i,
    lead_id: leads[i].id,
    created_at: "2026-12-" + (18 - i) + "T14:00:00Z",
    kind,
    detail: "Review next steps",
    due: i === 0 ? "2026-12-18" : null,
  }));
  const drafts = leads.slice(0, 2).map((l, i) => ({
    id: id + i,
    lead_id: l.id,
    status: "draft",
    subject: "A question about " + l.company_name,
    body: "Hello,\n\nWould a short call about your workflow automation project be helpful?",
    created_at: "2026-12-15T08:00:00Z",
  }));
  const tables: Record<string, unknown> = {
    workspace_members: { workspace_id: id, role: "owner" },
    leads,
    activity,
    outreach_drafts: drafts,
    is_founder: true,
  };
  await p.route("**/auth/v1/**", (r) =>
    r.fulfill({
      json: r.request().url().includes("/token")
        ? {
            user,
            access_token: "fake.access.token",
            token_type: "bearer",
            refresh_token: "fake",
            expires_in: 3600,
          }
        : user,
    }),
  );
  await p.route("**/rest/v1/**", (r) =>
    r.fulfill({ json: tables[new URL(r.request().url()).pathname.split("/").pop()!] ?? [] }),
  );
  await p.route("**/api/**", (r) =>
    r.fulfill({ json: { history: [], rows: [], usage: [], providers: [], regions: [] } }),
  );

  await p.goto("/");
  await p.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await p.locator("[autocomplete=username]").fill(user.email);
  await p.locator("[autocomplete=current-password]").fill("fixture-only");
  await p.locator(".auth-submit").click();
  await expect(p.getByRole("button", { name: "Refresh workspace" })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
    await p.setViewportSize({ width, height: 960 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  await p.getByRole("button", { name: "Collapse sidebar" }).press("Enter");
  await p.getByRole("button", { name: "Expand sidebar" }).press("Enter");
  const records = p.locator(".crm-scroll tbody");
  await expect(records).toContainText("Northstar Learning");
  await expect(records).not.toContainText("Vertex Systems");
  await p.locator(".rail").getByRole("button", { name: "Companies" }).click();
  await expect(records.locator("tr").filter({hasText:"Vertex Systems"})).toContainText("Expired · 2026-05-31");
  await p.locator(".rail").getByRole("button", { name: "Home", exact:true }).click();
  const search = p.getByLabel("Search records");
  await search.fill("Northstar");
  await expect(p.locator(".crm-scroll tbody tr")).toHaveCount(1);
  const downloading = p.waitForEvent("download");
  await p.locator(".queue-title").getByRole("button", { name: "Export" }).click();
  const csv = await downloading;
  expect(csv.suggestedFilename()).toMatch(/^opportunities-.*\.csv$/);
  await search.clear();
  await p.locator(".crm-scroll th button").filter({ hasText: "Fit" }).click();
  await expect(p.locator(".crm-scroll tbody tr").first()).toContainText("Aspen College");
  await search.fill("Northstar");
  const company = p.locator(".crm-name button:last-child").first();
  await company.click();
  await p.locator(".profile-tabs button").filter({ hasText: "Qualification" }).click();
  await expect(p.locator(".crm-profile meter")).toHaveCount(7);
  await p.locator(".profile-tabs button").filter({ hasText: "Research" }).click();
  await expect(p.locator(".crm-profile")).toContainText("The organization published a request");
  await p.locator(".profile-tabs button").filter({ hasText: "Contacts" }).click();
  await expect(p.locator(".crm-profile")).toContainText("Mailbox ownership unconfirmed");
  await p.keyboard.press("Escape");
  await expect(search).toHaveValue("Northstar");
  await expect(company).toBeFocused();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.getByRole("button", { name: "Open navigation" }).click();
  await p.locator('nav[aria-label="All pages"] button').filter({ hasText: "Outreach" }).first().click();
  await p.getByLabel("Search drafts").fill("Cedar");
  await expect(p.locator(".review-items button")).toHaveCount(1);
  await expect(p.locator(".review-workspace .draft-card")).toContainText(
    "A question about Cedar Health",
  );
  await p.getByLabel("Search drafts").fill("unknown test company");
  await expect(p.getByText("No drafts match these filters.")).toBeVisible();
});
