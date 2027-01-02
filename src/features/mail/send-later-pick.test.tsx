/** „Später senden“ → eine feste Zeit: Gemeldet wird die gewählte Zeit, und nur einmal. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SendLater } from "./send-later";

beforeEach(() => {
  // Freitag, 9:30 in Berlin: „Heute 13:00“, „Heute 17:00“ und weitere.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-23T07:30:00Z") });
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
  vi.useRealTimers();
});

/** Radix gibt den Fokus erst in der nächsten Task zurück; erst dann meldet das Menü die Zeit. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

const openMenu = async () => {
  const later = screen.getByRole("button", { name: "Später senden" });
  later.focus();
  fireEvent.keyDown(later, { key: "Enter" });
  return screen.findAllByRole("menuitem");
};

const pickSecondTime = async () => {
  const onPick = vi.fn<(at: Date) => void>();
  render(<SendLater disabled={false} onPick={onPick} />);
  const [, second] = await openMenu();
  fireEvent.click(second!);
  await settled();
  return onPick;
};

it("meldet die gewählte feste Zeit", async () => {
  const onPick = await pickSecondTime();

  expect(onPick.mock.calls).toEqual([[new Date("2026-10-23T15:00:00Z")]]);
});

it("meldet die Zeit nicht noch einmal, wenn das Menü danach mit Escape zugeht", async () => {
  const onPick = await pickSecondTime();
  const [time] = await openMenu();
  fireEvent.keyDown(time!, { key: "Escape" });
  await settled();

  expect(screen.queryByRole("menu")).toBeNull();
  expect(onPick).toHaveBeenCalledOnce();
});
