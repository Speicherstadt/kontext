/** Die Signatur folgt dem Absender (#663): Wechsel im echten Editor, auch nach einem Entwurf. */
import { act, cleanup, renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import { sendableHtml } from "@/lib/inline-images";
import { markedSignature } from "@/lib/signature-html";
import { richText } from "@/mail-core/rich-text";
import { SignatureBlock } from "@/mail-core/signature/block";
import { SignatureText } from "@/mail-core/signature/text";
import { outgoingMail } from "./composer-files";
import { type FillInput, useComposerFill } from "./composer-fill";
import { useComposerImages } from "./composer-images";
import { useSignatureSwitch } from "./composer-signature";
import { useComposerState } from "./composer-state";
import { useHeldFiles } from "./use-held-files";

const confirm = vi.hoisted(() => vi.fn());
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => confirm }));

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const identity = (id: string, htmlSignature: string): Identity => ({
  id,
  name: id,
  email: `${id}@weber.test`,
  replyTo: null,
  bcc: null,
  textSignature: "",
  htmlSignature,
});
const jonas = identity(
  "jonas",
  `<p><strong>Jonas Weber</strong><br><span style="color: #2563eb; font-size: 12px">Tel. 4711</span></p><p><a href="https://weber.test">weber.test</a> <img src="${PNG}" alt="Logo" width="80"></p><ul><li><p>Heizung</p></li></ul><table style="border-collapse: collapse; margin: 8px 0"><tbody><tr><td style="border: 1px solid #d4d4d8; padding: 4px 8px"><p style="margin-left: 40px"><em>Montag</em> &amp; <span style="background-color: #fef08a">Dienstag</span></p></td></tr></tbody></table><h2>Rufen&nbsp;Sie an</h2><p><img src="https://weber.test/siegel.png" alt="Siegel"></p><p></p><p>Ende</p>`,
);
const info = identity("info", "<p>Team Info</p><p>Weber Haustechnik</p>");
const html = identity(
  "html",
  markedSignature(`<table><tbody><tr><td>Büro</td></tr></tbody></table>`),
);
const none = identity("none", "");
const plain: Identity = { ...identity("plain", ""), textSignature: "Nur\nText" };
const ALL = [jonas, info, html, none, plain];

const editors: Editor[] = [];
beforeEach(() => {
  confirm.mockReset().mockResolvedValue(false);
});
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  cleanup();
});

const mailWith = (body: string, from: string, cids: string[] = []) => ({
  id: "m1",
  subject: "Angebot",
  from: [{ name: "x", email: from }],
  to: [{ name: null, email: "jonas@weber.test" }],
  cc: null,
  receivedAt: "2026-12-01T10:00:00Z",
  htmlBody: [{ partId: "1", type: "text/html" }],
  textBody: [{ partId: "1", type: "text/html" }],
  attachments: cids.map((cid) => ({
    partId: null,
    blobId: `b-${cid}`,
    cid,
    name: "signatur-1.png",
    type: "image/png",
    size: 8,
    disposition: "inline",
  })),
  bodyValues: { "1": { value: body } },
});

/** Das Formular mit echtem Editor, gefüllt; `from` ist der Absender eines Entwurfs. */
const writing = (
  mode: ComposeMode,
  first: Identity,
  original?: ReturnType<typeof mailWith>,
  body?: string,
) => {
  const editor = new Editor({ extensions: [...richText(), SignatureBlock, SignatureText] });
  editors.push(editor);
  const senders = [first, ...ALL.filter(({ id }) => id !== first.id)];
  const urls = Object.fromEntries(
    (original?.attachments ?? []).map(({ cid }) => [cid, `blob:http://localhost/${cid}`]),
  );
  const originalImages = { done: true, urls };
  const { result } = renderHook(() => {
    const state = useComposerState(mode, original ? "m1" : undefined, "acc");
    const held = useHeldFiles({} as never, "acc");
    const pics = useComposerImages({
      place: vi.fn(),
      editor: editor as never,
      onError: () => {},
      onBusy: () => {},
    });
    useComposerFill({
      state,
      editor,
      mode,
      accountId: "acc",
      sourceEmailId: original ? "m1" : undefined,
      source: original ?? null,
      prefill: body ? { body } : undefined,
      eml: {},
      asEml: false,
      identities: senders,
      sendersReady: true,
      sendAccountId: "acc",
      account: { isPersonal: true, name: first.email },
      username: first.email,
      myAddresses: [first.email],
      ownAddresses: [first.email],
      addressesReady: true,
      originalImages,
      originalRemote: false,
      serverEncrypted: { done: true, value: false },
      held,
      pics,
      onClosedForward: () => {},
    } as unknown as FillInput);
    const follow = useSignatureSwitch({ state, editor: editor as never, pics, held });
    return { state, pics, follow };
  });
  const switchTo = (next: Identity) => act(() => result.current.follow(next));
  return { editor, result, switchTo };
};
type Form = ReturnType<typeof writing>;

/** Als Entwurf gespeichert und wieder geöffnet, mit den Bildern unter ihrer Content-ID. */
const reopened = ({ editor, result }: Form, sender: Identity) => {
  const saved = outgoingMail(
    {
      state: result.current.state,
      editor: editor as never,
      pics: result.current.pics,
      sendAccountId: "acc",
      ownId: "acc",
      identity: sender,
      myName: "",
      autocrypt: null,
    },
    { draft: true },
  );
  const cids = saved.images.map(({ cid }) => cid);
  return writing("draft", sender, mailWith(saved.html, sender.email, cids));
};

/** Die Stelle hinter `text` im Editor. */
const endOf = (editor: Editor, text: string): number => {
  const found: number[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.isText && node.text?.includes(text))
      found.push(position + node.text.indexOf(text) + text.length);
  });
  return found[0]!;
};
/** Als läge zwischen dem Schritt davor und dem nächsten eine Pause: Strg+Z nimmt sie einzeln zurück. */
const pause = (editor: Editor) => editor.view.dispatch(closeHistory(editor.state.tr));
const write = (editor: Editor, behind: string, text: string) =>
  editor.view.dispatch(editor.state.tr.insertText(text, endOf(editor, behind)));

const lines = (editor: Editor) => {
  const all: string[] = [];
  editor.state.doc.forEach((node) => {
    all.push(node.type.name === "signatureBlock" ? "[HTML]" : node.textContent);
  });
  return all;
};

describe("Absenderwechsel", () => {
  it.each(["new", "reply", "replyAll", "forward"] as const)(
    "%s: nur die Signatur wechselt, Text und Zitat bleiben",
    async (mode) => {
      const original =
        mode === "new" ? undefined : mailWith("<p>Frage</p><p>Team Info</p>", "max@extern.test");
      const { editor, switchTo } = writing(mode, info, original, "Guten Tag");
      const before = editor.getHTML();
      await switchTo(jonas);
      const swapped = editor.getHTML();
      expect(swapped).toContain("Jonas Weber");
      expect(swapped).toContain("Guten Tag");
      expect(swapped).not.toContain("Weber Haustechnik");
      await switchTo(info);
      expect(editor.getHTML()).toBe(before);
      expect(confirm).not.toHaveBeenCalled();
    },
  );

  it("wechselt zwischen Editor-, HTML- und Text-Signatur", async () => {
    const { editor, switchTo } = writing("new", info, undefined, "Hallo");
    await switchTo(html);
    expect(editor.getHTML()).toContain("<td>Büro</td>");
    expect(editor.getHTML()).not.toContain("Team Info");
    await switchTo(plain);
    expect(editor.getHTML()).not.toContain("Büro");
    expect(editor.getText()).toContain("Nur");
    await switchTo(jonas);
    expect(editor.getText()).not.toContain("Nur");
    expect(editor.getText()).toContain("Jonas Weber");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("nimmt das Logo mit und lässt das des vorigen Absenders weg", async () => {
    const { editor, result, switchTo } = writing("new", info);
    await switchTo(jonas);
    const { cids } = sendableHtml(editor.getHTML());
    expect(cids).toHaveLength(1);
    expect(result.current.pics.images.map(({ cid }) => cid)).toEqual(cids);
    await switchTo(info);
    expect(result.current.pics.images).toEqual([]);
  });

  it("gilt nicht als etwas Geschriebenes und lässt sich nicht rückgängig machen", async () => {
    const { editor, switchTo } = writing("new", info, undefined, "Hallo");
    const updated = vi.fn();
    editor.on("update", updated);
    await switchTo(jonas);
    expect(updated).not.toHaveBeenCalled();
    pause(editor);
    write(editor, "Hallo", " Max");
    editor.commands.undo();
    expect(editor.getText()).not.toContain("Max");
    expect(editor.getText()).toContain("Jonas Weber");
    expect(editor.getText()).not.toContain("Team Info");
  });
});

describe("Absender ohne Signatur", () => {
  it.each(["new", "reply", "forward"] as const)(
    "%s: die Signatur kommt über das Zitat und ohne Rest wieder weg",
    async (mode) => {
      const original = mode === "new" ? undefined : mailWith("<p>Frage</p>", "max@extern.test");
      const { editor, switchTo } = writing(mode, none, original);
      editor.commands.insertContentAt(1, "Hallo");
      await switchTo(info);
      const [first, blank, signature, ...rest] = lines(editor);
      expect([first, blank, signature]).toEqual(["Hallo", "", "Team InfoWeber Haustechnik"]);
      if (original) expect(rest.join("")).toContain("Frage");
      const once = lines(editor);
      await switchTo(none);
      expect(editor.getText()).not.toContain("Team Info");
      expect(editor.getText()).toContain("Hallo");
      await switchTo(info);
      expect(lines(editor)).toEqual(once);
    },
  );

  it("behält die Stelle für die nächste Signatur", async () => {
    const original = mailWith("<p>Frage</p>", "max@extern.test");
    const { editor, switchTo } = writing("reply", info, original, "Hallo");
    const before = lines(editor);
    await switchTo(none);
    await switchTo(info);
    expect(lines(editor)).toEqual(before);
  });
});

describe("von Hand geändert", () => {
  const changes: [string, (editor: Editor) => void][] = [
    ["Text", (editor) => write(editor, "4711", " (mobil)")],
    [
      "Formatierung",
      (editor) => {
        const end = endOf(editor, "Heizung");
        editor
          .chain()
          .setTextSelection({ from: end - 7, to: end })
          .setBold()
          .run();
      },
    ],
    [
      "Link",
      (editor) => {
        const end = endOf(editor, "weber.test");
        editor
          .chain()
          .setTextSelection({ from: end - 10, to: end })
          .setLink({ href: "https://anders.test" })
          .run();
      },
    ],
    [
      "Farbe",
      (editor) => {
        const end = endOf(editor, "4711");
        editor
          .chain()
          .setTextSelection({ from: end - 4, to: end })
          .setColor("#dc2626")
          .run();
      },
    ],
    [
      "gelöschte Zeile",
      (editor) => {
        const end = endOf(editor, "Heizung");
        editor.commands.deleteRange({ from: end - 7, to: end });
      },
    ],
  ];

  it.each(changes)("%s: bleibt stehen, solange man nicht zustimmt", async (_, change) => {
    const { editor, switchTo } = writing("new", jonas);
    change(editor);
    const before = editor.getHTML();
    await switchTo(info);
    expect(confirm).toHaveBeenCalledOnce();
    expect(editor.getHTML()).toBe(before);
  });

  it("wird nach Zustimmung ersetzt, und Strg+Z holt den Text zurück", async () => {
    confirm.mockResolvedValue(true);
    const { editor, switchTo } = writing("new", info);
    write(editor, "Team Info", " und Jonas");
    pause(editor);
    const updated = vi.fn();
    editor.on("update", updated);
    await switchTo(jonas);
    expect(editor.getText()).toContain("Jonas Weber");
    expect(editor.getText()).not.toContain("und Jonas");
    // Die Mail hat sich geändert: Der Entwurf muss neu gespeichert werden.
    expect(updated).toHaveBeenCalled();
    editor.commands.undo();
    expect(editor.getText()).toContain("Team Info und Jonas");
  });

  it("fragt auch, wenn der neue Absender keine Signatur hat", async () => {
    const { editor, switchTo } = writing("new", info);
    write(editor, "Team Info", " und Jonas");
    await switchTo(none);
    expect(confirm).toHaveBeenCalledOnce();
    expect(editor.getText()).toContain("Team Info und Jonas");
  });

  it("fragt nicht auf dem Rückweg zum Absender, dessen Signatur geändert wurde", async () => {
    const { editor, switchTo } = writing("new", info);
    write(editor, "Team Info", " und Jonas");
    await switchTo(jonas);
    await switchTo(info);
    expect(confirm).toHaveBeenCalledOnce();
    expect(editor.getText()).toContain("Team Info und Jonas");
  });

  it("was unter der Signatur steht, gehört nicht zu ihr", async () => {
    const { editor, switchTo } = writing("new", info);
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, "PS: Bis Freitag");
    await switchTo(jonas);
    expect(confirm).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("PS: Bis Freitag");
    expect(editor.getText()).not.toContain("Team Info");
  });
});

describe("gelöscht", () => {
  const signature = (editor: Editor) => {
    const found: { from: number; to: number }[] = [];
    editor.state.doc.forEach((node, from) => {
      if (/^signature/.test(node.type.name)) found.push({ from, to: from + node.nodeSize });
    });
    return found[0]!;
  };

  it.each([info, html])(
    "kommt nicht zurück, auch nicht über einen ohne Signatur: $id",
    async (first) => {
      const { editor, switchTo } = writing("new", first, undefined, "Hallo");
      editor.commands.deleteRange(signature(editor));
      for (const next of [jonas, none, plain, first]) await switchTo(next);
      expect(editor.getText().trim()).toBe("Hallo");
      expect(confirm).not.toHaveBeenCalled();
    },
  );

  it("auch Zeichen für Zeichen geleert", async () => {
    const { editor, switchTo } = writing("new", info, undefined, "Hallo");
    const { from, to } = signature(editor);
    editor.commands.deleteRange({ from: from + 2, to: to - 2 });
    await switchTo(jonas);
    expect(editor.getText().trim()).toBe("Hallo");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("bleibt es auch im wieder geöffneten Entwurf", async () => {
    const form = writing("new", info, undefined, "Hallo");
    form.editor.commands.deleteRange(signature(form.editor));
    const { editor, switchTo } = reopened(form, info);
    await switchTo(jonas);
    expect(editor.getText().trim()).toBe("Hallo");
  });
});

describe("im wieder geöffneten Entwurf", () => {
  it.each(ALL.filter(({ id }) => id !== "none"))(
    "wechselt, ohne zu verdoppeln: $id",
    async (first) => {
      const original = mailWith("<p>Frage</p>", "max@extern.test");
      const form = writing("reply", first, original, "Hallo");
      const { editor, result, switchTo } = reopened(reopened(form, first), first);
      const next = first === info ? jonas : info;
      await switchTo(next);
      expect(confirm).not.toHaveBeenCalled();
      const text = editor.getText();
      expect(text).toContain("Hallo");
      expect(text).toContain("Frage");
      const name = next === info ? "Team Info" : "Jonas Weber";
      expect(text.split(name)).toHaveLength(2);
      expect(editor.getHTML()).not.toMatch(/4711.*Team Info|Team Info.*4711|Büro|Nur/s);
      const { cids } = sendableHtml(editor.getHTML());
      expect(result.current.pics.images.map(({ cid }) => cid)).toEqual(cids);
    },
  );

  it("fragt, wenn die Signatur davor von Hand geändert wurde", async () => {
    const form = writing("new", info);
    write(form.editor, "Team Info", " und Jonas");
    const { editor, switchTo } = reopened(form, info);
    await switchTo(jonas);
    expect(confirm).toHaveBeenCalledOnce();
    expect(editor.getText()).toContain("Team Info und Jonas");
  });

  it("setzt neben eine Signatur ohne Kennzeichen (älterer Entwurf) keine zweite", async () => {
    const old = mailWith("<p>Hallo</p><p>Team Info</p><p>Weber Haustechnik</p>", info.email);
    const { editor, switchTo } = writing("draft", info, old);
    await switchTo(jonas);
    expect(editor.getText()).toContain("Team Info");
    expect(editor.getText()).not.toContain("Jonas Weber");
  });
});
