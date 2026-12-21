export function PlatformIcon({
  platform,
  className = "h-3.5 w-3.5",
}: {
  platform: string;
  className?: string;
}) {
  if (platform === "tiktok") {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M14.5 3c.4 2.6 1.9 4.4 4.5 4.7v2.6c-1.5 0-2.9-.5-4.1-1.3v6.6c0 3.4-2.7 6.1-6.1 6.1S2.7 19 2.7 15.6 5.4 9.5 8.8 9.5c.4 0 .8 0 1.2.1v2.8c-.4-.1-.8-.2-1.2-.2-1.8 0-3.3 1.5-3.3 3.4s1.5 3.4 3.3 3.4 3.3-1.5 3.3-3.4V3h2.4z" />
      </svg>
    );
  }
  if (platform === "instagram") {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === "twitter") {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M14.7 10.4 22 2h-2.2l-6.3 7.2L8.3 2H2.2l7.7 11.1L2.2 22h2.2l6.8-7.8L15.7 22h6.1l-7.1-11.6zm-2.4 2.8-.8-1.1L5.2 3.6h2.7l5.1 7.2.8 1.1 6.6 9.3h-2.7l-5.4-7.9z" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.6 3.6 5.5 3.6 8.5s-1.2 5.9-3.6 8.5c-2.4-2.6-3.6-5.5-3.6-8.5s1.2-5.9 3.6-8.5z" />
    </svg>
  );
}
