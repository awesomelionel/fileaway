/**
 * Allow only same-origin relative paths after login.
 * Rejects protocol-relative URLs, backslashes, and absolute URLs.
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value) return "/";
  const trimmed = value.trim();
  if (!trimmed.startsWith("/")) return "/";
  if (trimmed.startsWith("//")) return "/";
  if (trimmed.includes("\\")) return "/";
  if (/[\0\r\n]/.test(trimmed)) return "/";

  try {
    const parsed = new URL(trimmed, "http://fileaway.local");
    if (parsed.origin !== "http://fileaway.local") return "/";
    if (parsed.username || parsed.password) return "/";
    const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!path.startsWith("/") || path.startsWith("//")) return "/";
    if (path === "/login" || path.startsWith("/login?") || path.startsWith("/signup")) {
      return "/";
    }
    return path;
  } catch {
    return "/";
  }
}

export function loginHref(returnTo: string | null | undefined): string {
  const next = safeReturnPath(returnTo);
  if (next === "/") return "/login";
  return `/login?next=${encodeURIComponent(next)}`;
}
