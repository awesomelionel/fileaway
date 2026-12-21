const TRAILING_PUNCTUATION = /[),.;:!?]+$/;

function stripUrl(candidate: string): string {
  return candidate.replace(TRAILING_PUNCTUATION, "");
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isBareDomain(value: string): boolean {
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(value);
}

/**
 * First http(s) URL or supported bare domain found in pasted share text.
 * TikTok/Instagram/X captions often include a title plus the link.
 */
export function extractFirstUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const httpMatches = trimmed.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  for (const match of httpMatches) {
    const candidate = stripUrl(match);
    if (isHttpUrl(candidate)) return candidate;
  }

  const tokens = trimmed.split(/\s+/);
  for (const token of tokens) {
    const candidate = stripUrl(token);
    if (isBareDomain(candidate) && !(candidate.includes("@") && !candidate.includes("/"))) {
      return candidate;
    }
  }

  return null;
}

export function isLikelyUrl(value: string): boolean {
  const extracted = extractFirstUrl(value);
  if (!extracted) return false;
  if (/^https?:\/\//i.test(extracted)) return isHttpUrl(extracted);
  return isBareDomain(extracted);
}

export function normalizeUrl(value: string): string {
  const extracted = extractFirstUrl(value) ?? value.trim();
  return /^https?:\/\//i.test(extracted) ? extracted : `https://${extracted}`;
}
