import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLongPress } from "./use-long-press";

const pressed = vi.fn();

/** Eine Zeile mit Text und einem Dialog, den sie öffnet: für React ihr Kind, in der Seite nicht. */
const Row = () => (
  <div {...useLongPress(pressed).handlers}>
    <span>Text</span>
    {createPortal(<button type="button">Abbrechen</button>, document.body)}
  </div>
);

/** Ein Finger bleibt eine halbe Sekunde auf dem Element. */
const hold = (element: HTMLElement) => {
  const down = createEvent.pointerDown(element);
  Object.defineProperties(down, { pointerType: { value: "touch" }, isPrimary: { value: true } });
  fireEvent(element, down);
  act(() => void vi.advanceTimersByTime(500));
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  pressed.mockClear();
  vi.useRealTimers();
});

describe("useLongPress", () => {
  it("gilt für das Element und was darin liegt", () => {
    render(<Row />);
    hold(screen.getByText("Text"));
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("gilt nicht für einen Dialog, den das Element geöffnet hat", () => {
    render(<Row />);
    hold(screen.getByText("Abbrechen"));
    expect(pressed).not.toHaveBeenCalled();
  });
});
