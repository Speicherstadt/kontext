/** Beim Zurückwechseln geht ein Kanal wieder auf, den es nicht mehr gibt: zurück zur Chat-Liste. */
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ASSISTANT_ID } from "@/features/assistant/assistant";
import { ChatPage } from "./chat-page";

const stub = vi.hoisted(() => ({
  none: () => null,
  navigate: vi.fn(),
  loaded: {} as Record<string, unknown>,
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => stub.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) =>
    select({ location: { state: { restored: true }, search: {} } }),
}));
vi.mock("@/chat-core/queries", () => ({ useChannels: () => stub.loaded }));
vi.mock("@/chat-core/use-chat-names", () => ({ useChatNames: () => ({ me: "a", people: [] }) }));
vi.mock("@/components/shell/tab-bar-slot", () => ({ TabBar: stub.none }));
vi.mock("@/features/assistant/assistant-conversation", () => ({
  AssistantConversation: stub.none,
}));
vi.mock("./actions", () => ({ useChatActions: () => ({}) }));
vi.mock("./channel-list", () => ({ ChannelScreen: stub.none, ChannelSidebar: stub.none }));
vi.mock("./chat-dialog", () => ({ ChatDialog: stub.none }));
vi.mock("./conversation", () => ({ Conversation: stub.none }));

beforeEach(() => {
  stub.navigate.mockClear();
  stub.loaded = { channels: [{ id: "c1" }], online: [], isPending: false, noAnswer: false };
});
afterEach(cleanup);

it("führt zur Liste, wenn es den Kanal nicht mehr gibt", () => {
  render(<ChatPage channelId="weg" />);
  expect(stub.navigate).toHaveBeenCalledOnce();
  expect(stub.navigate.mock.calls[0]?.[0].search({ channel: "weg" }).channel).toBeUndefined();
});

it.each([
  ["beim Kanal, den es gibt", "c1", {}],
  ["beim Assistenten, der kein Kanal ist", ASSISTANT_ID, {}],
  ["solange geladen wird", "weg", { isPending: true }],
  ["ohne Antwort vom Server", "weg", { noAnswer: true }],
])("bleibt %s", (_when, channel, loaded) => {
  stub.loaded = { ...stub.loaded, ...loaded };
  render(<ChatPage channelId={channel} />);
  expect(stub.navigate).not.toHaveBeenCalled();
});
