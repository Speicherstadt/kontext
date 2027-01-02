import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { SelectionBar } from "./selection-bar";

vi.mock("@tanstack/react-router", () => ({ useParams: () => ({ accountId: "jonas" }) }));
vi.mock("../snooze/snooze-menu", () => ({ SnoozeMenu: () => null }));
vi.mock("./selection-actions", () => ({
  useSelectionActions: () => ({ targets: [], accountId: null }),
}));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(cleanup);

it("zeigt den Suchbegriff neben der Zahl, ohne ihn jedes Mal vorlesen zu lassen", () => {
  const email = { id: "1", keywords: {}, mailboxIds: {} } as unknown as EmailSummary;
  const { container } = render(
    <SelectionBar
      picked={[{ accountId: "jonas", email }]}
      allPicked
      onPickAll={() => undefined}
      onClear={() => undefined}
      onMoved={() => undefined}
      onLeave={() => undefined}
      inJunk={false}
      isDraft={false}
      query="rechnung"
    />,
  );
  expect(screen.getByText("· rechnung").closest("[aria-live]")).toBeNull();
  expect(screen.getByText("1 ausgewählt").getAttribute("aria-live")).toBe("polite");
  // Daran erkennt das ✕ der Mail, dass Esc zuerst der Auswahl gilt.
  expect(container.querySelector("[data-selection-bar]")).toBeTruthy();
});
