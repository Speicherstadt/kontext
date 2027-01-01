import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary, Mailbox } from "@/jmap/types";
import { readingOffline } from "@/lib/reading-offline";

const stub = vi.hoisted(() => ({
  none: () => null,
  setSeen: vi.fn(async (_ids: string[], _seen: boolean) => undefined),
  thread: [] as unknown[],
  restored: false,
  // Lädt noch: Die Mail oder der Thread kommt aus dem Cache und wird gerade neu geholt.
  emailFetching: false,
  threadFetching: false,
}));

vi.mock("@/components/restored-place", () => ({ useRestored: () => stub.restored }));
vi.mock("@/components/ui/avatar", () => ({ Avatar: stub.none }));
vi.mock("@/mail-core/actions", () => ({
  useEmailActions: () => ({ setSeen: stub.setSeen, setCategory: vi.fn() }),
}));
vi.mock("@/mail-core/conversation-settings", () => ({
  useConversationLayout: () => "cards",
  useConversationOrder: () => "newest",
}));
// Nur „Einklappen“, damit ein Test eine Karte von Hand zuklappen kann.
vi.mock("./card-actions", () => ({
  CardActions: ({ onCollapse }: { onCollapse: () => void }) => (
    <button type="button" onClick={onCollapse}>
      Einklappen
    </button>
  ),
}));
vi.mock("./conversation", () => ({
  useThread: () => stub.thread,
  useThreadQuery: () => ({ data: stub.thread, isFetching: stub.threadFetching }),
}));
vi.mock("./mail-parts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./mail-parts")>()),
  listedAttachments: () => [],
  MailContent: stub.none,
  MailMeta: stub.none,
  MailNotices: stub.none,
  // Nur die Aktionen der Karte, an denen „Einklappen“ hängt.
  SenderLine: ({ actions }: { actions: ReactNode }) => actions,
  SharedMailboxNote: stub.none,
}));
vi.mock("./message-details", () => ({ MessageDetails: stub.none }));
vi.mock("./queries", () => ({
  useEmail: (_: string, id: string) => ({
    data: stub.thread.find((mail) => (mail as EmailSummary).id === id),
    isFetching: stub.emailFetching,
  }),
  useMailboxes: () => ({
    data: [
      { id: "inbox", role: "inbox", myRights: { maySetSeen: true } },
      { id: "sent", role: "sent", myRights: { maySetSeen: true } },
    ],
  }),
}));
vi.mock("./reply-buttons", () => ({
  QuickReply: stub.none,
  ReplyButtons: () => <span>Antwort-Leiste</span>,
}));

import { ConversationView } from "./conversation-view";
import { useMarkRead } from "./mail-parts";

afterEach(() => {
  cleanup();
  stub.setSeen.mockClear();
  stub.restored = false;
  stub.emailFetching = false;
  stub.threadFetching = false;
});

const mail = (
  id: string,
  day: number,
  mailboxIds: Record<string, boolean>,
  extra: Partial<EmailSummary> & Record<string, unknown> = {},
) =>
  ({
    id,
    threadId: "t1",
    receivedAt: `2026-12-0${day}T09:00:00Z`,
    mailboxIds,
    keywords: { $seen: true },
    from: [{ name: "Tom Berger", email: "tom@kunde.test" }],
    subject: "Angebot",
    preview: "",
    messageId: [`${id}@test`],
    ...extra,
  }) as unknown as EmailSummary;

describe("ConversationView: zwei Kopien derselben Mail", () => {
  it("markiert auch die ungelesene Kopie im Posteingang gelesen, wenn die Karte die aus „Gesendet“ zeigt", () => {
    // Jonas schreibt an eine Liste, in der er selbst steht: seine Mail b liegt in „Gesendet“ (b1)
    // und kommt ungelesen in den Posteingang zurück (b2), mit derselben Message-ID. Tom antwortet (c).
    // Wer die Unterhaltung als Karten liest, hat alle Mails darin gelesen; b2 bliebe sonst fett in
    // der Liste und zählte ungelesen, obwohl ihr Text offen auf der Karte steht.
    const b = { messageId: ["b@test"], inReplyTo: ["a@test"] };
    stub.thread = [
      mail("a", 3, { inbox: true }),
      mail("b1", 4, { sent: true }, b),
      mail("b2", 4, { inbox: true }, { ...b, keywords: {}, receivedAt: "2026-12-04T09:00:02Z" }),
      mail("c", 5, { inbox: true }, { inReplyTo: ["b@test"] }),
    ];
    render(
      <ConversationView
        accountId="a"
        mailbox={
          { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox
        }
        email={stub.thread[3] as never}
      />,
    );
    const marked = stub.setSeen.mock.calls.flatMap(([ids]) => ids);
    expect(marked).toContain("b2");
  });
});

/** Dieselbe Ansicht für eine Mail nach der anderen, wie der Lesebereich ohne Karten. */
const Marking = ({ email, accountId = "a" }: { email: unknown; accountId?: string }) => {
  useMarkRead(
    accountId,
    { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox,
    email as never,
    { loading: false },
  );
  return null;
};

describe("ConversationView: beim Zurückwechseln wieder aufgegangen", () => {
  const openWith = (keywords: Record<string, true>, ...ids: string[]) => {
    // jsdom scrollt nicht; die Ansicht springt zur gewählten Karte.
    Element.prototype.scrollIntoView = vi.fn();
    stub.thread = ids.map((id, day) => mail(id, day + 3, { inbox: true }, { keywords }));
    return render(
      <ConversationView
        accountId="a"
        mailbox={
          { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox
        }
        email={stub.thread[0] as never}
      />,
    );
  };
  const open = (...ids: string[]) => openWith({}, ...ids);
  const marked = () => stub.setSeen.mock.calls.flatMap(([ids]) => ids);

  it("lässt die als ungelesen markierte offene Mail ungelesen, eine neue wird gelesen", () => {
    open("a").unmount();
    expect(marked()).toEqual(["a"]);
    stub.setSeen.mockClear();
    stub.restored = true;
    open("a", "b");
    expect(marked()).toEqual(["b"]);
  });

  it("lässt auch eine andere als ungelesen markierte Karte ungelesen", () => {
    open("c", "d").unmount();
    expect(marked().sort()).toEqual(["c", "d"]);
    stub.setSeen.mockClear();
    stub.restored = true;
    open("c", "d");
    expect(marked()).toEqual([]);
  });

  it("lässt die offene Mail ungelesen, liest aber ihre neu dazugekommene Kopie", () => {
    open("h").unmount();
    stub.setSeen.mockClear();
    stub.restored = true;
    const unread = { keywords: {}, messageId: ["h@test"] };
    stub.thread = [mail("h", 3, { inbox: true }, unread), mail("h2", 3, { sent: true }, unread)];
    render(
      <ConversationView
        accountId="a"
        mailbox={
          { id: "inbox", role: "inbox", myRights: { maySetSeen: true } } as unknown as Mailbox
        }
        email={stub.thread[0] as never}
      />,
    );
    expect(marked()).toEqual(["h2"]);
  });

  it("lässt auch eine Mail ungelesen, die schon beim ersten Öffnen gelesen war", () => {
    openWith({ $seen: true }, "schon").unmount();
    stub.restored = true;
    open("schon");
    expect(marked()).toEqual([]);
  });

  it("markiert eine nach dem Zurückwechseln erneut gewählte ungelesene Mail als gelesen", () => {
    open("e").unmount();
    stub.setSeen.mockClear();
    const show = (id: string) => {
      stub.thread = [mail(id, 3, { inbox: true }, { keywords: {} })];
      return <Marking email={stub.thread[0]} />;
    };
    stub.restored = true;
    const { rerender } = render(show("e"));
    expect(marked()).toEqual([]);
    stub.restored = false;
    rerender(show("f"));
    rerender(show("e"));
    expect(marked()).toEqual(["f", "e"]);
  });

  it("markiert eine geschlossene und erneut geöffnete ungelesene Mail als gelesen", () => {
    open("g").unmount();
    stub.setSeen.mockClear();
    const unread = mail("g", 3, { inbox: true }, { keywords: {} });
    stub.restored = true;
    const { rerender } = render(<Marking email={unread} />);
    expect(marked()).toEqual([]);
    stub.restored = false;
    rerender(<Marking email={undefined} />);
    rerender(<Marking email={unread} />);
    expect(marked()).toEqual(["g"]);
  });

  it("markiert eine ohne Netz geöffnete Mail als gelesen, sobald es wieder da ist", () => {
    readingOffline.set(true);
    open("ohne-netz").unmount();
    stub.restored = true;
    open("ohne-netz");
    expect(marked()).toEqual([]);
    act(() => readingOffline.set(false));
    expect(marked()).toEqual(["ohne-netz"]);
  });
});

describe("ConversationView: in der Liste gewählt", () => {
  it("öffnet eine von Hand zugeklappte Karte, wenn man ihre Mail in der Liste wählt", () => {
    // Jonas klappt in der Unterhaltung die Karte von a zu und klickt dann in der Liste auf a.
    // Die gewählte Mail soll man lesen können; sie bleibt sonst eine Zeile, nur weil sie vorher
    // von Hand zu war (#564: „Die in der Liste gewählte Mail wird in der Ansicht angesprungen“).
    // jsdom scrollt nicht; die Ansicht springt zur gewählten Karte.
    Element.prototype.scrollIntoView = vi.fn();
    // a ist ungelesen und beginnt deshalb offen.
    stub.thread = [mail("a", 3, { inbox: true }, { keywords: {} }), mail("b", 4, { inbox: true })];
    const inbox = {
      id: "inbox",
      role: "inbox",
      myRights: { maySetSeen: true },
    } as unknown as Mailbox;
    const view = render(
      <ConversationView accountId="a" mailbox={inbox} email={stub.thread[1] as never} />,
    );
    const cardA = () => view.container.querySelector("#mail-card-a")!;
    fireEvent.click(cardA().querySelector("button")!);
    expect(cardA().querySelector('[aria-expanded="false"]')).not.toBeNull();
    view.rerender(
      <ConversationView accountId="a" mailbox={inbox} email={stub.thread[0] as never} />,
    );
    expect(cardA().querySelector('[aria-expanded="false"]')).toBeNull();
  });
});

describe("ConversationView: welche Karten offen sind", () => {
  // Tom schreibt (a), Jonas antwortet (b, gesendet), Tom fragt nach (c).
  const inbox = {
    id: "inbox",
    role: "inbox",
    myRights: { maySetSeen: true },
  } as unknown as Mailbox;
  const isOpen = (view: ReturnType<typeof render>, id: string) =>
    view.container.querySelector(`#mail-card-${id} [aria-expanded="false"]`) === null;
  const show = (email: EmailSummary) =>
    render(<ConversationView accountId="a" mailbox={inbox} email={email as never} />);

  it("zeigt gelesene ältere Mails als Zeile und nur die neueste offen", () => {
    // Jonas öffnet eine Unterhaltung, die er schon kennt: der Verlauf soll ihn nicht zuschütten.
    stub.thread = [
      mail("a", 3, { inbox: true }),
      mail("b", 4, { sent: true }),
      mail("c", 5, { inbox: true }),
    ];
    const view = show(stub.thread[2] as EmailSummary);
    expect(["a", "b", "c"].map((id) => isOpen(view, id))).toEqual([false, false, true]);
  });

  it("öffnet die ungelesenen und lässt sie offen, wenn sie gelesen werden", () => {
    // b und c kamen neu; offen werden sie gelesen markiert und sollen dabei nicht zuklappen.
    stub.thread = [
      mail("a", 3, { inbox: true }),
      mail("b", 4, { inbox: true }, { keywords: {} }),
      mail("c", 5, { inbox: true }, { keywords: {} }),
    ];
    const view = show(stub.thread[2] as EmailSummary);
    expect(["a", "b", "c"].map((id) => isOpen(view, id))).toEqual([false, true, true]);
    stub.thread = stub.thread.map((one) => ({
      ...(one as EmailSummary),
      keywords: { $seen: true },
    }));
    view.rerender(
      <ConversationView accountId="a" mailbox={inbox} email={stub.thread[2] as never} />,
    );
    expect(["a", "b", "c"].map((id) => isOpen(view, id))).toEqual([false, true, true]);
  });

  it("öffnet eine Zeile auf Klick", () => {
    stub.thread = [mail("a", 3, { inbox: true }), mail("b", 4, { inbox: true })];
    const view = show(stub.thread[1] as EmailSummary);
    fireEvent.click(view.container.querySelector('#mail-card-a [aria-expanded="false"]')!);
    expect(isOpen(view, "a")).toBe(true);
  });

  it("stellt die Antwort unter die Karte der neuesten Mail, nicht in den Kopf", () => {
    stub.thread = [mail("a", 3, { inbox: true }), mail("b", 4, { inbox: true })];
    const view = show(stub.thread[0] as EmailSummary);
    expect(view.container.querySelector("#mail-card-b")?.textContent).toContain("Antwort-Leiste");
    expect(view.container.querySelector("#mail-card-a")?.textContent).not.toContain(
      "Antwort-Leiste",
    );
    expect(view.container.querySelector("header")?.textContent).not.toContain("Antwort-Leiste");
  });
});

describe("ConversationView: in derselben Unterhaltung weiter", () => {
  const inbox = {
    id: "inbox",
    role: "inbox",
    myRights: { maySetSeen: true },
  } as unknown as Mailbox;
  const isOpen = (view: ReturnType<typeof render>, id: string) =>
    view.container.querySelector(`#mail-card-${id} [aria-expanded="false"]`) === null;
  const show = (email: EmailSummary) => (
    <ConversationView accountId="a" mailbox={inbox} email={email as never} />
  );

  it("klappt zu, was nur als gewählte oder neueste offen war, wenn man die neue Mail in der Liste wählt", () => {
    // Wie in e2e/conversation.spec.ts: Jonas liest a, antwortet (b), Tom antwortet (c), und Jonas
    // klickt c in der Liste an, ohne dass die Ansicht neu beginnt (gleicher Thread). Offen sein
    // sollen wie beim Öffnen nur die neueste, die gewählte und die ungelesenen, nicht a und b.
    Element.prototype.scrollIntoView = vi.fn();
    stub.thread = [mail("a", 3, { inbox: true }), mail("b", 4, { sent: true })];
    const view = render(show(stub.thread[0] as EmailSummary));
    expect(["a", "b"].map((id) => isOpen(view, id))).toEqual([true, true]);
    stub.thread = [...stub.thread, mail("c", 5, { inbox: true }, { keywords: {} })];
    view.rerender(show(stub.thread[0] as EmailSummary));
    view.rerender(show(stub.thread[2] as EmailSummary));
    expect(["a", "b", "c"].map((id) => isOpen(view, id))).toEqual([false, false, true]);
  });

  it("lässt die Karte offen, die man liest, wenn eine neue Mail dazukommt", () => {
    // Jonas liest b; Tom schreibt c. Was er gerade liest, soll ihm nicht unter den Augen zuklappen.
    stub.thread = [mail("a", 3, { inbox: true }), mail("b", 4, { inbox: true })];
    const view = render(show(stub.thread[0] as EmailSummary));
    stub.thread = [...stub.thread, mail("c", 5, { inbox: true }, { keywords: {} })];
    view.rerender(show(stub.thread[0] as EmailSummary));
    expect(["a", "b", "c"].map((id) => isOpen(view, id))).toEqual([true, true, true]);
  });
});

describe("ConversationView: als ungelesen markiert, während sie offen ist", () => {
  const inbox = {
    id: "inbox",
    role: "inbox",
    myRights: { maySetSeen: true },
  } as unknown as Mailbox;
  const show = () => (
    <ConversationView accountId="a" mailbox={inbox} email={stub.thread[0] as never} />
  );
  const markedRead = () => stub.setSeen.mock.calls.flatMap(([ids]) => ids);
  const copy = { messageId: ["a@test"] };

  it("lässt eine schon gelesen geöffnete Mail und ihre Kopie ungelesen", () => {
    // Jonas öffnet eine gelesene Mail und wählt in der Liste „Als ungelesen markieren“.
    stub.thread = [mail("a", 3, { inbox: true }), mail("a2", 3, { sent: true }, copy)];
    const view = render(show());
    stub.thread = [
      mail("a", 3, { inbox: true }, { keywords: {} }),
      mail("a2", 3, { sent: true }, { ...copy, keywords: {} }),
    ];
    view.rerender(show());
    expect(markedRead()).toEqual([]);
  });

  it("lässt eine ungelesen geöffnete Mail ungelesen, nachdem sie einmal gelesen wurde", () => {
    stub.thread = [mail("a", 3, { inbox: true }, { keywords: {} })];
    const view = render(show());
    expect(markedRead()).toEqual(["a"]);
    stub.thread = [mail("a", 3, { inbox: true })];
    view.rerender(show());
    stub.thread = [mail("a", 3, { inbox: true }, { keywords: {} })];
    view.rerender(show());
    expect(markedRead()).toEqual(["a"]);
  });

  it("liest eine ungelesene Kopie und eine neue Mail, die erst später dazukommen", () => {
    stub.thread = [mail("a", 3, { inbox: true })];
    const view = render(show());
    stub.thread = [
      mail("a", 3, { inbox: true }, { keywords: {} }),
      mail("a2", 3, { inbox: true }, { ...copy, keywords: {} }),
      mail("b", 4, { inbox: true }, { keywords: {} }),
    ];
    view.rerender(show());
    expect(markedRead().sort()).toEqual(["a2", "b"]);
  });

  it("liest eine Mail, die nur im Cache noch als gelesen stand", () => {
    // Auf dem Handy als ungelesen markiert, dann hier wieder geöffnet: erst der alte Stand, dann
    // der vom Server.
    stub.thread = [mail("a", 3, { inbox: true })];
    stub.emailFetching = true;
    const view = render(show());
    stub.thread = [mail("a", 3, { inbox: true }, { keywords: {} })];
    stub.emailFetching = false;
    view.rerender(show());
    expect(markedRead()).toEqual(["a"]);
  });

  it("lässt die Mail ungelesen, auch wenn der Thread noch lädt", () => {
    stub.thread = [mail("a", 3, { inbox: true })];
    stub.threadFetching = true;
    const view = render(show());
    stub.thread = [mail("a", 3, { inbox: true }, { keywords: {} })];
    view.rerender(show());
    stub.threadFetching = false;
    view.rerender(show());
    expect(markedRead()).toEqual([]);
  });

  it("liest eine als ungelesen markierte Mail, wenn man sie schließt und wieder öffnet", () => {
    const unread = mail("a", 3, { inbox: true }, { keywords: {} });
    const { rerender } = render(<Marking email={unread} />);
    rerender(<Marking email={mail("a", 3, { inbox: true })} />);
    rerender(<Marking email={unread} />);
    expect(markedRead()).toEqual(["a"]);
    rerender(<Marking email={undefined} />);
    rerender(<Marking email={unread} />);
    expect(markedRead()).toEqual(["a", "a"]);
  });

  it("liest eine Mail mit derselben ID in einem anderen Konto", () => {
    // IDs gelten nur im eigenen Konto (RFC 8620 §1.2).
    const { rerender } = render(<Marking email={mail("a", 3, { inbox: true })} />);
    rerender(<Marking accountId="b" email={mail("a", 3, { inbox: true }, { keywords: {} })} />);
    expect(markedRead()).toEqual(["a"]);
  });

  it("liest eine Kopie, die nur im Cache noch als gelesen stand", () => {
    stub.thread = [mail("a", 3, { inbox: true }), mail("a2", 3, { sent: true }, copy)];
    stub.threadFetching = true;
    const view = render(show());
    stub.thread = [
      mail("a", 3, { inbox: true }),
      mail("a2", 3, { sent: true }, { ...copy, keywords: {} }),
    ];
    stub.threadFetching = false;
    view.rerender(show());
    expect(markedRead()).toEqual(["a2"]);
  });
});
