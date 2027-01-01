/**
 * Wo der Fokus steht, wenn zu ist, was die Aktionen einer Nachricht geöffnet haben: immer auf
 * „Aktionen zur Nachricht“ derselben Nachricht, egal auf welchem Weg und was sie enthält (#780, #674).
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelSummary, Message } from "@/lib/chat";
import { Conversation } from "./conversation";
import { ThreadPanel } from "./thread-panel";

const chat = vi.hoisted(() => ({ messages: [] as unknown[] }));
const screenSize = vi.hoisted(() => ({ phone: false }));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/chat-core/queries", async (original) => ({
  ...(await original<typeof import("@/chat-core/queries")>()),
  useChannels: () => ({ retentionDays: 0 }),
  useMessages: () => ({ messages: chat.messages, reads: {}, isPending: false, hasOlder: false }),
}));
vi.mock("@/chat-core/use-emoji-ranking", () => ({
  useEmojiRanking: () => ({ quick: ["👍"], frequent: [] }),
}));
vi.mock("./thread-queries", () => ({
  useReact: () => vi.fn(),
  useThread: () => ({
    thread: { message: chat.messages[0], replies: chat.messages.slice(1) },
    isError: false,
  }),
}));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => ({
    me: "jonas",
    people: [],
    nameOf: () => "Jonas Weber",
    titleOf: () => "lager",
  }),
}));
vi.mock("@/components/use-back", () => ({ FROM_PARENT: {}, useBack: () => vi.fn() }));
vi.mock("@/components/use-media-query", () => ({
  useMediaQuery: (query: string) => query.includes("max-width") === screenSize.phone,
}));
vi.mock("@/features/calls/call-buttons", () => ({ CallButtons: () => null }));
vi.mock("@/features/documents/use-share-with", () => ({ useShareWith: () => ({}) }));
vi.mock("@/features/tasks/queries", () => ({
  useTasks: () => ({ tasks: [] }),
  useStatusLabel: () => () => "",
}));
// Der echte Dialog mit einem Feld, das wie im Aufgaben-Dialog beim Öffnen den Fokus nimmt.
vi.mock("@/features/tasks/task-dialog", async () => {
  const { Dialog } = await import("@/components/ui/dialog");
  return {
    TaskDialog: ({ onClose }: { onClose: () => void }) => (
      <Dialog open onOpenChange={(open) => !open && onClose()} title="Aufgabe anlegen">
        <input aria-label="Titel" autoFocus />
      </Dialog>
    ),
  };
});
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("@/features/links/item-link", () => ({
  ItemLink: ({ children }: { children: ReactNode }) => <a href="/item">{children}</a>,
}));
vi.mock("../pgp/queries", () => ({ useUnlockedKey: () => null }));
vi.mock("./actions", () => ({
  editInput: vi.fn(),
  useDeleteMessage: () => vi.fn(),
  useChatActions: () => ({ markRead: { mutate: vi.fn() }, edit: { mutate: vi.fn() } }),
}));
vi.mock("./message-card", () => ({ MessageCard: () => <a href="/karte">Karte</a> }));
vi.mock("./channel-menu", () => ({ ChannelMenu: () => null }));
vi.mock("./confidential", () => ({
  useSeal: () => undefined,
  useOpened: (message: Message) => message,
  useSealedUrls: () => ({}),
}));
vi.mock("./message-input", () => ({
  MessageInput: ({ autoFocus }: { autoFocus?: boolean }) => (
    <textarea aria-label="Nachricht" autoFocus={autoFocus} />
  ),
}));
vi.mock("./typing", () => ({ useTyping: () => [] }));
vi.mock("./use-attachments", () => ({ useAttachments: () => ({ files: [], cards: [] }) }));

const message = (id: string, over: Partial<Message> = {}): Message => ({
  id,
  channelId: "c1",
  parentId: null,
  alsoInChannel: false,
  authorId: "jonas",
  text: `Text ${id}`,
  format: "markdown",
  mentions: [],
  files: [],
  cards: [],
  createdAt: "2026-12-01T08:00:00Z",
  editedAt: null,
  deleted: false,
  call: null,
  reactions: [],
  replies: null,
  ...over,
});

const channel = {
  id: "c1",
  kind: "channel",
  name: "lager",
  members: ["jonas", "max"],
} as unknown as ChannelSummary;

const VIEWS = {
  Kanal: () => <Conversation channel={channel} online={[]} onEdit={vi.fn()} />,
  Thread: () => (
    <ThreadPanel
      channel={channel}
      parentId="m1"
      onClose={vi.fn()}
      onMakeTask={vi.fn()}
      onDelete={vi.fn()}
    />
  ),
};

const row = (id: string) => document.querySelector<HTMLElement>(`[data-message="${id}"]`)!;
const buttons = (id: string) =>
  within(row(id)).getAllByRole("button", { name: "Aktionen zur Nachricht" });
/** „…“ in der Leiste am Desktop, der Knopf des Blatts am Handy. */
const actionsOf = (id: string) => (screenSize.phone ? buttons(id).at(-1)! : buttons(id)[0]!);

const WAYS = {
  "„…“": async (id: string, item: string) => {
    actionsOf(id).focus();
    fireEvent.pointerDown(actionsOf(id), { button: 0, ctrlKey: false });
    const entry = await screen.findByRole("menuitem", { name: item });
    entry.focus();
    fireEvent.click(entry);
  },
  Rechtsklick: async (id: string, item: string) => {
    fireEvent.contextMenu(within(row(id)).getByText(`Text ${id}`), { button: 2 });
    const entry = await screen.findByRole("menuitem", { name: item });
    entry.focus();
    fireEvent.click(entry);
  },
  Blatt: async (id: string, item: string) => {
    screenSize.phone = true;
    actionsOf(id).focus();
    fireEvent.click(actionsOf(id));
    const sheet = await screen.findByRole("dialog", { name: "Aktionen zur Nachricht" });
    const entry = within(sheet).getByRole("button", { name: item });
    entry.focus();
    fireEvent.click(entry);
  },
};
const ways = Object.entries(WAYS);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  screenSize.phone = false;
  chat.messages = [message("m1"), message("m2"), message("m3")];
  // jsdom kennt keine Stile: was die Klassen am Desktop und am Handy ausblenden.
  Object.defineProperty(Element.prototype, "checkVisibility", {
    configurable: true,
    value(this: Element) {
      if (!screenSize.phone) return !this.closest(".md\\:hidden");
      const hidden = this.closest(".hidden");
      return !hidden || hidden.matches(".sr-only");
    },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, "checkVisibility");
});

const onActions = (id: string) => waitFor(() => expect(document.activeElement).toBe(actionsOf(id)));

describe.each(ways)("nach einer Aktion über %s", (way, open) => {
  // Das Blatt gibt es nur am Handy; dort entscheidet die Breite schon beim Zeichnen.
  const show = (view: () => ReactNode) => {
    screenSize.phone = way === "Blatt";
    render(view());
  };

  it.each(["Escape", "Speichern"])(
    "ist der Fokus nach dem Bearbeiten wieder da: %s",
    async (end) => {
      show(VIEWS.Kanal);
      await open("m2", "Bearbeiten");
      const field = await screen.findByRole("textbox", { name: "Bearbeiten" });
      await waitFor(() => expect(document.activeElement).toBe(field));
      if (end === "Escape") fireEvent.keyDown(field, { key: "Escape" });
      else {
        fireEvent.change(field, { target: { value: "Neuer Text" } });
        fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
      }
      await onActions("m2");
    },
  );

  it("ist der Fokus nach dem Aufgaben-Dialog wieder da", async () => {
    show(VIEWS.Kanal);
    await open("m2", "Aufgabe daraus machen");
    const dialog = await screen.findByRole("dialog", { name: "Aufgabe anlegen" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await onActions("m2");
  });
});

// Ohne festes Ziel bekäme nach dem Rechtsklick das Erste in der Nachricht den Fokus.
it.each([
  ["einem Link", { text: "Text m2 [Plan](https://portal.example/plan)" }],
  ["einer Karte", { cards: [{ kind: "task", accountId: "jonas", ref: "t1", title: "Rohr" }] }],
  ["einem Bild", { files: [{ id: "f1", name: "keller.png", type: "image/png", size: 3 }] }],
] as [string, Partial<Message>][])(
  "geht auch in einer Nachricht mit %s zum selben Knopf",
  async (_, over) => {
    chat.messages = [message("m1"), message("m2", over), message("m3")];
    render(VIEWS.Kanal());
    fireEvent.contextMenu(within(row("m2")).getByText(/^Text m2/), { button: 2 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Aufgabe daraus machen" }));
    await screen.findByRole("dialog", { name: "Aufgabe anlegen" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await onActions("m2");
  },
);

it("gilt auch im Thread", async () => {
  render(VIEWS.Thread());
  await WAYS["„…“"]("m2", "Bearbeiten");
  fireEvent.keyDown(await screen.findByRole("textbox", { name: "Bearbeiten" }), { key: "Escape" });
  await onActions("m2");
});

it("lässt den Fokus, wo er beim Ende des Bearbeitens schon ist", async () => {
  render(VIEWS.Kanal());
  await WAYS["„…“"]("m2", "Bearbeiten");
  const field = await screen.findByRole("textbox", { name: "Bearbeiten" });
  const elsewhere = screen.getByRole("textbox", { name: "Nachricht" });
  elsewhere.focus();
  fireEvent.keyDown(field, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Bearbeiten" })).toBeNull());
  expect(document.activeElement).toBe(elsewhere);
});

it("beginnt den Thread am Handy bei „Zurück“ und nicht im Feld, das die Tastatur öffnet", () => {
  screenSize.phone = true;
  render(VIEWS.Thread());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zurück zum Gespräch" }));
});

it("beginnt den Thread am Desktop im Feld", () => {
  render(VIEWS.Thread());
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Nachricht" }));
});
