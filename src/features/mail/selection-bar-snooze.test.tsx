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
    jonas: [
      { id: "b", role: "sent" },
      { id: "g", role: "scheduled" },
    ],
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

const mailIn = (folder: string) =>
  ({ id: "1", keywords: {}, mailboxIds: { [folder]: true }, from: [] }) as unknown as EmailSummary;
const snooze = (route: Record<string, string>, count: 0 | 1, folderId?: string) => {
  params.current = route;
  const f = () => undefined;
  render(
    <SelectionBar
      picked={
        count
          ? [
              {
                accountId: "jonas",
                email: mailIn(route.mailboxId === "scheduled" || folderId === "g" ? "g" : "b"),
              },
            ]
          : []
      }
      allPicked={false}
      onPickAll={f}
      onClear={f}
      onMoved={f}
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

it.each([
  ["Geplant", { accountId: "jonas", mailboxId: "g" }, "g"],
  ["Alle Geplanten", { accountId: "all", mailboxId: "scheduled" }, undefined],
])("in „%s“ bleibt der erste Knopf mit der ersten Mail derselbe", (_, route, folderId) => {
  const names = ([0, 1] as const).map((count) => {
    snooze(route, count, folderId);
    const all = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"));
    cleanup();
    return all.filter((name) => name !== "Auswahl aufheben")[0];
  });
  expect(names).toEqual(["Löschen", "Löschen"]);
});
