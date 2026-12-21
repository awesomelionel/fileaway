import { avatarInitials, detailStats } from "@/lib/itemDisplay";
import type { SavedItemResponse } from "@/lib/api/types";

function recipeItem(extracted: Record<string, unknown>): SavedItemResponse {
  return {
    id: "1",
    source_url: "https://www.tiktok.com/@chef/video/1",
    platform: "tiktok",
    category: "recipe",
    extracted_data: extracted,
    action_taken: null,
    user_correction: null,
    status: "done",
    archived: false,
    thumbnail_url: null,
    author: "@chef",
    created_at: new Date().toISOString(),
    processed_at: new Date().toISOString(),
  };
}

describe("avatarInitials", () => {
  it("derives initials from the email local part", () => {
    expect(avatarInitials("lionel.ttl@gmail.com")).toBe("LT");
    expect(avatarInitials("chef@example.com")).toBe("CH");
  });
});

describe("detailStats", () => {
  it("shows recipe time and servings without inventing difficulty", () => {
    const stats = detailStats(
      recipeItem({ prep_time_minutes: 5, cook_time_minutes: 10, servings: 2 }),
    );
    expect(stats.map((stat) => stat.label)).toEqual(["Total", "Servings", "Cook"]);
    expect(stats.some((stat) => stat.label === "Difficulty")).toBe(false);
  });
});
