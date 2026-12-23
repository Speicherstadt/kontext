import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import { m } from "@/paraglide/messages";
import { DiscussDialog } from "./discuss-dialog";

vi.mock("@/chat-core/queries", () => ({
  useChannels: () => ({ channels: [] }),
  useDiscussions: () => [],
  useSuggestions: () => [],
}));
vi.mock("@/chat-core/use-chat-names", () => ({
  useChatNames: () => ({ me: "p1", people: [], titleOf: () => "" }),
}));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));
vi.mock("./actions", () => ({ useChatActions: () => ({}) }));
vi.mock("./mail-copy", () => ({ useShareCopy: () => vi.fn() }));
vi.mock("./message-card", () => ({ MessageCard: () => null }));
vi.mock("./message-input", () => ({ MessageInput: () => null }));

afterEach(cleanup);

describe("Mail im Chat besprechen", () => {
  it("nennt „Als Kopie“ als Namen und beschreibt es durch den Hinweis", () => {
    const email = { id: "e1", threadId: "t1", from: [], bodyValues: {} } as unknown as EmailDetail;
    render(<DiscussDialog accountId="a" email={email} onClose={vi.fn()} />);
    const box = screen.getByRole("checkbox", {
      name: m.chat_discuss_copy(),
      description: m.chat_discuss_copy_hint(),
    });
    expect(box.closest("label")?.textContent).toBe(m.chat_discuss_copy());
  });
});
