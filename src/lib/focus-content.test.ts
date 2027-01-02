import { beforeEach, describe, expect, it } from "vitest";
import { focusContent } from "./focus-content";

const QUIET = "data-quiet-focus";
const main = () => document.querySelector("main")!;

describe("focusContent", () => {
  beforeEach(() => {
    document.body.innerHTML = "<main></main>";
    // jsdom legt nichts aus, `offsetParent` wäre immer null.
    Object.defineProperty(main(), "offsetParent", { value: document.body });
  });

  it("zeigt keinen Ring, wenn der Fokus nur mitgeht", () => {
    focusContent(["main"]);
    expect(document.activeElement).toBe(main());
    expect(main().hasAttribute(QUIET)).toBe(true);
  });

  it("zeigt ihn nach „Zum Inhalt springen“, auch wenn der Fokus vorher still dort war", () => {
    focusContent(["main"]);
    focusContent(["main"], { ring: true });
    expect(document.activeElement).toBe(main());
    expect(main().hasAttribute(QUIET)).toBe(false);
  });
});
