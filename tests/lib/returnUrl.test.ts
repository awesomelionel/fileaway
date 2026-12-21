import { loginHref, safeReturnPath } from "@/lib/returnUrl";

describe("safeReturnPath", () => {
  it("allows relative app paths including query strings", () => {
    expect(safeReturnPath("/add?url=https://www.tiktok.com/@chef/video/123")).toBe(
      "/add?url=https://www.tiktok.com/@chef/video/123",
    );
    expect(safeReturnPath("/share")).toBe("/share");
    expect(safeReturnPath("/dashboard")).toBe("/dashboard");
  });

  it("rejects open redirects and auth loops", () => {
    expect(safeReturnPath("https://evil.example/phish")).toBe("/");
    expect(safeReturnPath("//evil.example")).toBe("/");
    expect(safeReturnPath("/\\evil")).toBe("/");
    expect(safeReturnPath("/login")).toBe("/");
    expect(safeReturnPath(null)).toBe("/");
  });
});

describe("loginHref", () => {
  it("omits next for the home path and encodes other return paths", () => {
    expect(loginHref("/")).toBe("/login");
    expect(loginHref("/share")).toBe("/login?next=%2Fshare");
  });
});
