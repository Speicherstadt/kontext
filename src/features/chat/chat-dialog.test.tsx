import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { ChatDialog } from "./chat-dialog";

vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/features/photos/colleague-avatar", () => ({ ColleagueAvatar: () => null }));

afterEach(cleanup);

describe("Neue Unterhaltung", () => {
  it("nennt „Vertraulich“ als Namen und beschreibt es durch den Hinweis", () => {
    render(
      <ChatDialog
        people={[]}
        me="p1"
        onClose={vi.fn()}
        onDirect={vi.fn()}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    const box = screen.getByRole("checkbox", {
      name: m.chat_confidential_toggle(),
      description: m.chat_confidential_toggle_hint(),
    });
    expect(box.closest("label")?.textContent).toBe(m.chat_confidential_toggle());
  });
});
