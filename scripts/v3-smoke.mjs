// Run manually only with confirmed free allowances. No application data or writes.
import env from "@next/env";
import { models, probe, modelId, searchOnce } from "../src/lib/v3/router.mts";
import { catalog } from "../src/lib/v3/config.mts";
env.loadEnvConfig(process.cwd());
for (const name of [...models, "Tavily", "Exa"]) {
  if (!catalog().some((p) => p.name === name && p.available)) {
    console.log(name, "skipped, check free confirmation and configuration");
    continue;
  }
  const usage = {};
  try {
    if (models.includes(name)) {
      await probe(name, usage);
      console.log(name, modelId(name), "valid JSON", usage.tokens ?? "unreported", "tokens");
    } else {
      const rows = await searchOnce(
        name,
        { query: "OpenStreetMap Foundation official website", limit: 1 },
        "Any market",
      );
      console.log(name, rows.length, "usable results");
    }
  } catch (e) {
    console.log(
      name,
      "failed",
      e.status ?? (e.message === "Invalid output" ? "schema" : "transport or response"),
    );
    process.exitCode = 1;
  }
}
