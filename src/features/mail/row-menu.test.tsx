import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContextMenu } from "@/components/ui/context-menu";
import type { EmailSummary } from "@/jmap/types";
import type { Picked } from "@/lib/selection";
import type { Row } from "./list-frame";
import { useRowMenu } from "./row-menu";

/** Which mails the task dialog's "Mail danach archivieren" archived. */
const archived = vi.hoisted(() => vi.fn());
vi.mock("./selection-actions", () => ({
  useSelectionActions: ({ picked, folderId }: { picked: Picked[]; folderId?: string }) => ({
    accountId: "a1",
    read: true,
    flag: true,
    targets: [],
    toSnooze: [{ accountId: "a1", ids: picked.map(({ email }) => email.id), from: "inbox" }],
    taskStarts: () => picked.map(({ email }) => ({ title: email.subject ?? "", accountId: "a1" })),
    archiveAndClear: folderId
      ? async () => archived(picked.map(({ email }) => email.id))
      : undefined,
  }),
}));
// The dialog itself (task-dialog.tsx) shows the box where it gets `onArchive`.
vi.mock("../tasks/task-dialog", () => ({
  TaskDialog: ({ onArchive }: { onArchive?: () => Promise<unknown> }) => (
    <div role="dialog" aria-label="Aufgabe aus dieser Mail">
      {onArchive ? (
        <button type="button" onClick={() => void onArchive()}>
          Mail danach archivieren
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock("../categories/queries", () => ({ useCategories: () => [] }));
const snoozed = vi.hoisted(() => vi.fn(async () => async () => undefined));
vi.mock("../snooze/queries", () => ({ useSnoozeActions: () => ({ snooze: snoozed }) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

afterEach(cleanup);

const row: Row = {
  email: {
    id: "e1",
    threadId: "t1",
    mailboxIds: { inbox: true },
    keywords: {},
    from: [{ name: "Anna Weber", email: "anna@weber-haustechnik.test" }],
    to: null,
    subject: "Angebot Bad",
    receivedAt: "2026-10-28T09:00:00Z",
    preview: "Hallo",
    hasAttachment: false,
    size: 100,
  } satisfies EmailSummary,
};

const List = () => {
  const picks = { selected: new Set<string>(), picked: [], clear: () => undefined };
  const menu = useRowMenu(picks as never, () => "a1", {
    folderId: "inbox",
    inJunk: false,
    isDraft: false,
  });
  return (
    <>
      <ContextMenu label="Angebot Bad" menu={menu.menuFor(row)}>
        <a href="#mail">Angebot Bad</a>
      </ContextMenu>
      {menu.dialog}
    </>
  );
};

describe("the task from a row's menu", () => {
  // As from the selection bar and the open mail (message-toolbar.tsx): the mail may go to the
  // archive once its task is made.
  it("offers to archive the mail after, as the selection bar does", () => {
    render(<List />);
    fireEvent.contextMenu(screen.getByText("Angebot Bad"), { clientX: 120, clientY: 80 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Aufgabe aus dieser Mail" }));
    const dialog = screen.getByRole("dialog", { name: "Aufgabe aus dieser Mail" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mail danach archivieren" }));

    expect(archived).toHaveBeenCalledWith(["e1"]);
  });
});

describe("Wiedervorlage from a row's menu", () => {
  const openSnooze = () => {
    render(<List />);
    fireEvent.contextMenu(screen.getByText("Angebot Bad"), { clientX: 120, clientY: 80 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Wiedervorlage" }));
    return screen.getByRole("menu", { name: "Wiedervorlage" });
  };

  it("puts the mail away until a time from the list", () => {
    const times = openSnooze();
    fireEvent.click(within(times).getAllByRole("menuitem")[0]!);

    expect(snoozed).toHaveBeenCalledWith("a1", ["e1"], "inbox", expect.any(Date));
  });

  it("keeps the dialog for a time picked by hand after the menu is gone", () => {
    const times = openSnooze();
    fireEvent.click(within(times).getByRole("menuitem", { name: "Zeitpunkt wählen …" }));

    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Wieder vorlegen" })).not.toBeNull();
  });
});
