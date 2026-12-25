/** Die Signatur folgt dem Absender (#663): Wechsel im echten Editor, auch nach einem Entwurf. */
import { act, cleanup, renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import type { ComposeMode } from "@/lib/compose";
import { sendableHtml } from "@/lib/inline-images";
import { EMPTY_BOOK, type SignatureBook } from "@/lib/signature-book";
import { markedSignature } from "@/lib/signature-html";
import { richText } from "@/mail-core/rich-text";
import { SignatureBlock } from "@/mail-core/signature/block";
import { type CompanySignatures, NO_COMPANY, signaturesOf } from "@/mail-core/signature/choice";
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

type Saved = { book?: SignatureBook; company?: CompanySignatures };

/** Das Formular mit echtem Editor, gefüllt; `from` ist der Absender eines Entwurfs. */
const writing = (
  mode: ComposeMode,
  first: Identity,
  original?: ReturnType<typeof mailWith>,
  body?: string,
  { book = EMPTY_BOOK, company = NO_COMPANY }: Saved = {},
) => {
  const editor = new Editor({ extensions: [...richText(), SignatureBlock, SignatureText] });
  editors.push(editor);
  const senders = [first, ...ALL.filter(({ id }) => id !== first.id)];
  const urls = Object.fromEntries(
    (original?.attachments ?? []).map(({ cid }) => [cid, `blob:http://localhost/${cid}`]),
  );
  const originalImages = { done: true, urls };
  const signatures = signaturesOf(senders, ({ email }) => email, book, company, true);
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
      signatures,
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
    const signature = useSignatureSwitch({
      state,
      editor: editor as never,
      pics,
      held,
      signatures,
    });
    return { state, pics, signature };
  });
  const switchTo = (next: Identity) => act(() => result.current.signature.follow(next));
  /** Im Menü „Signatur“ gewählt, mit dem Absender `sender`. */
  const choose = (id: string, sender = first) =>
    act(() =>
      result.current.signature.choose(
        signatures.of(sender).options.find((option) => option.id === id) ?? null,
      ),
    );
  const chosen = (sender = first) => result.current.signature.current(sender);
  return { editor, result, switchTo, choose, chosen };
};
type Form = ReturnType<typeof writing>;

/** Als Entwurf gespeichert und wieder geöffnet, mit den Bildern unter ihrer Content-ID. */
const reopened = ({ editor, result }: Form, sender: Identity, saved?: Saved) => {
  const mail = outgoingMail(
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
  const cids = mail.images.map(({ cid }) => cid);
  return writing("draft", sender, mailWith(mail.html, sender.email, cids), undefined, saved);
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

describe("im Menü gewählt", () => {
  const short = {
    id: "s1",
    name: "Kurz",
    html: `<p>JW <img src="${PNG}" alt="Klein"></p>`,
    text: "JW",
  };
  const table = {
    id: "s2",
    name: "Tabelle",
    html: markedSignature("<b>Aktion</b>"),
    text: "Aktion",
  };
  const book: SignatureBook = { signatures: [short, table], defaults: {} };
  const company: CompanySignatures = {
    ...NO_COMPANY,
    templates: [{ id: "main", name: "Firma", html: "<p>Firma, [E-Mail]</p>", text: "[E-Mail]" }],
  };
  const saved = { book, company };
  const question = mailWith("<p>Frage</p>", "max@extern.test");

  it.each(["new", "reply", "forward"] as const)(
    "%s: tauscht nur die Signatur, Text und Zitat bleiben",
    async (mode) => {
      const original = mode === "new" ? undefined : question;
      const { editor, result, choose, chosen } = writing(mode, info, original, "Hallo", saved);
      const before = lines(editor);
      for (const id of ["s2", "s1"]) {
        await choose(id);
        expect(chosen()).toBe(id);
      }
      expect(lines(editor)).toEqual(
        before.map((line) => (line.startsWith("Team Info") ? "JW " : line)),
      );
      const { cids } = sendableHtml(editor.getHTML());
      expect(result.current.pics.images.map(({ cid }) => cid)).toEqual(cids);
      await choose("address:info");
      expect(lines(editor)).toEqual(before);
      expect(confirm).not.toHaveBeenCalled();
    },
  );

  it("zählt als geschrieben und lässt sich zurücknehmen", async () => {
    const { editor, choose } = writing("new", info, undefined, "Hallo", saved);
    const updated = vi.fn();
    editor.on("update", updated);
    await choose("s1");
    expect(updated).toHaveBeenCalled();
    editor.commands.undo();
    expect(editor.getText()).toContain("Team Info");
  });

  it("zurückgenommen gilt wieder die davor, ohne sie für geändert zu halten", async () => {
    const { editor, switchTo, choose, chosen } = writing("new", info, undefined, "Hallo", saved);
    await choose("s1");
    editor.commands.undo();
    expect(chosen()).toBe("address:info");
    await switchTo(jonas);
    expect(confirm).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("Jonas Weber");
    expect(editor.getText()).not.toContain("Team Info");
  });

  it("zurückgenommen gilt auch eine HTML-Signatur mit Logo wieder", async () => {
    const logo = identity("logo", markedSignature(`<b>Büro</b><img src="${PNG}" alt="Logo">`));
    const { editor, switchTo, choose, chosen } = writing("new", logo, undefined, "Hallo", saved);
    await choose("s1");
    editor.commands.undo();
    expect(chosen()).toBe("address:logo");
    await choose("s2");
    editor.commands.undo();
    expect(chosen()).toBe("address:logo");
    await switchTo(jonas);
    expect(editor.getText()).toContain("Jonas Weber");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("bleibt beim Absenderwechsel, auch im wieder geöffneten Entwurf", async () => {
    const form = writing("reply", info, question, "Hallo", saved);
    await form.choose("s1");
    await form.switchTo(jonas);
    expect(form.editor.getText()).toContain("JW");
    const again = reopened(reopened(form, jonas, saved), jonas, saved);
    expect(again.chosen(jonas)).toBe("s1");
    await again.switchTo(info);
    expect(again.editor.getText()).toContain("JW");
    expect(again.editor.getText()).not.toMatch(/Team Info|4711/);
    await again.choose("s2");
    expect(again.editor.getText()).not.toContain("JW");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("die HTML-Signatur behält die Wahl im Entwurf", async () => {
    const form = writing("new", info, undefined, "Hallo", saved);
    await form.choose("s2");
    const again = reopened(form, info, saved);
    expect(again.chosen()).toBe("s2");
    await again.switchTo(jonas);
    expect(again.editor.getText()).not.toContain("4711");
  });

  it("die Vorlage der Firma nennt danach den neuen Absender", async () => {
    const { editor, switchTo, choose, chosen } = writing("new", info, undefined, "Hallo", saved);
    await choose("main");
    await switchTo(jonas);
    expect(editor.getText()).toContain("Firma, jonas@weber.test");
    expect(chosen(jonas)).toBe("main");
    write(editor, "Firma", " GmbH");
    await switchTo(info);
    expect(editor.getText()).toContain("Firma GmbH, jonas@weber.test");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("„Keine“ bleibt beim Absenderwechsel keine", async () => {
    const { editor, switchTo, choose, chosen } = writing("new", info, undefined, "Hallo", saved);
    await choose("none");
    expect(editor.getText().trim()).toBe("Hallo");
    await switchTo(jonas);
    expect(editor.getText().trim()).toBe("Hallo");
    expect(chosen(jonas)).toBe("none");
    await choose("s1", jonas);
    expect(editor.getText()).toContain("JW");
  });

  it("fragt nach einer Änderung von Hand", async () => {
    const { editor, choose } = writing("new", info, undefined, "Hallo", saved);
    write(editor, "Team Info", " und Jonas");
    await choose("s1");
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("Kurz") }),
    );
    expect(editor.getText()).toContain("und Jonas");
    confirm.mockResolvedValue(true);
    await choose("none");
    expect(editor.getText().trim()).toBe("Hallo");
  });

  it("ersetzt in einem Entwurf ohne Kennzeichen die vorhandene, statt eine zweite zu setzen", async () => {
    const old = mailWith(
      "<p>Hallo Team Info</p><p>Team Info</p><p>Weber Haustechnik</p><p>PS</p>",
      info.email,
    );
    const { editor, choose } = writing("draft", info, old, undefined, saved);
    await choose("s1");
    expect(lines(editor)).toEqual(["Hallo Team Info", "JW ", "PS"]);
  });
});

describe("Standard für Antworten", () => {
  const short = { id: "s1", name: "Kurz", html: "<p>JW</p>", text: "JW" };
  const book: SignatureBook = {
    signatures: [short],
    defaults: { [info.email]: { reply: "s1" }, [jonas.email]: { reply: "none" } },
  };
  const question = mailWith("<p>Frage</p>", "max@extern.test");

  it.each(["reply", "replyAll", "forward"] as const)("gilt für %s", async (mode) => {
    const { editor, switchTo } = writing(mode, info, question, "Hallo", { book });
    expect(editor.getText()).toContain("JW");
    expect(editor.getText()).not.toContain("Team Info");
    await switchTo(jonas);
    expect(editor.getText()).not.toMatch(/JW|4711/);
  });

  it("gilt nicht für neue Mails", () => {
    const { editor } = writing("new", info, undefined, "Hallo", { book });
    expect(editor.getText()).toContain("Team Info");
  });

  it("gilt nicht als geändert, wenn sich der Standard nach dem Entwurf ändert", async () => {
    const form = writing("reply", info, question, "Hallo", { book });
    const { editor, switchTo } = reopened(form, info, { book: { ...book, defaults: {} } });
    await switchTo(plain);
    expect(confirm).not.toHaveBeenCalled();
    expect(editor.getText()).toContain("Nur");
    expect(editor.getText()).not.toContain("JW");
  });
});
