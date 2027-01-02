import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail, Mailbox } from "@/jmap/types";

const stub = vi.hoisted(() => ({
  navigate: vi.fn(),
  none: () => null,
  children: ({ children }: { children?: ReactNode }) => children ?? null,
  thread: [] as unknown[],
  layout: "cards" as "cards" | "single",
}));

vi.mock("@tanstack/react-router", () => ({
  Link: stub.children,
  useNavigate: () => stub.navigate,
}));
vi.mock("@/account/queries", () => ({ usePersonalAccountId: () => "a" }));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/button", () => ({ Button: stub.children }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/components/use-print-key", () => ({ usePrintKey: () => undefined }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => ({}),
  useMailActions: () => ({}),
}));
vi.mock("@/mail-core/conversation-settings", () => ({
  useConversationLayout: () => stub.layout,
  useConversationOrder: () => "newest",
}));
vi.mock("@/mail-core/external-hint", () => ({ useExternalHint: () => ({ data: undefined }) }));
vi.mock("@/mail-core/own-addresses", () => ({
  useOwnAddresses: () => ({ of: () => [], label: () => "" }),
}));
vi.mock("@/mail-core/thread-view", () => ({ useThreadView: () => false }));
vi.mock("@/mail-core/toolbar-button", () => ({ ToolbarButton: stub.none }));
vi.mock("../categories/category-dialog", () => ({ CategoryDialog: stub.none }));
vi.mock("../categories/category-menu", () => ({ CategorySubmenu: stub.none }));
vi.mock("../chat/discuss-dialog", () => ({ DiscussDialog: stub.none }));
vi.mock("../rules/block-sender", () => ({ useBlockSender: () => vi.fn() }));
vi.mock("../rules/rule-dialog", () => ({ OwnRuleDialog: stub.none }));
vi.mock("../snooze/snooze-menu", () => ({ SnoozeMenu: stub.none }));
vi.mock("../tasks/task-dialog", () => ({ TaskDialog: stub.none }));
vi.mock("./assignment", () => ({ AssignMenu: stub.none }));
vi.mock("./conversation", () => ({ useThread: () => stub.thread }));
vi.mock("./message-more-menu", () => ({ MoreMenu: stub.none }));
vi.mock("./print-mail", () => ({ usePrintMail: () => vi.fn() }));
vi.mock("./queries", () => ({
  useAllMailboxes: () => [],
  useMailAccounts: () => [],
  useMailboxes: () => ({ data: [] }),
}));
vi.mock("./remote-images", () => ({ useRemoteImages: () => ({ allowRemote: false }) }));
vi.mock("./report-phishing", () => ({ useReportPhishing: () => undefined }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));

import { Toolbar } from "./message-toolbar";

afterEach(() => {
  cleanup();
  stub.navigate.mockReset();
  stub.layout = "cards";
});

const summary = (id: string, day: number) => ({
  id,
  threadId: "t1",
  receivedAt: `2026-12-0${day}T09:00:00Z`,
  mailboxIds: { inbox: true },
  keywords: { $seen: true },
  from: [{ name: "Tom Berger", email: "tom@kunde.test" }],
  subject: "Angebot",
  preview: "",
});

describe("Werkzeugleiste als Karten: Taste r", () => {
  it("antwortet wie „Antworten an …“ im Kopf auf die neueste Mail, nicht auf die gewählte ältere", () => {
    // In der Liste ist die älteste Mail gewählt; die neueste ist m3.
    stub.thread = [summary("m1", 1), summary("m2", 2), summary("m3", 3)];
    const email = { ...summary("m1", 1), to: [], cc: [] } as unknown as EmailDetail;
    render(
      <Toolbar
        accountId="a"
        mailbox={{ id: "inbox", role: "inbox", myRights: {} } as unknown as Mailbox}
        email={email}
      />,
    );
    fireEvent.keyDown(document.body, { key: "r" });
    expect(stub.navigate).toHaveBeenCalledTimes(1);
    const { search } = stub.navigate.mock.calls[0]![0] as {
      search: (prev: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(search({ email: "m1" })).toEqual({ email: "m1", source: "m3", compose: "reply" });
  });
});

describe("Werkzeugleiste als einzelne Mail: Taste r", () => {
  it("antwortet auf die gewählte Mail, nicht auf die neueste der Unterhaltung", () => {
    stub.layout = "single";
    stub.thread = [summary("m1", 1), summary("m2", 2), summary("m3", 3)];
    const email = { ...summary("m1", 1), to: [], cc: [] } as unknown as EmailDetail;
    render(
      <Toolbar
        accountId="a"
        mailbox={{ id: "inbox", role: "inbox", myRights: {} } as unknown as Mailbox}
        email={email}
      />,
    );
    fireEvent.keyDown(document.body, { key: "r" });
    const { search } = stub.navigate.mock.calls[0]![0] as {
      search: (prev: Record<string, unknown>) => Record<string, unknown>;
    };
    expect(search({ email: "m1" })).toEqual({ email: "m1", source: "m1", compose: "reply" });
  });
});
