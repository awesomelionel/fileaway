import { extractAuthorHandle } from "@/lib/extractAuthor";

describe("extractAuthorHandle", () => {
  it("reads TikTok nickName from authorMeta", () => {
    expect(
      extractAuthorHandle("tiktok", { authorMeta: { nickName: "chef.lin", name: "Chef Lin" } }),
    ).toBe("@chef.lin");
  });

  it("reads Instagram ownerUsername", () => {
    expect(extractAuthorHandle("instagram", { ownerUsername: "strength.dad" })).toBe(
      "@strength.dad",
    );
  });

  it("reads X username from the stored API payload", () => {
    expect(
      extractAuthorHandle("twitter", {
        xApiResponse: { includes: { users: [{ username: "linobuilds" }] } },
      }),
    ).toBe("@linobuilds");
  });

  it("falls back to a handle in the source URL", () => {
    expect(
      extractAuthorHandle("tiktok", {}, "https://www.tiktok.com/@chef.lin/video/123"),
    ).toBe("@chef.lin");
  });
});
