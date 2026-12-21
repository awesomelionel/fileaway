import type { SavedItemResponse } from "@/lib/api/types";

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter(Boolean);
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function itemTitle(item: SavedItemResponse): string {
  const data = item.extracted_data ?? {};
  return (
    asString(data.dish_name) ??
    asString(data.workout_name) ??
    asString(data.name) ??
    asString(data.title) ??
    item.source_url
  );
}

export function itemSummary(item: SavedItemResponse): string | null {
  const data = item.extracted_data ?? {};
  const summary =
    asString(data.summary) ??
    asString(data.why_visit) ??
    asString(data.notes);
  if (summary) return summary;

  if (item.category === "recipe") {
    const ingredients = asStringArray(data.ingredients);
    if (ingredients.length > 0) return ingredients.slice(0, 4).join(", ");
  }
  if (item.category === "fitness") {
    const exercises = Array.isArray(data.exercises) ? data.exercises : [];
    const names = exercises
      .map((ex) => asString(asRecordName(ex)))
      .filter((name): name is string => Boolean(name));
    if (names.length > 0) return names.slice(0, 4).join(" · ");
  }
  if (item.category === "travel") {
    return asString(data.primary_location);
  }
  return asString(data.address);
}

function asRecordName(value: unknown): unknown {
  if (value && typeof value === "object" && "name" in value) {
    return (value as { name: unknown }).name;
  }
  return null;
}

export function itemChips(item: SavedItemResponse): string[] {
  const data = item.extracted_data ?? {};
  const chips: string[] = [];

  if (item.category === "recipe") {
    const prep = asNumber(data.prep_time_minutes);
    const cook = asNumber(data.cook_time_minutes);
    const total = (prep ?? 0) + (cook ?? 0);
    if (total > 0) chips.push(`${total} min`);
    chips.push(...asStringArray(data.dietary_tags).slice(0, 3));
  } else if (item.category === "fitness") {
    const duration = asNumber(data.duration_minutes);
    if (duration) chips.push(`${duration} min`);
    const difficulty = asString(data.difficulty);
    if (difficulty) chips.push(difficulty);
    chips.push(...asStringArray(data.muscle_groups).slice(0, 2));
  } else if (item.category === "food") {
    const cuisine = asString(data.cuisine);
    const price = asString(data.price_range);
    if (cuisine) chips.push(cuisine);
    if (price) chips.push(price);
    chips.push(...asStringArray(data.dietary_notes).slice(0, 2));
  } else if (item.category === "travel") {
    const location = asString(data.primary_location);
    if (location) chips.push(location);
  } else {
    chips.push(...asStringArray(data.topics).slice(0, 3));
  }

  return chips.slice(0, 4);
}

export function compactRelativeTime(iso: string, now = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d`;
  if (hours > 0) return `${hours}h`;
  if (mins > 0) return `${mins}m`;
  return "now";
}

export function avatarInitials(email: string | null | undefined): string {
  if (!email) return "FA";
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._+\-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "FA";
}

export type DetailStat = { label: string; value: string };

/** Only real extracted fields — never invent recipe difficulty. */
export function detailStats(item: SavedItemResponse): DetailStat[] {
  const data = item.extracted_data ?? {};
  const stats: DetailStat[] = [];

  if (item.category === "recipe") {
    const prep = asNumber(data.prep_time_minutes);
    const cook = asNumber(data.cook_time_minutes);
    const total = (prep ?? 0) + (cook ?? 0);
    if (total > 0) stats.push({ label: "Total", value: `${total} min` });
    else if (prep !== null) stats.push({ label: "Prep", value: `${prep} min` });
    const servings = asNumber(data.servings);
    if (servings !== null) stats.push({ label: "Servings", value: String(servings) });
    if (cook !== null && cook > 0) stats.push({ label: "Cook", value: `${cook} min` });
  } else if (item.category === "fitness") {
    const duration = asNumber(data.duration_minutes);
    if (duration !== null) stats.push({ label: "Duration", value: `${duration} min` });
    const difficulty = asString(data.difficulty);
    if (difficulty) stats.push({ label: "Difficulty", value: difficulty });
    const rest = asString(data.rest_between_sets);
    if (rest) stats.push({ label: "Rest", value: rest });
  } else if (item.category === "food") {
    const cuisine = asString(data.cuisine);
    const price = asString(data.price_range);
    if (cuisine) stats.push({ label: "Cuisine", value: cuisine });
    if (price) stats.push({ label: "Price", value: price });
  }

  return stats.slice(0, 3);
}
