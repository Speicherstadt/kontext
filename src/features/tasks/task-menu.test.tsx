import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import { addDays, dateKey } from "@/lib/jscalendar";
import { shiftedReminder } from "@/lib/task-reminders";
import { DEFAULT_COLUMNS, type Task } from "@/lib/tasks";
import { TaskContextMenu } from "./task-menu";

// Die Mutationen des Servers gelingen; was sie bekommen, prüft der Test.
const update = vi.hoisted(() => vi.fn(async () => undefined));
const remove = vi.hoisted(() => vi.fn(async () => undefined));
// Ob die Aufgabe auf einem Board liegt, auf dem ich schreibe (sonst: von einer Kollegin mir zugewiesen).
const mine = vi.hoisted(() => ({ value: true }));
vi.mock("./queries", () => ({
  useTaskActions: () => ({ update, remove }),
  // Ein Projekt hat eigene Spalten; die anderen Boards die vorgegebenen.
  useColumns: (key: string) =>
    key === "p1"
      ? [
          { id: "open", name: "" },
          { id: "c-bestellt", name: "Bestellt" },
          { id: "done", name: "" },
        ]
      : DEFAULT_COLUMNS,
  useOnMyBoards: () => () => mine.value,
}));
const shown = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: shown }) }));

afterEach(cleanup);
beforeEach(() => {
  update.mockClear();
  remove.mockClear();
  shown.mockClear();
  mine.value = true;
});

const today = dateKey(new Date());

const task = (more: Partial<Task> = {}): Task =>
  ({
    id: "t1",
    accountId: "a",
    projectId: null,
    title: "Angebot Hoffmann",
    notes: "",
    status: "open",
    position: 1,
    assigneeId: null,
    dueDate: null,
    dueTime: null,
    checklist: [],
    links: [],
    priority: null,
    repeat: null,
    remindAt: null,
    ...more,
  }) as Task;

const Row = ({ of }: { of: Task }) => (
  <TaskContextMenu task={of}>
    <a href="#t1">{of.title}</a>
  </TaskContextMenu>
);

const openOn = (of: Task) => {
  render(
    <ConfirmProvider>
      <Row of={of} />
    </ConfirmProvider>,
  );
  fireEvent.contextMenu(screen.getByText(of.title), { clientX: 120, clientY: 80 });
  return screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
};

const pick = async (submenu: string, item: string) => {
  fireEvent.click(screen.getByRole("menuitem", { name: submenu }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: item }));
};

describe("a task's menu", () => {
  it("offers done, status, priority, due date and delete, named by the task", () => {
    expect(openOn(task())).toEqual(["Erledigt", "Status", "Priorität", "Fällig", "Löschen"]);
    expect(screen.getByRole("menu", { name: "Angebot Hoffmann" })).toBeTruthy();
  });

  it("ticks an open task off", async () => {
    openOn(task());
    fireEvent.click(screen.getByRole("menuitem", { name: "Erledigt" }));

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "done" }));
  });

  // Das Menü ist nach dem Klick zu und die Aufgabe je nach Ansicht weg; „Rückgängig“ wirkt trotzdem.
  it("says „erledigt“ with „Rückgängig“, which puts back the status it had, a column of its own too", async () => {
    openOn(task({ projectId: "p1", status: "c-bestellt" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Erledigt" }));

    await waitFor(() =>
      expect(shown).toHaveBeenCalledWith(
        "„Angebot Hoffmann“ erledigt",
        "info",
        expect.objectContaining({ undo: expect.any(Function) }),
      ),
    );
    update.mockClear();
    await shown.mock.calls[0]?.[2].undo();

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "c-bestellt" }));
  });

  it("says nothing when it reopens a done one", async () => {
    openOn(task({ status: "done" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Wieder öffnen" }));

    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(shown).not.toHaveBeenCalled();
  });

  it("says only the error when the server turns the ticking off down", async () => {
    update.mockRejectedValueOnce(new Error("Keine Rechte"));
    openOn(task());
    fireEvent.click(screen.getByRole("menuitem", { name: "Erledigt" }));

    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    expect(shown).toHaveBeenCalledWith("Das hat nicht geklappt: Keine Rechte", "error");
  });

  it("hands the error of „Rückgängig“ on to the notice, which says it", async () => {
    openOn(task());
    fireEvent.click(screen.getByRole("menuitem", { name: "Erledigt" }));
    await waitFor(() => expect(shown).toHaveBeenCalledTimes(1));
    update.mockRejectedValueOnce(new Error("Keine Rechte"));

    // Die Meldung (ui/toast.tsx) fängt den Fehler von `undo` und zeigt ihn.
    await expect(shown.mock.calls[0]?.[2].undo()).rejects.toThrow("Keine Rechte");
    expect(update).toHaveBeenLastCalledWith("t1", { status: "open" });
  });

  it("reopens a done one", async () => {
    expect(openOn(task({ status: "done" }))[0]).toBe("Wieder öffnen");
    fireEvent.click(screen.getByRole("menuitem", { name: "Wieder öffnen" }));

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "open" }));
  });

  it("moves it to another column of its board", async () => {
    openOn(task());
    await pick("Status", "In Arbeit");

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "doing" }));
  });

  it("offers the columns of its own board, a project's own ones too", async () => {
    openOn(task({ projectId: "p1" }));
    await pick("Status", "Bestellt");

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { status: "c-bestellt" }));
  });

  it("marks the priority it has and sets another", async () => {
    openOn(task({ priority: "low" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Priorität" }));
    const low = await screen.findByRole("menuitemradio", { name: "Niedrig" });
    expect(low.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Hoch" }));

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { priority: "high" }));
  });

  it("takes the priority away with „Ohne“", async () => {
    openOn(task({ priority: "high" }));
    await pick("Priorität", "Ohne");

    await waitFor(() => expect(update).toHaveBeenCalledWith("t1", { priority: null }));
  });

  it("makes it due tomorrow at its time, the reminder moving along", async () => {
    const before = task({ dueDate: today, dueTime: "23:00", remindAt: `${today}T21:00:00.000Z` });
    openOn(before);
    fireEvent.click(screen.getByRole("menuitem", { name: "Fällig" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Morgen" }));

    const tomorrow = addDays(today, 1);
    const remindAt = shiftedReminder(before, { dueDate: tomorrow, dueTime: "23:00" }, new Date());
    expect(remindAt).toBeTruthy();
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("t1", { dueDate: tomorrow, dueTime: "23:00", remindAt }),
    );
  });

  it("takes the due date and its time away with „Ohne Datum“", async () => {
    openOn(task({ dueDate: today, dueTime: "09:00" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fällig" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ohne Datum" }));

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("t1", { dueDate: null, dueTime: null }),
    );
  });

  it("offers „Ohne Datum“ only when it has one", async () => {
    openOn(task());
    fireEvent.click(screen.getByRole("menuitem", { name: "Fällig" }));

    expect(
      (await screen.findByRole("menu", { name: "Fällig" })).textContent?.includes("Ohne Datum"),
    ).toBe(false);
  });

  it("deletes after asking, and not when the question is turned down", async () => {
    const answer = async (button: string) => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Löschen" }));
      const question = await screen.findByRole("alertdialog", {
        name: "„Angebot Hoffmann“ löschen?",
      });
      fireEvent.click(within(question).getByRole("button", { name: button }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    };
    openOn(task());
    await answer("Abbrechen");
    expect(remove).not.toHaveBeenCalled();

    fireEvent.contextMenu(screen.getByText("Angebot Hoffmann"), { clientX: 120, clientY: 80 });
    await answer("Aufgabe löschen");
    await waitFor(() => expect(remove).toHaveBeenCalledWith("t1"));
  });

  // Wie in Zeile und Fenster: Eine Aufgabe, die mir eine Kollegin auf ihrem Board gab, ändere ich,
  // lösche sie aber nicht.
  // Wie im Fenster: Lehnt der Server die Änderung ab, sagt eine Meldung es, statt dass das Menü
  // still nichts tut.
  it("says so when the server turns a change down", async () => {
    update.mockRejectedValueOnce(new Error("Keine Rechte"));
    openOn(task());
    fireEvent.click(screen.getByRole("menuitem", { name: "Erledigt" }));

    await waitFor(() =>
      expect(shown).toHaveBeenCalledWith("Das hat nicht geklappt: Keine Rechte", "error"),
    );
  });

  it("leaves delete out on a colleague's board", () => {
    mine.value = false;
    expect(openOn(task())).toEqual(["Erledigt", "Status", "Priorität", "Fällig"]);
  });
});
