import { test, expect } from "@playwright/test";
test("V3 route rejects unauthenticated use", async ({ request }) => {
  const response = await request.post("/api/v3", { data: { action: "next" } });
  expect(response.status()).toBe(process.env.ENABLE_V3 === "true" ? 401 : 404);
});
if (process.env.ENABLE_V3 === "true") {
  for (const width of [390, 1440])
    test("campaign review and shortfall at " + width, async ({ page }) => {
      const id = "00000000-0000-4000-8000-000000000001";
      const user = {
        id,
        email: "test@example.invalid",
        app_metadata: {},
        user_metadata: {},
        aud: "authenticated",
        created_at: new Date().toISOString(),
      };
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/auth/v1/**", (r) =>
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
      await page.route("**/rest/v1/**", (r) =>
        r.fulfill({
          json: r.request().url().includes("workspace_members")
            ? { workspace_id: id, role: "owner" }
            : r.request().url().includes("is_founder")
              ? true
              : [],
        }),
      );
      const plan = {
        query: "Find 20 schools",
        name: "School campaign",
        count: 20,
        sector: "private",
        frequency: "once",
      };
      let saved = false;
      await page.route("**/api/v3", (r) => {
        const body = r.request().postDataJSON();
        if (body.action === "start") {
          expect(body.plan.count).toBe(12);
          saved = true;
        }
        if (body.action === "providers")
          return r.fulfill({
            json: {
              message: "",
              providers: [
                {
                  name: "Groq",
                  available: true,
                  configured: true,
                  model: "fixture-ai",
                  connection: "Last check passed",
                  today: 1,
                  month: 3,
                  daily: 5,
                  monthly: 50,
                },
              ],
            },
          });
        const reply =
          body.action === "plan"
            ? { plan, method: "Local rules" }
            : body.action === "settings"
              ? { providers: [], regions: [] }
              : body.action === "list"
                ? {
                    history: saved
                      ? [{ id, plan: { ...plan, count: 12 }, state: "active", created_at: "2026-12-19" }]
                      : [],
                    rows: [],
                    run: id,
                    usage: [],
                  }
                : { idle: true, run: id };
        return r.fulfill({ json: reply });
      });
      await page.goto("/");
      await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
      await page.locator('[autocomplete="username"]').fill(user.email);
      await page.locator('[autocomplete="current-password"]').fill("fixture-only");
      await page.locator(".auth-submit").click();
      await page.getByText("Run agents", { exact: true }).first().click();
      await page.getByLabel("What kind of clients are you looking for?").fill(plan.query);
      await page.getByRole("button", { name: "Preview campaign" }).click();
      await page.locator(".acquisition").getByLabel("Requested leads").fill("12");
      expect(saved).toBe(false);
      await page.locator(".acquisition").getByRole("button", { name: "Start discovery" }).click();
      await expect(page.getByText("0 of 12 requested leads qualified")).toBeVisible();
      if (width === 1440) {
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await page.getByText("Provider management", { exact: true }).click();
        await page.locator(".provider-panel").getByText("Groq", { exact: true }).click();
        await expect(page.getByText("fixture-ai")).toBeVisible();
        await expect(page.getByRole("button", { name: "Test connection" })).toBeEnabled();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}

test("central worker rejects an anonymous request", async ({ request }) => {
  const response = await request.post("/api/v3/worker", { data: { action: "dispatch" } });
  expect([401, 404]).toContain(response.status());
});
