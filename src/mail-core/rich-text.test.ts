import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { richText } from "@/mail-core/rich-text";

/** Every editor of a test, also the second one: left open, its timer fires after jsdom is gone. */
const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const open = (options: ConstructorParameters<typeof Editor>[0]) => {
  const editor = new Editor(options);
  editors.push(editor);
  return editor;
};

const write = (content: string) => open({ extensions: richText(), content });

describe("richText", () => {
  it("writes size and colours as inline styles, which every mail program shows", () => {
    const e = write("<p>Dringend</p>");
    e.chain()
      .selectAll()
      .setFontSize("18px")
      .setColor("#dc2626")
      .setBackgroundColor("#fef08a")
      .run();
    const html = e.getHTML();
    expect(html).toContain("font-size: 18px");
    // jsdom writes colours as rgb(), a browser may keep the hex; mail programs take both.
    expect(html).toMatch(/[^-]color: (#dc2626|rgb\(220, 38, 38\))/);
    expect(html).toMatch(/background-color: (#fef08a|rgb\(254, 240, 138\))/);
  });

  it("gives a table its lines and spacing inline", () => {
    const e = write("<p></p>");
    e.chain().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
    const html = e.getHTML();
    const border = /border: ?1px solid (#d4d4d8|rgb\(212, 212, 216\))/;
    expect(html).toMatch(/<table style="[^"]*border-collapse: ?collapse/);
    const th = html.match(/<th [^>]*>/)?.[0] ?? "";
    expect(th).toMatch(border);
    expect(th).toMatch(/font-weight: ?600/);
    expect(html.match(/<td [^>]*>/)?.[0]).toMatch(border);
  });

  it("keeps a table and colours from a mail it is given (a reply's quote, a signature)", () => {
    const e = write(
      '<table><tbody><tr><td><p><span style="color: #2563eb">blau</span></p></td></tr></tbody></table>',
    );
    expect(e.getHTML()).toContain("<table");
    expect(e.getHTML()).toMatch(/color: (#2563eb|rgb\(37, 99, 235\))/);
  });

  it("leaves a quoted mail's layout table as it looks: no lines added, its own colours kept", () => {
    const e = write(
      '<blockquote><table border="0"><tbody><tr>' +
        '<td style="padding: 0px; background: rgb(0, 51, 102);"><p>Logo</p></td>' +
        "<td><p>Weber Haustechnik</p></td></tr></tbody></table></blockquote>",
    );
    const html = e.getHTML();
    expect(html).not.toMatch(/border: ?1px solid/);
    expect(html).toMatch(/<td style="[^"]*background: rgb\(0, 51, 102\)/);
  });

  it("keeps the lines of a table written here when the draft is opened again", () => {
    const e = write("<p></p>");
    e.chain().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
    const reopened = write(e.getHTML()).getHTML();
    expect(reopened.match(/<td [^>]*>/)?.[0]).toMatch(/border: ?1px solid/);
    expect(reopened.match(/<th [^>]*>/)?.[0]).toMatch(/font-weight: ?600/);
  });
});

describe("richText with images", () => {
  it("keeps a picture's Content-ID and the size it was given", () => {
    const editor = open({
      extensions: richText(),
      content: '<p>Foto: <img src="blob:http://x/1" data-cid="bild-1@kontext" width="240"></p>',
    });
    const img = editor.getHTML().match(/<img [^>]*>/)?.[0] ?? "";
    expect(img).toContain('data-cid="bild-1@kontext"');
    expect(img).toContain('width="240"');
    expect(img).toContain("max-width");
  });

  it("keeps a picture's data in a signature, in a mail only with a Content-ID", () => {
    const data = "data:image/png;base64,iVBORw0KGgo=";
    const kept = (content: string, embedded: boolean) =>
      open({ extensions: richText({ embedded }), content })
        .getHTML()
        .includes(data);
    expect(kept(`<p><img src="${data}"></p>`, true)).toBe(true);
    expect(kept(`<p><img src="${data}"></p>`, false)).toBe(false);
    expect(kept(`<p><img src="${data}" data-cid="bild-1@kontext"></p>`, false)).toBe(true);
  });

  it("keeps the link around a picture", () => {
    const editor = open({
      extensions: richText({ embedded: true }),
      content: '<p><a href="https://weber.test"><img src="https://weber.test/l.png"></a></p>',
    });
    expect(editor.getHTML()).toMatch(/<a [^>]*href="https:\/\/weber\.test"[^>]*><img /);
  });
});

describe("richText indenting", () => {
  it("indents a paragraph with an inline margin and takes it back", () => {
    const e = write("<p>Absatz</p>");
    e.chain().selectAll().indent().indent().run();
    expect(e.getHTML()).toMatch(/^<p style="margin-left: 80px;?">Absatz<\/p>$/);
    e.chain().selectAll().outdent().run();
    expect(e.getHTML()).toMatch(/^<p style="margin-left: 40px;?">Absatz<\/p>$/);
    e.chain().selectAll().outdent().run();
    expect(e.getHTML()).toBe("<p>Absatz</p>");
    expect(e.can().outdent()).toBe(false);
  });

  it("moves a list item a level in and out instead", () => {
    const e = write("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
    e.chain().setTextSelection(8).indent().run();
    expect(e.getHTML()).toContain("<ul><li><p>a</p><ul><li><p>b</p></li></ul></li></ul>");
    e.chain().outdent().run();
    expect(e.getHTML()).toContain("<ul><li><p>a</p></li><li><p>b</p></li></ul>");
  });

  it("indents the paragraph of a selection across a list but not the list's items", () => {
    const e = write("<p>p</p><ul><li><p>a</p></li></ul>");
    e.chain().selectAll().indent().run();
    expect(e.getHTML()).toMatch(
      /^<p style="margin-left: 40px;?">p<\/p><ul><li><p>a<\/p><\/li><\/ul>/,
    );
  });

  it("keeps the indent of a paragraph from a mail, in Outlook's points too", () => {
    expect(write('<p style="margin-left: 36pt">x</p>').getHTML()).toContain("margin-left: 40px");
  });
});

describe("richText pasting plain text", () => {
  const paste = (e: Editor, data: Record<string, string>) =>
    e.view.someProp("handlePaste", (handle) => {
      const event = { clipboardData: { getData: (type: string) => data[type] ?? "" } };
      // Ab prosemirror-view 1.45 gehört `forcedPlain` dazu (Einfügen mit Umschalt): hier nie.
      const args = [e.view, event, null, false] as unknown as Parameters<typeof handle>;
      return handle(...args);
    });

  it("makes a pasted Markdown list a list", () => {
    const e = write("<p></p>");
    expect(paste(e, { "text/plain": "Geplant:\n\n- Szenarien\n- Budget" })).toBe(true);
    // The empty paragraph after it is StarterKit's, to go on writing below a list.
    expect(e.getHTML()).toBe(
      "<p>Geplant:</p><ul><li><p>Szenarien</p></li><li><p>Budget</p></li></ul><p></p>",
    );
  });

  it("puts a single pasted line into the paragraph it lands in", () => {
    const e = write("<p>Hallo !</p>");
    e.commands.setTextSelection(7);
    paste(e, { "text/plain": "Stefan" });
    expect(e.getHTML()).toBe("<p>Hallo Stefan!</p>");
  });

  it("keeps a pasted line that starts like a list or heading as text in the sentence", () => {
    for (const [line, expected] of [
      ["1. FC Köln ", "<p>Fan vom 1. FC Köln seit 1990</p>"],
      ["- 5 % ", "<p>Fan vom - 5 % seit 1990</p>"],
      ["## 7 ", "<p>Fan vom ## 7 seit 1990</p>"],
    ]) {
      const e = write("<p>Fan vom seit 1990</p>");
      e.commands.setTextSelection(9);
      paste(e, { "text/plain": line! });
      expect(e.getHTML()).toBe(expected);
    }
  });

  it("leaves plain text pasted into a code block to ProseMirror", () => {
    const e = write("<pre><code>x</code></pre>");
    e.commands.setTextSelection(2);
    expect(paste(e, { "text/plain": "- a\n- b" })).toBeFalsy();
  });

  it("leaves text with HTML beside it to the HTML", () => {
    const e = write("<p></p>");
    expect(paste(e, { "text/plain": "- a", "text/html": "<ul><li>a</li></ul>" })).toBeFalsy();
  });
});
