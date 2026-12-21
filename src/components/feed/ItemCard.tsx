"use client";

import { useState } from "react";
import Image from "next/image";
import type { SavedItemResponse, CategoryType } from "@/lib/api/types";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { track, EVENTS } from "@/lib/analytics";
import { formatWorkoutClipboard } from "@/lib/workoutClipboard";
import { categoryAccentStyle, getCategoryMeta } from "@/lib/categoryMeta";
import { safeMapsHref, safeUrl } from "@/lib/safeUrl";
import { messageFromSaveError } from "@/lib/saveUrl";
import { compactRelativeTime, itemChips, itemSummary, itemTitle } from "@/lib/itemDisplay";
import { PlatformIcon } from "@/components/feed/PlatformIcon";
import { useToast } from "@/components/Toast";

export { CATEGORY_META, getCategoryMeta } from "@/lib/categoryMeta";

function trackAction(item: SavedItemResponse, action: string, extra?: Record<string, unknown>) {
  track(EVENTS.ITEM_ACTION_TAKEN, {
    item_id: item.id,
    category: item.category,
    platform: item.platform,
    action,
    ...extra,
  });
}

function Thumbnail({ thumbnailUrl }: { thumbnailUrl: string }) {
  const src = safeUrl(thumbnailUrl);
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-fa-chip">
      <Image
        src={src}
        alt=""
        fill
        sizes="64px"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="object-cover"
        unoptimized
      />
    </div>
  );
}

interface ActionResult {
  success: boolean;
  label: string;
}

function useAction() {
  const [result, setResult] = useState<ActionResult | null>(null);
  const fire = (fn: () => void, label: string) => {
    fn();
    setResult({ success: true, label });
    setTimeout(() => setResult(null), 2000);
  };
  return { result, fire };
}

export function ActionButton({
  item,
  category,
  onCardClick,
  compact = false,
}: {
  item: SavedItemResponse;
  category: CategoryType;
  onCardClick?: (id: string) => void;
  compact?: boolean;
}) {
  const { result, fire } = useAction();
  const copyText = (text: string) => navigator.clipboard.writeText(text).catch(() => {});
  const base = compact
    ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-fa-muted hover:bg-fa-elevated hover:text-fa-primary sm:min-h-0 sm:h-8"
    : "inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium sm:min-h-10";

  if (result) {
    return (
      <button disabled className={`${base} text-fa-success`}>
        ✓ {result.label}
      </button>
    );
  }

  if (category === "food") {
    const address = (item.extracted_data?.address as string | undefined) ?? "";
    const name = (item.extracted_data?.name as string | undefined) ?? "";
    const place = `${name} ${address}`.trim();
    const built = `https://maps.google.com/?q=${encodeURIComponent(place)}`;
    const href = safeMapsHref({ url: built }) ? built : safeMapsHref({ query: place, name });
    if (!href) return null;
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.stopPropagation();
          trackAction(item, "open_in_maps");
        }}
        className={base}
      >
        Open in Maps
      </a>
    );
  }

  if (category === "recipe") {
    const ingredients = item.extracted_data?.ingredients as string[] | undefined;
    const text = ingredients
      ? `${item.extracted_data?.dish_name ?? "Recipe"}\n\n${ingredients.join("\n")}`
      : "";
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          trackAction(item, "copy_ingredients", { ingredient_count: ingredients?.length ?? 0 });
          fire(() => copyText(text), "Copied!");
        }}
        className={base}
      >
        Copy ingredients
      </button>
    );
  }

  if (category === "fitness") {
    const exercises = item.extracted_data?.exercises;
    const exerciseCount = Array.isArray(exercises) ? exercises.length : 0;
    const text = formatWorkoutClipboard(item.extracted_data);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          trackAction(item, "copy_workout", { exercise_count: exerciseCount });
          fire(() => copyText(text), "Copied!");
        }}
        className={base}
      >
        Copy workout
      </button>
    );
  }

  if (category === "how-to") {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          trackAction(item, "view_guide");
          onCardClick?.(item.id);
        }}
        className={base}
      >
        View guide
      </button>
    );
  }

  if (category === "travel") {
    const itinerary = item.extracted_data?.itinerary as
      | Array<{ google_maps_query?: string; google_maps_url?: string; name?: string }>
      | undefined;
    const mapsHref = itinerary
      ?.map((stop) =>
        safeMapsHref({
          url: stop.google_maps_url,
          query: stop.google_maps_query,
          name: stop.name,
        }),
      )
      .find((href): href is string => Boolean(href));
    if (mapsHref) {
      return (
        <a
          href={mapsHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            e.stopPropagation();
            trackAction(item, "open_in_maps");
          }}
          className={base}
        >
          Open in Maps
        </a>
      );
    }
  }

  const summary = item.extracted_data?.summary as string | undefined;
  const title = item.extracted_data?.title as string | undefined;
  const text = [title, summary].filter(Boolean).join("\n\n");
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        trackAction(item, "copy_summary");
        fire(() => copyText(text), "Copied!");
      }}
      className={base}
    >
      Copy summary
    </button>
  );
}

function CorrectionModal({
  item,
  categories,
  onClose,
}: {
  item: SavedItemResponse;
  categories?: { slug: string; label: string }[];
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryType>(item.category);
  const [status, setStatus] = useState<"idle" | "saving" | "done">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const saveCorrection = useMutation(api.items.saveCorrection);
  const reprocessWithCategory = useMutation(api.items.reprocessWithCategory);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setStatus("saving");
    try {
      const categoryChanged = selectedCategory !== item.category;
      await saveCorrection({
        id: item.id as Id<"savedItems">,
        note: note.trim(),
      });
      if (categoryChanged) {
        await reprocessWithCategory({
          id: item.id as Id<"savedItems">,
          category: selectedCategory,
        });
      }
      track(EVENTS.ITEM_CORRECTION_SUBMITTED, {
        item_id: item.id,
        original_category: item.category,
        corrected_category: selectedCategory,
        category_changed: categoryChanged,
        note_length: note.trim().length,
      });
      setStatus("done");
      setTimeout(onClose, 1200);
    } catch (err: unknown) {
      setStatus("idle");
      setErrorMsg(messageFromSaveError(err, "Failed to save. Please try again."));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-16 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-fa-border bg-fa-surface shadow-fa-soft">
        <div className="flex items-start justify-between border-b border-fa-border p-5">
          <div>
            <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-fa-muted">
              Report correction
            </p>
            <h2 className="text-sm font-semibold text-fa-primary">What&apos;s wrong with this?</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-4 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated sm:h-8 sm:w-8"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {status === "done" ? (
          <div className="p-5 text-center">
            <p className="text-sm font-medium text-fa-success">Thanks! We&apos;ll learn from this.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-fa-muted">
                Correct category
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value as CategoryType)}
                className="w-full rounded-lg border border-fa-border bg-fa-input px-3 py-2 text-sm text-fa-primary"
              >
                {(categories ?? []).map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label}
                    {cat.slug === item.category ? " (current)" : ""}
                  </option>
                ))}
              </select>
              {selectedCategory !== item.category ? (
                <p className="mt-1 text-[11px] text-fa-muted">
                  Changing category re-extracts this item so the details match.
                </p>
              ) : null}
            </div>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-fa-muted">
                What&apos;s wrong? <span className="text-fa-danger">*</span>
              </label>
              <textarea
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setErrorMsg("");
                }}
                placeholder="e.g. This is a recipe, not a fitness video."
                rows={3}
                maxLength={400}
                className="w-full resize-none rounded-lg border border-fa-border bg-fa-input px-3 py-2 text-sm text-fa-primary placeholder:text-fa-placeholder"
              />
            </div>
            {errorMsg && <p className="text-xs text-fa-danger">{errorMsg}</p>}
            <button
              type="submit"
              disabled={!note.trim() || status === "saving"}
              className="w-full rounded-lg bg-fa-btn-bg py-2 text-sm font-medium text-fa-btn-fg disabled:opacity-40"
            >
              {status === "saving" ? "Saving…" : "Submit correction"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

interface ItemCardProps {
  item: SavedItemResponse;
  categories?: { slug: string; label: string }[];
  onCardClick?: (id: string) => void;
  onArchiveToggle?: (id: string, archived: boolean) => Promise<void>;
}

export function ItemCard({ item, categories, onCardClick, onArchiveToggle }: ItemCardProps) {
  const [showCorrection, setShowCorrection] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");
  const retryItem = useMutation(api.items.retryItem);
  const toast = useToast();

  const meta = getCategoryMeta(item.category);
  const sourceHref = safeUrl(item.source_url, { allowHttp: true });
  const title = item.status === "done" ? itemTitle(item) : item.source_url;
  const summary = item.status === "done" ? itemSummary(item) : null;
  const chips = item.status === "done" ? itemChips(item) : [];
  const canOpen = Boolean(onCardClick && item.status === "done");

  const handleRetry = async () => {
    track(EVENTS.ITEM_RETRY_CLICKED, {
      item_id: item.id,
      platform: item.platform,
      category: item.category,
    });
    setRetryError("");
    setRetrying(true);
    try {
      await retryItem({ id: item.id as Id<"savedItems"> });
    } catch (err: unknown) {
      setRetryError(messageFromSaveError(err, "Couldn't retry this item. Try again."));
      toast.show("Couldn't retry this item.", { tone: "error" });
    } finally {
      setRetrying(false);
    }
  };

  const handleArchiveToggle = async () => {
    const nextArchived = !item.archived;
    setArchiving(true);
    try {
      if (onArchiveToggle) {
        await onArchiveToggle(item.id, nextArchived);
      }
      track(nextArchived ? EVENTS.ITEM_ARCHIVED : EVENTS.ITEM_RESTORED, {
        item_id: item.id,
        category: item.category,
        platform: item.platform,
      });
    } finally {
      setArchiving(false);
    }
  };

  const open = () => {
    if (canOpen) onCardClick?.(item.id);
  };

  return (
    <>
      <article
        className={`flex flex-col rounded-2xl border border-zinc-200 bg-fa-surface dark:border-zinc-800 ${
          canOpen ? "cursor-pointer hover:border-fa-strong" : ""
        }`}
        style={categoryAccentStyle(meta)}
        tabIndex={canOpen ? 0 : undefined}
        role={canOpen ? "button" : undefined}
        onClick={open}
        onKeyDown={(event) => {
          if (!canOpen) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            open();
          }
        }}
      >
        <div className="flex items-start justify-between gap-2 px-4 pt-3">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-fa-muted">
            <PlatformIcon platform={item.platform} />
            <span className="truncate">{item.author ?? item.platform}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">{compactRelativeTime(item.created_at)}</span>
          </div>
          <span className="cat-accent-bg cat-accent-text shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium">
            {meta.label}
          </span>
        </div>

        <div className="flex gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            {item.status === "pending" && (
              <p className="text-sm text-fa-muted">Queued for processing…</p>
            )}
            {item.status === "processing" && (
              <p className="text-sm text-fa-muted">AI is analyzing this link…</p>
            )}
            {item.status === "failed" && (
              <div className="space-y-2">
                <p className="text-sm text-fa-danger">
                  {item.failure_reason?.trim() || "Could not extract content"}
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleRetry();
                  }}
                  disabled={retrying}
                  className="min-h-[44px] rounded-lg border border-fa-danger/30 px-3 text-xs font-medium text-fa-danger sm:min-h-0 sm:py-1.5"
                >
                  {retrying ? "Retrying…" : "Retry"}
                </button>
                {retryError ? <p className="text-xs text-fa-danger">{retryError}</p> : null}
              </div>
            )}
            {item.status === "done" && (
              <>
                <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-fa-primary">
                  {title}
                </h2>
                {summary ? (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-fa-muted">{summary}</p>
                ) : null}
              </>
            )}
          </div>
          {item.status === "done" && item.thumbnail_url ? (
            <Thumbnail thumbnailUrl={item.thumbnail_url} />
          ) : null}
        </div>

        {chips.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 px-4 pb-3">
            {chips.map((chip) => (
              <span
                key={chip}
                className="rounded-md bg-fa-chip px-1.5 py-0.5 text-[10px] text-fa-muted"
              >
                {chip}
              </span>
            ))}
          </div>
        ) : null}

        {item.status === "done" ? (
          <div className="mt-auto flex items-center justify-between gap-2 border-t border-fa-border px-2 py-1.5">
            <div className="flex min-w-0 items-center">
              <ActionButton item={item} category={item.category} onCardClick={onCardClick} compact />
              {sourceHref ? (
                <a
                  href={sourceHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-xs font-medium text-fa-muted hover:bg-fa-elevated hover:text-fa-primary sm:min-h-0 sm:h-8"
                >
                  Open
                </a>
              ) : null}
            </div>
            <div className="flex items-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleArchiveToggle();
                }}
                disabled={archiving}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated hover:text-fa-primary disabled:opacity-40 sm:h-8 sm:w-8"
                aria-label={item.archived ? "Restore to feed" : "Archive"}
                title={item.archived ? "Restore" : "Archive"}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M4 7h16v3H4z" />
                  <path d="M6 10v8h12v-8" />
                  <path d="M10 14h4" />
                </svg>
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((openMenu) => !openMenu);
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated hover:text-fa-primary sm:h-8 sm:w-8"
                  aria-label="More actions"
                  aria-expanded={menuOpen}
                >
                  ···
                </button>
                {menuOpen ? (
                  <div
                    className="absolute bottom-full right-0 z-10 mb-1 w-40 overflow-hidden rounded-xl border border-fa-border bg-fa-surface py-1 shadow-fa-soft"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left text-xs text-fa-primary hover:bg-fa-elevated"
                      onClick={() => {
                        setMenuOpen(false);
                        onCardClick?.(item.id);
                      }}
                    >
                      Recategorize
                    </button>
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left text-xs text-fa-primary hover:bg-fa-elevated"
                      onClick={() => {
                        setMenuOpen(false);
                        setShowCorrection(true);
                      }}
                    >
                      Report correction
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-auto flex justify-end border-t border-fa-border px-2 py-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleArchiveToggle();
              }}
              disabled={archiving}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated sm:h-8 sm:w-8"
              aria-label={item.archived ? "Restore to feed" : "Archive"}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 7h16v3H4z" />
                <path d="M6 10v8h12v-8" />
                <path d="M10 14h4" />
              </svg>
            </button>
          </div>
        )}
      </article>

      {showCorrection && (
        <CorrectionModal item={item} categories={categories} onClose={() => setShowCorrection(false)} />
      )}
    </>
  );
}
