function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function withAt(handle: string): string {
  return handle.startsWith("@") ? handle : `@${handle}`;
}

function tiktokHandle(raw: Record<string, unknown> | null): string | null {
  const authorMeta = asRecord(raw?.authorMeta);
  return (
    asNonEmptyString(authorMeta?.nickName) ??
    asNonEmptyString(authorMeta?.uniqueId) ??
    asNonEmptyString(authorMeta?.name) ??
    asNonEmptyString(raw?.author)
  );
}

function instagramHandle(raw: Record<string, unknown> | null): string | null {
  return (
    asNonEmptyString(raw?.ownerUsername) ??
    asNonEmptyString(raw?.username) ??
    asNonEmptyString(asRecord(raw?.owner)?.username)
  );
}

function twitterHandle(raw: Record<string, unknown> | null): string | null {
  const xApi = asRecord(raw?.xApiResponse);
  const includes = asRecord(xApi?.includes);
  const users = Array.isArray(includes?.users) ? includes.users : [];
  for (const user of users) {
    const username = asNonEmptyString(asRecord(user)?.username);
    if (username) return username;
  }
  return (
    asNonEmptyString(raw?.username) ??
    asNonEmptyString(asRecord(raw?.user)?.username) ??
    asNonEmptyString(asRecord(raw?.author)?.username)
  );
}

function handleFromUrl(sourceUrl: string | undefined): string | null {
  if (!sourceUrl) return null;
  try {
    const parsed = new URL(sourceUrl);
    const host = parsed.hostname.replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (host.endsWith("tiktok.com") && parts[0]?.startsWith("@")) {
      return parts[0].slice(1);
    }
    if (
      (host.endsWith("twitter.com") || host.endsWith("x.com")) &&
      parts[0] &&
      parts[0] !== "i" &&
      parts[1] === "status"
    ) {
      return parts[0];
    }
  } catch {
    return null;
  }
  return null;
}

/** Creator handle from existing scrape metadata. Does not require a schema change. */
export function extractAuthorHandle(
  platform: string,
  rawContent: unknown,
  sourceUrl?: string,
): string | null {
  const raw = asRecord(rawContent);
  let handle: string | null = null;
  if (platform === "tiktok") handle = tiktokHandle(raw);
  else if (platform === "instagram") handle = instagramHandle(raw);
  else if (platform === "twitter") handle = twitterHandle(raw);
  if (!handle) handle = handleFromUrl(sourceUrl);
  return handle ? withAt(handle.replace(/^@/, "")) : null;
}
