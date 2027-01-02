import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { NO_TILE_CHOICE } from "@/lib/start-tiles";
import { tileChoice, tileRows } from "./settings";
import { StartPage } from "./start-page";

const fresh = () => ({
  feed: {
    mails: [] as unknown[],
    invitations: [] as unknown[],
    coming: [] as unknown[],
    mailState: { isPending: false, noAnswer: false, hasMore: false },
    eventState: { isPending: false, noAnswer: false },
  },
  tasks: { tasks: [] as unknown[], isPending: false, noAnswer: false },
  chat: { channels: [] as unknown[], online: [], isPending: false, noAnswer: false },
  phone: {
    enabled: false,
    allowed: false,
    calls: [] as unknown[],
    isPending: false,
    noAnswer: false,
  },
  assigned: { exists: true, mails: [] as unknown[], total: 0, isPending: false, noAnswer: false },
  me: "me",
  ready: true,
  update: vi.fn(async () => undefined),
  navigate: vi.fn(),
});
const state = vi.hoisted(() => ({ current: {} as never }) as { current: ReturnType<typeof fresh> });

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({ refetchQueries: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, search, children, className }: Record<string, unknown>) => (
    <a href={`${to}`} data-go={JSON.stringify({ params, search })} className={className as string}>
      {children as ReactNode}
    </a>
  ),
  useNavigate: () => state.current.navigate,
}));
vi.mock("@/directory/queries", () => ({
  useMe: () => state.current.me,
  usePrincipals: () => ({ isLoading: false }),
  usePeople: () => [
    { id: "me", name: "Jonas Weber", email: "" },
    { id: "anna", name: "Anna Weber", email: "" },
  ],
}));
vi.mock("@/chat-core/queries", () => ({ useChannels: () => state.current.chat }));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => ({ me: "me", nameOf: () => "Anna", titleOf: () => "allgemein" }),
}));
vi.mock("@/mail-core/accounts", () => ({
  useMailAccountState: () => ({ ready: state.current.ready }),
  useAllMailboxes: () => ({}),
  useMailboxesUnanswered: () => false,
}));
vi.mock("../notifications/feed", () => ({
  useNow: () => new Date("2026-12-15T08:00:00Z"),
  useNotificationFeed: () => state.current.feed,
}));
vi.mock("../phone/queries", () => ({ usePhone: () => state.current.phone }));
vi.mock("../phone/use-caller", () => ({
  useCallerName: () => ({ contact: null, name: "0170 1234567", company: "" }),
}));
vi.mock("../tasks/queries", () => ({
  useTasks: () => state.current.tasks,
  useBoards: () => [],
  useTaskActions: () => ({ update: state.current.update }),
}));
vi.mock("../tasks/task-menu", () => ({
  TaskContextMenu: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../photos/queries", () => ({ usePictureOf: () => () => ({}) }));
vi.mock("../photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("../categories/queries", () => ({ useCategoryMap: () => ({}) }));
vi.mock("./assigned", () => ({ useAssignedMails: () => state.current.assigned }));

const mail = (id: string, subject: string, metadata?: object) => ({
  accountId: "info",
  label: "info@weber.test",
  folder: "inbox",
  email: {
    id,
    subject,
    from: [{ name: `Absender ${id}`, email: "a@b.test" }],
    receivedAt: "2026-12-15T07:00:00Z",
    keywords: {},
    preview: "",
    metadata: metadata && { [ASSIGNMENT_NAMESPACE]: metadata },
  },
});
const event = (id: string, title: string | undefined, start: string, end: string) => ({
  key: `a/${id}`,
  title: title ?? "",
  start: new Date(start),
  end: new Date(end),
  event: {
    id,
    accountId: "a",
    calendarIds: {},
    title,
    start,
    privacy: title ? undefined : "private",
  },
});
const task = (id: string, dueDate: string) => ({
  id,
  title: id,
  accountId: "me",
  projectId: null,
  status: "open",
  assigneeId: null,
  assignedBy: null,
  assignedAt: null,
  dueDate,
  dueTime: null,
  links: [],
  checklist: [],
});

const tile = (name: string) => screen.getByRole("region", { name });
const tiles = () => screen.queryAllByRole("region").map((region) => region.ariaLabel);

// Eine Spalte wie am Handy: So stehen die Kacheln auf der Seite in ihrer Reihenfolge. jsdom wertet
// Media Queries ab 31.1 selbst aus, mit einem Fenster von 1024 px.
vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
}));

beforeEach(() => {
  tileRows.set({});
  localStorage.clear();
  tileChoice.set(NO_TILE_CHOICE);
  state.current = fresh();
});
afterEach(cleanup);

const line = () => document.querySelector("header > p")?.textContent;

describe("Startseite", () => {
  it("begrüßt und sagt, wenn nirgends etwas ansteht, und lässt die Kacheln stehen", () => {
    state.current.feed.coming = [
      event("e", "Heizung prüfen", "2026-12-16T07:30:00Z", "2026-12-16T08:30:00Z"),
    ];
    render(<StartPage />);
    screen.getByRole("heading", { level: 1, name: "Guten Morgen, Jonas" });
    expect(line()).toBe("Alles erledigt");
    within(tile("Termine heute")).getByRole("link", { name: /Heizung prüfen/ });
    expect(tiles()).toEqual(["Termine heute", "Neue Mails", "Aufgaben", "Mir zugewiesen", "Chat"]);
    within(tile("Neue Mails")).getByText("Keine neuen Mails.");
  });

  it("bietet unter den Kacheln an, was man dann tun kann, mit der Taste dafür", () => {
    const { unmount } = render(<StartPage />);
    fireEvent.click(screen.getByRole("button", { name: /^C\s*Neue Mail$/ }));
    expect(state.current.navigate).toHaveBeenCalledWith({
      to: "/mail",
      search: { compose: "new" },
    });
    screen.getByRole("button", { name: /Alles durchsuchen$/ });
    screen.getByRole("button", { name: /Tastaturkürzel anzeigen$/ });
    unmount();
    state.current.feed.mails = [mail("1", "Angebot")];
    render(<StartPage />);
    expect(screen.queryByRole("button", { name: /Alles durchsuchen$/ })).toBeNull();
  });

  const unread = (id: string) => ({
    id,
    kind: "channel",
    name: id,
    members: [],
    unread: 1,
    mentions: 0,
  });

  it("zählt Termine, Mails, überfällige Aufgaben und ungelesene Chats zusammen", () => {
    state.current.feed.coming = [
      event("e", "Abnahme", "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
    ];
    state.current.feed.invitations = [
      event("i", "Richtfest", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z"),
    ];
    state.current.feed.mails = [mail("1", "Angebot"), mail("2", "Rechnung")];
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    state.current.chat.channels = [unread("a"), unread("b")];
    render(<StartPage />);
    expect(line()).toBe("1 Termin, 2 neue Mails, 1 überfällige Aufgabe, 2 ungelesene Chats");
  });

  it("nennt nichts, ehe alles geladen ist, auch das Telefon: Der Satz wüchse sonst", () => {
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.phone.isPending = true;
    const { rerender } = render(<StartPage />);
    expect(line()).toBe("");
    state.current.phone = { ...state.current.phone, isPending: false, noAnswer: true };
    rerender(<StartPage />);
    expect(line()).toBe("1 neue Mail");
  });

  it("nennt anderes Offenes nur, wenn die Zeile sonst leer wäre, und erst, wenn alles da ist", () => {
    state.current.feed.invitations = [
      event("i", "Richtfest", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z"),
    ];
    state.current.assigned = { ...state.current.assigned, mails: [mail("1", "Angebot")], total: 3 };
    state.current.tasks.tasks = [task("Pumpe", "2026-12-16")];
    state.current.chat.isPending = true;
    const { rerender } = render(<StartPage />);
    expect(line()).toBe("");
    state.current.chat.isPending = false;
    rerender(<StartPage />);
    expect(line()).toBe("1 offene Einladung, 3 zugewiesene Mails, 1 Aufgabe");
    state.current.chat = { ...state.current.chat, channels: [unread("a")] };
    rerender(<StartPage />);
    expect(line()).toBe("1 ungelesener Chat");
  });

  it("nennt keine neuen Mails, wenn alle geladenen mir zugewiesen sind, sondern die zugewiesenen", () => {
    const mine = Array.from({ length: 20 }, (_, index) =>
      mail(`${index}`, `Angebot ${index}`, { assignee: "me" }),
    );
    state.current.feed.mails = mine;
    // Die 20 neuesten Ungelesenen sind geladen, es gibt mehr.
    state.current.feed.mailState.hasMore = true;
    state.current.assigned = { ...state.current.assigned, mails: mine.slice(0, 5), total: 25 };
    render(<StartPage />);
    expect(line()).toBe("25 zugewiesene Mails");
  });

  it("zählt nichts aus einer ausgeblendeten Kachel", () => {
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    tileChoice.set({ order: [], hidden: ["tasks"] });
    render(<StartPage />);
    expect(line()).toBe("1 neue Mail");
  });

  it("wartet nicht auf das Telefon, wenn die Kachel dafür ausgeblendet ist", () => {
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.phone.isPending = true;
    tileChoice.set({ order: [], hidden: ["calls"] });
    render(<StartPage />);
    expect(line()).toBe("1 neue Mail");
  });

  it("sagt nicht „Alles erledigt“, solange etwas lädt oder nicht antwortet", () => {
    state.current.tasks.isPending = true;
    const { unmount } = render(<StartPage />);
    expect(screen.queryByText("Alles erledigt")).toBeNull();
    unmount();
    state.current.tasks = { tasks: [], isPending: true, noAnswer: true };
    render(<StartPage />);
    expect(screen.queryByText("Alles erledigt")).toBeNull();
    within(tile("Aufgaben")).getByRole("button", { name: "Erneut versuchen" });
    // Die anderen bleiben, ohne Hinweis.
    within(tile("Chat")).getByText("Keine ungelesenen Nachrichten.");
    expect(screen.getAllByRole("button", { name: "Erneut versuchen" })).toHaveLength(1);
  });

  it("sagt nicht „Alles erledigt“, solange unklar ist, ob jemand angerufen hat", () => {
    state.current.phone.isPending = true;
    const { unmount } = render(<StartPage />);
    expect(screen.queryByText("Alles erledigt")).toBeNull();
    unmount();
    state.current.phone = { ...state.current.phone, isPending: false, noAnswer: true };
    const failed = render(<StartPage />);
    expect(screen.queryByText("Alles erledigt")).toBeNull();
    failed.unmount();
    // Wer die Kachel ausblendet, dem fehlt nichts.
    tileChoice.set({ order: [], hidden: ["calls"] });
    render(<StartPage />);
    screen.getByText("Alles erledigt");
  });

  it("zeigt eine mir zugewiesene ungelesene Mail nur unter „Mir zugewiesen“", () => {
    const mine = mail("1", "Angebot", { assignee: "me" });
    state.current.feed.mails = [mine, mail("2", "Rechnung")];
    state.current.assigned = { ...state.current.assigned, mails: [mine], total: 1 };
    render(<StartPage />);
    within(tile("Neue Mails")).getByText("Rechnung");
    expect(within(tile("Neue Mails")).queryByText("Angebot")).toBeNull();
    within(tile("Mir zugewiesen")).getByText("Angebot");
    screen.getByText(/1 neue Mail$/);
  });

  it("behält sie unter „Neue Mails“, wenn die Kachel ausgeblendet ist oder keine Antwort hat", () => {
    state.current.feed.mails = [mail("1", "Angebot", { assignee: "me" })];
    state.current.assigned.noAnswer = true;
    const { unmount } = render(<StartPage />);
    within(tile("Neue Mails")).getByText("Angebot");
    unmount();
    state.current.assigned.noAnswer = false;
    tileChoice.set({ order: [], hidden: ["assigned"] });
    render(<StartPage />);
    within(tile("Neue Mails")).getByText("Angebot");
  });

  it("zeigt sie nur einmal, wenn nur ein anderes gemeinsames Postfach nicht antwortet", () => {
    const mine = mail("1", "Angebot", { assignee: "me" });
    const elsewhere = { ...mail("1", "Mahnung", { assignee: "me" }), accountId: "rechnung" };
    state.current.feed.mails = [mine, elsewhere];
    state.current.assigned = { ...state.current.assigned, mails: [mine], total: 1, noAnswer: true };
    render(<StartPage />);
    expect(screen.getAllByText("Angebot")).toHaveLength(1);
    within(tile("Mir zugewiesen")).getByText("Angebot");
    within(tile("Neue Mails")).getByText("Mahnung");
  });

  it("zeigt höchstens fünf je Kachel, zählt aber alle", () => {
    state.current.feed.mails = ["1", "2", "3", "4", "5", "6", "7"].map((id) => mail(id, id));
    state.current.feed.mailState.hasMore = true;
    render(<StartPage />);
    expect(within(tile("Neue Mails")).getAllByRole("listitem")).toHaveLength(5);
    within(tile("Neue Mails")).getByText("7+");
    screen.getByText(/7\+ neue Mails$/);
  });

  it("zeigt eine verschlüsselte Mail mit Schloss und dem Betreff der Mailliste, ohne Inhalt", () => {
    const sealed = mail("1", "Vertrauliche Nachricht");
    state.current.feed.mails = [
      {
        ...sealed,
        email: {
          ...sealed.email,
          preview: "-----BEGIN PGP MESSAGE----- hQEMA0geheim",
          "header:Content-Type": "multipart/encrypted",
        },
      },
      mail("2", "Rechnung"),
    ];
    render(<StartPage />);
    const [locked, plain] = within(tile("Neue Mails")).getAllByRole("listitem");
    within(locked!).getByRole("img", { name: "Verschlüsselt" });
    within(locked!).getByText("Vertrauliche Nachricht");
    expect(locked!.textContent).not.toMatch(/PGP|geheim/);
    expect(within(plain!).queryByRole("img", { name: "Verschlüsselt" })).toBeNull();
  });

  it("nennt einen fremden privaten Termin nur „Privat“", () => {
    state.current.feed.coming = [
      event("p", undefined, "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
    ];
    render(<StartPage />);
    within(tile("Termine heute")).getByText("Privat");
    within(tile("Termine heute")).getByText("10:00–11:00");
  });

  it("sagt vor der Sitzung nicht, es gäbe keine Aufgaben", () => {
    tileRows.set({ tasks: 1 });
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    state.current.me = "";
    const { rerender } = render(<StartPage />);
    expect(tile("Aufgaben").querySelectorAll("li")).toHaveLength(1);
    state.current.me = "me";
    rerender(<StartPage />);
    within(tile("Aufgaben")).getByText("Pumpe");
  });

  it("behält den Platz, solange erst ein Teil der Postfächer oder Kalender geantwortet hat", () => {
    tileRows.set({ mails: 4, events: 3 });
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.feed.mailState.isPending = true;
    state.current.feed.coming = [
      event("e", "Abnahme", "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
    ];
    state.current.feed.eventState.isPending = true;
    render(<StartPage />);
    expect(tile("Neue Mails").querySelectorAll("li")).toHaveLength(4);
    expect(tile("Termine heute").querySelectorAll("li")).toHaveLength(3);
  });

  it("hakt eine Aufgabe ab und behält den Fokus in der Kachel", () => {
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    render(<StartPage />);
    screen.getByText("1 überfällige Aufgabe");
    fireEvent.click(within(tile("Aufgaben")).getByRole("checkbox"));
    expect(state.current.update).toHaveBeenCalledWith("Pumpe", { status: "done" });
    expect(tile("Aufgaben").contains(document.activeElement)).toBe(true);
  });

  it("behält den Fokus auch nach dem letzten Haken in der Kachel", () => {
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    const { rerender } = render(<StartPage />);
    fireEvent.click(within(tile("Aufgaben")).getByRole("checkbox"));
    state.current.tasks.tasks = [];
    rerender(<StartPage />);
    screen.getByText("Alles erledigt");
    expect(tile("Aufgaben").contains(document.activeElement)).toBe(true);
  });

  it("nennt einen späteren nächsten Termin mit dem Datum, einen ganztägigen ohne Uhrzeit", () => {
    const later = event("e", "Messe", "2026-12-18T07:30:00Z", "2026-12-18T08:30:00Z");
    state.current.feed.coming = [later];
    const { unmount } = render(<StartPage />);
    within(tile("Termine heute")).getByText("Messe");
    within(tile("Termine heute")).getByText("Fr., 18. Dez., 08:30");
    within(tile("Termine heute")).getByText("Keine mehr, nächster:");
    unmount();
    const allDay = event("e", "Urlaub", "2026-12-15T23:00:00Z", "2026-12-16T23:00:00Z");
    state.current.feed.coming = [{ ...allDay, event: { ...allDay.event, showWithoutTime: true } }];
    render(<StartPage />);
    within(tile("Termine heute")).getByText("Morgen");
  });

  it("nennt den nächsten Termin auch, wenn sonst etwas offen ist, aber nicht neben einem von heute", () => {
    const later = event("e", "Messe", "2026-12-18T07:30:00Z", "2026-12-18T08:30:00Z");
    state.current.feed.coming = [later];
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.feed.invitations = [
      event("i", "Abnahme", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z"),
    ];
    const { unmount } = render(<StartPage />);
    const rows = () =>
      within(tile("Termine heute"))
        .getAllByRole("listitem")
        .map((row) => row.textContent);
    expect(rows()).toEqual([expect.stringContaining("Messe"), expect.stringContaining("Abnahme")]);
    expect(line()).toBe("1 neue Mail");
    unmount();
    state.current.feed.coming = [
      later,
      event("h", "Heute", "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
    ];
    render(<StartPage />);
    expect(rows()).toEqual([expect.stringContaining("Heute"), expect.stringContaining("Abnahme")]);
  });

  it("merkt sich die Zeile des nächsten Termins, damit beim Laden nichts rutscht", () => {
    state.current.feed.coming = [
      event("e", "Messe", "2026-12-18T07:30:00Z", "2026-12-18T08:30:00Z"),
    ];
    render(<StartPage />);
    expect(tileRows.get().events).toBe(1);
  });

  it("zeigt verpasste Anrufe nur mit Telefonie", () => {
    state.current.tasks.isPending = true;
    state.current.phone.calls = [
      {
        id: "c1",
        direction: "in",
        outcome: "missed",
        remote: "+491701234567",
        startedAt: "2026-12-15T07:40:00Z",
      },
    ];
    const { unmount } = render(<StartPage />);
    expect(tiles()).not.toContain("Verpasste Anrufe");
    unmount();
    state.current.phone = { ...state.current.phone, enabled: true, allowed: true };
    render(<StartPage />);
    within(tile("Verpasste Anrufe")).getByText("0170 1234567");
  });

  it("nennt die Zahl seit dem letzten Besuch dieser Person, beim ersten Mal nichts", () => {
    state.current.feed.mails = [mail("1", "Angebot")];
    const { unmount } = render(<StartPage />);
    expect(screen.queryByText(/seit dem letzten Besuch/)).toBeNull();
    unmount();
    localStorage.setItem("kontext.start.visit", `me ${Date.parse("2026-12-15T06:00:00Z")}`);
    const again = render(<StartPage />);
    screen.getByText("1 seit dem letzten Besuch");
    again.unmount();
    localStorage.setItem("kontext.start.visit", `anna ${Date.parse("2026-12-15T06:00:00Z")}`);
    render(<StartPage />);
    expect(screen.queryByText(/seit dem letzten Besuch/)).toBeNull();
  });
});

describe("was die Kacheln voraussetzen", () => {
  it("steht eine Einladung offen, ist nicht alles erledigt", () => {
    state.current.feed.invitations = [
      event("i", "Abnahme", "2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z"),
    ];
    render(<StartPage />);
    expect(screen.queryByText("Alles erledigt")).toBeNull();
    within(tile("Termine heute")).getByText("Abnahme");
  });

  it("lässt Kacheln weg, die es für diese Person nicht gibt", () => {
    state.current.tasks.isPending = true;
    state.current.phone.enabled = true;
    state.current.assigned.exists = false;
    render(<StartPage />);
    expect(tiles()).toEqual(["Termine heute", "Neue Mails", "Aufgaben", "Chat"]);
  });

  it("nennt im Kopf und als nächsten Termin nichts aus ausgeblendeten Kacheln", () => {
    state.current.feed.coming = [
      event("e", "Heizung prüfen", "2026-12-16T07:30:00Z", "2026-12-16T08:30:00Z"),
    ];
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    tileChoice.set({ order: [], hidden: ["events", "tasks"] });
    render(<StartPage />);
    screen.getByText("Alles erledigt");
    expect(screen.queryByText(/Heizung prüfen/)).toBeNull();
    expect(screen.queryByText(/überfällig/)).toBeNull();
  });
});

describe("wohin ein Eintrag führt", () => {
  const goes = (link: HTMLElement) => [link.getAttribute("href"), JSON.parse(link.dataset.go!)];

  it("öffnet die Mail in ihrem Ordner, die Überschrift alle zugewiesenen", () => {
    const mine = { ...mail("m1", "Angebot"), folder: "kunden" };
    state.current.assigned = { ...state.current.assigned, mails: [mine], total: 1 };
    render(<StartPage />);
    const box = within(tile("Mir zugewiesen"));
    expect(goes(box.getByRole("link", { name: /Angebot/ }))).toEqual([
      "/mail/$accountId/$mailboxId",
      { params: { accountId: "info", mailboxId: "kunden" }, search: { email: "m1" } },
    ]);
    expect(goes(box.getByRole("link", { name: /^Mir zugewiesen/ }))[1].params).toEqual({
      accountId: "all",
      mailboxId: "assigned",
    });
  });

  it("öffnet genau den Anruf und genau die Unterhaltung", () => {
    state.current.phone = {
      ...state.current.phone,
      enabled: true,
      allowed: true,
      calls: [
        {
          id: "c7",
          direction: "in",
          outcome: "missed",
          remote: "+491701234567",
          startedAt: "2026-12-15T07:40:00Z",
        },
      ],
    };
    state.current.chat.channels = [
      { id: "k3", kind: "channel", name: "allgemein", members: [], unread: 2, mentions: 0 },
    ];
    render(<StartPage />);
    expect(goes(screen.getByRole("link", { name: /0170 1234567/ }))).toEqual([
      "/phone",
      { search: { calls: "missed", call: "c7" } },
    ]);
    expect(goes(screen.getByRole("link", { name: /allgemein/ }))).toEqual([
      "/chat",
      { search: { channel: "k3" } },
    ]);
  });

  it("sagt bei einer neu zugewiesenen Aufgabe, von wem sie kommt", () => {
    const given = { assigneeId: "me", assignedBy: "anna", assignedAt: "2026-12-15T07:00:00Z" };
    state.current.tasks.tasks = [{ ...task("Pumpe", "2026-12-16"), ...given }];
    render(<StartPage />);
    within(tile("Aufgaben")).getByText("Neu von Anna");
  });
});

describe("Größe der Kacheln", () => {
  const ROWS = "kontext.start.rows";
  const phone = (isPending: boolean) => ({ ...state.current.phone, isPending });

  it("merkt sich die Zeilen erst, wenn alles geladen ist", () => {
    state.current.feed.mails = [mail("1", "Angebot"), mail("2", "Anfrage")];
    state.current.tasks.isPending = true;
    const { rerender } = render(<StartPage />);
    expect(localStorage.getItem(ROWS)).toBeNull();
    state.current.tasks.isPending = false;
    rerender(<StartPage />);
    expect(JSON.parse(localStorage.getItem(ROWS) ?? "")).toEqual({
      events: 0,
      mails: 2,
      tasks: 0,
      assigned: 0,
      chat: 0,
    });
  });

  it("hält beim nächsten Laden so viel Platz frei, auch für das Telefon", () => {
    tileRows.set({ mails: 4, calls: 3 });
    state.current.phone = phone(true);
    state.current.feed.mailState.isPending = true;
    render(<StartPage />);
    expect(tile("Neue Mails").querySelectorAll("li")).toHaveLength(4);
    expect(tile("Verpasste Anrufe").querySelectorAll("li")).toHaveLength(3);
    // Was darin steht, ist noch offen: Kein Satz behauptet, es gäbe nichts.
    expect(within(tile("Verpasste Anrufe")).queryByText("Keine verpassten Anrufe.")).toBeNull();
  });

  it("hält „Mir zugewiesen“ den Platz, bis feststeht, ob es ein gemeinsames Postfach gibt", () => {
    tileRows.set({ assigned: 3 });
    state.current.ready = false;
    state.current.assigned = { ...state.current.assigned, exists: false };
    const { rerender } = render(<StartPage />);
    expect(tile("Mir zugewiesen").querySelectorAll("li")).toHaveLength(3);
    state.current.ready = true;
    rerender(<StartPage />);
    expect(tiles()).not.toContain("Mir zugewiesen");
  });

  it("behält die Zeilen einer Kachel, deren Quelle diesmal nicht antwortet", () => {
    tileRows.set({ tasks: 4 });
    state.current.tasks = { tasks: [], isPending: false, noAnswer: true };
    state.current.feed.mails = [mail("1", "Angebot")];
    render(<StartPage />);
    expect(JSON.parse(localStorage.getItem(ROWS) ?? "")).toMatchObject({ mails: 1, tasks: 4 });
  });

  it("zeigt ohne Telefon beim letzten Mal keine Kachel dafür, solange es lädt", () => {
    state.current.phone = phone(true);
    render(<StartPage />);
    expect(tiles()).not.toContain("Verpasste Anrufe");
  });

  it("nennt den Tag nicht leer, bevor die Sitzung da ist", () => {
    state.current.me = "";
    render(<StartPage />);
    expect(
      within(tile("Termine heute")).queryByText("Heute stehen keine Termine mehr an."),
    ).toBeNull();
    within(tile("Termine heute")).getByRole("status");
  });
});

describe("letzter Besuch", () => {
  it("gilt auch, wenn die Sitzung erst nach der Seite da ist", () => {
    localStorage.setItem("kontext.start.visit", `me ${Date.parse("2026-12-15T06:00:00Z")}`);
    state.current.feed.mails = [mail("1", "Angebot")];
    state.current.me = "";
    const { rerender } = render(<StartPage />);
    state.current.me = "me";
    rerender(<StartPage />);
    screen.getByText("1 seit dem letzten Besuch");
  });
});

describe("letzter Besuch in einem verdeckten Tab", () => {
  afterEach(() => vi.restoreAllMocks());

  it("endet mit dem Verdecken, nicht erst mit der Abmeldung nach Inaktivität", () => {
    const seen = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000);
    const { unmount } = render(<StartPage />);
    seen.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    clock.mockReturnValue(9_000);
    unmount();
    expect(localStorage.getItem("kontext.start.visit")).toBe("me 1000");
  });

  it("endet mit einem anderen Bereich, solange der Tab zu sehen ist", () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(Date, "now").mockReturnValue(9_000);
    render(<StartPage />).unmount();
    expect(localStorage.getItem("kontext.start.visit")).toBe("me 9000");
  });
});

describe("Startseite anpassen", () => {
  const open = () => {
    state.current.tasks.isPending = true;
    render(<StartPage />);
    fireEvent.click(screen.getByRole("button", { name: "Startseite anpassen" }));
  };
  const order = () => screen.getAllByRole("switch").map((item) => item.textContent);

  it("blendet aus und ordnet mit den Pfeilen, sagt den Platz an und setzt zurück", () => {
    open();
    fireEvent.click(screen.getByRole("switch", { name: "Chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Aufgaben nach oben" }));
    expect(order()).toEqual(["Termine heute", "Aufgaben", "Neue Mails", "Mir zugewiesen", "Chat"]);
    screen.getByText("Aufgaben: Platz 2 von 5");
    expect(JSON.parse(localStorage.getItem("kontext.start.tiles") ?? "")).toMatchObject({
      hidden: ["chat"],
    });
    fireEvent.click(screen.getByRole("button", { name: "Zurücksetzen" }));
    expect(order()[1]).toBe("Neue Mails");
    expect(localStorage.getItem("kontext.start.tiles")).toBeNull();
  });

  it("gibt den Fokus am Rand an den anderen Pfeil", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Neue Mails nach oben" }));
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Neue Mails nach unten" }),
      ),
    );
  });

  it("bietet das Anpassen an, wenn alles ausgeblendet ist", () => {
    tileChoice.set({ order: [], hidden: ["events", "mails", "tasks", "assigned", "chat"] });
    render(<StartPage />);
    screen.getByText("Alle Kacheln sind ausgeblendet.");
    expect(screen.queryByText("Alles erledigt")).toBeNull();
  });
});
