/**
 * Wo der Fokus nach dem Löschen steht: Mit der Nachricht oder dem Kanal geht auch der Knopf, der
 * gefragt hat, und zwar erst nach der Antwort des Servers.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import type { ChannelSummary, Message } from "@/lib/chat";
import { ChatPage } from "./chat-page";

const router = vi.hoisted(() => ({
  navigate: (_to: { search: { channel?: string } }) => {},
  open: undefined as string | undefined,
}));
vi.mock("@/components/restored-place", () => ({ useLeaveMissing: () => undefined }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => router.navigate,
  Link: ({
    children,
    search,
    to: _to,
    state: _state,
    ...rest
  }: Record<string, unknown> & { search: { channel: string } }) => (
    // Wie der Link des Routers: Er markiert selbst, was offen ist.
    <a
      href={`#${search.channel}`}
      {...rest}
      aria-current={search.channel === router.open ? "page" : undefined}
    >
      {children as ReactNode}
    </a>
  ),
}));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => ({
    me: "jonas",
    people: [],
    nameOf: () => "Jonas Weber",
    titleOf: (channel: ChannelSummary) => channel.name ?? "",
  }),
}));
vi.mock("@/components/shell/tab-bar-slot", () => ({
  TabBar: () => (
    <nav aria-label="Apps" data-app-bar>
      <a href="#chat" aria-current="page">
        Chat
      </a>
      <button type="button">Mehr</button>
    </nav>
  ),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: toast }) }));
vi.mock("@/components/use-back", () => ({ FROM_PARENT: {}, useBack: () => vi.fn() }));
const screenSize = vi.hoisted(() => ({ phone: false }));
vi.mock("@/components/use-media-query", () => ({
  useMediaQuery: (query: string) => query.includes("max-width") === screenSize.phone,
}));
vi.mock("@/features/assistant/assistant", () => ({
  ASSISTANT_ID: "assistant",
  useAssistantEnabled: () => false,
}));
vi.mock("@/features/assistant/assistant-conversation", () => ({
  AssistantConversation: () => null,
}));
vi.mock("@/features/calls/call-buttons", () => ({ CallButtons: () => null }));
vi.mock("@/features/documents/use-share-with", () => ({ useShareWith: () => ({}) }));
vi.mock("@/features/links/item-link", () => ({ ItemLink: () => null }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("@/features/presence/person-avatar", () => ({
  PersonAvatar: () => null,
  PresenceText: () => null,
}));
vi.mock("@/features/tasks/queries", () => ({
  useTasks: () => ({ tasks: [] }),
  useStatusLabel: () => () => "",
}));
vi.mock("@/features/tasks/task-dialog", () => ({ TaskDialog: () => null }));
vi.mock("../pgp/queries", () => ({ useUnlockedKey: () => null }));
vi.mock("./confidential", () => ({
  useSeal: () => undefined,
  useOpened: (message: Message) => message,
  useSealedFiles: () => ({}),
}));
vi.mock("./message-input", () => ({ MessageInput: () => <textarea aria-label="Nachricht" /> }));
vi.mock("./typing", () => ({ useTyping: () => [] }));
vi.mock("./use-attachments", () => ({ useAttachments: () => ({ files: [], cards: [] }) }));

const channel = (name: string): ChannelSummary => ({
  id: name,
  kind: "channel",
  name,
  accountId: null,
  confidential: false,
  createdBy: "jonas",
  createdAt: "2026-12-01T08:00:00Z",
  members: ["jonas", "max"],
  unread: 0,
  mentions: 0,
  muted: false,
  readAt: null,
  lastMessageAt: null,
  last: null,
});

const message = (id: string, minute: number): Message => ({
  id,
  channelId: "bad",
  parentId: null,
  alsoInChannel: false,
  authorId: "jonas",
  text: `Text ${id}`,
  format: null,
  mentions: [],
  files: [],
  cards: [],
  createdAt: `2026-12-01T08:0${minute}:00Z`,
  editedAt: null,
  deleted: false,
  call: null,
  reactions: [],
  replies: null,
});

/** Der Server: die Kanäle, im offenen drei Nachrichten; er antwortet erst nach einer Weile. */
const startServer = (names = ["ausbau", "bad", "carport"], direct: string[] = []) => {
  const state = {
    channels: [
      ...names.map(channel),
      ...direct.map((name) => ({ ...channel(name), kind: "direct" as const })),
    ],
    messages: [message("m1", 1), message("m2", 2), message("m3", 3)],
  };
  const answer = (method: string, path: string) => {
    const id = path.split("/").at(-1);
    if (method === "DELETE" && path.includes("/messages/")) {
      const gone = { ...state.messages.find((m) => m.id === id)!, text: "", deleted: true };
      state.messages = state.messages.map((m) => (m.id === id ? gone : m));
      return { message: gone };
    }
    if (method === "DELETE") {
      state.channels = state.channels.filter((c) => c.id !== id);
      return {};
    }
    if (path.endsWith("/messages"))
      return { messages: [...state.messages].reverse(), hasMore: false, reads: {} };
    return { channels: state.channels };
  };
  vi.stubGlobal("fetch", async (path: string, { method }: RequestInit) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (path.endsWith("/emojis")) return Response.json({ quick: ["👍"], frequent: [] });
    return Response.json(answer(method ?? "GET", path));
  });
};

const Page = () => {
  const [open, setOpen] = useState<string | undefined>("bad");
  router.navigate = ({ search }) => setOpen(search.channel);
  router.open = open;
  return <ChatPage channelId={open} />;
};

const channels = () => screen.getAllByRole("navigation", { name: "Kanäle" })[0]!;
const list = () => screen.getByRole("list", { name: "Nachrichten" });
const row = (id: string) => document.querySelector<HTMLElement>(`[data-message="${id}"]`)!;

const openPage = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <Page />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  // Das erste Zeichnen der ganzen Seite braucht auf einem langsamen Rechner länger als eine Sekunde.
  await waitFor(() => expect(within(list()).getByText("Text m3")).toBeTruthy(), { timeout: 4000 });
};

const choose = async (trigger: HTMLElement, item: string) => {
  trigger.focus();
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: item }));
};

const deleteMessage = async (id: string) => {
  await choose(
    within(row(id)).getAllByRole("button", { name: "Aktionen zur Nachricht" })[0]!,
    "Löschen",
  );
  await waitFor(() => expect(within(row(id)).getByText("Nachricht gelöscht")).toBeTruthy());
};

beforeEach(() => {
  startServer();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  screenSize.phone = false;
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

it("geht nach dem Löschen einer Nachricht zur nächsten", async () => {
  await openPage();
  await deleteMessage("m2");
  await waitFor(() => expect(row("m3").contains(document.activeElement)).toBe(true));
});

it("geht nach dem Löschen der letzten Nachricht zur vorigen", async () => {
  await openPage();
  await deleteMessage("m3");
  await waitFor(() => expect(row("m2").contains(document.activeElement)).toBe(true));
});

it("geht nach dem Löschen des offenen Kanals zum nächsten in der Liste", async () => {
  await openPage();
  await choose(screen.getByRole("button", { name: "Mehr zum Kanal" }), "Kanal löschen");
  await waitFor(() => expect(within(channels()).queryByRole("link", { name: "bad" })).toBeNull());
  expect(document.activeElement).toBe(within(channels()).getByRole("link", { name: "carport" }));
});

it("geht nach dem Löschen eines Kanals in der Liste zum nächsten, beim letzten zum vorigen", async () => {
  await openPage();
  const removeFromList = async (name: string) => {
    const link = within(channels()).getByRole("link", { name });
    fireEvent.contextMenu(link, { button: 2, clientX: 20, clientY: 10 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Kanal löschen" }));
    const question = await screen.findByRole("alertdialog");
    fireEvent.click(within(question).getByRole("button", { name: "Kanal löschen" }));
    await waitFor(() => expect(within(channels()).queryByRole("link", { name })).toBeNull());
  };
  await removeFromList("ausbau");
  expect(document.activeElement).toBe(within(channels()).getByRole("link", { name: "bad" }));
  await removeFromList("carport");
  expect(document.activeElement).toBe(within(channels()).getByRole("link", { name: "bad" }));
});

it("geht am Handy nach dem Löschen über das Blatt zur nächsten Nachricht", async () => {
  screenSize.phone = true;
  await openPage();
  const opener = within(row("m1")).getAllByRole("button", { name: "Aktionen zur Nachricht" });
  fireEvent.click(opener.at(-1)!);
  const remove = await screen.findByRole("button", { name: "Löschen" });
  remove.focus();
  fireEvent.click(remove);
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: "Löschen" }));
  await waitFor(() => expect(within(row("m1")).getByText("Nachricht gelöscht")).toBeTruthy());
  await waitFor(() => expect(row("m2").contains(document.activeElement)).toBe(true));
});

it("geht am Handy nach dem Löschen des Kanals zum nächsten in der Liste, nicht zu den Apps", async () => {
  startServer(["ausbau", "bad", "carport", "dach"]);
  screenSize.phone = true;
  await openPage();
  await choose(screen.getByRole("button", { name: "Mehr zum Kanal" }), "Kanal löschen");
  const phoneChannels = () => screen.getAllByRole("navigation", { name: "Kanäle" })[1]!;
  await waitFor(() =>
    expect(within(phoneChannels()).queryByRole("link", { name: /bad/ })).toBeNull(),
  );
  expect(document.activeElement).toBe(
    within(phoneChannels()).getByRole("link", { name: /carport/ }),
  );
});

it("fragt nach dem Kanal ohne „#“ und in Anführungszeichen, oben und in der Liste", async () => {
  await openPage();
  const titleOf = async (item: string) => {
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
    const question = await screen.findByRole("alertdialog");
    const title = within(question).getByRole("heading").textContent;
    fireEvent.click(within(question).getByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    return title;
  };
  fireEvent.pointerDown(screen.getByRole("button", { name: "Mehr zum Kanal" }), { button: 0 });
  expect(await titleOf("Kanal verlassen")).toBe("Kanal „bad“ verlassen?");
  fireEvent.contextMenu(within(channels()).getByRole("link", { name: "ausbau" }), { button: 2 });
  expect(await titleOf("Kanal löschen")).toBe(
    "Kanal „ausbau“ mit allen Nachrichten, Fotos und Dateien löschen?",
  );
});

it("nennt den Kanal in den Meldungen weiter mit „#“", async () => {
  await openPage();
  toast.mockClear();
  await choose(screen.getByRole("button", { name: "Mehr zum Kanal" }), "Kanal löschen");
  await waitFor(() => expect(toast).toHaveBeenCalledWith("# bad gelöscht"));
});

/** Öffnet am Handy das Blatt einer Nachricht über ihren Knopf und gibt ihn zurück. */
const openSheet = async (id: string) => {
  screenSize.phone = true;
  await openPage();
  const opener = within(row(id)).getAllByRole("button", { name: "Aktionen zur Nachricht" }).at(-1)!;
  opener.focus();
  fireEvent.click(opener);
  await screen.findByRole("dialog", { name: "Aktionen zur Nachricht" });
  return opener;
};

it("kehrt aus dem Blatt der Nachricht zu ihrem Knopf zurück", async () => {
  const opener = await openSheet("m2");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it("lässt dem Feld zum Bearbeiten den Fokus, das aus dem Blatt aufgeht", async () => {
  await openSheet("m2");
  fireEvent.click(screen.getByRole("button", { name: "Bearbeiten" }));
  const field = await screen.findByRole("textbox", { name: "Bearbeiten" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(document.activeElement).toBe(field);
});

it("nennt den Kanal auch nach dem Verlassen mit „#“", async () => {
  await openPage();
  toast.mockClear();
  await choose(screen.getByRole("button", { name: "Mehr zum Kanal" }), "Kanal verlassen");
  await waitFor(() => expect(toast).toHaveBeenCalledWith("# bad verlassen."));
});

it("geht nach dem Löschen des einzigen Kanals zum ersten Direktchat", async () => {
  startServer(["bad"], ["Anna", "Berta", "Clara"]);
  await openPage();
  await choose(screen.getByRole("button", { name: "Mehr zum Kanal" }), "Kanal löschen");
  await waitFor(() => expect(screen.queryByRole("link", { name: /bad/ })).toBeNull());
  expect(document.activeElement?.getAttribute("href")).toBe("#Anna");
});
