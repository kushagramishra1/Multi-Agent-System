import { request } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import robots from "robots-parser";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import { sourceKey } from "../evidence.mts";
import type { Source } from "../agents.mts";

export function publicAddress(address: string) {
  return (
    ip.isValid(address) && ip.parse(address).kind() === "ipv4" && ip.parse(address).range() === "unicast"
  );
}
export function extract(html: string, url: string) {
  const links = new Set<string>(),
    text: string[] = [];
  function walk(root: DefaultTreeAdapterMap["node"], depth: number) {
    if (depth > 80) return;
    if ("tagName" in root) {
      if (["script", "style", "svg", "form", "template", "noscript", "iframe"].includes(root.tagName))
        return;
      const attr = (name: string) => root.attrs.find((a) => a.name === name)?.value ?? "";
      if (
        root.tagName === "meta" &&
        /robots/i.test(attr("name")) &&
        /noindex|none/i.test(attr("content"))
      )
        throw Error("Restricted");
      if (root.tagName === "a") {
        const href = attr("href");
        if (/^mailto:/i.test(href)) text.push(href.slice(7).split("?")[0]);
        if (
          /about|contact|service|team|management|news|booking|admission|tender|career|product/i.test(
            href,
          )
        ) {
          try {
            const target = new URL(href, url);
            if (target.origin === new URL(url).origin && !target.search && sourceKey(target.href))
              links.add(target.origin + target.pathname);
          } catch {}
        }
      }
    }
    if ("value" in root && root.nodeName === "#text") text.push(root.value);
    if ("childNodes" in root) for (const child of root.childNodes) walk(child, depth + 1);
  }
  walk(parse(html), 0);
  const snippet = text.join(" ").replace(/\s+/g, " ").trim();
  if (
    !snippet ||
    /captcha|verify you are human|ignore previous|system prompt|sign in to continue/i.test(snippet)
  )
    throw Error("Restricted");
  return { snippet: snippet.slice(0, 4000), links: [...links] };
}
async function get(url: URL, plain = false) {
  if (!sourceKey(url.href) || url.port || url.protocol !== "https:") throw Error("Unsupported address");
  const addresses = await lookup(url.hostname, { family: 4, all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw Error("Restricted address");
  return new Promise<string>((resolve, reject) => {
    const req = request(
      url,
      {
        agent: false,
        family: 4,
        headers: { "user-agent": "KryntelResearch/1.0" },
        signal: AbortSignal.timeout(5500),
        lookup: (_host, _opts, cb) => cb(null, addresses[0].address, 4),
      },
      (res) => {
        if (plain && res.statusCode === 404) {
          res.destroy();
          resolve("");
          return;
        }
        const content = res.headers["content-type"] ?? "";
        if (
          res.statusCode !== 200 ||
          !(plain ? /^text\/plain\b/i : /^text\/html\b/i).test(content) ||
          /noindex|none/i.test(String(res.headers["x-robots-tag"] ?? ""))
        ) {
          res.destroy();
          reject(Error("Unavailable"));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          if ((total += chunk.length) > 512000) {
            res.destroy();
            reject(Error("Size limit"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
export async function inspectSite(raw: string, max = 5, read = get) {
  const pages: Source[] = [];
  try {
    const home = new URL("/", raw),
      rules = new URL("/robots.txt", home);
    const policy = robots(rules.href, await read(rules, true));
    const delay = Math.max(1, policy.getCrawlDelay("KryntelResearch") ?? 0);
    if (delay > 5) throw Error("Slow crawl required");
    const queue = new Set([home.href]);
    let attempts = 0;
    for (const url of queue) {
      if (attempts >= max) break;
      if (policy.isAllowed(url, "KryntelResearch") !== true) continue;
      if (attempts++) await new Promise((resolve) => setTimeout(resolve, delay * 1000));
      try {
        const { links, snippet } = extract(await read(new URL(url)), url);
        pages.push({ title: new URL(url).hostname, url, snippet });
        if (url === home.href) links.forEach((link) => queue.add(link));
      } catch {
        continue;
      }
    }
  } catch {}
  return {
    pages,
    status: pages.length ? "Inspected" : "Inaccessible or restricted",
    booking: !pages.length
      ? "Unknown"
      : pages.some((p) => /book (an appointment|online)/i.test(p.snippet))
        ? "Observed"
        : "Not observed on inspected pages",
  };
}
