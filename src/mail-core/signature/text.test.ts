import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { inMail } from "@/lib/mail-signature";
import { richText } from "@/mail-core/rich-text";
import { SignatureText } from "./text";

let editor: Editor;
afterEach(() => editor.destroy());

const write = (content: string) => {
  editor = new Editor({ extensions: [...richText(), SignatureText], content });
  return editor;
};
const press = (key: string) =>
  editor.view.someProp("handleKeyDown", (handle) =>
    handle(editor.view, new KeyboardEvent("keydown", { key })),
  );

describe("SignatureText", () => {
  it("bleibt nach Speichern und Öffnen derselbe Block", () => {
    const html = write(
      `<p>Hallo</p>${inMail("<p>Anna</p><ul><li><p>Büro</p></li></ul>")}`,
    ).getHTML();
    expect(html).toContain('<div data-signature-text=""><p>Anna</p>');
    editor.destroy();
    expect(write(html).getHTML()).toBe(html);
  });

  it.each(["Backspace", "Delete"])("leer geschrieben nimmt %s auch den Block weg", (key) => {
    write(`<p>Hallo</p>${inMail("<p></p>")}<p>Zitat</p>`);
    editor.commands.setTextSelection(9);
    press(key);
    expect(editor.getHTML()).toBe("<p>Hallo</p><p>Zitat</p>");
  });

  it("eine Löschtaste am Rand zieht keine Zeile heraus", () => {
    const html = write(`<p>Hallo</p>${inMail("<p>Anna</p><p>Büro</p>")}<p>Zitat</p>`).getHTML();
    editor.commands.setTextSelection(9);
    press("Backspace");
    editor.commands.setTextSelection(6);
    press("Delete");
    expect(editor.getHTML()).toBe(html);
  });
});
