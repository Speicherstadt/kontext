/** Wann der Inhalt des Lesebereichs neu hereinkommt, und was beim Laden der nächsten Mail steht. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useShortcuts } from "@/components/use-shortcuts";
import type { Mailbox } from "@/jmap/types";
import { MessageView } from "./message-view";

type Mail = { id: string; threadId: string; subject: string; keywords: Record<string, boolean> };

const stub = vi.hoisted(() => ({
  mails: {} as Record<string, unknown>,
  layout: "single" as "single" | "cards",
  remove: vi.fn(),
  none: () => null,
}));

vi.mock("@/components/restored-place", () => ({ useLeaveMissing: () => undefined }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/mail-core/conversation-settings", () => ({
  useConversationLayout: () => stub.layout,
}));
vi.mock("@/mail-core/opened-mails", () => ({
  useShownSubject: ({ subject }: { subject: string }) => subject,
}));
vi.mock("./conversation", () => ({ EarlierMails: stub.none, LaterMails: stub.none }));
vi.mock("./conversation-view", () => ({
  ConversationView: ({ email }: { email: Mail }) => <h2>{email.subject}</h2>,
}));
vi.mock("./mail-parts", () => ({
  listedAttachments: () => [],
  MailContent: stub.none,
  MailMeta: stub.none,
  MailNotices: stub.none,
  SenderLine: stub.none,
  SharedMailboxNote: stub.none,
  useMarkRead: () => undefined,
}));
vi.mock("./message-details", () => ({ MessageDetails: stub.none }));
vi.mock("./message-toolbar", () => ({
  Toolbar: ({ email }: { email: Mail }) => {
    useShortcuts({ "#": () => stub.remove(email.id) });
    return <div role="toolbar" />;
  },
  useCloseMail: () => () => undefined,
}));
vi.mock("./queries", () => ({
  useEmail: (_: string, id?: string) => ({
    data: id && stub.mails[id],
    isPending: !id || !(id in stub.mails),
  }),
}));
vi.mock("./readers", () => ({ useReading: () => undefined }));
vi.mock("./reply-buttons", () => ({ ReplyButtons: stub.none }));
vi.mock("./sender-panel", () => ({ SenderPanel: stub.none }));

const mail = (id: string, threadId = `t-${id}`): Mail => ({
  id,
  threadId,
  subject: `Betreff ${id}`,
  keywords: {},
});

const view = (emailId?: string) => (
  <MessageView accountId="a" mailbox={{ id: "inbox" } as Mailbox} emailId={emailId} />
);
const article = () => screen.queryByRole("article");
const enters = () => article()?.classList.contains("enter-content");
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  stub.mails = { "1": mail("1"), "2": mail("2") };
  stub.layout = "single";
  stub.remove.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each(["single", "cards"] as const)("Der Inhalt (%s)", (layout) => {
  beforeEach(() => {
    stub.layout = layout;
  });

  it("bleibt bei einer Aktualisierung derselben Mail dasselbe Element", () => {
    const { rerender } = render(view("1"));
    const before = article();
    expect(enters()).toBe(true);
    stub.mails["1"] = { ...mail("1"), keywords: { $seen: true, $flagged: true } };
    rerender(view("1"));
    expect(article()).toBe(before);
  });

  it("kommt bei einer anderen Mail neu herein, die Leiste bleibt stehen", () => {
    const { rerender } = render(view("1"));
    const [before, toolbar] = [article(), screen.getByRole("toolbar")];
    wait(1000);
    rerender(view("2"));
    expect(article()).not.toBe(before);
    expect(enters()).toBe(true);
    expect(screen.getByRole("toolbar")).toBe(toolbar);
  });

  it("kommt beim schnellen Blättern ohne Bewegung", () => {
    const { rerender } = render(view("1"));
    wait(1000);
    rerender(view("2"));
    wait(80);
    rerender(view("1"));
    expect(enters()).toBe(false);
    wait(1000);
    rerender(view("2"));
    expect(enters()).toBe(true);
  });
});

it("bleibt stehen, wenn in der Unterhaltung eine andere Mail gewählt wird", () => {
  stub.layout = "cards";
  stub.mails = { "1": mail("1", "t"), "2": mail("2", "t") };
  const { rerender } = render(view("1"));
  const before = article();
  rerender(view("2"));
  expect(article()).toBe(before);
});

describe("Solange die nächste Mail lädt", () => {
  const openLoading = () => {
    const { rerender } = render(view("1"));
    delete stub.mails["2"];
    rerender(view("2"));
    return rerender;
  };

  it("steht kurz die vorige da, aber weder zum Klicken noch für Tasten", () => {
    const rerender = openLoading();
    expect(screen.getByText("Betreff 1").closest("[inert]")).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "#" });
    expect(stub.remove).not.toHaveBeenCalled();
    stub.mails["2"] = mail("2");
    rerender(view("2"));
    expect(screen.getByText("Betreff 2").closest("[inert]")).toBeNull();
    fireEvent.keyDown(document.body, { key: "#" });
    expect(stub.remove).toHaveBeenCalledExactlyOnceWith("2");
  });

  it("weicht sie einem Platzhalter, wenn es dauert", () => {
    openLoading();
    expect(screen.queryByRole("status")).toBeNull();
    wait(200);
    expect(screen.queryByText("Betreff 1")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Lädt …");
  });

  it("steht nach dem Schließen nicht noch einmal da", () => {
    const { rerender } = render(view("1"));
    rerender(view());
    delete stub.mails["2"];
    rerender(view("2"));
    expect(screen.queryByText("Betreff 1")).toBeNull();
  });
});
