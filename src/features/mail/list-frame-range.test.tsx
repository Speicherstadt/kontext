import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { ListFrame, type Row } from "./list-frame";

const route = vi.hoisted(() => ({ accountId: "" }));
vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => vi.fn(),
  useParams: () => route,
}));
// jsdom misst nichts: Der Virtualizer zeigte sonst keine Zeile.
vi.mock("@tanstack/react-virtual", () => ({
  measureElement: () => 92,
  useVirtualizer: ({ count }: { count: number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: 0 })),
    getTotalSize: () => count * 92,
    measureElement: () => undefined,
  }),
}));
vi.mock("./message-row", () => ({
  MessageRow: (props: {
    row: Row;
    active: boolean;
    selected: boolean;
    onPick: (shift: boolean) => void;
  }) => (
    <button
      type="button"
      aria-current={props.active}
      aria-pressed={props.selected}
      onClick={(event) => props.onPick(event.shiftKey)}
    >
      {props.row.email.id}
    </button>
  ),
}));
vi.mock("./phone-bar", () => ({ PhoneBar: () => null }));
vi.mock("./search-box", () => ({ SearchBox: () => null }));
vi.mock("./selection-bar", () => ({ SelectionBar: () => null }));
vi.mock("./sort-menu", () => ({ SortMenu: () => null }));
vi.mock("./eml-import", () => ({ useFileDrop: () => ({}) }));
vi.mock("./queries", () => ({ useMailAccounts: () => [], useAllMailboxes: () => new Map() }));
vi.mock("./row-menu", () => ({ useRowMenu: () => ({ menuFor: () => null, dialog: null }) }));
vi.mock("./swipe-action", () => ({ useSwipeAction: () => () => undefined }));
vi.mock("./use-thread-info", () => ({
  useThreadInfo: () => ({ answers: new Map(), groups: new Map() }),
}));
vi.mock("@/components/shell/tab-bar-slot", () => ({ TabBar: () => null }));
vi.mock("@/components/undo", () => ({ useUndoShortcut: () => undefined }));
vi.mock("@/features/notifications/device-offer", () => ({ DeviceOffer: () => null }));
vi.mock("@/features/photos/queries", () => ({ usePhotoOf: () => () => undefined }));
vi.mock("@/mail-core/first-contact", () => ({ useListFirstContacts: () => new Set() }));
vi.mock("@/mail-core/own-addresses", () => ({ useBadgeAddresses: () => () => [] }));
vi.mock("@/mail-core/thread-view", () => ({ useThreadView: () => false }));

afterEach(cleanup);

const mail = (id: string) =>
  ({ id, to: null, cc: null, keywords: {}, mailboxIds: {} }) as unknown as EmailSummary;
const show = (rows: Row[], search: object) =>
  render(
    <ListFrame
      title="Posteingang"
      accountLabel=""
      unread={0}
      rows={rows}
      isPending={false}
      isFetchingMore={false}
      onNearEnd={() => undefined}
      search={search as never}
      showRecipient={false}
      isDraft={false}
      filters={[]}
    />,
  );
const picked = () =>
  screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent);

it("Shift beginnt im Ordner bei der Mail aus der URL", () => {
  route.accountId = "jonas";
  show(
    ["1", "2", "3", "4"].map((id) => ({ email: mail(id) })),
    { email: "2" },
  );
  fireEvent.click(screen.getByText("4"), { shiftKey: true });
  expect(picked()).toEqual(["2", "3", "4"]);
});

it("Shift beginnt auch in „Alle Posteingänge“ und der Suche bei der Mail aus der URL", () => {
  // Dort heißt das Konto der Route „all“ (ALL_ACCOUNTS in mail-page.tsx), das der Mail steht in `account`.
  route.accountId = "all";
  const row = (account: string, id: string): Row => ({
    email: mail(id),
    account: { id: account, label: account },
  });
  show([row("jonas", "1"), row("info", "2"), row("jonas", "3"), row("info", "4")], {
    email: "2",
    account: "info",
  });
  expect(screen.getByText("2").getAttribute("aria-current")).toBe("true");
  fireEvent.click(screen.getByText("4"), { shiftKey: true });
  expect(picked()).toEqual(["2", "3", "4"]);
});
