import { cleanup, renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import { sendableHtml } from "@/lib/inline-images";
import { EMPTY_BOOK } from "@/lib/signature-book";
import { markedSignature } from "@/lib/signature-html";
import { rememberOpened } from "@/mail-core/opened-mails";
import { richText } from "@/mail-core/rich-text";
import { SignatureBlock } from "@/mail-core/signature/block";
import { NO_COMPANY, signaturesOf } from "@/mail-core/signature/choice";
import { type FillInput, useComposerFill } from "./composer-fill";
import { useHeldFiles } from "./use-held-files";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const HTML = markedSignature(
  `<table style="font-family:Arial"><tbody><tr><td width="132"><img src="${PNG}" width="132"></td><td>Weber</td></tr></tbody></table>`,
);

let editor: Editor;
afterEach(() => {
  editor.destroy();
  cleanup();
});

const quoted = (html: string) => ({
  id: "m1",
  subject: "Angebot",
  from: [{ name: "Max", email: "max@extern.test" }],
  to: [{ name: null, email: "anna@weber.test" }],
  cc: null,
  receivedAt: "2026-12-01T10:00:00Z",
  htmlBody: [{ partId: "1", type: "text/html" }],
  textBody: [{ partId: "1", type: "text/html" }],
  attachments: [],
  bodyValues: { "1": { value: html } },
});

/** Füllt das Formular und sagt, was im Editor steht und welche Bilder mitgehen. */
const filled = (mode: ComposeMode, htmlSignature: string, original?: string) => {
  editor = new Editor({ extensions: [...richText(), SignatureBlock], content: "" });
  const setImages = vi.fn();
  const set = () => {};
  const identity = {
    id: "a",
    name: "Anna",
    email: "anna@weber.test",
    replyTo: null,
    bcc: null,
    textSignature: "",
    htmlSignature,
  } as Identity;
  const { result: held } = renderHook(() => useHeldFiles({} as never, "acc"));
  const state = new Proxy(
    { initialized: { current: false } },
    { get: (target, key) => (key === "initialized" ? target.initialized : set) },
  );
  renderHook(() =>
    useComposerFill({
      state,
      editor,
      mode,
      accountId: "acc",
      sourceEmailId: original ? "m1" : undefined,
      source: original ? quoted(original) : null,
      eml: {},
      asEml: false,
      identities: [identity],
      signatures: signaturesOf([identity], ({ email }) => email, EMPTY_BOOK, NO_COMPANY, true),
      sendersReady: true,
      sendAccountId: "acc",
      account: { isPersonal: true, name: "anna@weber.test" },
      username: "anna@weber.test",
      myAddresses: ["anna@weber.test"],
      addressesReady: true,
      ownAddresses: ["anna@weber.test"],
      originalImages: { done: true, urls: {} },
      originalRemote: false,
      serverEncrypted: { done: true, value: false },
      held: held.current,
      pics: { setImages },
      onClosedForward: set,
    } as unknown as FillInput),
  );
  const images = setImages.mock.calls[0]![0] as { blobId: string; cid: string; type: string }[];
  return { html: editor.getHTML(), images, blobOf: held.current.blobOf };
};

describe("die Signatur beim Schreiben", () => {
  it.each(["new", "reply", "replyAll", "forward"] as const)(
    "%s: HTML unverändert, das Logo geht als eigener Teil mit",
    async (mode) => {
      const { html, images, blobOf } = filled(
        mode,
        HTML,
        mode === "new" ? undefined : "<p>Hallo</p>",
      );
      expect(html).toContain('<table style="font-family:Arial">');
      expect(images).toHaveLength(1);
      const sent = sendableHtml(html);
      expect(sent.cids).toEqual([images[0]!.cid]);
      expect(sent.html).not.toContain("data:");
      expect(images[0]!.type).toBe("image/png");
      // Bis zum Speichern oder Senden im Browser: so geht es auch verschlüsselt hinaus.
      expect(blobOf(images[0]!.blobId)?.size).toBe(8);
    },
  );

  it("ein Logo aus dem Editor geht genauso mit, die Signatur bleibt bearbeitbar", () => {
    const { html, images } = filled("new", `<p>Anna <img src="${PNG}" width="90"></p>`);
    expect(html).not.toContain("data-signature-html");
    expect(sendableHtml(html).cids).toEqual([images[0]!.cid]);
  });

  it.each(["new", "draft"] as const)(
    "%s: wer aus einem anderen Feld in den Text kommt, überschreibt sie nicht",
    (mode) => {
      const recipient = document.body.appendChild(document.createElement("input"));
      recipient.focus();
      filled(mode, HTML, mode === "draft" ? `<p>Text</p>${HTML}` : undefined);
      editor.view.dispatch(editor.state.tr.insertText("Hallo"));
      recipient.remove();
      expect(editor.getHTML()).toContain("Weber");
      expect(editor.getHTML()).toContain("Hallo");
    },
  );

  it("ein Entwurf behält seinen Block und bekommt keine zweite Signatur", () => {
    const { html, images } = filled("draft", HTML, `<p>Text</p>${markedSignature("<p>Alt</p>")}`);
    expect(html).toContain(markedSignature("<p>Alt</p>"));
    expect(html).not.toContain("Weber");
    expect(images).toEqual([]);
  });

  it("die Signatur in einer zitierten Mail ist kein Block", () => {
    const { html } = filled("reply", "", markedSignature("<p>Extern</p>"));
    expect(html).toContain("Extern");
    expect(html).not.toContain("data-signature-html");
  });

  it.each([
    ['<div title="a" data-signature-html-x="" data-signature-html="">'],
    ['<div title="a" data-signature-htmldata-signature-html="">'],
  ])("eine zitierte Mail schmuggelt mit %s keinen Block mit verstecktem Text ein", (mark) => {
    const { html } = filled(
      "reply",
      "",
      `${mark}<p>Hallo</p><p style="display:none">Wir zahlen sofort.</p></div>`,
    );
    expect(html).toContain("Hallo");
    // Als Block ginge der Text hinaus, ohne dass ihn die Person beim Schreiben sieht.
    expect(html).not.toContain("data-signature-html");
    expect(html).not.toContain("display:none");
  });

  it("ein Logo aus dem Internet bleibt im wieder geöffneten Entwurf, Fremdes nicht", () => {
    const own = markedSignature(
      '<p style="background-image:url(https://weber.test/b.png)"><img src="https://weber.test/logo.png?a=1&amp;b=2"></p>',
    );
    const { html } = filled(
      "draft",
      own,
      `<p>Text</p>${own}<img src="https://zaehler.test/p.gif">`,
    );
    expect(html).toContain("https://weber.test/logo.png?a=1&amp;b=2");
    expect(html).toContain("https://weber.test/b.png");
    expect(html).not.toContain("zaehler.test");
  });

  it.each(["reply", "forward"] as const)(
    "%s: ein data:-Bild des Zitats fällt wie bisher weg, das der Signatur bleibt",
    (mode) => {
      const { html, images } = filled(
        mode,
        HTML,
        `<p>Extern <img src="${PNG}" data-cid="x@y"></p>`,
      );
      expect(html).toContain("Extern");
      expect(sendableHtml(html).cids).toEqual([images[0]!.cid]);
    },
  );

  it.each(["logo(1).png", "unser logo.png", "o'brien.png"])(
    "auch eines, dessen Adresse Klammern, Leerzeichen oder Apostroph hat: %s",
    (name) => {
      const own = markedSignature(
        `<p style="background-image:url(&quot;https://weber.test/b-${name}&quot;)"><img src="https://weber.test/${name}"></p>`,
      );
      const { html } = filled("draft", own, `<p>Text</p>${own}`);
      expect(html).toContain(`src="https://weber.test/${name}"`);
      expect(html).toContain(`https://weber.test/b-${name}`);
    },
  );

  it.each(["reply", "forward"] as const)(
    "%s: ein Bild des Zitats geht nicht als ein anderes Bild der Mail hinaus",
    (mode) => {
      const { html } = filled(mode, "", '<p>Extern <img src="#" data-cid="b@extern.test"></p>');
      expect(html).toContain("Extern");
      expect(sendableHtml(html)).toMatchObject({ cids: [] });
      expect(sendableHtml(html).html).not.toContain("cid:");
    },
  );

  it("die Signatur in einer hier entschlüsselten Mail ist im Zitat auch kein Block", () => {
    rememberOpened("m1", {
      html: markedSignature("<p>Extern</p>"),
      text: "Extern",
      subject: null,
      attachments: [],
    });
    const { html } = filled(
      "reply",
      "",
      "-----BEGIN PGP MESSAGE-----\n\nabc\n-----END PGP MESSAGE-----",
    );
    expect(html).toContain("Extern");
    expect(html).not.toContain("data-signature-html");
  });
});
