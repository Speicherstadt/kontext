import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ActionSheet } from "./message-actions";

vi.mock("@/chat-core/use-emoji-ranking", () => ({
  useEmojiRanking: () => ({ quick: ["🔧", "👍"], frequent: ["🔧", "👍🏽"] }),
}));

afterEach(cleanup);

it("shows one's own row in the sheet on the phone, and the frequent ones behind “+”", () => {
  const onReact = vi.fn();
  render(
    <TooltipProvider>
      <ActionSheet open onOpenChange={() => {}} actions={{ onReact }} opener="x" />
    </TooltipProvider>,
  );
  const row = within(screen.getByRole("group"));
  expect(row.getAllByRole("button").map((button) => button.textContent)).toEqual(["🔧", "👍", ""]);
  expect(row.getByRole("button", { name: "Mit 🔧 schraubenschlüssel reagieren" })).toBeTruthy();
  fireEvent.click(row.getAllByRole("button")[2]!);
  const frequent = within(screen.getByRole("list", { name: /Häufig benutzt|Frequently used/ }));
  const buttons = frequent.getAllByRole("button");
  expect(buttons.map((button) => button.textContent)).toEqual(["🔧", "👍🏽"]);
  // Mit Hautton steht es nicht in der Liste und hat kein Wort.
  expect(buttons[1]!.getAttribute("aria-label")).toBe("Mit 👍🏽 reagieren");
  fireEvent.click(buttons[1]!);
  expect(onReact).toHaveBeenCalledWith("👍🏽");
});
