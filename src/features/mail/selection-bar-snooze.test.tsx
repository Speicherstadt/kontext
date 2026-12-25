/** „Wiedervorlage“ in der Auswahlleiste: Sie kommt und geht nicht mit der ersten Mail (#752). */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { SelectionBar } from "./selection-bar";

const params = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => params.current,
}));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => vi.fn() }));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
vi.mock("../snooze/snooze-menu", () => ({
  SnoozeMenu: ({ targets }: { targets: unknown[] }) => (
    <button type="button" disabled={!targets.length}>
      Wiedervorlage
    </button>
  ),
}));
vi.mock("./queries", () => ({
  useAllMailboxes: () => ({
    jonas: [{ id: "b", role: "sent" }],
    info: [{ id: "b", role: "inbox" }],
  }),
  useMailAccounts: () => [{ id: "jonas", name: "jonas", isPersonal: true }],
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
afterEach(cleanup);

const sent = {
  id: "1",
  keywords: {},
  mailboxIds: { b: true },
  from: [],
} as unknown as EmailSummary;
const snooze = (route: Record<string, string>, count: 0 | 1, folderId?: string) => {
  params.current = route;
  const f = () => undefined;
  render(
    <SelectionBar
      picked={count ? [{ accountId: "jonas", email: sent }] : []}
      allPicked={false}
      onPickAll={f}
      onClear={f}
      onLeave={f}
      folderId={folderId}
      inJunk={false}
      isDraft={false}
    />,
  );
  const button = screen.queryByRole("button", {
    name: "Wiedervorlage",
  }) as HTMLButtonElement | null;
  return button && (button.disabled ? "aus" : "an");
};

it("ohne Auswahl entscheidet der Ordner im Postfach der Adresse", () => {
  expect(snooze({ accountId: "jonas" }, 0, "b")).toBeNull();
  cleanup();
  expect(snooze({ accountId: "info" }, 0, "b")).toBe("aus");
});

it.each([0, 1] as const)(
  "steht in der Suche auch bei einer gesendeten Mail da: %s gewählt",
  (count) => {
    expect(snooze({ accountId: "all", mailboxId: "search" }, count)).toBe("aus");
  },
);

it.each([0, 1] as const)("fehlt in „Alle Gesendet“ von Anfang an: %s gewählt", (count) => {
  expect(snooze({ accountId: "all", mailboxId: "sent" }, count)).toBeNull();
});
