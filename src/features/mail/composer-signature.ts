/**
 * Die Signatur der Mail: Sie kommt beim Öffnen vom Absender und folgt ihm, wenn er wechselt, bis
 * jemand im Menü eine wählt. Von Hand geändert bleibt sie stehen, bis die Person zustimmt; gelöscht
 * kommt sie nicht zurück.
 */
import { createNodeFromContent, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Attrs, Node, Schema } from "@tiptap/pm/model";
import { useConfirm } from "@/components/ui/confirm";
import type { OutgoingImage } from "@/jmap/mail";
import type { Identity } from "@/jmap/types";
import { words } from "@/lib/attachment-reminder";
import { FORWARD_MARKER } from "@/lib/compose";
import { isAttribution } from "@/lib/conversation";
import { htmlToText } from "@/lib/html";
import { newCid, shownCids } from "@/lib/inline-images";
import { inMail } from "@/lib/mail-signature";
import { NO_SIGNATURE } from "@/lib/signature-book";
import { signatureParts } from "@/lib/signature-html";
import {
  defaultSignature,
  type SignatureOption,
  type Signatures,
} from "@/mail-core/signature/choice";
import { isBlank } from "@/mail-core/signature/text";
import { m } from "@/paraglide/messages";
import type { useComposerImages } from "./composer-images";
import type { ComposerState } from "./composer-state";
import type { HeldFiles } from "./use-held-files";

/**
 * A signature for the text, and its pictures, kept in the browser until the mail is saved or sent,
 * encrypted or not (use-held-files.ts).
 */
export const signatureForMail = (
  signature: string,
  held: HeldFiles,
): { html: string; images: OutgoingImage[] } => {
  const { html, parts } = signatureParts(inMail(signature), () =>
    newCid(crypto.randomUUID().slice(0, 12)),
  );
  const images = parts.map(({ cid, name, type, bytes }) => ({
    ...held.hold(new File([bytes], name, { type })),
    type,
    cid,
  }));
  return { html, images };
};

type Placed = { node: Node; from: number; to: number };

/** Die Kinder des Dokuments mit ihrer Stelle; im Zitat steht nie eine eigene Signatur. */
const blocksOf = (doc: Node): Placed[] => {
  const blocks: Placed[] = [];
  doc.forEach((node, from) => {
    blocks.push({ node, from, to: from + node.nodeSize });
  });
  return blocks;
};

const signatureIn = (doc: Node): Placed | undefined =>
  blocksOf(doc).find(({ node }) => ["signatureText", "signatureBlock"].includes(node.type.name));

/** `choice`: die ID der im Menü gewählten Signatur; leer für die des Absenders. */
const signatureNode = (schema: Schema, html: string, choice = ""): Node | null => {
  const content = html ? createNodeFromContent(html, schema) : null;
  const node = content && "firstChild" in content ? content.firstChild : null;
  return node?.type.create({ ...node.attrs, choice }, node.content, node.marks) ?? null;
};

/** Eine Schreibweise für dasselbe CSS, etwa `#2563eb` und `rgb(37, 99, 235)`. */
const sameCss = (css: string): string => {
  const { style } = document.createElement("span");
  style.cssText = css;
  return style.cssText;
};

const lookOfAttrs = ({ color, backgroundColor, style, ...attrs }: Attrs): Attrs => ({
  ...attrs,
  ...(attrs.cid ? { src: null, cid: null } : {}),
  css: [`color:${color ?? ""}`, `color:${backgroundColor ?? ""}`, style ?? ""].map(sameCss),
});

/**
 * Was man von einem Knoten sieht, zum Vergleichen. Speichern und Öffnen eines Entwurfs ändern die
 * Schreibweise der Styles, die Adresse eines eingebetteten Bilds und die Attribute um das Ziel
 * eines Links herum.
 */
const lookOf = (node: Node): unknown => [
  node.type.name,
  node.text ?? "",
  lookOfAttrs(node.attrs),
  node.marks.map(({ type, attrs }) => [
    type.name,
    type.name === "link" ? attrs.href : lookOfAttrs(attrs),
  ]),
  node.children.map(lookOf),
];

const isEmptied = (node: Node) => isBlank(node) && !node.isAtom;

/** Ohne die Adressen der Bilder: Sie ändern sich mit jedem Einsetzen und Öffnen. */
const lookOfBlock = (html: string): string => {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const picture of body.querySelectorAll("img"))
    for (const name of ["src", "data-cid"]) picture.removeAttribute(name);
  return body.innerHTML;
};

/** Ob in `node` steht, was als `original` in die Mail kam. */
const isUnchanged = (node: Node, original: string): boolean => {
  const { html } = signatureParts(inMail(original), () => "original");
  const before = signatureNode(node.type.schema, html);
  if (before?.type !== node.type) return false;
  if (node.isAtom) return lookOfBlock(node.attrs.html) === lookOfBlock(before.attrs.html);
  // Nur der Inhalt: Am Block selbst steht, ob sie jemand gewählt hat.
  const look = ({ children }: Node) => JSON.stringify(children.map(lookOf));
  return look(node) === look(before);
};

/** Ob jemand die Signatur `node` geändert hat; den geschlossenen Block kann niemand ändern. */
const isEdited = (node: Node, original: string): boolean =>
  !node.isAtom && !isUnchanged(node, original);

const isEmptyLine = (node: Node | undefined) =>
  node?.type.name === "paragraph" && node.content.size === 0;

/** Wo das Zitat oder die weitergeleitete Mail beginnt, als Index; ohne sie das Ende. */
const quoteIndex = (blocks: Placed[]): number => {
  const index = blocks.findIndex(
    ({ node }, at) =>
      node.textContent.startsWith(FORWARD_MARKER) ||
      (isAttribution(node.textContent) && blocks[at + 1]?.node.type.name === "blockquote"),
  );
  return index < 0 ? blocks.length : index;
};

/**
 * Setzt die erste Signatur einer Mail ein: unter den eigenen Text und über das Zitat, von beiden
 * durch eine leere Zeile getrennt wie beim Öffnen; leere Zeilen, die dort schon stehen, zählen mit.
 */
const insertSignature = (editor: Editor, node: Node) => {
  const { tr, doc, schema } = editor.state;
  const blocks = blocksOf(doc);
  const quote = quoteIndex(blocks);
  const line = () => schema.nodes.paragraph!.create();
  const end = blocks[quote]?.from ?? doc.content.size;
  const above = blocks[quote - 1];
  if (!isEmptyLine(above?.node))
    return tr.insert(end, quote < blocks.length ? [line(), node, line()] : [line(), node]);
  if (isEmptyLine(blocks[quote - 2]?.node)) return tr.insert(above!.from, node);
  return tr.insert(end, quote < blocks.length ? [node, line()] : [node]);
};

const linesOf = (html: string) => htmlToText(html).split("\n").map(words).filter(Boolean);

/**
 * Eine Signatur ohne Kennzeichen über dem Zitat: aus einem Entwurf, den ein anderes Programm oder
 * nur als Text gespeichert hat. Nur ganze Absätze, die Zeile für Zeile einer in `known` gleichen.
 */
const unmarkedIn = (doc: Node, known: string[]): Placed | undefined => {
  const all = blocksOf(doc);
  const blocks = all
    .slice(0, quoteIndex(all))
    .map((block) => ({
      ...block,
      lines: block.node.textBetween(0, block.node.content.size, "\n", "\n"),
    }))
    .map((block) => ({ ...block, lines: block.lines.split("\n").map(words).filter(Boolean) }))
    .filter(({ lines }) => lines.length);
  return known
    .map(linesOf)
    .filter((lines) => lines.length)
    .sort((a, b) => b.length - a.length)
    .flatMap((signature) =>
      blocks.flatMap((first, at) =>
        blocks.slice(at).flatMap((last, more) => {
          const lines = blocks.slice(at, at + more + 1).flatMap((block) => block.lines);
          return lines.join("\n") === signature.join("\n")
            ? [{ node: first.node, from: first.from, to: last.to }]
            : [];
        }),
      ),
    )
    .at(0);
};

const swapped = (editor: Editor, placed: Placed | undefined, node: Node | null) => {
  if (!placed) return node ? insertSignature(editor, node) : editor.state.tr;
  const { tr } = editor.state;
  return node ? tr.replaceWith(placed.from, placed.to, node) : tr.delete(placed.from, placed.to);
};

type Input = {
  state: ComposerState;
  editor: Editor | null;
  pics: Pick<ReturnType<typeof useComposerImages>, "setImages">;
  held: HeldFiles;
  signatures: Signatures;
};

type Swap = {
  placed: Placed | undefined;
  next: string;
  choice: string;
  /** Gehört zum Geschriebenen: im Menü gewählt oder nach Zustimmung ersetzt. */
  written: boolean;
};

/** Tauscht die Signatur gegen `next`. */
const replaceSignature = (
  { pics, held }: Input,
  editor: Editor,
  { placed, next, choice, written }: Swap,
) => {
  const { html, images } = signatureForMail(next, held);
  const before = shownCids(editor.getHTML());
  const tr = swapped(editor, placed, signatureNode(editor.schema, html, choice));
  // Sonst gehört der Tausch zum Absender: Er gilt nicht als etwas Geschriebenes, und Strg+Z holte
  // die Signatur des vorigen zurück. Geänderter Text muss zurückkommen können,
  // und zwar mit einem eigenen Schritt.
  editor.view.dispatch(
    written ? closeHistory(tr) : tr.setMeta("preventUpdate", true).setMeta("addToHistory", false),
  );
  const shown = shownCids(editor.getHTML());
  const gone = written ? [] : before.filter((cid) => !shown.includes(cid));
  pics.setImages((current) => [...current.filter(({ cid }) => !gone.includes(cid)), ...images]);
};

const replacing = (text: string) => ({
  title: m.mail_signature_replace_title(),
  text,
  action: m.mail_signature_replace_action(),
  destructive: true,
});

const removing = (text: string) => ({
  title: m.mail_signature_remove_title(),
  text,
  action: m.mail_signature_remove_action(),
  destructive: true,
});

const question = (address: string, next: string) =>
  next
    ? replacing(m.mail_signature_replace_text({ address }))
    : removing(m.mail_signature_remove_text({ address }));

/** Die gewählte Vorlage der Firma, ausgefüllt für den neuen Absender. */
const refilled = (options: SignatureOption[], choice: string) =>
  options.find(({ id, kind }) => id === choice && kind === "company");

/**
 * Als was die Signatur `node` in die Mail kam: `current`, oder die, die unverändert darin steht;
 * Strg+Z und ein wieder geöffneter Entwurf bringen auch eine andere zurück.
 */
const originalOf = (node: Node, current: string, known: string[]): string =>
  isUnchanged(node, current) ? current : (known.find((html) => isUnchanged(node, html)) ?? current);

/**
 * Womit ein wieder geöffneter Entwurf seine Signatur vergleicht: mit der gewählten, sonst mit der,
 * die unverändert darin steht; der Standard kann seitdem ein anderer sein.
 */
export const restoreSignature = (
  { state, signatures }: Pick<Input, "state" | "signatures">,
  editor: Editor,
  identity: Identity | undefined,
) => {
  const placed = signatureIn(editor.state.doc);
  if (!placed || !identity) return;
  const { choice } = placed.node.attrs as { choice: string };
  const chosen = choice && signatures.of(identity).options.find(({ id }) => id === choice)?.html;
  state.signature.current =
    chosen || originalOf(placed.node, state.signature.current, signatures.known);
};

/** Die Signatur wechseln: mit dem Absender oder über das Menü. */
export const useSignatureSwitch = (input: Input) => {
  const { state, editor, signatures } = input;
  const confirm = useConfirm();
  const writable = () => editor && !editor.isDestroyed && state.initialized.current;
  /** Die Signatur in der Mail; nach Strg+Z ist sie nicht mehr die zuletzt eingesetzte. */
  const placedIn = (doc: Node): Placed | undefined => {
    const placed = signatureIn(doc);
    if (placed)
      state.signature.current = originalOf(placed.node, state.signature.current, signatures.known);
    return placed;
  };
  /** Fragt vorher, wenn die Signatur in der Mail von Hand geändert ist. */
  const swap = async (change: Swap, asking: ReturnType<typeof question>) => {
    const { placed } = change;
    const edited =
      placed !== undefined &&
      /^signature/.test(placed.node.type.name) &&
      !isEmptied(placed.node) &&
      isEdited(placed.node, state.signature.current);
    if (edited) {
      // Erst im nächsten Takt hat die Auswahl unter „Von“ den Fokus zurück, und die Rückfrage gibt
      // ihn dorthin wieder ab.
      await new Promise((resolve) => setTimeout(resolve));
      if (!(await confirm(asking))) return;
    }
    if (!editor || editor.isDestroyed) return;
    replaceSignature(input, editor, { ...change, written: change.written || edited });
    // „Keine“ zählt wie gelöscht: Mit dem nächsten Absender kommt keine zurück.
    if (change.next || !change.choice) state.signature.current = change.next;
  };

  /** Nach dem Wechsel zu einem Absender: seine Signatur statt der in der Mail. */
  const follow = async (sender: Identity): Promise<void> => {
    if (!editor || !writable()) return;
    const placed = placedIn(editor.state.doc);
    const choice = (placed?.node.attrs.choice as string | undefined) ?? "";
    const template = choice ? refilled(signatures.of(sender).options, choice) : undefined;
    if (choice && (!template || (placed && isEdited(placed.node, state.signature.current)))) return;
    const next = template?.html ?? defaultSignature(signatures, sender, state.answers.current);
    if (next === state.signature.current) return;
    // Gelöscht: Sie war da und fehlt, oder ihr Block ist leer.
    if (placed ? isEmptied(placed.node) : state.signature.current) return;
    await swap({ placed, next, choice, written: false }, question(sender.email, next));
  };

  /** Im Menü gewählt; null für „Keine“. */
  const choose = async (option: SignatureOption | null): Promise<void> => {
    if (!editor || !writable()) return;
    const { doc } = editor.state;
    const placed = placedIn(doc) ?? unmarkedIn(doc, signatures.known);
    if (!placed && !option) return;
    await swap(
      { placed, next: option?.html ?? "", choice: option?.id ?? NO_SIGNATURE, written: true },
      option
        ? replacing(m.mail_signature_choose_text({ name: option.name }))
        : removing(m.mail_signature_none_text()),
    );
  };

  /** Die ID der Signatur, die gerade in der Mail steht. */
  const current = (sender: Identity | undefined): string => {
    const placed = editor && !editor.isDestroyed ? signatureIn(editor.state.doc) : undefined;
    if (!placed || !sender || isEmptied(placed.node)) return NO_SIGNATURE;
    if (placed.node.attrs.choice) return placed.node.attrs.choice as string;
    const { options } = signatures.of(sender);
    const original = originalOf(placed.node, state.signature.current, signatures.known);
    return options.find(({ html }) => html === original)?.id ?? "";
  };

  return { follow, choose, current };
};
