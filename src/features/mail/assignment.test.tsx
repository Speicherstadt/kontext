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

const STRONG = "bg-accent-fill";

const chip = (stored: Record<string, unknown>, compact = true) => {
  render(
    <AssignmentChip email={{ metadata: { [ASSIGNMENT_NAMESPACE]: stored } }} compact={compact} />,
  );
  return screen.getByTitle(/Zugewiesen|Erledigt/);
};

afterEach(cleanup);

describe("AssignmentChip", () => {
  it("hebt in der Liste hervor, was mir zugewiesen ist, als „Mir“", () => {
    const mine = chip({ assignee: "jonas" });
    expect(mine.textContent).toBe("Mir");
    expect(mine.className).toContain(STRONG);
  });

  it("nennt Kollegen ruhig beim Vornamen", () => {
    const others = chip({ assignee: "anna" });
    expect(others.textContent).toBe("Anna");
    expect(others.className).not.toContain(STRONG);
  });

  it("hebt Erledigtes nicht hervor, auch wenn es meins war", () => {
    const done = chip({ assignee: "jonas", state: "done" });
    expect(done.textContent).toBe("Erledigt · Jonas");
    expect(done.className).not.toContain(STRONG);
  });

  it("nennt über der offenen Mail den ganzen Namen, meine ebenso hervorgehoben", () => {
    const mine = chip({ assignee: "jonas" }, false);
    expect(mine.textContent).toBe("Zugewiesen an Jonas Weber");
    expect(mine.className).toContain(STRONG);
  });
});
