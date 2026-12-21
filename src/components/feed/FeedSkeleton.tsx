import { Logo } from "@/components/Logo";

export function FeedSkeleton() {
  return (
    <div className="min-h-dvh bg-fa-canvas text-fa-primary">
      <header className="sticky top-0 z-30 border-b border-fa-border bg-[var(--fa-header)]">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <Logo size="md" href={null} />
          <div className="hidden h-10 flex-1 animate-pulse rounded-full border border-fa-border bg-fa-input sm:block" />
          <div className="ml-auto flex items-center gap-2">
            <div className="h-9 w-24 animate-pulse rounded-full bg-fa-muted-bg" />
            <div className="h-9 w-9 animate-pulse rounded-lg bg-fa-muted-bg" />
            <div className="h-9 w-9 animate-pulse rounded-lg bg-fa-accent/40" />
          </div>
        </div>
      </header>

      <div className="border-b border-fa-border bg-fa-canvas">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2">
          {["All", "", "", ""].map((_, i) => (
            <div key={i} className="h-8 w-16 animate-pulse rounded-full bg-fa-surface" />
          ))}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="animate-pulse space-y-3 rounded-2xl border border-fa-border bg-fa-surface p-4"
            >
              <div className="flex gap-2">
                <div className="h-4 w-20 rounded bg-fa-chip" />
                <div className="h-4 w-12 rounded bg-fa-chip" />
              </div>
              <div className="h-4 w-3/4 rounded bg-fa-chip" />
              <div className="h-3 w-full rounded bg-fa-muted-bg" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
