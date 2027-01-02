/** Wohin der Tastaturfokus geht, wenn die Auswahlleiste über der Mailliste kommt oder geht (#751). */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { ListFrame, type Row } from "./list-frame";

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => vi.fn(),
  useParams: () => ({ accountId: "jonas" }),
}));
// jsdom misst nichts: Der Virtualizer zeigte sonst keine Zeile.
vi.mock("@tanstack/react-virtual", () => ({
  measureElement: () => 92,
  useVirtualizer: ({ count }: { count: number }) => ({
    options: { scrollMargin: 0 },
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: 0 })),
    getTotalSize: () => count * 92,
    measureElement: () => undefined,
  }),
}));
vi.mock("./message-row", () => ({
  MessageRow: ({ row, onPick }: { row: Row; onPick: (shift: boolean) => void }) => (
    <>
      <input type="checkbox" aria-label={`Box ${row.email.id}`} onClick={() => onPick(false)} />
      <a href="#mail">{row.email.id}</a>
    </>
  ),
}));
vi.mock("../snooze/snooze-menu", () => ({ SnoozeMenu: () => null }));
vi.mock("./selection-actions", () => ({
  useSelectionActions: () => ({ targets: [], accountId: null }),
}));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
vi.mock("./use-refresh-mails", () => ({ useRefreshMails: () => vi.fn() }));
vi.mock("./phone-bar", () => ({ PhoneBar: () => null }));
vi.mock("./search-box", () => ({ SearchBox: () => <input aria-label="Suche" /> }));
vi.mock("./sort-menu", () => ({ SortMenu: () => null }));
vi.mock("./eml-import", () => ({ useFileDrop: () => ({}) }));
vi.mock("./queries", () => ({ useMailAccounts: () => [], useAllMailboxes: () => new Map() }));
vi.mock("./row-menu", () => ({ useRowMenu: () => ({ menuFor: () => null, dialog: null }) }));
vi.mock("./swipe-action", () => ({ useSwipeAction: () => () => undefined }));
vi.mock("./use-thread-info", () => ({
  useThreadInfo: () => ({ answers: new Map(), groups: new Map(), overdue: new Map() }),
}));
vi.mock("@/components/shell/tab-bar-slot", () => ({ TabBar: () => null }));
vi.mock("@/features/notifications/device-offer", () => ({ DeviceOffer: () => null }));
vi.mock("@/features/photos/queries", () => ({ usePictureOf: () => () => ({}) }));
vi.mock("@/mail-core/sender-history", () => ({
  NO_HISTORY: {},
  useListSenderHistories: () => () => ({}),
}));
vi.mock("@/mail-core/own-addresses", () => ({ useBadgeAddresses: () => () => [] }));
vi.mock("@/mail-core/thread-view", () => ({ useThreadView: () => false }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(cleanup);

const show = (search: object = {}) =>
  render(
    <ListFrame
      title="Posteingang"
      accountLabel=""
      unread={0}
      rows={["1", "2", "3", "4"].map((id) => ({
        email: { id, to: null, cc: null, keywords: {}, mailboxIds: {} } as unknown as EmailSummary,
      }))}
      isPending={false}
      isFetchingMore={false}
      onNearEnd={() => undefined}
      search={search as never}
      showRecipient={false}
      isDraft={false}
      filters={[]}
    />,
  );
const focused = () => document.activeElement?.textContent;
const clearButton = () => screen.getByRole("button", { name: "Auswahl aufheben" });

it("„Auswahl aufheben“ gibt den Fokus der zuletzt angekreuzten Mail", () => {
  show({ email: "1" });
  fireEvent.click(screen.getByLabelText("Box 4"));
  fireEvent.click(screen.getByLabelText("Box 2"));
  clearButton().focus();
  fireEvent.click(clearButton());
  expect(focused()).toBe("2");
});

it("Esc in der Leiste tut es auch", () => {
  show();
  fireEvent.click(screen.getByLabelText("Box 3"));
  clearButton().focus();
  fireEvent.keyDown(clearButton(), { key: "Escape" });
  expect(focused()).toBe("3");
});

it("„Auswählen“ gibt den Fokus an „Alle auswählen“, ohne Auswahl geht er dann zur offenen Mail", () => {
  show({ email: "3" });
  const select = screen.getByRole("button", { name: "Auswählen" });
  select.focus();
  fireEvent.click(select);
  expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Alle auswählen" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(focused()).toBe("3");
});

it("ohne offene Mail geht er zur ersten", () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Auswählen" }));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(focused()).toBe("1");
});

it("ein Fokus außerhalb der Leiste bleibt, wo er ist", () => {
  show();
  const box = screen.getByLabelText("Box 2");
  box.focus();
  fireEvent.click(box);
  expect(document.activeElement).toBe(box);
  fireEvent.keyDown(box, { key: "Escape" });
  expect(screen.queryByText("1 ausgewählt")).toBeNull();
  expect(document.activeElement).toBe(box);
});

it("steht der Fokus nirgends, etwa nach dem Wegscrollen der Zeile, holt ihn die Liste nicht", () => {
  show();
  fireEvent.click(screen.getByLabelText("Box 2"));
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByText("1 ausgewählt")).toBeNull();
  expect(document.activeElement).toBe(document.body);
});
