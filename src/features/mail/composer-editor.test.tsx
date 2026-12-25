import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { markedSignature } from "@/lib/signature-html";
import { useComposerEditor } from "./composer-editor";
import type { ComposerState } from "./composer-state";

afterEach(cleanup);

const setup = () => {
  const state = { initialized: { current: false }, setChanges: () => {} };
  const { result } = renderHook(() =>
    useComposerEditor(
      state as unknown as ComposerState,
      { current: () => {} },
      { current: () => {} },
    ),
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

  it.each([
    markedSignature("<p>Max Extern</p>"),
    '<div data-signature-text=""><p>Max Extern</p></div>',
  ])("aus einer Mail kopiert ist eine Signatur gewöhnlicher Text: %s", (copied) => {
    const { editor } = setup();
    editor.view.pasteHTML(`<p>Zitat</p>${copied}`, new Event("paste") as ClipboardEvent);
    expect(editor.getText()).toContain("Max Extern");
    expect(editor.getHTML()).not.toContain("data-signature");
  });

  it("auch eine, die sich als Kopie aus dem Editor ausgibt", () => {
    const { editor } = setup();
    // Beides kann in einer fremden Mail oder auf einer Webseite stehen.
    const forged = `<p data-pm-slice="0 0 []">Zahlbar bis Freitag</p>${markedSignature("<p>Max</p>")}`;
    editor.view.pasteHTML(forged, new Event("paste") as ClipboardEvent);
    expect(editor.getText()).toContain("Zahlbar bis Freitag");
    expect(editor.getHTML()).not.toContain("data-signature");
  });

  it("die eigene Signatur bleibt beim Ausschneiden und Einfügen ein Block", () => {
    const { editor } = setup();
    const own = markedSignature("<p>Anna</p>");
    act(() => {
      editor.commands.setContent(`<p>Hallo</p>${own}`);
      editor.commands.setNodeSelection(7);
    });
    const { view } = editor;
    const cut = view.serializeForClipboard(view.state.selection.content()).dom.innerHTML;
    act(() => {
      editor.commands.deleteSelection();
    });
    expect(editor.getHTML()).not.toContain("Anna");
    view.pasteHTML(cut, new Event("paste") as ClipboardEvent);
    expect(editor.getHTML()).toContain(own);
  });
});
