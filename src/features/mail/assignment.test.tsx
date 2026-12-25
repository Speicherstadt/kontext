import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { AssignmentChip } from "./assignment";

vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "jonas" }));
vi.mock("@/directory/queries", () => ({
  usePrincipals: () => ({
    data: [
      { id: "jonas", type: "individual", name: "jonas", description: "Jonas Weber" },
      { id: "anna", type: "individual", name: "anna", description: "Anna Weber" },
    ],
  }),
}));

const STRONG = "bg-mine-fill";

const chip = (stored: Record<string, unknown>, compact = true) => {
  render(
    <AssignmentChip email={{ metadata: { [ASSIGNMENT_NAMESPACE]: stored } }} compact={compact} />,
  );
  return screen.getByTitle(/Zugewiesen|Erledigt/);
};

afterEach(cleanup);

/** Was zu sehen ist, ohne den Satz für den Screenreader. */
const seen = (element: HTMLElement) =>
  element.querySelector("span[aria-hidden]")?.textContent ?? element.textContent;

describe("AssignmentChip", () => {
  it("hebt in der Liste hervor, was mir zugewiesen ist", () => {
    const mine = chip({ assignee: "jonas" });
    expect(seen(mine)).toBe("Jonas");
    expect(mine.className).toContain(STRONG);
  });

  it("nennt Kollegen ruhig beim Vornamen", () => {
    const others = chip({ assignee: "anna" });
    expect(seen(others)).toBe("Anna");
    expect(others.className).not.toContain(STRONG);
  });

  it("liest einem Screenreader in der Liste den ganzen Satz vor", () => {
    chip({ assignee: "anna", state: "done" });
    expect(screen.getByText("Erledigt · Anna Weber").className).toBe("sr-only");
  });

  it("sagt in der Liste „Erledigt“ statt des Namens, damit Offenes davon zu unterscheiden ist", () => {
    expect(seen(chip({ assignee: "anna", state: "done" }))).toBe("Erledigt");
  });

  it("hebt Erledigtes nicht hervor, auch wenn es meins war", () => {
    const done = chip({ assignee: "jonas", state: "done" });
    expect(done.className).not.toContain(STRONG);
  });

  it("sagt „Erledigt“, wenn es niemandem zugewiesen war", () => {
    expect(seen(chip({ state: "done" }))).toBe("Erledigt");
  });

  it("bleibt ohne Namen ein ganzes Wort, wenn die Person nicht im Verzeichnis steht", () => {
    expect(seen(chip({ assignee: "fort" }))).toBe("Zugewiesen");
    cleanup();
    expect(chip({ assignee: "fort" }, false).textContent).toBe("Zugewiesen");
  });

  it("nennt über der offenen Mail den ganzen Namen, meine ebenso hervorgehoben", () => {
    const mine = chip({ assignee: "jonas" }, false);
    expect(mine.textContent).toBe("Zugewiesen an Jonas Weber");
    expect(mine.className).toContain(STRONG);
  });
});
