import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useComposerEditor } from "./composer-editor";
import type { ComposerState } from "./composer-state";

afterEach(cleanup);

const setup = () => {
  const state = { initialized: { current: false }, setChanges: () => {} };
  const { result } = renderHook(() =>
    useComposerEditor(state as unknown as ComposerState, { current: () => {} }),
  );
  const editor = result.current!;
  act(() => {
    editor.commands.setContent("<p>Hallo Max</p>");
    editor.commands.setTextSelection(10);
  });
  /** false: Der Editor hat die Taste verbraucht. */
  const enter = (keys: object = {}) =>
    fireEvent.keyDown(editor.view.dom, { key: "Enter", ...keys });
  return { editor, enter };
};

describe("useComposerEditor", () => {
  it.each([{ ctrlKey: true }, { metaKey: true }])("%o mit Enter fügt keine Zeile ein", (keys) => {
    const { editor, enter } = setup();
    expect(enter(keys)).toBe(false);
    expect(editor.getHTML()).toBe("<p>Hallo Max</p>");
  });

  it("Umschalt+Enter bricht die Zeile weiter um", () => {
    const { editor, enter } = setup();
    enter({ shiftKey: true });
    expect(editor.getHTML()).toBe("<p>Hallo Max<br></p>");
  });
});
