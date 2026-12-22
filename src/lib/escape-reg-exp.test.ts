import { describe, expect, it } from "vitest";
import { escapeRegExp } from "./escape-reg-exp";

describe("escapeRegExp", () => {
  it("makes every character of the syntax stand for itself", () => {
    const text = "a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o";
    expect(new RegExp(`^${escapeRegExp(text)}$`).test(text)).toBe(true);
    expect(escapeRegExp("Größe 5-6/7")).toBe("Größe 5-6/7");
  });
});
