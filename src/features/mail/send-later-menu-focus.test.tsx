/** „Später senden“ → eine feste Zeit: Die Rückfrage danach behält den Fokus und gibt ihn dem Knopf zurück. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { flushSync } from "react-dom";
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

/** Radix gibt den Fokus erst in der nächsten Task zurück. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const Composer = () => {
  const external = useExternalQuestion("mail");
  return (
    <>
      <SendLater
        disabled={false}
        onPick={async () => {
          // Wie beim Senden (composer-send.ts, `mayGo`): Die Rückfrage kommt erst nach einem `await`.
          // Meldet das Menü die Zeit noch im Klick, zeigt React sie im Browser vor der nächsten Task,
          // in der Radix den Fokus zurückgibt; in jsdom erst danach, deshalb `flushSync`.
          await Promise.resolve();
          flushSync(() => external.ask(["b.brandt@example.test"], vi.fn()));
        }}
      />
      {external.dialog}
    </>
  );
};

const openMenu = async () => {
  render(<Composer />);
  const later = screen.getByRole("button", { name: "Später senden" });
  later.focus();
  fireEvent.keyDown(later, { key: "Enter" });
  const [time] = await screen.findAllByRole("menuitem");
  return { later, time: time! };
};

const pickTime = async () => {
  const { later, time } = await openMenu();
  time.focus();
  fireEvent.keyDown(time, { key: "Enter" });
  await settled();
  return later;
};

it("lässt den Fokus in der Rückfrage, die nach einer festen Zeit aufgeht", async () => {
  await pickTime();

  expect(screen.getByRole("dialog", { name: "An externe Empfänger senden?" })).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zurück" }));
});

it("gibt den Fokus nach der Rückfrage an den Knopf zurück", async () => {
  const later = await pickTime();
  fireEvent.keyDown(screen.getByRole("button", { name: "Zurück" }), { key: "Escape" });
  await settled();

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(later);
});

it("gibt den Fokus nach Escape im Menü an den Knopf zurück", async () => {
  const { later, time } = await openMenu();
  time.focus();
  fireEvent.keyDown(time, { key: "Escape" });
  await settled();

  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(later);
});
