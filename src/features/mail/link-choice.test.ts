import { describe, expect, it } from "vitest";
import { findKeys, missingChoice } from "./link-choice";

describe("missingChoice", () => {
  it("asks about everyone without a key until the link is chosen", () => {
    expect(missingChoice(["thomas@b.test"], [])).toEqual(["thomas@b.test"]);
    expect(missingChoice(["thomas@b.test"], ["thomas@b.test"])).toEqual([]);
  });

  it("asks again about a recipient added after the choice", () => {
    expect(missingChoice(["thomas@b.test", "eva@c.test"], ["thomas@b.test"])).toEqual([
      "eva@c.test",
    ]);
  });
});

describe("findKeys", () => {
  it("keeps the keys it finds and names those it does not", async () => {
    const kept: unknown[] = [];
    const result = await findKeys(["thomas@b.test", "eva@c.test"], {
      lookup: async (email) =>
        email === "thomas@b.test" ? { publicKey: "KEY", source: "wkd" } : { publicKey: null },
      remember: async (key) => {
        kept.push(key);
        return { keys: [] };
      },
    });
    expect(result).toEqual({ found: ["thomas@b.test"], none: ["eva@c.test"] });
    expect(kept).toEqual([{ publicKey: "KEY", source: "wkd", email: "thomas@b.test" }]);
  });
});
