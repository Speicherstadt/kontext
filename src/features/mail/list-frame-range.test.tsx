import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { forwardRef, useImperativeHandle, useRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { ListFrame, type Row } from "./list-frame";

const go = vi.hoisted(() => vi.fn());
const route = vi.hoisted(() => ({ accountId: "" }));
vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => go,
  useParams: () => route,
}));
// jsdom misst nichts: Der Virtualizer zeigte sonst keine Zeile.
vi.mock("@tanstack/react-virtual", () => ({
  measureElement: () => 92,
  useVirtualizer: ({ count }: { count: number }) => ({
    options: { scrollMargin: 0 },
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: 0 })),
    getTotalSize: () => count * 92,
    scrollToIndex: () => undefined,
    scrollElement: null,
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
const useRefreshMails = vi.hoisted(() => vi.fn((_place?: object) => vi.fn()));
vi.mock("./use-refresh-mails", () => ({ useRefreshMails }));
vi.mock("./fetch-now-button", () => ({ FetchNowButton: () => null }));
vi.mock("./phone-bar", () => ({ PhoneBar: () => null }));
// Wie im Browser: Ein verdecktes Feld nimmt den Fokus nicht an; jsdom kennt die Klasse nicht.
vi.mock("./search-box", () => ({
  SearchBox: forwardRef((_, ref) => {
    const input = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => ({
      focus: () => {
        if (!input.current?.closest(".invisible")) input.current?.focus();
      },
    }));
    return <input ref={input} aria-label="Suche" />;
  }),
}));
vi.mock("./selection-bar", () => ({
  SelectionBar: ({ query }: { query?: string }) => <p>Leiste {query}</p>,
}));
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

afterEach(cleanup);

const mail = (id: string) =>
  ({ id, to: null, cc: null, keywords: {}, mailboxIds: {} }) as unknown as EmailSummary;
const show = (rows: Row[], search: object, fetchPlace?: { folderId?: string }) =>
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
      fetchPlace={fetchPlace}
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

it("„/“ hebt die Auswahl auf und springt in die Suche, die sie verdeckt", () => {
  route.accountId = "jonas";
  show([{ email: mail("1") }], {});
  fireEvent.click(screen.getByText("1"));
  expect(screen.getByText("Leiste")).toBeTruthy();
  fireEvent.keyDown(document.body, { key: "/" });
  expect(document.activeElement).toBe(screen.getByLabelText("Suche"));
  expect(screen.queryByText("Leiste")).toBeNull();
});

it("die Leiste nennt den Suchbegriff, dessen Feld sie verdeckt", () => {
  route.accountId = "all";
  show([{ email: mail("1") }], { q: "rechnung" });
  fireEvent.click(screen.getByText("1"));
  expect(screen.getByText("Leiste rechnung")).toBeTruthy();
});

it("„/“ wirkt auch, solange der Fokus nach dem Ankreuzen auf dem Kästchen steht", () => {
  route.accountId = "jonas";
  show([{ email: mail("1") }], {});
  fireEvent.click(screen.getByText("1"));
  const box = document.createElement("input");
  box.type = "checkbox";
  document.body.append(box);
  box.focus();
  fireEvent.keyDown(box, { key: "/" });
  const focused = document.activeElement;
  box.remove();
  expect(screen.queryByText("Leiste")).toBeNull();
  expect(focused).toBe(screen.getByLabelText("Suche"));
});

it("Esc hebt die Auswahl auf, auch mit dem Fokus auf einem Kästchen, nicht aus einem Textfeld (#707)", () => {
  route.accountId = "jonas";
  show(
    ["1", "2"].map((id) => ({ email: mail(id) })),
    {},
  );
  fireEvent.click(screen.getByText("2"), { shiftKey: true });
  expect(picked()).toEqual(["2"]);
  const field = document.body.appendChild(document.createElement("input"));
  fireEvent.keyDown(field, { key: "Escape" });
  expect(picked()).toEqual(["2"]);
  field.type = "checkbox";
  fireEvent.keyDown(field, { key: "Escape" });
  field.remove();
  expect(screen.queryAllByRole("button", { pressed: true })).toEqual([]);
});

it("j geht nach dem Ankreuzen neben dem Kästchen von dieser Mail aus", () => {
  route.accountId = "jonas";
  show(
    ["1", "2", "3", "4", "5"].map((id) => ({ email: mail(id) })),
    { email: "1" },
  );
  // Die Spalte nimmt den Klick an, aber keinen Fokus: Er steht danach auf der Seite.
  fireEvent.click(screen.getByText("3"));
  expect(picked()).toEqual(["3"]);
  fireEvent.keyDown(document.body, { key: "j" });
  expect(go.mock.lastCall![0].search({}).email).toBe("4");
});

it("ruft durch Herunterziehen dort ab, wo auch „Jetzt abrufen“ steht", () => {
  show([{ email: mail("1") }], {}, { folderId: "f1" });
  expect(useRefreshMails).toHaveBeenLastCalledWith({ folderId: "f1" });
});
