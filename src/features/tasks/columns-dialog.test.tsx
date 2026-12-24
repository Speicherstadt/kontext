import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_COLUMNS } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { ColumnsDialog } from "./columns-dialog";

const board = vi.hoisted(() => ({ sort: "manual" as "manual" | "priority" }));
vi.mock("./queries", () => ({
  useColumns: () => DEFAULT_COLUMNS,
  useSort: () => board.sort,
  useSetSort: () => async () => undefined,
  useTaskActions: () => ({ saveColumns: async () => undefined }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));

afterEach(cleanup);

const open = () =>
  render(<ColumnsDialog boardId="b1" title="Aufgaben" onClose={() => undefined} />);

describe("Spalten und Reihenfolge der Karten", () => {
  it("beschreibt „Nach Priorität“ durch den Hinweis, nicht durch den Namen", () => {
    board.sort = "priority";
    open();
    screen.getByRole("combobox", {
      name: m.tasks_sort(),
      description: m.tasks_sort_priority_hint(),
    });
  });

  it("lässt bei der manuellen Reihenfolge keine Beschreibung und keinen Verweis zurück", () => {
    board.sort = "manual";
    open();
    const sort = screen.getByRole("combobox", { name: m.tasks_sort(), description: "" });
    expect(sort.getAttribute("aria-describedby")).toBeNull();
  });
});
