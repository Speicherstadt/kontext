/** Links in Nachrichten: dieselbe Prüfung wie in Mails (components/link-guard.tsx), je Liste einmal. */
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelSummary, Message } from "@/lib/chat";
import { LINK_WARNING } from "@/lib/link-check";
import { Conversation } from "./conversation";
import { ThreadPanel } from "./thread-panel";

/** Der Verlauf, den Kanal und Thread zeigen; `show` ersetzt ihn wie die Live-Verbindung. */
const chat = vi.hoisted(() => ({ messages: [] as unknown[], tell: () => {}, drawn: 0 }));
const useShown = () =>
  useSyncExternalStore(
    (changed) => {
      chat.tell = changed;
      return () => {};
    },
    () => chat.messages as Message[],
  );

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/chat-core/queries", async (original) => ({
  ...(await original<typeof import("@/chat-core/queries")>()),
  useChannels: () => ({ retentionDays: 0 }),
  useMessages: () => ({ messages: useShown(), reads: {}, isPending: false, hasOlder: false }),
}));
vi.mock("@/chat-core/use-emoji-ranking", () => ({
  useEmojiRanking: () => ({ quick: ["👍", "❤️", "🎉"], frequent: [] }),
}));
vi.mock("./thread-queries", () => ({
  useReact: () => vi.fn(),
  useThread: () => {
    const [message, ...replies] = useShown();
    return { thread: { message, replies }, isError: false };
  },
}));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => {
    chat.drawn += 1;
    return { me: "jonas", people: [], nameOf: () => "Max Becker", titleOf: () => "lager" };
  },
}));
vi.mock("@/components/use-back", () => ({ FROM_PARENT: {}, useBack: () => vi.fn() }));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => false }));
vi.mock("@/features/calls/call-buttons", () => ({ CallButtons: () => null }));
vi.mock("@/features/documents/use-share-with", () => ({ useShareWith: () => ({}) }));
vi.mock("@/features/tasks/task-dialog", () => ({ TaskDialog: () => null }));
vi.mock("@/features/tasks/queries", () => ({
  useTasks: () => ({ tasks: [] }),
  useStatusLabel: () => () => "",
}));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("@/features/presence/person-avatar", () => ({
  PersonAvatar: () => null,
  PresenceText: () => null,
}));
vi.mock("@/features/links/item-link", () => ({
  ItemLink: ({ children }: { children: ReactNode }) => <a href="/item">{children}</a>,
}));
vi.mock("../pgp/queries", () => ({ useUnlockedKey: () => null }));
vi.mock("./actions", () => ({
  editInput: vi.fn(),
  useDeleteMessage: () => vi.fn(),
  useChatActions: () => ({ markRead: { mutate: vi.fn() } }),
}));
vi.mock("./channel-menu", () => ({ ChannelMenu: () => null }));
vi.mock("./confidential", () => ({
  useSeal: () => undefined,
  useOpened: (message: Message) => message,
  useSealedFiles: () => ({}),
}));
vi.mock("./message-input", () => ({ MessageInput: () => null }));
vi.mock("./typing", () => ({ useTyping: () => [] }));
vi.mock("./use-attachments", () => ({ useAttachments: () => ({ files: [], cards: [] }) }));

const EVIL = "[https://a.example](https://b.example/login)";
const GOOD = "[Plan](https://portal.example/plan)";
/** Eine Adresse, die schon ohne eigenen Text auffällt. */
const PLAIN = "https://bank.example@evil.example/";

const message = (id: string, text: string, over: Partial<Message> = {}): Message => ({
  id,
  channelId: "c1",
  parentId: null,
  alsoInChannel: false,
  authorId: "max",
  text,
  format: "markdown",
  mentions: [],
  files: [],
  cards: [],
  createdAt: "2026-10-24T08:00:00Z",
  editedAt: null,
  deleted: false,
  call: null,
  reactions: [],
  replies: null,
  ...over,
});

const show = (...messages: Message[]) =>
  act(() => {
    chat.messages = messages;
    chat.tell();
  });

const channel = { id: "c1", kind: "channel", name: "lager", members: ["jonas", "max"] };
const summary = channel as unknown as ChannelSummary;
const VIEWS = {
  Kanal: () => <Conversation channel={summary} onEdit={vi.fn()} />,
  Thread: () => (
    <ThreadPanel
      channel={summary}
      parentId="m1"
      title="#lager"
      onClose={vi.fn()}
      onMakeTask={vi.fn()}
    />
  ),
};

/** Löst das Ereignis aus; true, wenn der Browser ihm noch folgt. */
const follows = (link: HTMLElement, type: "click" | "contextMenu" | "dragStart", init = {}) => {
  const event = createEvent[type](link, init);
  fireEvent(link, event);
  return !event.defaultPrevented;
};
const link = (name: string) => screen.getByRole("link", { name });
const question = () => screen.queryByRole("dialog", { name: "Link öffnen?" });

beforeEach(() => {
  chat.drawn = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(Object.entries(VIEWS))("Links in Nachrichten: %s", (_name, View) => {
  it("markiert einen auffälligen Link und fragt vor ihm nach", () => {
    show(message("m1", EVIL));
    render(<View />);
    expect(link("https://a.example").hasAttribute(LINK_WARNING)).toBe(true);
    expect(link("https://a.example").getAttribute("aria-description")).toBe(
      "Der Link führt zu b.example",
    );
    expect(follows(link("https://a.example"), "click")).toBe(false);
    expect(question()?.textContent).toContain("b.example");
  });

  it("öffnet einen gewöhnlichen Link sofort und zeigt sein Ziel unter dem Zeiger", () => {
    show(message("m1", GOOD));
    render(<View />);
    expect(link("Plan").hasAttribute(LINK_WARNING)).toBe(false);
    expect(follows(link("Plan"), "click")).toBe(true);
    expect(question()).toBeNull();
    fireEvent.pointerOver(link("Plan"));
    expect(screen.getByText("portal.example")).toBeTruthy();
  });

  it("prüft Links auch in Nachrichten ohne Formatierung", () => {
    show(message("m1", PLAIN, { format: null }));
    render(<View />);
    expect(link(PLAIN).hasAttribute(LINK_WARNING)).toBe(true);
    expect(follows(link(PLAIN), "click")).toBe(false);
  });

  it("prüft neue, bearbeitete und nachgeladene Nachrichten", () => {
    show(message("m1", GOOD));
    render(<View />);
    // Bearbeitet: derselbe Platz, ein anderer Link.
    show(message("m1", EVIL, { editedAt: "2026-10-24T08:01:00Z" }));
    expect(link("https://a.example").hasAttribute(LINK_WARNING)).toBe(true);
    expect(follows(link("https://a.example"), "dragStart")).toBe(false);
    show(message("m1", GOOD));
    expect(link("Plan").hasAttribute(LINK_WARNING)).toBe(false);
    expect(link("Plan").hasAttribute("aria-description")).toBe(false);
    // Eine ältere davor und eine neue danach.
    show(
      message("m0", `Alt: ${EVIL}`, { createdAt: "2026-10-23T08:00:00Z" }),
      message("m1", GOOD),
      message("m2", PLAIN, { createdAt: "2026-10-24T09:00:00Z" }),
    );
    expect(follows(link("https://a.example"), "click")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(follows(link(PLAIN), "click")).toBe(false);
  });

  it("öffnet beim Rechtsklick das Menü des Links, daneben das der Nachricht", async () => {
    show(message("m1", `Siehe ${GOOD}`));
    render(<View />);
    const at = { button: 2, clientX: 20, clientY: 10 };
    expect(follows(link("Plan"), "contextMenu", at)).toBe(false);
    expect((await screen.findByRole("menu")).textContent).toContain("portal.example");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.contextMenu(screen.getByText(/Siehe/), at);
    expect(
      (await screen.findByRole("menu", { name: "Aktionen zur Nachricht" })).textContent,
    ).toContain("Text kopieren");
  });

  it("lässt die eigenen Links der App, wie sie sind", () => {
    const file = { id: "f1", name: "plan.pdf", type: "application/pdf", size: 10 };
    show(message("m1", "Anbei", { files: [file] as Message["files"] }));
    render(<View />);
    const own = screen.getByRole("link", { name: /plan\.pdf/ });
    fireEvent.pointerOver(own);
    expect(document.querySelector("[aria-hidden=true].fixed")).toBeNull();
    fireEvent(own, createEvent.contextMenu(own, { button: 2, clientX: 20, clientY: 10 }));
    expect(screen.queryByRole("menu", { name: /Link/ })).toBeNull();
  });

  it("beobachtet die Liste einmal und zeichnet sie für das Ziel eines Links nicht neu", () => {
    show(message("m1", GOOD));
    const { container } = render(<View />);
    const listened = vi.spyOn(EventTarget.prototype, "addEventListener");
    const drawn = chat.drawn;
    fireEvent.pointerOver(link("Plan"));
    expect(screen.getByText("portal.example")).toBeTruthy();
    expect(chat.drawn).toBe(drawn);
    show(message("m1", GOOD), message("m2", PLAIN));
    const lists = listened.mock.contexts.filter((target) => container.contains(target as Node));
    expect(lists).toEqual([]);
  });
});
