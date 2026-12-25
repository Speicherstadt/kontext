import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASSIGNMENT_NAMESPACE } from "@/lib/assignment";
import { NO_TILE_CHOICE } from "@/lib/start-tiles";
import { tileChoice } from "./settings";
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
  phone: { enabled: false, allowed: false, calls: [] as unknown[] },
  assigned: { exists: true, mails: [] as unknown[], total: 0, isPending: false, noAnswer: false },
  me: "me",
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
  usePeople: () => [{ id: "me", name: "Jonas Weber", email: "" }],
}));
vi.mock("@/chat-core/queries", () => ({ useChannels: () => state.current.chat }));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => ({ me: "me", nameOf: () => "Anna", titleOf: () => "allgemein" }),
}));
vi.mock("@/mail-core/accounts", () => ({
  useMailAccountState: () => ({ ready: true }),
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
vi.mock("../photos/queries", () => ({ usePhotoOf: () => () => undefined }));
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

beforeEach(() => {
  localStorage.clear();
  tileChoice.set(NO_TILE_CHOICE);
  state.current = fresh();
});
afterEach(cleanup);

describe("Startseite", () => {
  it("begrüßt und sagt, wenn nirgends etwas ansteht, statt leere Kacheln zu zeigen", () => {
    state.current.feed.coming = [
      event("e", "Heizung prüfen", "2026-12-16T07:30:00Z", "2026-12-16T08:30:00Z"),
    ];
    render(<StartPage />);
    screen.getByRole("heading", { level: 1, name: "Guten Morgen, Jonas" });
    screen.getByRole("heading", { name: "Alles erledigt" });
    screen.getByRole("link", { name: /08:30, Heizung prüfen/ });
    expect(tiles()).toEqual([]);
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

  it("zeigt höchstens fünf je Kachel, zählt aber alle", () => {
    state.current.feed.mails = ["1", "2", "3", "4", "5", "6", "7"].map((id) => mail(id, id));
    state.current.feed.mailState.hasMore = true;
    render(<StartPage />);
    expect(within(tile("Neue Mails")).getAllByRole("listitem")).toHaveLength(5);
    within(tile("Neue Mails")).getByText("7+");
  });

  it("nennt einen fremden privaten Termin nur „Privat“", () => {
    state.current.feed.coming = [
      event("p", undefined, "2026-12-15T09:00:00Z", "2026-12-15T10:00:00Z"),
    ];
    render(<StartPage />);
    within(tile("Termine heute")).getByText("Privat");
    within(tile("Termine heute")).getByText("10:00–11:00");
  });

  it("hakt eine Aufgabe ab und behält den Fokus in der Kachel", () => {
    state.current.tasks.tasks = [task("Pumpe", "2026-12-14")];
    render(<StartPage />);
    screen.getByText("1 überfällige Aufgabe");
    fireEvent.click(within(tile("Aufgaben")).getByRole("checkbox"));
    expect(state.current.update).toHaveBeenCalledWith("Pumpe", { status: "done" });
    expect(tile("Aufgaben").contains(document.activeElement)).toBe(true);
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
    expect(screen.queryByText(/seit Ihrem letzten Besuch/)).toBeNull();
    unmount();
    localStorage.setItem("kontext.start.visit", `me ${Date.parse("2026-12-15T06:00:00Z")}`);
    const again = render(<StartPage />);
    screen.getByText("1 seit Ihrem letzten Besuch");
    again.unmount();
    localStorage.setItem("kontext.start.visit", `anna ${Date.parse("2026-12-15T06:00:00Z")}`);
    render(<StartPage />);
    expect(screen.queryByText(/seit Ihrem letzten Besuch/)).toBeNull();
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
    screen.getByText("1 seit Ihrem letzten Besuch");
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
