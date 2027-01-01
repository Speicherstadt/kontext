import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageContent } from "./message-content";

const photo = { id: "f1", name: "IMG_3639.jpg", type: "image/jpeg", size: 853_000 };

const message = {
  id: "m1",
  channelId: "c1",
  authorId: "u1",
  text: "Zähler",
  files: [photo],
  cards: [],
  mentions: [],
} as unknown as Parameters<typeof MessageContent>[0]["message"];

afterEach(cleanup);

describe("Nachricht, die gerade bearbeitet wird", () => {
  it("zeigt am Foto dessen eigenes Menü, ohne die Aktionen der Nachricht", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MessageContent
          message={message}
          own
          me="u1"
          people={[]}
          actions={{ onReact: vi.fn(), onReply: vi.fn(), onDelete: vi.fn() }}
          editing
          onEdited={vi.fn()}
          emojis={null}
          onEmojis={vi.fn()}
          opener="o"
          onSheet={vi.fn()}
        />
      </QueryClientProvider>,
    );
    fireEvent.contextMenu(screen.getByRole("button", { name: /IMG_3639/ }), {
      button: 2,
      clientX: 20,
      clientY: 10,
    });
    const menu = screen.getByRole("menu", { name: "Aktionen zum Bild IMG_3639.jpg" });
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      "Bild öffnen",
      "Bild speichern",
    ]);
    expect(within(menu).queryByRole("menuitemcheckbox")).toBeNull();
    expect(within(menu).queryByRole("separator")).toBeNull();
  });
});
