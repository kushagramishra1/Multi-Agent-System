// Keep the original URL for review. Ignore tracking tags and fragments for duplicate detection.
export function sourceKey(value: string) {
  if (value.length > 2048 || !/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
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
