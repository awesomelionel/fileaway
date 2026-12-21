"use client";

import type { SavedItemResponse } from "@/lib/api/types";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { FoodExtractModal } from "@/components/feed/foodExtract";
import { ActionButton } from "@/components/feed/ItemCard";
import { PlatformIcon } from "@/components/feed/PlatformIcon";
import { getCategoryMeta } from "@/lib/categoryMeta";
import { hrefWithoutItemParam } from "@/lib/itemQuery";
import { compactRelativeTime, detailStats, itemSummary, itemTitle } from "@/lib/itemDisplay";
import { safeMapsHref, safeUrl } from "@/lib/safeUrl";
import { messageFromSaveError } from "@/lib/saveUrl";
import { useToast } from "@/components/Toast";

// ─── Per-category detail renderers ───────────────────────────────────────────

interface Shot {
  timestamp: string;
  description: string;
  detail: string;
}

function RecipeDetail({ data }: { data: Record<string, unknown> }) {
  const dishName = data.dish_name as string | undefined;
  const ingredients = data.ingredients as string[] | undefined;
  const steps = data.steps as string[] | undefined;
  const prepTime = data.prep_time_minutes as number | undefined;
  const cookTime = data.cook_time_minutes as number | undefined;
  const servings = data.servings as number | undefined;

  return (
    <div className="space-y-4">
      {dishName ? <span className="sr-only">{dishName}</span> : null}
      <div className="sr-only">
        {prepTime !== undefined && <span>Prep {prepTime}m</span>}
        {cookTime !== undefined && cookTime > 0 && <span>Cook {cookTime}m</span>}
        {servings !== undefined && <span>Serves {servings}</span>}
      </div>
      {ingredients && ingredients.length > 0 && (
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Ingredients</p>
          <ul className="space-y-1">
            {ingredients.map((ing, i) => (
              <li key={i} className="text-sm text-fa-soft flex items-start gap-2">
                <span className="text-[#22c55e] mt-0.5 flex-shrink-0">·</span>
                {ing}
              </li>
            ))}
          </ul>
        </div>
      )}
      {steps && steps.length > 0 && (
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Steps</p>
          <div className="space-y-2">
            {steps.map((step, i) => (
              <div key={i} className="flex items-start gap-3 text-sm">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-[#22c55e20] border border-[#22c55e40] text-[#22c55e] text-[10px] font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <p className="text-fa-secondary leading-relaxed pt-0.5">{step}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function FitnessDetail({ data }: { data: Record<string, unknown> }) {
  const workoutName = data.workout_name as string | undefined;
  const exercises = data.exercises as Array<{ name: string; sets: number; reps: number | string }> | undefined;
  const muscleGroups = data.muscle_groups as string[] | undefined;
  const duration = data.duration_minutes as number | undefined;
  const difficulty = data.difficulty as string | undefined;
  const notes = data.notes as string | undefined;

  return (
    <div className="space-y-4">
      {workoutName ? <span className="sr-only">{workoutName}</span> : null}
      <div className="flex gap-3 flex-wrap">
        {duration !== undefined && <span className="text-xs text-[#3b82f6] bg-[#3b82f610] px-2 py-0.5 rounded font-mono">{duration}m</span>}
        {difficulty && <span className="text-xs text-fa-dim bg-fa-chip px-2 py-0.5 rounded">{difficulty}</span>}
      </div>
      {muscleGroups && muscleGroups.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {muscleGroups.map((g) => (
            <span key={g} className="text-xs text-[#3b82f6]/70 bg-[#3b82f608] border border-[#3b82f620] px-2 py-0.5 rounded">{g}</span>
          ))}
        </div>
      )}
      {exercises && exercises.length > 0 && (
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Exercises</p>
          <div className="space-y-1.5">
            {exercises.map((ex, i) => (
              <div key={i} className="flex items-center justify-between text-sm py-1 border-b border-fa-separator last:border-0">
                <span className="text-fa-mid">{ex.name}</span>
                <span className="text-[#3b82f6] font-mono text-xs">
                  {ex.sets > 1 ? `${ex.sets}×` : ""}{ex.reps}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {notes && <p className="text-xs text-fa-soft leading-relaxed italic border-l-2 border-[#3b82f6]/30 pl-3">{notes}</p>}
    </div>
  );
}

function HowToDetail({ data }: { data: Record<string, unknown> }) {
  const title = data.title as string | undefined;
  const summary = data.summary as string | undefined;
  const shots = data.shots as Shot[] | undefined;
  const takeaways = data.takeaways as string[] | undefined;
  const keyPoints = data.key_points as string[] | undefined;
  const steps = data.steps as string[] | undefined;

  if (shots && shots.length > 0) {
    return (
      <div className="space-y-5">
        {title ? <span className="sr-only">{title}</span> : null}

        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-3">Tutorial Beats</p>
          <div className="space-y-3">
            {shots.map((shot, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="flex-shrink-0 font-mono text-[10px] text-[#a855f7] bg-[#a855f710] border border-[#a855f730] px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap">
                  {shot.timestamp ?? "—"}
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-fa-primary leading-snug">{shot.description}</p>
                  <p className="text-xs text-fa-soft leading-relaxed">{shot.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {takeaways && takeaways.length > 0 && (
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Takeaways</p>
            <ul className="space-y-1.5">
              {takeaways.map((t, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="text-[#a855f7] flex-shrink-0 mt-0.5">✓</span>
                  <span className="text-fa-dim leading-relaxed">{t}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {keyPoints && keyPoints.length > 0 && (
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Key Points</p>
            <ul className="space-y-1.5">
              {keyPoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span className="text-[#a855f7] flex-shrink-0 mt-0.5">→</span>
                  <span className="text-fa-dim leading-relaxed">{pt}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {title ? <span className="sr-only">{title}</span> : null}
      {steps && steps.length > 0 && (
        <div className="space-y-3">
          {steps.map((step, i) => (
            <div key={i} className="flex items-start gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[#a855f720] border border-[#a855f740] text-[#a855f7] text-[11px] font-bold flex items-center justify-center">
                {i + 1}
              </span>
              <p className="text-sm text-fa-secondary leading-relaxed pt-0.5">{step}</p>
            </div>
          ))}
        </div>
      )}
      {!steps?.length && keyPoints && keyPoints.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle">Key Points</p>
          {keyPoints.map((pt, i) => (
            <div key={i} className="flex items-start gap-2 text-sm">
              <span className="text-[#a855f7] flex-shrink-0 mt-0.5">→</span>
              <span className="text-fa-dim">{pt}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function VideoAnalysisDetail({ data }: { data: Record<string, unknown> }) {
  const title = data.title as string | undefined;
  const summary = data.summary as string | undefined;
  const shots = data.shots as Shot[] | undefined;
  const takeaways = data.takeaways as string[] | undefined;
  const keyPoints = data.key_points as string[] | undefined;

  // If no shots, fall back to summary + key_points display
  if (!shots || shots.length === 0) {
    return (
      <div className="space-y-3">
        {title ? <span className="sr-only">{title}</span> : null}
        {keyPoints && keyPoints.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle">Key Points</p>
            {keyPoints.map((pt, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <span className="text-[#14b8a6] flex-shrink-0 mt-0.5">→</span>
                <span className="text-fa-dim">{pt}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {title ? <span className="sr-only">{title}</span> : null}

      {/* Storyboard */}
      <div>
        <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-3">Shot Breakdown</p>
        <div className="space-y-3">
          {shots.map((shot, i) => (
            <div key={i} className="flex items-start gap-3">
              <span className="flex-shrink-0 font-mono text-[10px] text-[#14b8a6] bg-[#14b8a610] border border-[#14b8a630] px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap">
                {shot.timestamp}
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-fa-primary leading-snug">{shot.description}</p>
                <p className="text-xs text-fa-soft leading-relaxed">{shot.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Takeaways */}
      {takeaways && takeaways.length > 0 && (
        <div>
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle mb-2">Takeaways</p>
          <ul className="space-y-1.5">
            {takeaways.map((t, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <span className="text-[#14b8a6] flex-shrink-0 mt-0.5">✓</span>
                <span className="text-fa-dim leading-relaxed">{t}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function TravelDetail({ data }: { data: Record<string, unknown> }) {
  const title = data.title as string | undefined;
  const summary = data.summary as string | undefined;
  const primaryLocation = data.primary_location as string | null | undefined;
  const itinerary = data.itinerary as
    | Array<{
        order?: number | string;
        timestamp?: string | null;
        name?: string;
        type?: string;
        location_text?: string;
        why_go?: string;
        what_you_see?: string;
        google_maps_query?: string;
        google_maps_url?: string;
        tips?: string[];
      }>
    | undefined;

  return (
    <div className="space-y-4">
      {title ? <span className="sr-only">{title}</span> : null}
      {primaryLocation && (
        <p className="text-sm text-fa-secondary-alt flex items-start gap-2">
          <span className="mt-0.5 flex-shrink-0">🗺️</span>
          <span>{primaryLocation}</span>
        </p>
      )}

      {itinerary && itinerary.length > 0 && (
        <div className="space-y-3">
          <p className="text-[10px] font-medium uppercase tracking-wider text-fa-subtle">Itinerary</p>
          <div className="space-y-3">
            {itinerary.map((stop, i) => {
              const mapsHref = safeMapsHref({
                url: stop.google_maps_url,
                query: stop.google_maps_query,
                name: stop.name,
              });
              return (
              <div key={i} className="border border-fa-separator rounded-lg p-3 bg-fa-elevated/40">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fa-primary leading-snug">
                      <span className="text-[#f59e0b] font-mono mr-2">
                        {(stop.order ?? i + 1).toString()}.
                      </span>
                      {stop.name ?? "Stop"}
                    </p>
                    <p className="text-xs text-fa-subtle mt-0.5">
                      {[stop.type, stop.location_text].filter(Boolean).join(" · ")}
                      {stop.timestamp ? ` · ${stop.timestamp}` : ""}
                    </p>
                  </div>
                  {mapsHref ? (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#f59e0b] border border-[#f59e0b30] bg-[#f59e0b12] px-2 py-1 rounded hover:bg-[#f59e0b20] transition-colors flex-shrink-0"
                    >
                      Maps ↗
                    </a>
                  ) : null}
                </div>

                {(stop.what_you_see || stop.why_go) && (
                  <div className="mt-2 space-y-1">
                    {stop.what_you_see && (
                      <p className="text-xs text-fa-soft leading-relaxed">
                        <span className="text-fa-faint">Seen: </span>
                        {stop.what_you_see}
                      </p>
                    )}
                    {stop.why_go && (
                      <p className="text-xs text-fa-soft leading-relaxed">
                        <span className="text-fa-faint">Why go: </span>
                        {stop.why_go}
                      </p>
                    )}
                  </div>
                )}

                {stop.tips && stop.tips.length > 0 && (
                  <div className="mt-2">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-fa-faint mb-1">
                      Tips
                    </p>
                    <ul className="space-y-1">
                      {stop.tips.slice(0, 5).map((t, idx) => (
                        <li key={idx} className="text-xs text-fa-dim flex items-start gap-2">
                          <span className="text-[#f59e0b] flex-shrink-0 mt-0.5">·</span>
                          <span className="leading-relaxed">{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function OtherDetail({ data }: { data: Record<string, unknown> }) {
  const title = data.title as string | undefined;
  const summary = data.summary as string | undefined;
  const topics = data.topics as string[] | undefined;

  return (
    <div className="space-y-3">
      {title ? <span className="sr-only">{title}</span> : null}
      {topics && topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {topics.map((t) => (
            <span key={t} className="text-xs text-fa-subtle bg-fa-chip px-2 py-0.5 rounded">{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function DetailContent({ item }: { item: SavedItemResponse }) {
  const data = item.extracted_data ?? {};
  switch (item.category) {
    case "food": return <FoodExtractModal data={data} />;
    case "recipe": return <RecipeDetail data={data} />;
    case "fitness": return <FitnessDetail data={data} />;
    case "how-to": return <HowToDetail data={data} />;
    case "video-analysis": return <VideoAnalysisDetail data={data} />;
    case "travel": return <TravelDetail data={data} />;
    case "other": return <OtherDetail data={data} />;
    default: return <OtherDetail data={data} />;
  }
}

const PLATFORM_OPEN_LABEL: Record<string, string> = {
  tiktok: "Open on TikTok",
  instagram: "Open on Instagram",
  twitter: "Open on X",
  youtube: "Open on YouTube",
  other: "Open original",
};

interface DetailModalProps {
  item: SavedItemResponse;
  categories: { slug: string; label: string }[];
}

export function DetailModal({ item, categories }: DetailModalProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [selectedCategory, setSelectedCategory] = useState(item.category);
  const [reprocessing, setReprocessing] = useState(false);
  const [reprocessError, setReprocessError] = useState("");
  const [archiving, setArchiving] = useState(false);
  const reprocessWithCategory = useMutation(api.items.reprocessWithCategory);
  const setArchived = useMutation(api.items.setArchived);

  const close = useCallback(() => {
    router.replace(hrefWithoutItemParam(pathname, searchParams.toString()), {
      scroll: false,
    });
  }, [router, pathname, searchParams]);

  const handleReprocess = async () => {
    if (selectedCategory === item.category || reprocessing) return;
    setReprocessing(true);
    setReprocessError("");
    try {
      await reprocessWithCategory({ id: item.id as Id<"savedItems">, category: selectedCategory });
      close();
    } catch (err) {
      const message = messageFromSaveError(err, "Couldn't reprocess this item. Try again.");
      setReprocessError(message);
      toast.show(message, { tone: "error" });
    } finally {
      setReprocessing(false);
    }
  };

  const handleArchive = async () => {
    const nextArchived = !item.archived;
    setArchiving(true);
    try {
      await setArchived({ id: item.id as Id<"savedItems">, archived: nextArchived });
      if (nextArchived) {
        close();
        toast.show("Archived", {
          action: {
            label: "Undo",
            onClick: () => {
              void setArchived({ id: item.id as Id<"savedItems">, archived: false }).catch(() => {
                toast.show("Couldn't restore that item.", { tone: "error" });
              });
            },
          },
        });
      }
    } catch {
      toast.show("Couldn't archive that item.", { tone: "error" });
    } finally {
      setArchiving(false);
    }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [close]);

  const meta = getCategoryMeta(item.category);
  const sourceHref = safeUrl(item.source_url, { allowHttp: true });
  const thumbnailSrc = safeUrl(item.thumbnail_url);
  const stats = detailStats(item);
  const title = itemTitle(item);
  const summary = itemSummary(item);

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        className="absolute inset-0 hidden bg-black/40 sm:block"
        aria-label="Close details"
        onClick={close}
      />
      <aside
        className="absolute inset-0 flex flex-col bg-fa-surface sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[520px] sm:border-l sm:border-fa-border sm:shadow-fa-soft"
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-detail-title"
      >
        <div className="flex items-center gap-2 border-b border-fa-border px-3 py-2 sm:px-4">
          <button
            type="button"
            onClick={close}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated sm:hidden"
            aria-label="Back"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-fa-border bg-fa-input px-3 py-1.5">
            <PlatformIcon platform={item.platform} className="h-3.5 w-3.5 shrink-0 text-fa-muted" />
            {sourceHref ? (
              <a
                href={sourceHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate text-xs text-fa-muted"
              >
                {item.source_url}
              </a>
            ) : (
              <span className="min-w-0 flex-1 truncate text-xs text-fa-muted">{item.source_url}</span>
            )}
          </div>
          <button
            type="button"
            onClick={close}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fa-muted hover:bg-fa-elevated"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="mb-4 flex gap-3">
            {thumbnailSrc ? (
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-fa-chip">
                <Image
                  src={thumbnailSrc}
                  alt=""
                  fill
                  sizes="64px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                  unoptimized
                />
              </div>
            ) : null}
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-fa-muted">
                <span className="rounded-full bg-fa-chip px-2 py-0.5 font-medium text-fa-secondary">
                  {meta.label}
                </span>
                {item.author ? <span>{item.author}</span> : null}
                <span>{compactRelativeTime(item.created_at)} ago</span>
              </div>
              <h2 id="item-detail-title" className="text-lg font-semibold leading-snug text-fa-primary">
                {title}
              </h2>
              {summary ? <p className="mt-1 text-sm leading-relaxed text-fa-muted">{summary}</p> : null}
            </div>
          </div>

          {stats.length > 0 ? (
            <div className="mb-5 grid grid-cols-3 gap-2">
              {stats.map((stat) => (
                <div key={stat.label} className="rounded-xl border border-fa-border px-3 py-2">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-fa-faint">
                    {stat.label}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-fa-primary">{stat.value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {item.status === "failed" && (
            <p className="text-sm text-fa-danger break-words">
              {item.failure_reason?.trim() || "Could not extract content"}
            </p>
          )}
          {item.status !== "failed" && <DetailContent item={item} />}

          {item.status === "done" && categories.length > 0 && (
            <div className="mt-6 flex items-center gap-2 border-t border-fa-border pt-4">
              <span className="shrink-0 text-[11px] text-fa-muted">Wrong category?</span>
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setReprocessError("");
                }}
                className="min-w-0 flex-1 rounded-lg border border-fa-border bg-fa-input px-2 py-1.5 text-xs text-fa-primary"
              >
                {categories.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleReprocess()}
                disabled={selectedCategory === item.category || reprocessing}
                aria-busy={reprocessing}
                className="shrink-0 rounded-lg border border-fa-border px-2.5 py-1.5 text-xs text-fa-secondary disabled:opacity-40"
              >
                {reprocessing ? "Queuing…" : "Re-process"}
              </button>
            </div>
          )}
          {reprocessError && (
            <p role="alert" className="mt-2 text-xs text-fa-danger break-words">
              {reprocessError}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-fa-border bg-fa-surface px-3 py-3 sm:px-4">
          {sourceHref ? (
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-fa-btn-bg px-3 text-sm font-medium text-fa-btn-fg"
            >
              {PLATFORM_OPEN_LABEL[item.platform] ?? "Open original"}
            </a>
          ) : null}
          {item.status === "done" ? (
            <div className="shrink-0">
              <ActionButton item={item} category={item.category} />
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => void handleArchive()}
            disabled={archiving}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-fa-border text-fa-muted hover:bg-fa-elevated disabled:opacity-40"
            aria-label={item.archived ? "Restore to feed" : "Archive"}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 7h16v3H4z" />
              <path d="M6 10v8h12v-8" />
              <path d="M10 14h4" />
            </svg>
          </button>
        </div>
      </aside>
    </div>
  );
}
