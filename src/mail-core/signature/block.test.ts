import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { sendableHtml } from "@/lib/inline-images";
import { markedSignature } from "@/lib/signature-html";
import { richText } from "@/mail-core/rich-text";
import { SignatureBlock } from "./block";

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

const write = (content: string) => {
  editor?.destroy();
  editor = new Editor({ extensions: [...richText(), SignatureBlock], content });
  return editor;
};

const LAYOUT =
  '<table width="620" style="font-family:Arial,sans-serif"><tbody><tr>' +
  '<td width="132" style="width:132px"><img src="data:image/png;base64,iVBORw0KGgo=" data-cid="bild-1@kontext" width="132"></td>' +
  '<td><strong style="color:#007FA3">Weber</strong><br>Tel. 4711</td></tr></tbody></table>';

describe("SignatureBlock", () => {
  it("leaves the HTML as it is, also when a draft is opened again", () => {
    const html = write(`<p>Hallo</p>${markedSignature(LAYOUT)}`).getHTML();
    expect(html).toContain(markedSignature(LAYOUT));
    expect(write(html).getHTML()).toBe(html);
  });

  it("sends its pictures by their Content-ID", () => {
    const { html, cids } = sendableHtml(write(markedSignature(LAYOUT)).getHTML());
    expect(cids).toEqual(["bild-1@kontext"]);
    expect(html).toContain('<img src="cid:bild-1@kontext" width="132">');
  });

  it("runs nothing from it", () => {
    const html = write(markedSignature('<p onclick="x()">A</p><script>x()</script>')).getHTML();
    expect(html).toContain(markedSignature("<p>A</p>"));
  });

  it("shows it closed, apart from the app's styles, and goes as a whole", () => {
    const e = write(`<p>Hallo</p>${markedSignature(LAYOUT)}`);
    const block = e.view.dom.querySelector<HTMLElement>(".signature-block")!;
    expect(block.contentEditable).toBe("false");
    expect(block.querySelector("[role=group]")?.shadowRoot?.querySelector("table")).toBeTruthy();
    block.querySelector("button")!.click();
    expect(e.getHTML()).not.toContain("Weber");
    expect(e.getHTML()).toContain("<p>Hallo</p>");
  });
});
