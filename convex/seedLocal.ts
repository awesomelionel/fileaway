import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { buildSearchText } from "./items";

const CATEGORIES = [
  { slug: "food", label: "Food", sortOrder: 0 },
  { slug: "recipe", label: "Recipe", sortOrder: 1 },
  { slug: "fitness", label: "Fitness", sortOrder: 2 },
  { slug: "how-to", label: "How-To", sortOrder: 3 },
  { slug: "video-analysis", label: "Video Analysis", sortOrder: 4 },
  { slug: "travel", label: "Travel", sortOrder: 5 },
  { slug: "other", label: "Other", sortOrder: 6 },
];

/** Local verification helper. Internal-only so it cannot be called from the app. */
export const seedFeed = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new Error(`No user for ${email}`);

    for (const category of CATEGORIES) {
      const existing = await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", category.slug))
        .unique();
      if (!existing) {
        await ctx.db.insert("categories", {
          ...category,
          extractionPrompt: "{}",
          categorizationHint: category.label,
          isBuiltIn: true,
        });
      }
    }

    const existingItems = await ctx.db
      .query("savedItems")
      .withIndex("by_userId", (q) => q.eq("userId", user._id))
      .take(1);
    if (existingItems.length > 0) return { inserted: 0, skipped: true };

    const thumb = "http://localhost:3000/seed/thumb.png";
    const items = [
      {
        sourceUrl: "https://www.tiktok.com/@chef.lin/video/7482910482719364358",
        platform: "tiktok" as const,
        category: "recipe",
        rawContent: { authorMeta: { nickName: "chef.lin", name: "Chef Lin" } },
        extractedData: {
          dish_name: "15-Min Chili Crisp Garlic Noodles",
          summary:
            "Springy wheat noodles tossed in chili crisp, toasted garlic and a splash of black vinegar. Weeknight dinner, one pan.",
          ingredients: [
            "Fresh wheat noodles 200g",
            "Neutral oil 2 tbsp",
            "Garlic cloves, finely chopped 5",
            "Chili crisp 2 tbsp",
            "Light soy sauce 1 tbsp",
            "Chinkiang black vinegar 1 tsp",
            "Sugar ½ tsp",
            "Spring onions, sliced 2",
            "Toasted sesame seeds 1 tsp",
          ],
          steps: [
            "Boil the noodles until just springy, about 3 minutes. Reserve 3 tbsp of the cooking water, then drain.",
            "Toast the garlic in oil over medium-low heat until pale gold, about 1 minute. Take the pan off the heat.",
            "Stir in chili crisp, soy sauce, black vinegar and sugar until the sauce loosens.",
          ],
          prep_time_minutes: 5,
          cook_time_minutes: 10,
          servings: 2,
          dietary_tags: ["vegetarian"],
          thumbnailUrl: thumb,
        },
      },
      {
        sourceUrl: "https://www.instagram.com/p/C8foodspot/",
        platform: "instagram" as const,
        category: "food",
        rawContent: { ownerUsername: "tiongbahru.eats" },
        extractedData: {
          name: "Tiong Bahru Bakery & the quiet café row on Yong Siak St",
          why_visit: "Flaky kouign-amann, kaya toast and slow filter coffee. Go before 10am on weekends to skip the queue.",
          cuisine: "bakery",
          price_range: "$$",
          address: "Yong Siak St, Singapore",
          thumbnailUrl: thumb,
        },
      },
      {
        sourceUrl: "https://www.tiktok.com/@slowtravel.jp/video/111",
        platform: "tiktok" as const,
        category: "travel",
        rawContent: { authorMeta: { nickName: "slowtravel.jp" } },
        extractedData: {
          title: "Kyoto at 6am: a quiet Higashiyama walking route",
          summary:
            "Kiyomizu-zaka → Sannenzaka → Yasaka Pagoda before the crowds. About 2.4 km, mostly uphill stone lanes.",
          primary_location: "Kyoto",
          thumbnailUrl: thumb,
        },
      },
      {
        sourceUrl: "https://www.instagram.com/reel/workout123/",
        platform: "instagram" as const,
        category: "fitness",
        rawContent: { ownerUsername: "strength.dad" },
        extractedData: {
          workout_name: "20-Min Kettlebell Full-Body Circuit for Busy Parents",
          duration_minutes: 20,
          difficulty: "intermediate",
          exercises: [
            { name: "swings", sets: 5, reps: 15 },
            { name: "goblet squats", sets: 5, reps: 12 },
          ],
          muscle_groups: ["full body"],
        },
      },
      {
        sourceUrl: "https://x.com/linobuilds/status/1234567890",
        platform: "twitter" as const,
        category: "how-to",
        rawContent: {
          xApiResponse: { includes: { users: [{ username: "linobuilds" }] } },
        },
        extractedData: {
          title: "How I store TikTok thumbnails in Cloudflare R2 with Next.js",
          summary:
            "Fetch the oEmbed thumbnail, upload to an R2 bucket via a Worker, and serve through a custom domain with long cache headers.",
          topics: ["next.js", "r2", "cloudflare"],
        },
      },
      {
        sourceUrl:
          "https://www.tiktok.com/@chef.lin/video/7482910482719364358?lang=en&q=this-is-a-very-long-source-url-parameter-that-should-truncate-in-the-mobile-detail-sheet-without-clipping-the-close-button&share_id=abcdefghijklmnopqrstuvwxyz0123456789",
        platform: "tiktok" as const,
        category: "recipe",
        rawContent: { authorMeta: { nickName: "bakes.by.mei" } },
        extractedData: {
          dish_name: "Brown Butter Miso Chocolate Chip Cookies",
          summary:
            "Nutty brown butter meets salty miso. Chill the dough 24 hours for thicker, chewier cookies with pools of dark chocolate.",
          ingredients: ["Butter", "Miso", "Chocolate chips"],
          steps: ["Brown the butter.", "Mix and chill.", "Bake."],
          dietary_tags: ["make ahead"],
          thumbnailUrl: thumb,
        },
      },
      {
        sourceUrl: "https://www.tiktok.com/@hawker.uncle/video/222",
        platform: "tiktok" as const,
        category: "recipe",
        rawContent: { authorMeta: { nickName: "hawker.uncle" } },
        extractedData: {
          dish_name: "Claypot Chicken Rice with Chinese Sausage",
          summary: "Bone-in chicken, lap cheong and shiitake steamed over jasmine rice until the bottom turns crisp and golden.",
          dietary_tags: ["chicken"],
        },
      },
      {
        sourceUrl: "https://www.tiktok.com/@sgfoodnotes/video/333",
        platform: "tiktok" as const,
        category: "food",
        rawContent: { authorMeta: { nickName: "sgfoodnotes" } },
        extractedData: {
          name: "5 Maxwell Food Centre stalls worth the lunch queue",
          why_visit: "Tian Tian chicken rice, Zhen Zhen porridge, China Street fritters, and two lesser-known stalls locals swear by.",
        },
      },
      {
        sourceUrl: "https://www.instagram.com/reel/mealprep/",
        platform: "instagram" as const,
        category: "how-to",
        rawContent: { ownerUsername: "mealprep.sg" },
        extractedData: {
          title: "Sunday meal-prep system: 4 lunches in 90 minutes",
          summary: "Batch-cook one protein, two grains and roasted veg, then portion into glass containers. Labels + freezer rotation explained.",
          topics: ["meal prep", "routine"],
        },
      },
      {
        sourceUrl: "https://www.tiktok.com/@video.notes/video/444",
        platform: "tiktok" as const,
        category: "video-analysis",
        rawContent: { authorMeta: { nickName: "video.notes" } },
        extractedData: {
          title: "A short breakdown of a night market walk",
          summary: "Scene-by-scene notes from a crowded night market clip.",
          topics: ["night market"],
        },
      },
      {
        sourceUrl: "https://x.com/notes.other/status/555",
        platform: "twitter" as const,
        category: "other",
        rawContent: {
          xApiResponse: { includes: { users: [{ username: "notes.other" }] } },
        },
        extractedData: {
          title: "A saved note that does not fit the other buckets",
          summary: "Kept so Video and Other stay reachable in the category rail.",
          topics: ["notes"],
        },
      },
    ];

    let inserted = 0;
    for (const item of items) {
      await ctx.db.insert("savedItems", {
        userId: user._id,
        sourceUrl: item.sourceUrl,
        platform: item.platform,
        category: item.category,
        rawContent: item.rawContent,
        extractedData: item.extractedData,
        status: "done",
        archived: false,
        processedAt: Date.now(),
        searchText: buildSearchText({
          sourceUrl: item.sourceUrl,
          platform: item.platform,
          category: item.category,
          rawContent: item.rawContent,
          extractedData: item.extractedData,
        }),
      });
      inserted++;
    }
    return { inserted, skipped: false };
  },
});
