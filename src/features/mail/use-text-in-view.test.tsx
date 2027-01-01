import { cleanup, render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTextInView } from "./use-text-in-view";

const scrollIntoView = vi.fn();
const listeners = new Set<() => void>();
const editor = {
  isFocused: true,
  commands: { scrollIntoView },
  on: (_: string, run: () => void) => listeners.add(run),
  off: (_: string, run: () => void) => listeners.delete(run),
};
let resized: () => void = () => undefined;

const Frame = () => {
  const frame = useRef<HTMLDivElement>(null);
  const above = useRef<HTMLDivElement>(null);
  useTextInView(frame, above, editor as unknown as Editor);
  return (
    <div ref={frame} data-testid="rahmen">
      <div ref={above} data-testid="oben" />
    </div>
  );
};
const size = (width: number, height: number) => {
  const frame = screen.getByTestId("rahmen");
  Object.defineProperty(frame, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(frame, "clientHeight", { value: height, configurable: true });
  resized();
};
const scrolled = () => screen.getByTestId("rahmen").scrollTop;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(run: () => void) {
        resized = run;
      }
      observe() {}
      disconnect() {}
    },
  );
  editor.isFocused = true;
  render(<Frame />);
  Object.defineProperty(screen.getByTestId("oben"), "offsetHeight", { value: 210 });
  size(370, 620);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("holt den Text nach oben, wenn die Tastatur aufgeht", () => {
  size(370, 240);
  expect(scrolled()).toBe(210);
  expect(scrollIntoView).toHaveBeenCalledOnce();
});

it("lässt die Adressen stehen, solange man in einem Feld oben schreibt, bis man in den Text geht", () => {
  editor.isFocused = false;
  size(370, 240);
  expect(scrolled()).toBe(0);
  editor.isFocused = true;
  for (const run of listeners) run();
  expect(scrolled()).toBe(210);
});

it("rührt ohne Tastatur nichts an: kleine Änderung, Drehen, Tastatur wieder zu", () => {
  size(370, 560);
  for (const run of listeners) run();
  size(800, 250);
  size(800, 620);
  expect(scrolled()).toBe(0);
  expect(scrollIntoView).not.toHaveBeenCalled();
});
