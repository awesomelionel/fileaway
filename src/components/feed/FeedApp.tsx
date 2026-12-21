"use client";

import { useState, useCallback, useEffect, useMemo, useRef, useTransition } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { ItemCard } from "@/components/feed/ItemCard";
import { getCategoryMeta } from "@/lib/categoryMeta";
import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery, useMutation, usePreloadedQuery, Preloaded } from "convex/react";
import { api } from "../../../convex/_generated/api";
import dynamic from "next/dynamic";
import { track, EVENTS, urlHost } from "@/lib/analytics";
import { SiteFooter } from "@/components/SiteFooter";
import { Logo } from "@/components/Logo";
import { extractFirstUrl, isLikelyUrl } from "@/lib/inputMode";
import { messageFromSaveError, prepareSaveUrl } from "@/lib/saveUrl";
import { useTheme } from "@/components/ThemeProvider";
import { useToast } from "@/components/Toast";
import { avatarInitials } from "@/lib/itemDisplay";
import type { Id } from "../../../convex/_generated/dataModel";

const DetailModal = dynamic(
  () => import("@/components/feed/DetailModal").then((m) => ({ default: m.DetailModal })),
  { ssr: false },
);

type TabValue = string;

const DISPLAY_LABELS: Record<string, string> = {
  food: "Food Spots",
  recipe: "Recipes",
  fitness: "Workouts",
  "how-to": "How-to",
  "video-analysis": "Video",
  travel: "Travel",
  other: "Other",
};

function categoryDisplayLabel(slug: string, fallback: string) {
  return DISPLAY_LABELS[slug] ?? fallback;
}

function UrlInput({
  value,
  onValueChange,
  onSearchChange,
  onSavedItem,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  onSavedItem: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "duplicate" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const saveItem = useMutation(api.items.save);
  const urlMode = isLikelyUrl(value);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleChange = (nextValue: string) => {
    onValueChange(nextValue);
    setErrorMsg("");
    setStatus((current) => (current === "loading" ? current : "idle"));
    if (!isLikelyUrl(nextValue)) {
      onSearchChange(nextValue);
    }
  };

  const saveUrl = async (raw: string) => {
    const extracted = extractFirstUrl(raw) ?? raw.trim();
    const prepared = prepareSaveUrl(extracted);
    if (!prepared.ok) {
      track(EVENTS.LINK_SAVE_FAILED, {
        platform: prepared.platform ?? "other",
        url_host: urlHost(extracted),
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
      onValueChange("");
      onSearchChange("");
      if (result.alreadySaved) {
        setStatus("duplicate");
        onSavedItem(String(result.id));
      } else {
        setStatus("success");
      }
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;

    if (!isLikelyUrl(trimmed)) {
      onSearchChange(trimmed);
      return;
    }

    await saveUrl(trimmed);
  };

  const handlePasteClick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return;
      onValueChange(text);
      if (isLikelyUrl(text)) {
        await saveUrl(text);
      } else {
        onSearchChange(text);
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-1">
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fa-faint">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3-3" />
            </svg>
          </span>
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Paste a link or search saved items…"
            disabled={status === "loading"}
            className="h-10 w-full rounded-full border border-fa-border bg-fa-input pl-9 pr-14 text-sm text-fa-primary placeholder:text-fa-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fa-accent/40 disabled:opacity-50"
          />
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-fa-border bg-fa-surface px-1.5 py-0.5 text-[10px] font-medium text-fa-faint sm:inline">
            ⌘K
          </kbd>
        </div>
        <button
          type="button"
          onClick={() => void handlePasteClick()}
          className="inline-flex h-10 shrink-0 items-center rounded-full border border-fa-border bg-fa-surface px-3 text-xs font-medium text-fa-secondary sm:hidden"
        >
          Paste
        </button>
        <button type="submit" className="sr-only">
          {urlMode ? "Save" : "Search"}
        </button>
      </div>

      {status === "error" && errorMsg && (
        <p role="alert" className="px-1 text-xs text-fa-danger">{errorMsg}</p>
      )}
      {status === "success" && (
        <p className="px-1 text-xs text-fa-success">Saved</p>
      )}
    </form>
  );
}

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
    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
      {tabs.map(({ value, label }) => {
        const isActive = active === value;
        const meta = value !== "all" ? getCategoryMeta(value) : undefined;
        const count = value === "all" ? counts._total : counts[value];
        return (
          <button
            key={value}
            type="button"
            onClick={() => onChange(value)}
            className={`flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
              isActive
                ? "bg-fa-primary text-fa-surface"
                : "text-fa-muted hover:bg-fa-elevated hover:text-fa-primary"
            }`}
          >
            {meta ? (
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: isActive ? "currentColor" : meta.color }}
              />
            ) : null}
            {label}
            {count !== undefined && count > 0 && (
              <span className={`tabular-nums ${isActive ? "opacity-80" : "text-fa-faint"}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-2xl border border-fa-border bg-fa-surface p-4 space-y-3">
      <div className="flex gap-2">
        <div className="h-4 w-20 rounded bg-fa-chip" />
        <div className="h-4 w-12 rounded bg-fa-chip" />
      </div>
      <div className="space-y-2">
        <div className="h-4 w-3/4 rounded bg-fa-chip" />
        <div className="h-3 w-full rounded bg-fa-muted-bg" />
      </div>
    </div>
  );
}

function EmptyState({
  category,
  archiveView,
  searchQuery,
  onClearSearch,
}: {
  category: TabValue;
  archiveView: boolean;
  searchQuery: string;
  onClearSearch: () => void;
}) {
  if (searchQuery.trim()) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
        <p className="text-sm text-fa-muted">
          No matches for <span className="font-medium text-fa-primary">“{searchQuery.trim()}”</span>
        </p>
        <button
          type="button"
          onClick={onClearSearch}
          className="mt-3 rounded-full border border-fa-border px-3 py-1.5 text-xs font-medium text-fa-secondary hover:bg-fa-elevated"
        >
          Clear search
        </button>
      </div>
    );
  }
  if (archiveView) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
        <p className="text-sm text-fa-muted">Nothing archived yet</p>
      </div>
    );
  }
  return (
    <div className="col-span-full flex flex-col items-center justify-center py-16 text-center">
      <p className="text-sm text-fa-muted">
        {category === "all"
          ? "No items yet — paste a link above to get started"
          : `No ${getCategoryMeta(category).label} items yet`}
      </p>
    </div>
  );
}

function AccountMenu() {
  const { signOut } = useAuthActions();
  const router = useRouter();
  const viewer = useQuery(api.users.viewer);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const initials = avatarInitials(viewer?.email);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSignOut = async () => {
    setLoading(true);
    await signOut();
    router.push("/login");
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-fa-accent text-xs font-semibold text-white"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        {initials}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-2 w-44 overflow-hidden rounded-xl border border-fa-border bg-fa-surface py-1 shadow-fa-soft"
        >
          {viewer?.email ? (
            <p className="truncate px-3 py-2 text-[11px] text-fa-muted">{viewer.email}</p>
          ) : null}
          <a href="/dashboard" role="menuitem" className="block px-3 py-2 text-sm text-fa-primary hover:bg-fa-elevated">
            Stats
          </a>
          <a href="/share" role="menuitem" className="block px-3 py-2 text-sm text-fa-primary hover:bg-fa-elevated">
            Share
          </a>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handleSignOut()}
            disabled={loading}
            className="block w-full px-3 py-2 text-left text-sm text-fa-primary hover:bg-fa-elevated disabled:opacity-40"
          >
            {loading ? "Logging out…" : "Logout"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ThemeToggle() {
  const { resolved, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated hover:text-fa-primary"
      aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {resolved === "dark" ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z" />
        </svg>
      )}
    </button>
  );
}

type FeedAppProps = {
  preloadedItems: Preloaded<typeof api.items.list>;
  preloadedCategories: Preloaded<typeof api.adminCategories.listCategories>;
};

export function FeedApp({ preloadedItems, preloadedCategories }: FeedAppProps) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [searchInput, setSearchInput] = useState(searchParams.get("q") ?? "");
  const [omnibarValue, setOmnibarValue] = useState(searchParams.get("q") ?? "");
  const setArchived = useMutation(api.items.setArchived);

  const activeCategory = (searchParams.get("category") as TabValue | null) ?? "all";
  const searchQuery = searchParams.get("q") ?? "";
  const archiveView = searchParams.get("view") === "archive";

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
    ...categories.map((c) => ({
      value: c.slug,
      label: categoryDisplayLabel(c.slug, c.label),
    })),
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
        router.push(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
      });
    },
    [searchParams, router, pathname],
  );

  const [syncedQuery, setSyncedQuery] = useState(searchQuery);
  if (searchQuery !== syncedQuery) {
    setSyncedQuery(searchQuery);
    setSearchInput(searchQuery);
    setOmnibarValue((current) => (isLikelyUrl(current) ? current : searchQuery));
  }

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

  const filteredItems = allItems.filter((item) => {
    if (activeCategory !== "all" && item.category !== activeCategory) return false;
    return true;
  });

  const counts: Record<string, number> = {
    _total: allItems.length,
  };
  for (const item of allItems) {
    counts[item.category] = (counts[item.category] ?? 0) + 1;
  }

  const handleArchiveFromCard = async (id: string, archived: boolean) => {
    try {
      await setArchived({ id: id as Id<"savedItems">, archived });
      if (archived) {
        toast.show("Archived", {
          action: {
            label: "Undo",
            onClick: () => {
              void setArchived({ id: id as Id<"savedItems">, archived: false }).catch(() => {
                toast.show("Couldn't restore that item.", { tone: "error" });
              });
            },
          },
        });
      }
    } catch {
      toast.show(archived ? "Couldn't archive that item." : "Couldn't restore that item.", {
        tone: "error",
      });
    }
  };

  return (
    <div className="min-h-dvh bg-fa-canvas text-fa-primary">
      <header className="sticky top-0 z-30 border-b border-fa-border bg-[var(--fa-header)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo size="md" className="flex-shrink-0" />
            <div className="hidden min-w-0 flex-1 sm:block">
              <UrlInput
                value={omnibarValue}
                onValueChange={setOmnibarValue}
                onSearchChange={handleSearch}
                onSavedItem={openItem}
              />
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <div className="hidden items-center rounded-full border border-fa-border bg-fa-elevated p-0.5 sm:flex">
                <button
                  type="button"
                  onClick={() => {
                    track(EVENTS.VIEW_TOGGLED, { to: "feed", from: archiveView ? "archive" : "feed" });
                    updateParam({ view: null });
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    !archiveView ? "bg-fa-surface text-fa-primary shadow-sm" : "text-fa-muted"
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
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    archiveView ? "bg-fa-surface text-fa-primary shadow-sm" : "text-fa-muted"
                  }`}
                >
                  Archive
                </button>
              </div>
              <ThemeToggle />
              <AccountMenu />
            </div>
          </div>
          <div className="sm:hidden">
            <UrlInput
              value={omnibarValue}
              onValueChange={setOmnibarValue}
              onSearchChange={handleSearch}
              onSavedItem={openItem}
            />
          </div>
        </div>
      </header>

      <div className="sticky top-[57px] z-20 border-b border-fa-border bg-fa-canvas sm:top-[65px]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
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
          <div className="flex w-fit items-center rounded-full border border-fa-border bg-fa-elevated p-0.5 sm:hidden">
            <button
              type="button"
              onClick={() => updateParam({ view: null })}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                !archiveView ? "bg-fa-surface text-fa-primary" : "text-fa-muted"
              }`}
            >
              Feed
            </button>
            <button
              type="button"
              onClick={() => updateParam({ view: "archive" })}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                archiveView ? "bg-fa-surface text-fa-primary" : "text-fa-muted"
              }`}
            >
              Archive
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)
          ) : filteredItems.length === 0 ? (
            <EmptyState
              category={activeCategory}
              archiveView={archiveView}
              searchQuery={searchQuery}
              onClearSearch={() => {
                setSearchInput("");
                setOmnibarValue("");
                updateParam({ q: null });
              }}
            />
          ) : (
            filteredItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                categories={categories.map((c) => ({
                  slug: c.slug,
                  label: categoryDisplayLabel(c.slug, c.label),
                }))}
                onCardClick={openItem}
                onArchiveToggle={handleArchiveFromCard}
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
          categories={categories.map((c) => ({
            slug: c.slug,
            label: categoryDisplayLabel(c.slug, c.label),
          }))}
        />
      )}
    </div>
  );
}
