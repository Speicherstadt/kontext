import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { m } from "@/paraglide/messages";
import { TaskReminder } from "./task-reminder";

afterEach(cleanup);

const none = { dueDate: null, dueTime: null, remindAt: null };

describe("TaskReminder", () => {
  it("describes the choice by the hint while no own time is picked", () => {
    render(<TaskReminder task={none} onChange={() => undefined} />);
    screen.getByRole("combobox", { name: m.tasks_remind(), description: m.tasks_remind_hint() });
  });

  it("leaves no description and no dangling reference once the time is picked by hand", () => {
    render(
      <TaskReminder
        task={{ dueDate: "2030-01-10", dueTime: null, remindAt: "2030-01-09T10:00:00.000Z" }}
        onChange={() => undefined}
      />,
    );
    const choice = screen.getByRole("combobox", { name: m.tasks_remind(), description: "" });
    expect(choice.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText(m.tasks_remind_hint())).toBeNull();
  });
});
