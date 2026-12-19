import { ProviderError } from "../providers.mts";
import { checkDomain } from "../domain-check.mts";
import { businessEmail } from "../contacts.mts";
import { sourceKey } from "../evidence.mts";

type Address = { email: string; source: string; inferred: boolean };
type Check = (email: string) => Promise<Record<string, unknown>>;
export async function reoon(email: string) {
  const query = new URLSearchParams({ email, key: process.env.REOON_API_KEY!, mode: "power" });
  const response = await fetch("https://emailverifier.reoon.com/api/v1/verify?" + query, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(16000),
  });
  if (!response.ok) throw new ProviderError(response.status, "Verification unavailable");
  return response.json() as Promise<Record<string, unknown>>;
}
export async function verify(address: Address, check?: Check, dns = checkDomain, now = Date.now()) {
  const email = address.email.trim().toLowerCase();
  function result(status: string, reason: string, provider = "local") {
    return {
      ...address,
      email,
      status,
      reason,
      provider,
      checkedAt: new Date(now).toISOString(),
      expires: new Date(now + (status === "VERIFIED" ? 7 : 1) * 86400000).toISOString(),
      confidence: status === "VERIFIED" ? "high" : "limited",
    };
  }
  if (address.inferred) return result("GUESSED", "Inferred address");
  if (!sourceKey(address.source)) return result("BLOCKED", "No public source");
  if (!businessEmail(email) || email.length > 254 || /^\.+|\.\.|\.@/.test(email))
    return result("INVALID", "Invalid business email");
  const domain = email.split("@")[1];
  if (/^(mailinator\.com|guerrillamail\.com|yopmail\.com|tempmail\.com)$/.test(domain))
    return result("BLOCKED", "Disposable domain");
  const mx = await dns(domain);
  if (mx !== "MX published") return result(mx === "MX unconfirmed" ? "UNKNOWN" : "INVALID", mx, "DNS");
  if (!check) return result("UNVERIFIED", "MX published. Configure a mailbox verifier.", "DNS");
  try {
    const r = await check(email);
    if (r.email !== email || r.verification_mode !== "power")
      return result("UNKNOWN", "Unexpected provider response", "Reoon");
    if (r.is_spamtrap || r.is_disposable || r.status === "disposable" || r.status === "spamtrap")
      return result("BLOCKED", "Unsafe address", "Reoon");
    if (r.is_catch_all || r.status === "catch_all")
      return result("CATCH_ALL", "Catch-all domain", "Reoon");
    if (
      r.status === "safe" &&
      r.is_deliverable === true &&
      r.is_safe_to_send === true &&
      r.is_catch_all === false &&
      r.is_disposable === false &&
      r.is_spamtrap === false &&
      r.is_disabled === false
    )
      return result("VERIFIED", "Power check passed", "Reoon");
    return result(
      ["invalid", "disabled"].includes(String(r.status))
        ? "INVALID"
        : r.status === "unknown"
          ? "UNKNOWN"
          : "RISKY",
      "Mailbox not cleared",
      "Reoon",
    );
  } catch {
    return result("UNKNOWN", "Provider or quota unavailable", "Reoon");
  }
}
export type Verification = Awaited<ReturnType<typeof verify>>;
