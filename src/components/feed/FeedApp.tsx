"use client";

import { useState, useCallback, useEffect, useMemo, useTransition } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { ItemCard } from "@/components/feed/ItemCard";
import { categoryAccentStyle, getCategoryMeta } from "@/lib/categoryMeta";
import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery, useMutation, usePreloadedQuery, Preloaded } from "convex/react";
import { api } from "../../../convex/_generated/api";
import dynamic from "next/dynamic";
import { track, EVENTS, urlHost } from "@/lib/analytics";
import { SiteFooter } from "@/components/SiteFooter";
import { Logo } from "@/components/Logo";
import { isLikelyUrl } from "@/lib/inputMode";
import { messageFromSaveError, prepareSaveUrl } from "@/lib/saveUrl";

const DetailModal = dynamic(
  () => import("@/components/feed/DetailModal").then((m) => ({ default: m.DetailModal })),
  { ssr: false },
);

// ─── Types ────────────────────────────────────────────────────────────────────

type TabValue = string;

// ─── URL input form ───────────────────────────────────────────────────────────

function UrlInput({
  searchQuery,
  onSearchChange,
}: {
  searchQuery: string;
  onSearchChange: (value: string) => void;
}) {
  const [value, setValue] = useState(searchQuery);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "duplicate" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const saveItem = useMutation(api.items.save);
  const urlMode = isLikelyUrl(value);

  const handleChange = (nextValue: string) => {
    setValue(nextValue);
    setErrorMsg("");
    setStatus((current) => (current === "loading" ? current : "idle"));
    if (!isLikelyUrl(nextValue)) {
      onSearchChange(nextValue);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;

    if (!isLikelyUrl(trimmed)) {
      onSearchChange(trimmed);
      return;
    }

    const prepared = prepareSaveUrl(trimmed);
    if (!prepared.ok) {
      track(EVENTS.LINK_SAVE_FAILED, {
        platform: prepared.platform ?? "other",
        url_host: urlHost(trimmed),
        error_message: prepared.message,
      });
      setStatus("error");
      setErrorMsg(prepared.message);
      return;
    }

    track(EVENTS.LINK_SAVE_SUBMITTED, {
      platform: prepared.platform,
      url_host: urlHost(prepared.url),
    });

    setStatus("loading");
    setErrorMsg("");

    try {
      const result = await saveItem({ url: prepared.url });
      track(EVENTS.LINK_SAVE_SUCCEEDED, {
        platform: prepared.platform,
        url_host: urlHost(prepared.url),
        item_id: String(result.id),
        already_saved: result.alreadySaved,
        reused: result.reused,
      });
      setStatus(result.alreadySaved ? "duplicate" : "success");
      setValue("");
      onSearchChange("");
      setTimeout(() => setStatus("idle"), 2500);
    } catch (err: unknown) {
      const msg = messageFromSaveError(err);
      track(EVENTS.LINK_SAVE_FAILED, {
        platform: prepared.platform,
        url_host: urlHost(prepared.url),
        error_message: msg,
      });
      setStatus("error");
      setErrorMsg(msg);
    }
  };

  const savedState = status === "success" || status === "duplicate";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            type="text"
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Paste a link or search saved items…"
            disabled={status === "loading"}
            className="w-full bg-fa-input border border-fa-line rounded-lg px-4 py-2.5 text-sm text-fa-primary placeholder-fa-placeholder outline-none focus:border-fa-ring transition-colors disabled:opacity-50 font-mono"
          />
        </div>
        <button
          type="submit"
          disabled={status === "loading" || (!savedState && !value.trim())}
          className={`flex-shrink-0 px-4 py-2.5 rounded-lg text-sm font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
            savedState
              ? "bg-fa-success-soft text-fa-success border border-fa-success"
              : status === "error"
              ? "bg-fa-danger-soft text-fa-danger border border-fa-danger"
              : "bg-fa-btn-bg text-fa-btn-fg hover:bg-fa-btn-hover"
          }`}
        >
          {status === "loading"
            ? "Saving…"
            : status === "duplicate"
            ? "Already saved"
            : status === "success"
            ? "✓ Saved"
            : status === "error"
            ? "Error"
            : urlMode
            ? "Save"
            : "Search"}
        </button>
      </div>

      {status === "error" && errorMsg && (
        <p role="alert" className="text-xs text-fa-danger">{errorMsg}</p>
      )}
    </form>
  );
}

// ─── Category tabs ────────────────────────────────────────────────────────────

function CategoryTabs({
  active,
  counts,
  tabs,
  onChange,
}: {
  active: string;
  counts: Record<string, number>;
  tabs: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
      {tabs.map(({ value, label }) => {
        const isActive = active === value;
        const meta = value !== "all" ? getCategoryMeta(value) : undefined;
        const count = value === "all" ? counts._total : counts[value];
        return (
          <button
            key={value}
            onClick={() => onChange(value)}
            style={isActive && meta ? categoryAccentStyle(meta) : undefined}
            className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              isActive && meta
                ? "bg-fa-input border cat-accent-text cat-accent-border-all"
                : isActive
                ? "bg-fa-input border border-fa-strong"
                : "text-fa-subtle hover:text-fa-muted hover:bg-fa-elevated border border-transparent"
            }`}
          >
            {label}
            {count !== undefined && count > 0 && (
              <span className={`text-[10px] font-mono px-1 py-0.5 rounded ${isActive ? "bg-fa-count-active" : "bg-fa-muted-bg text-fa-faint"}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── Skeleton card ────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="bg-fa-surface border border-fa-border-soft border-l-4 border-l-fa-line rounded-lg p-4 space-y-3 animate-pulse">
      <div className="flex gap-2">
        <div className="h-4 w-12 bg-fa-chip rounded" />
        <div className="h-4 w-16 bg-fa-chip rounded" />
      </div>
      <div className="space-y-2">
        <div className="h-3.5 w-3/4 bg-fa-chip rounded" />
        <div className="h-3 w-1/2 bg-fa-muted-bg rounded" />
        <div className="h-3 w-5/6 bg-fa-muted-bg rounded" />
      </div>
      <div className="h-7 w-28 bg-fa-muted-bg rounded" />
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState({
  category,
  archiveView,
}: {
  category: TabValue;
  archiveView: boolean;
}) {
  if (archiveView) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
        <p className="text-3xl mb-3 opacity-40">📦</p>
        <p className="text-sm text-fa-faint">Nothing archived yet</p>
      </div>
    );
  }
  return (
    <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
      <p className="text-3xl mb-3 opacity-40">
        {category === "food"
          ? "🍜"
          : category === "recipe"
          ? "📋"
          : category === "fitness"
          ? "💪"
          : category === "how-to"
          ? "📖"
          : category === "video-analysis"
          ? "🎬"
          : category === "travel"
          ? "🧭"
          : "📂"}
      </p>
      <p className="text-sm text-fa-faint">
        {category === "all"
          ? "No items yet — paste a link above to get started"
          : `No ${getCategoryMeta(category).label} items yet`}
      </p>
    </div>
  );
}

// ─── Sign out button ──────────────────────────────────────────────────────────

function SignOutButton() {
  const { signOut } = useAuthActions();
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const handleSignOut = async () => {
    setLoading(true);
    await signOut();
    router.push("/login");
  };

  return (
    <button
      onClick={handleSignOut}
      disabled={loading}
      className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs text-fa-subtle hover:text-fa-muted hover:bg-fa-elevated border border-transparent transition-all disabled:opacity-40"
    >
      {loading ? "Logging out…" : "Logout"}
    </button>
  );
}

// ─── Main FeedApp ─────────────────────────────────────────────────────────────

type FeedAppProps = {
  preloadedItems: Preloaded<typeof api.items.list>;
  preloadedCategories: Preloaded<typeof api.adminCategories.listCategories>;
};

export function FeedApp({ preloadedItems, preloadedCategories }: FeedAppProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");

  const activeCategory = (searchParams.get("category") as TabValue | null) ?? "all";
  const searchQuery = searchParams.get("q") ?? "";
  const archiveView = searchParams.get("view") === "archive";

  // Feed view without search is SSR-preloaded. Archive and search use live queries.
  const feedItems = usePreloadedQuery(preloadedItems);
  const liveItems = useQuery(
    api.items.list,
    archiveView || searchQuery
      ? {
          view: archiveView ? "archive" : "feed",
          ...(searchQuery ? { q: searchQuery } : {}),
        }
      : "skip",
  );
  const allItems = useMemo(
    () => (archiveView || searchQuery ? (liveItems ?? []) : feedItems),
    [archiveView, feedItems, liveItems, searchQuery],
  );
  const loading = (archiveView || !!searchQuery) && liveItems === undefined;

  const categories = usePreloadedQuery(preloadedCategories);
  const tabs: { value: string; label: string }[] = [
    { value: "all", label: "All" },
    ...categories.map((c) => ({ value: c.slug, label: c.label })),
  ];

  const activeItemId = searchParams.get("item");
  const activeItem = activeItemId ? allItems.find((i) => i.id === activeItemId) ?? null : null;

  const openItem = useCallback(
    (id: string) => {
      const item = allItems.find((i) => i.id === id);
      if (item) {
        const ed = (item.extracted_data ?? {}) as Record<string, unknown>;
        const itemName =
          (ed.title as string | undefined) ??
          (ed.name as string | undefined) ??
          urlHost(item.source_url);
        track(EVENTS.ITEM_VIEWED, {
          item_id: id,
          item_name: itemName,
          category: item.category,
          platform: item.platform,
        });
      }
      const params = new URLSearchParams(searchParams.toString());
      params.set("item", id);
      // Same-page query updates still count as navigations; keep the feed scroll.
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [searchParams, router, pathname, allItems],
  );

  const updateParam = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null || value === "" || value === "all") {
          params.delete(key);
        } else {
          params.set(key, value);
        }
      }
      const qs = params.toString();
      startTransition(() => {
        router.push(`${pathname}${qs ? `?${qs}` : ""}`);
      });
    },
    [searchParams, router, pathname],
  );

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (searchInput === searchQuery) return;

    const timer = window.setTimeout(() => {
      updateParam({ q: searchInput || null });
      if (searchInput.trim().length > 0) {
        track(EVENTS.SEARCH_PERFORMED, {
          query_length: searchInput.trim().length,
          result_count: allItems.length,
        });
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [allItems.length, searchInput, searchQuery, updateParam]);

  const handleSearch = useCallback((value: string) => {
    setSearchInput(value);
  }, []);

  // Backend search narrows by q; category remains an instant client filter.
  const filteredItems = allItems.filter((item) => {
    if (activeCategory !== "all" && item.category !== activeCategory) return false;
    return true;
  });

  // Category counts for tabs
  const counts: Record<string, number> = {
    _total: allItems.length,
  };
  for (const item of allItems) {
    counts[item.category] = (counts[item.category] ?? 0) + 1;
  }

  return (
    <div className="min-h-dvh bg-fa-canvas text-fa-primary">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-fa-border bg-fa-canvas/95 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-4 py-3">
          {/* Top row: logo + nav + sign out */}
          <div className="flex items-center gap-3">
            <Logo size="md" className="flex-shrink-0" />

            {/* Desktop URL input — hidden on mobile */}
            <div className="hidden sm:block flex-1 relative">
              <UrlInput searchQuery={searchQuery} onSearchChange={handleSearch} />
            </div>

            {/* Nav links + sign out — pushed to right */}
            <div className="ml-auto flex items-center gap-1">
              <a
                href="/dashboard"
                className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs text-fa-subtle hover:text-fa-muted hover:bg-fa-elevated border border-transparent transition-all"
              >
                Stats
              </a>
              <a
                href="/share"
                className="flex-shrink-0 px-3 py-1.5 rounded-lg text-xs text-fa-subtle hover:text-fa-muted hover:bg-fa-elevated border border-transparent transition-all"
              >
                Share
              </a>
              <SignOutButton />
            </div>
          </div>

          {/* Mobile URL input — shown below top row on mobile only */}
          <div className="sm:hidden mt-2">
            <UrlInput searchQuery={searchQuery} onSearchChange={handleSearch} />
          </div>
        </div>
      </header>

      {/* Filters row */}
      <div className="sm:sticky sm:top-[57px] z-20 bg-fa-canvas/95 backdrop-blur-sm border-b border-fa-border">
        <div className="max-w-5xl mx-auto px-4 py-2 flex flex-wrap items-center gap-2">
          {/* Category tabs */}
          <div className="flex-1 min-w-0">
            <CategoryTabs
              active={activeCategory}
              counts={counts}
              tabs={tabs}
              onChange={(v) => {
                track(EVENTS.CATEGORY_TAB_CHANGED, { from: activeCategory, to: v });
                updateParam({ category: v === "all" ? null : v });
              }}
            />
          </div>

          {/* Feed vs archive + count (single pill) */}
          <div className="flex items-center rounded-lg border border-fa-line bg-fa-surface p-0.5 flex-shrink-0 gap-0.5">
            <button
              type="button"
              onClick={() => {
                track(EVENTS.VIEW_TOGGLED, { to: "feed", from: archiveView ? "archive" : "feed" });
                updateParam({ view: null });
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                !archiveView ? "bg-fa-pill-active text-fa-primary" : "text-fa-subtle hover:text-fa-muted"
              }`}
            >
              Feed
            </button>
            <button
              type="button"
              onClick={() => {
                track(EVENTS.VIEW_TOGGLED, { to: "archive", from: archiveView ? "archive" : "feed" });
                updateParam({ view: "archive" });
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                archiveView ? "bg-fa-pill-active text-fa-primary" : "text-fa-subtle hover:text-fa-muted"
              }`}
            >
              Archive
            </button>
            {!loading && (
              <span
                className="flex items-center min-w-[1.75rem] justify-center pl-2 pr-1.5 ml-0.5 border-l border-fa-line text-[11px] text-fa-faint font-mono tabular-nums"
                aria-live="polite"
                aria-label={`${filteredItems.length} items`}
              >
                {filteredItems.length}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Feed */}
      <main className="max-w-5xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
          ) : filteredItems.length === 0 ? (
            <EmptyState category={activeCategory} archiveView={archiveView} />
          ) : (
            filteredItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                categories={categories.map((c) => ({ slug: c.slug, label: c.label }))}
                onCardClick={openItem}
              />
            ))
          )}
        </div>
      </main>
      <SiteFooter showAuthLinks={false} />
      {activeItem && (
        <DetailModal
          key={activeItem.id}
          item={activeItem}
          categories={categories.map((c) => ({ slug: c.slug, label: c.label }))}
        />
      )}
    </div>
  );
}
