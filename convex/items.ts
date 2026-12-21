import {
  query,
  mutation,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { rateLimiter } from "./rateLimiter";
import { sanitizeFailureReason } from "../src/lib/failureReason";
import {
  formatSaveRateLimit,
  prepareSaveUrl,
  reprocessRateLimitMessage,
  reusableSavedItem,
} from "../src/lib/saveUrl";
import {
  REUSE_CANDIDATE_LIMIT,
  copyPublicProcessedFields,
  selectReusableProcessedItem,
} from "../src/lib/processedReuse";
import { safeUrl, sanitizeExtractedUrls } from "../src/lib/safeUrl";
import { extractAuthorHandle } from "../src/lib/extractAuthor";

// ─── Helpers ──────────────────────────────────────────────────────────────────

type PlatformType = "tiktok" | "instagram" | "youtube" | "twitter" | "other";
type CategoryType = string;
type ItemStatus = "pending" | "processing" | "done" | "failed";
type SearchableItem = {
  sourceUrl: string;
  platform: PlatformType;
  category: CategoryType;
  rawContent?: unknown;
  extractedData?: unknown;
  actionTaken?: string;
  userCorrection?: string;
};

function hostnameForSearch(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function appendSearchParts(value: unknown, parts: string[]) {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    parts.push(value);
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    parts.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) appendSearchParts(item, parts);
    return;
  }
  if (typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      appendSearchParts(entry, parts);
    }
  }
}

export function buildSearchText(item: SearchableItem): string {
  const parts: string[] = [
    item.sourceUrl,
    hostnameForSearch(item.sourceUrl),
    item.platform,
    item.category,
  ];
  appendSearchParts(item.actionTaken, parts);
  appendSearchParts(item.userCorrection, parts);
  appendSearchParts(item.rawContent, parts);
  appendSearchParts(item.extractedData, parts);
  return parts
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12000);
}

export function extractThumbnailUrl(
  extractedData: Record<string, unknown> | null,
  rawContent: Record<string, unknown> | null,
): string | null {
  const candidates = [
    extractedData?.thumbnailUrl,
    extractedData?.thumbnail_url,
    extractedData?.displayUrl,
    rawContent?.coverUrl,
    rawContent?.displayUrl,
    rawContent?.thumbnailUrl,
  ];
  for (const candidate of candidates) {
    const safe = safeUrl(candidate);
    if (safe) return safe;
  }
  return null;
}

function toResponse(
  item: {
    _id: Id<"savedItems">;
    _creationTime: number;
    userId: Id<"users">;
    sourceUrl: string;
    platform: PlatformType;
    category: CategoryType;
    rawContent?: unknown;
    extractedData?: unknown;
    thumbnailStorageId?: Id<"_storage">;
    thumbnailR2Key?: string;
    actionTaken?: string;
    userCorrection?: string;
    status: ItemStatus;
    failureReason?: string;
    archived?: boolean;
  },
  thumbnailUrl: string | null,
) {
  const extractedData =
    item.extractedData == null
      ? null
      : (sanitizeExtractedUrls(item.extractedData) as Record<string, unknown>);
  return {
    id: item._id as string,
    source_url: item.sourceUrl,
    platform: item.platform,
    category: item.category,
    extracted_data: extractedData,
    action_taken: item.actionTaken ?? null,
    user_correction: item.userCorrection ?? null,
    status: item.status,
    failure_reason: item.status === "failed" ? item.failureReason ?? null : null,
    archived: item.archived === true,
    thumbnail_url: thumbnailUrl,
    author: extractAuthorHandle(
      item.platform,
      item.rawContent ?? null,
      item.sourceUrl,
    ),
    created_at: new Date(item._creationTime).toISOString(),
    processed_at:
      item.status === "done"
        ? new Date(item._creationTime).toISOString()
        : null,
  };
}

async function getOwnedItem(
  ctx: { db: { get: (id: Id<"savedItems">) => Promise<any> } },
  userId: Id<"users">,
  id: Id<"savedItems">,
) {
  const item = await ctx.db.get(id);
  if (!item || item.userId !== userId) throw new Error("Item not found");
  return item;
}

/** Returns true if the item is eligible for re-processing with a new category. */
export function canReprocess(status: ItemStatus): boolean {
  return status === "done";
}

export const ALREADY_PROCESSING_MESSAGE = "This item is already being processed.";

/**
 * Why this item must not schedule another `processItem` job.
 * Pending and processing are rejected before the rate limiter so a duplicate
 * click does not consume quota or start a second paid run.
 */
export function reprocessScheduleBlock(
  status: ItemStatus,
  action: "retry" | "reprocess",
): string | null {
  if (status === "pending" || status === "processing") {
    return ALREADY_PROCESSING_MESSAGE;
  }
  if (action === "retry" && status !== "failed") {
    return "Only failed items can be retried";
  }
  if (action === "reprocess" && !canReprocess(status)) {
    return "Only done items can be re-processed";
  }
  return null;
}

async function assertReprocessWithinLimit(
  ctx: MutationCtx,
  userId: Id<"users">,
) {
  const perMinute = await rateLimiter.limit(ctx, "reprocessPerMinute", { key: userId });
  const perHour = await rateLimiter.limit(ctx, "reprocessPerHour", { key: userId });
  const message = reprocessRateLimitMessage(perMinute, perHour);
  if (message) throw new ConvexError(message);
}

function scheduleSaveReuseSignal(
  ctx: MutationCtx,
  args: {
    distinctId: string;
    result: "hit" | "miss";
    platform: string;
    url: string;
  },
) {
  const urlHost = hostnameForSearch(args.url);
  console.log(
    `[items.save] reuse=${args.result} platform=${args.platform} host=${urlHost}`,
  );
  return ctx.scheduler.runAfter(0, internal.analytics.captureSaveReuse, {
    distinctId: args.distinctId,
    result: args.result,
    platform: args.platform,
    urlHost,
  });
}

// ─── Public queries ───────────────────────────────────────────────────────────

const LIST_SCAN = 250;
const LIST_LIMIT = 100;
const SEARCH_LIMIT = 100;

/** Returns saved items for the authenticated user (main feed or archive). */
export const list = query({
  args: {
    view: v.optional(v.union(v.literal("feed"), v.literal("archive"))),
    q: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    const wantArchived = (args.view ?? "feed") === "archive";
    const search = args.q?.trim();
    const rows = search
      ? await ctx.db
          .query("savedItems")
          .withSearchIndex("search_searchText", (q) =>
            q
              .search("searchText", search)
              .eq("userId", userId)
              .eq("archived", wantArchived),
          )
          .take(SEARCH_LIMIT)
      : await ctx.db
          .query("savedItems")
          .withIndex("by_userId", (q) => q.eq("userId", userId))
          .order("desc")
          .take(LIST_SCAN);

    const matched = search
      ? rows
      : rows.filter((item) =>
          wantArchived ? item.archived === true : !item.archived,
        );
    const items = matched.slice(0, LIST_LIMIT);

    const r2PublicUrl = process.env.R2_PUBLIC_URL;
    return Promise.all(
      items.map(async (item) => {
        let thumbnailUrl: string | null = null;
        if (item.thumbnailR2Key && r2PublicUrl) {
          thumbnailUrl = `${r2PublicUrl}/${item.thumbnailR2Key}`;
        } else if (item.thumbnailStorageId) {
          thumbnailUrl = await ctx.storage.getUrl(item.thumbnailStorageId);
        }
        if (!thumbnailUrl) {
          const extracted = (item.extractedData as Record<string, unknown> | null) ?? null;
          const raw = (item.rawContent as Record<string, unknown> | null) ?? null;
          thumbnailUrl = extractThumbnailUrl(extracted, raw);
        }
        return toResponse(item, thumbnailUrl);
      }),
    );
  },
});

/** Returns aggregate stats for the authenticated user's saved items. */
export const stats = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    const items = await ctx.db
      .query("savedItems")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      // Cap at 200 to keep stats queries fast; list query caps at 100.
      // Users with >200 items will see approximate counts.
      .take(200);

    const byCategory: Record<string, number> = {};
    let failedCount = 0;
    let processingCount = 0;

    for (const item of items) {
      if (item.archived) continue;
      if (item.status === "done") {
        byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
      }
      if (item.status === "failed") failedCount++;
      if (item.status === "processing" || item.status === "pending") processingCount++;
    }

    const activeItems = items.filter((i) => !i.archived);
    const recent = activeItems.slice(0, 5).map((i) => ({
      id: i._id as string,
      sourceUrl: i.sourceUrl,
      category: i.category,
      status: i.status,
      createdAt: new Date(i._creationTime).toISOString(),
    }));

    return {
      total: activeItems.length,
      byCategory,
      failedCount,
      processingCount,
      recentItems: recent,
    };
  },
});

// ─── Public mutations ─────────────────────────────────────────────────────────

/**
 * Creates a saved item and enqueues processing.
 * Invalid or unsupported URLs fail before any work is scheduled.
 * The same canonical URL already in the user's library (and not archived)
 * is returned as `alreadySaved` with no new scrape.
 * If another user's item for that URL is already `done` and still fresh,
 * the new row is inserted `done` from that public result (`reused`) and
 * scrape/AI is not scheduled. In-flight or failed rows are not reused.
 * New scrapes use SAVE_RATE_LIMITS; reused copies use SAVE_REUSE_RATE_LIMITS.
 */
export const save = mutation({
  args: { url: v.string() },
  returns: v.object({
    id: v.id("savedItems"),
    alreadySaved: v.boolean(),
    reused: v.boolean(),
  }),
  handler: async (ctx, { url }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const prepared = prepareSaveUrl(url);
    if (!prepared.ok) {
      throw new ConvexError(prepared.message);
    }

    // Bounded: one user rarely has many rows for a single canonical URL.
    // Newest first so we reuse the latest active copy. Archived rows do not count.
    const matches = await ctx.db
      .query("savedItems")
      .withIndex("by_userId_and_sourceUrl", (q) =>
        q.eq("userId", userId).eq("sourceUrl", prepared.url),
      )
      .order("desc")
      .take(32);
    const existing = reusableSavedItem(matches);
    if (existing) {
      return { id: existing._id, alreadySaved: true, reused: false };
    }

    // Done rows only. Pending/failed saves of this URL are not a result;
    // this save processes on its own instead of waiting on them.
    const doneCandidates = await ctx.db
      .query("savedItems")
      .withIndex("by_sourceUrl_and_status", (q) =>
        q.eq("sourceUrl", prepared.url).eq("status", "done"),
      )
      .order("desc")
      .take(REUSE_CANDIDATE_LIMIT);
    const reusable = selectReusableProcessedItem(doneCandidates, Date.now());
    if (reusable) {
      const perMinute = await rateLimiter.limit(ctx, "saveReusePerMinute", { key: userId });
      const perHour = await rateLimiter.limit(ctx, "saveReusePerHour", { key: userId });
      if (!perMinute.ok || !perHour.ok) {
        const retryAfter = Math.max(
          perMinute.ok ? 0 : perMinute.retryAfter,
          perHour.ok ? 0 : perHour.retryAfter,
        );
        throw new ConvexError(formatSaveRateLimit(retryAfter));
      }

      const catalogRow = await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", reusable.category))
        .unique();
      const fields = copyPublicProcessedFields(reusable, {
        catalogHasSlug: catalogRow !== null,
      });

      const id = await ctx.db.insert("savedItems", {
        userId,
        sourceUrl: prepared.url,
        platform: fields.platform,
        category: fields.category,
        ...(fields.rawContent !== undefined ? { rawContent: fields.rawContent } : {}),
        ...(fields.extractedData !== undefined ? { extractedData: fields.extractedData } : {}),
        ...(fields.thumbnailStorageId !== undefined
          ? { thumbnailStorageId: fields.thumbnailStorageId }
          : {}),
        ...(fields.thumbnailR2Key !== undefined ? { thumbnailR2Key: fields.thumbnailR2Key } : {}),
        ...(fields.actionTaken !== undefined ? { actionTaken: fields.actionTaken } : {}),
        processedAt: fields.processedAt,
        status: fields.status,
        archived: false,
        searchText: buildSearchText({
          sourceUrl: prepared.url,
          platform: fields.platform,
          category: fields.category,
          rawContent: fields.rawContent,
          extractedData: fields.extractedData,
          actionTaken: fields.actionTaken,
        }),
      });

      await scheduleSaveReuseSignal(ctx, {
        distinctId: userId,
        result: "hit",
        platform: fields.platform,
        url: prepared.url,
      });
      return { id, alreadySaved: false, reused: true };
    }

    const perMinute = await rateLimiter.limit(ctx, "saveItemPerMinute", { key: userId });
    const perHour = await rateLimiter.limit(ctx, "saveItemPerHour", { key: userId });
    if (!perMinute.ok || !perHour.ok) {
      const retryAfter = Math.max(
        perMinute.ok ? 0 : perMinute.retryAfter,
        perHour.ok ? 0 : perHour.retryAfter,
      );
      throw new ConvexError(formatSaveRateLimit(retryAfter));
    }

    const id = await ctx.db.insert("savedItems", {
      userId,
      sourceUrl: prepared.url,
      platform: prepared.platform,
      category: "other",
      status: "pending",
      archived: false,
      searchText: buildSearchText({
        sourceUrl: prepared.url,
        platform: prepared.platform,
        category: "other",
      }),
    });

    await ctx.scheduler.runAfter(0, internal.processUrl.processItem, {
      savedItemId: id,
      url: prepared.url,
      distinctId: userId,
    });
    await scheduleSaveReuseSignal(ctx, {
      distinctId: userId,
      result: "miss",
      platform: prepared.platform,
      url: prepared.url,
    });

    return { id, alreadySaved: false, reused: false };
  },
});

/** Updates the category override for a saved item. */
export const updateCategory = mutation({
  args: {
    id: v.id("savedItems"),
    category: v.string(),
  },
  handler: async (ctx, { id, category }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const item = await getOwnedItem(ctx, userId, id);

    await ctx.db.patch(id, {
      category,
      searchText: buildSearchText({ ...item, category }),
    });
    return true;
  },
});

/** Saves a user correction note and optionally re-categorises the item. */
export const saveCorrection = mutation({
  args: {
    id: v.id("savedItems"),
    note: v.string(),
    correctedCategory: v.optional(v.string()),
  },
  handler: async (ctx, { id, note, correctedCategory }) => {
    if (!note.trim()) throw new Error("Correction note cannot be empty");

    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const item = await getOwnedItem(ctx, userId, id);

    const correction = JSON.stringify({
      note,
      correctedCategory: correctedCategory ?? null,
    });

    const patch: {
      userCorrection: string;
      category?: CategoryType;
    } = { userCorrection: correction };

    if (correctedCategory) patch.category = correctedCategory;

    await ctx.db.patch(id, {
      ...patch,
      searchText: buildSearchText({
        ...item,
        category: correctedCategory ?? item.category,
        userCorrection: correction,
      }),
    });
    return true;
  },
});

/** Archive or restore a saved item. */
export const setArchived = mutation({
  args: {
    id: v.id("savedItems"),
    archived: v.boolean(),
  },
  handler: async (ctx, { id, archived }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const item = await getOwnedItem(ctx, userId, id);

    await ctx.db.patch(id, {
      archived,
      searchText: buildSearchText(item),
    });
    return true;
  },
});

/** Resets a failed item to pending and re-schedules processing. */
export const retryItem = mutation({
  args: { id: v.id("savedItems") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const item = await getOwnedItem(ctx, userId, id);
    const blocked = reprocessScheduleBlock(item.status, "retry");
    if (blocked) throw new ConvexError(blocked);

    await assertReprocessWithinLimit(ctx, userId);

    await ctx.db.patch(id, { status: "pending", failureReason: undefined });
    await ctx.scheduler.runAfter(0, internal.processUrl.processItem, {
      savedItemId: id,
      url: item.sourceUrl,
      distinctId: userId,
    });
    return true;
  },
});

/** Re-processes a done item with a user-specified category override. */
export const reprocessWithCategory = mutation({
  args: {
    id: v.id("savedItems"),
    category: v.string(),
  },
  handler: async (ctx, { id, category }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    const item = await getOwnedItem(ctx, userId, id);
    const blocked = reprocessScheduleBlock(item.status, "reprocess");
    if (blocked) throw new ConvexError(blocked);

    await assertReprocessWithinLimit(ctx, userId);

    await ctx.db.patch(id, {
      status: "pending",
      category,
      failureReason: undefined,
      searchText: buildSearchText({ ...item, category }),
    });
    await ctx.scheduler.runAfter(0, internal.processUrl.processItem, {
      savedItemId: id,
      url: item.sourceUrl,
      overrideCategory: category,
      distinctId: userId,
    });
    return true;
  },
});

// ─── Internal mutations (called from processUrl action) ───────────────────────

/** Marks item as processing. */
export const markProcessing = internalMutation({
  args: { id: v.id("savedItems") },
  handler: async (ctx, { id }) => {
    const item = await ctx.db.get(id);
    if (!item) return;
    await ctx.db.patch(id, { status: "processing", failureReason: undefined });
  },
});

/** Updates item with processed results. */
export const updateResult = internalMutation({
  args: {
    id: v.id("savedItems"),
    platform: v.union(
      v.literal("tiktok"),
      v.literal("instagram"),
      v.literal("youtube"),
      v.literal("twitter"),
      v.literal("other"),
    ),
    category: v.string(),
    rawContent: v.optional(v.any()),
    extractedData: v.optional(v.any()),
    actionTaken: v.optional(v.string()),
    thumbnailStorageId: v.optional(v.id("_storage")),
    thumbnailR2Key: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { id, platform, category, rawContent, extractedData, actionTaken, thumbnailStorageId, thumbnailR2Key },
  ) => {
    const item = await ctx.db.get(id);
    if (!item) return;
    const safeExtracted =
      extractedData === undefined ? undefined : sanitizeExtractedUrls(extractedData);
    await ctx.db.patch(id, {
      platform,
      category,
      rawContent,
      extractedData: safeExtracted,
      actionTaken,
      thumbnailStorageId,
      thumbnailR2Key,
      searchText: buildSearchText({
        sourceUrl: item.sourceUrl,
        platform,
        category,
        rawContent,
        extractedData: safeExtracted,
        actionTaken,
        userCorrection: item.userCorrection,
      }),
      status: "done",
      failureReason: undefined,
      processedAt: Date.now(),
    });
  },
});

/** Backfills searchable text for existing saved items in bounded batches. */
export const backfillSearchText = internalMutation({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const page = await ctx.db.query("savedItems").paginate(paginationOpts);
    let updated = 0;

    for (const item of page.page) {
      const searchText = buildSearchText(item);
      if (item.searchText === searchText && item.archived !== undefined) continue;

      await ctx.db.patch(item._id, {
        searchText,
        archived: item.archived ?? false,
      });
      updated++;
    }

    return {
      scanned: page.page.length,
      updated,
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});

/** Returns done items that have a CDN thumbnail URL but no stored thumbnail (Convex or R2). */
export const listItemsNeedingThumbnail = internalQuery({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db
      .query("savedItems")
      .withIndex("by_status", (q) => q.eq("status", "done"))
      .collect();

    const results: { id: string; cdnUrl: string }[] = [];
    for (const item of items) {
      if (item.thumbnailR2Key || item.thumbnailStorageId) continue;
      const extracted = (item.extractedData as Record<string, unknown> | null) ?? null;
      const raw = (item.rawContent as Record<string, unknown> | null) ?? null;
      const url = extractThumbnailUrl(extracted, raw);
      if (url) results.push({ id: item._id, cdnUrl: url });
    }
    return results;
  },
});

/** Stores a downloaded thumbnail for a specific item. */
export const setThumbnailStorage = internalMutation({
  args: {
    id: v.id("savedItems"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { id, storageId }) => {
    const item = await ctx.db.get(id);
    if (!item) return;
    await ctx.db.patch(id, { thumbnailStorageId: storageId });
  },
});

/** Sets the R2 key for a migrated thumbnail. */
export const setThumbnailR2Key = internalMutation({
  args: {
    id: v.id("savedItems"),
    r2Key: v.string(),
  },
  handler: async (ctx, { id, r2Key }) => {
    const item = await ctx.db.get(id);
    if (!item) return;
    await ctx.db.patch(id, { thumbnailR2Key: r2Key });
  },
});

/** Returns done items with Convex storage thumbnails that haven't been migrated to R2 yet. */
export const listItemsNeedingR2Migration = internalQuery({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db
      .query("savedItems")
      .withIndex("by_status", (q) => q.eq("status", "done"))
      .collect();

    const results: { id: string; storageUrl: string }[] = [];
    for (const item of items) {
      if (item.thumbnailR2Key || !item.thumbnailStorageId) continue;
      const url = await ctx.storage.getUrl(item.thumbnailStorageId);
      if (url) results.push({ id: item._id, storageUrl: url });
    }
    return results;
  },
});

/** Marks item as failed and stores a short user-safe reason. */
export const markFailed = internalMutation({
  args: {
    id: v.id("savedItems"),
    failureReason: v.optional(v.string()),
  },
  handler: async (ctx, { id, failureReason }) => {
    const item = await ctx.db.get(id);
    if (!item) return;
    await ctx.db.patch(id, {
      status: "failed",
      failureReason: sanitizeFailureReason(failureReason),
    });
  },
});
