import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { BirthdaysToggle } from "./birthdays";
import { TasksToggle } from "./task-chip";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("../tasks/queries", () => ({ useTaskActions: () => ({}) }));
vi.mock("../tasks/task-menu", () => ({ TaskContextMenu: () => null }));
vi.mock("@/contacts-core/queries", () => ({ useContacts: () => ({ data: [] }) }));

afterEach(cleanup);

describe("Kalender: Schalter in der Seitenleiste", () => {
  it("benennt „Aufgaben“ ohne Hinweis und beschreibt die Checkbox damit", () => {
    render(<TasksToggle />);
    screen.getByRole("checkbox", {
      name: m.calendar_tasks(),
      description: m.calendar_tasks_hint(),
    });
  });

  it("beschreibt „Geburtstage“ durch den Hinweis, der Name bleibt der des Schalters", () => {
    render(<BirthdaysToggle />);
    screen.getByRole("checkbox", {
      name: m.calendar_show({ name: m.calendar_birthdays() }),
      description: m.calendar_birthdays_hint(),
    });
  });
});
