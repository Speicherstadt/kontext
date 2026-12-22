import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createPortal } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onComposerKey } from "./composer-keys";

const setup = ({ disabled = false } = {}) => {
  const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
  render(
    <form aria-label="Neue Mail" onSubmit={onSubmit} onKeyDown={onComposerKey}>
      <input aria-label="An" />
      <input aria-label="Cc" onKeyDown={(event) => event.preventDefault()} />
      <input aria-label="Betreff" />
      <input type="file" hidden />
      {/* biome-ignore lint/a11y/useSemanticElements: wie der Editor */}
      <div contentEditable role="textbox" tabIndex={0} aria-label="Text" />
      <button type="submit" disabled={disabled}>
        Senden
      </button>
      {createPortal(<input aria-label="Datum" />, document.body)}
    </form>,
  );
  const press = (name: string, keys: object = {}) => {
    const field = screen.getByLabelText(name);
    field.focus();
    // false: preventDefault, der Browser sendet das Formular also nicht selbst ab.
    return fireEvent.keyDown(field, { key: "Enter", ...keys });
  };
  return { onSubmit, press };
};

afterEach(cleanup);

describe("onComposerKey", () => {
  it("Enter sendet aus keinem Feld, sondern geht ins nächste", () => {
    const { onSubmit, press } = setup();
    expect(press("An")).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText("Cc"));
    expect(press("Betreff")).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText("Text"));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("bleibt im Feld, wenn es Enter selbst gebraucht hat", () => {
    const { press } = setup();
    press("Cc");
    expect(document.activeElement).toBe(screen.getByLabelText("Cc"));
  });

  it("Tab geht nur vom Betreff in den Text, sonst wie immer", () => {
    const { press } = setup();
    expect(press("An", { key: "Tab" })).toBe(true);
    expect(press("Betreff", { key: "Tab", shiftKey: true })).toBe(true);
    expect(press("Betreff", { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByLabelText("Text"));
  });

  it("lässt Enter im Text und bei der Eingabe über eine IME in Ruhe", () => {
    const { press } = setup();
    expect(press("Text")).toBe(true);
    expect(press("Betreff", { isComposing: true })).toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText("Betreff"));
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])("%o mit Enter sendet", (keys) => {
    const { onSubmit, press } = setup();
    press("Betreff", keys);
    press("Text", keys);
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it("Strg+Enter sendet nicht aus einem Dialog und nicht, solange „Senden“ gesperrt ist", () => {
    const open = setup();
    open.press("Datum", { ctrlKey: true });
    expect(open.onSubmit).not.toHaveBeenCalled();
    cleanup();
    const locked = setup({ disabled: true });
    locked.press("Betreff", { ctrlKey: true });
    expect(locked.onSubmit).not.toHaveBeenCalled();
  });
});
