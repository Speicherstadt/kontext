import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { richText } from "@/mail-core/rich-text";

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

const write = (content: string) => {
  editor = new Editor({ extensions: richText(), content });
  return editor;
};

describe("indent and outdent outside a list", () => {
  it("moves the paragraph 40 px in and tells that it changed something", () => {
    const e = write("<p>eins</p>");
    expect(e.chain().selectAll().indent().run()).toBe(true);
    expect(e.getHTML()).toBe('<p style="margin-left: 40px;">eins</p>');
  });

  it("changes nothing and says so where there is no step left", () => {
    const e = write("<p>eins</p>");
    expect(e.chain().selectAll().outdent().run()).toBe(false);
    // Acht Stufen zu 40 px sind die tiefste.
    const deep = write('<p style="margin-left: 320px;">tief</p>');
    expect(deep.chain().selectAll().indent().run()).toBe(false);
    expect(deep.getHTML()).toBe('<p style="margin-left: 320px;">tief</p>');
  });

  it("moves each paragraph of the selection that can still move", () => {
    const e = write('<p>eins</p><p style="margin-left: 320px;">tief</p>');
    expect(e.chain().selectAll().indent().run()).toBe(true);
    expect(e.getHTML()).toBe(
      '<p style="margin-left: 40px;">eins</p><p style="margin-left: 320px;">tief</p>',
    );
  });

  it("only asks, without changing, when the toolbar checks whether it can", () => {
    const e = write("<p>eins</p>");
    expect(e.can().indent()).toBe(true);
    expect(e.can().outdent()).toBe(false);
    expect(e.getHTML()).toBe("<p>eins</p>");
  });
});
