/** „Später senden“ → Zeitpunkt wählen → „Planen“: Die Rückfrage danach behält den Fokus. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useExternalQuestion } from "@/mail-core/external-question";
import { SendLater } from "./send-later";

vi.mock("@/mail-core/external-hint", () => ({ useInsideDomains: () => null }));

beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  ),
);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const Composer = () => {
  const external = useExternalQuestion("mail");
  return (
    <>
      <SendLater disabled={false} onPick={() => external.ask(["b.brandt@example.test"], vi.fn())} />
      {external.dialog}
    </>
  );
};

it("lässt den Fokus in der Rückfrage, die nach der Wahl der Zeit aufgeht", async () => {
  render(<Composer />);
  const later = screen.getByRole("button", { name: "Später senden" });
  later.focus();
  fireEvent.keyDown(later, { key: "Enter" });
  const pick = (await screen.findAllByRole("menuitem")).at(-1)!;
  pick.focus();
  fireEvent.keyDown(pick, { key: "Enter" });
  await settled();
  fireEvent.click(screen.getByRole("button", { name: "Planen" }));
  await settled();

  const question = screen.getByRole("dialog", { name: "An externe Empfänger senden?" });
  expect(question.contains(document.activeElement)).toBe(true);
});
