// Keep the original URL for review. Ignore tracking tags and fragments for duplicate detection.
export function sourceKey(value: string) {
  if (value.length > 2048 || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || !url.hostname.includes(".") || /(^|\.)(localhost|internal|local|home|lan)\.?$|^\d+\.\d+\.\d+\.\d+$|:/.test(url.hostname)) return null;
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
      if (/^(utm_.+|gclid|fbclid|msclkid)$/i.test(name)) url.searchParams.delete(name);
    }
    return url.href;
  } catch {
    return null;
  }
}

export function validDraft(value: unknown): value is { subject: string; body: string } {
  if (!value || typeof value !== "object" || !("subject" in value) || !("body" in value)) return false;
  const { subject, body } = value;
  if (typeof subject !== "string" || !subject.trim() || subject.length > 250 || /[\r\n]/.test(subject) ||
      typeof body !== "string" || body.length > 5000) return false;
  const words = body.trim().split(/\s+/).length;
  return words >= 70 && words <= 120;
}
export function sourceMentionsCompany(company: string, title: string, snippet: string, url: string) {
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const name = normalize(company);
  const host = sourceKey(url) ? new URL(url).hostname : "";
  return !!name && [title, snippet, host].some(field => (" " + normalize(field) + " ").includes(" " + name + " "));
}
