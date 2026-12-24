import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DayTask } from "@/lib/task-context";
import { TaskChip } from "./task-chip";

const update = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../tasks/queries", () => ({ useTaskActions: () => ({ update }) }));
// Das Menü hat seine eigene Datei; hier zählt der Ring.
vi.mock("../tasks/task-menu", () => ({
  TaskContextMenu: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#t1">{children}</a>,
}));
const shown = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: shown }) }));

afterEach(cleanup);
beforeEach(() => {
  update.mockClear();
  shown.mockClear();
});

const entry = {
  task: { id: "t1", title: "Angebot Hoffmann", status: "c-bestellt" },
  overdue: false,
};

const tick = () => {
  render(<TaskChip entry={entry as unknown as DayTask} />);
  fireEvent.click(screen.getByRole("button", { name: /Angebot Hoffmann/ }));
};

describe("Kalender: der Ring einer Aufgabe", () => {
  it("hakt ab, sagt es mit „Rückgängig“ und schreibt den Status von vorher zurück", async () => {
    tick();
    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "done" }));
    await waitFor(() =>
      expect(shown).toHaveBeenCalledWith(
        "„Angebot Hoffmann“ erledigt",
        "info",
        expect.objectContaining({ action: expect.objectContaining({ label: "Rückgängig" }) }),
      ),
    );
    update.mockClear();
    shown.mock.calls[0]?.[2].action.run();

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "c-bestellt" }));
  });

  it("sagt nur den Fehler, wenn der Server das Abhaken ablehnt", async () => {
    update.mockRejectedValueOnce(new Error("Keine Rechte"));
    tick();

    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    expect(shown).toHaveBeenCalledWith("Das hat nicht geklappt: Keine Rechte", "error");
  });
});
