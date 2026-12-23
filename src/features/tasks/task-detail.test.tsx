import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dateKey } from "@/lib/jscalendar";
import { DEFAULT_COLUMNS, repeatHint, type Task } from "@/lib/tasks";
import { m } from "@/paraglide/messages";
import { companyDay } from "../../../server/model/tasks";
import { TaskDetail } from "./task-detail";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/directory/queries", () => ({
  useMe: () => "p1",
  usePeople: () => [],
}));
vi.mock("@/features/documents/document-actions", () => ({ LinkDocument: () => null }));
vi.mock("@/features/documents/queries", () => ({ useDocumentsConnected: () => false }));
vi.mock("@/features/documents/use-share-with", () => ({ useShareWith: () => ({ task: vi.fn() }) }));
vi.mock("@/features/links/item-link", () => ({ ItemLink: () => null, LinkIcon: () => null }));
vi.mock("./delete-task", () => ({ DeleteTaskButton: () => null, useDeleteTask: () => vi.fn() }));
vi.mock("./priority-mark", () => ({ PriorityField: () => null }));
vi.mock("./queries", () => ({
  useBoards: () => [],
  useColumns: () => DEFAULT_COLUMNS,
  useOnMyBoards: () => () => true,
}));
vi.mock("./save-task", () => ({ useSaveTask: () => vi.fn() }));
vi.mock("./task-checklist", () => ({ TaskChecklist: () => null }));
vi.mock("./task-reminder", () => ({ TaskReminder: () => null }));

afterEach(cleanup);

const task = (more: Partial<Task>): Task =>
  ({
    id: "t1",
    accountId: "a",
    projectId: null,
    title: "Angebot Hoffmann",
    notes: "",
    status: "open",
    position: 1,
    assigneeId: null,
    dueDate: dateKey(new Date()),
    dueTime: null,
    checklist: [],
    links: [],
    priority: null,
    repeat: "daily",
    createdAt: "2026-01-02T10:00:00.000Z",
    remindAt: null,
    ...more,
  }) as Task;

describe("Aufgabe: Wiederholung", () => {
  it("beschreibt die Auswahl durch den Hinweis, wann die Aufgabe wiederkommt", () => {
    const repeating = task({});
    const hint = repeatHint(repeating, companyDay(new Date()));
    expect(hint).toBeTruthy();
    render(<TaskDetail task={repeating} />);
    screen.getByRole("combobox", { name: m.tasks_repeat(), description: hint ?? "" });
  });

  it("lässt ohne Wiederholung keine Beschreibung und keinen Verweis zurück", () => {
    render(<TaskDetail task={task({ repeat: null })} />);
    const repeat = screen.getByRole("combobox", { name: m.tasks_repeat(), description: "" });
    expect(repeat.getAttribute("aria-describedby")).toBeNull();
  });
});
