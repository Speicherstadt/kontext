/**
 * Die Signatur der Mail: Sie kommt beim Öffnen vom Absender und folgt ihm, wenn er wechselt. Von
 * Hand geändert bleibt sie stehen, bis die Person zustimmt; gelöscht kommt sie nicht zurück.
 */
import { createNodeFromContent, type Editor } from "@tiptap/core";
import type { Attrs, Node, Schema } from "@tiptap/pm/model";
import { useConfirm } from "@/components/ui/confirm";
import type { OutgoingImage } from "@/jmap/mail";
import type { Identity } from "@/jmap/types";
import { FORWARD_MARKER } from "@/lib/compose";
import { isAttribution } from "@/lib/conversation";
import { textToHtml } from "@/lib/html";
import { newCid, shownCids } from "@/lib/inline-images";
import { inMail } from "@/lib/mail-signature";
import { signatureParts } from "@/lib/signature-html";
import { isBlank } from "@/mail-core/signature/text";
import { m } from "@/paraglide/messages";
import type { useComposerImages } from "./composer-images";
import type { ComposerState } from "./composer-state";
import type { HeldFiles } from "./use-held-files";

/** The sender's signature as HTML, as the composer puts it below the text. */
export const signatureOf = (identity: Identity | undefined): string =>
  identity?.htmlSignature || (identity?.textSignature ? textToHtml(identity.textSignature) : "");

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

const signatureNode = (schema: Schema, html: string): Node | null => {
  const content = html ? createNodeFromContent(html, schema) : null;
  return content && "firstChild" in content ? content.firstChild : null;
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

/** Ob jemand die Signatur `node` geändert hat, die als `original` in die Mail kam. */
const isEdited = (node: Node, original: string): boolean => {
  if (node.type.name === "signatureBlock") return false;
  const { html } = signatureParts(inMail(original), () => "original");
  const before = signatureNode(node.type.schema, html);
  return !before || JSON.stringify(lookOf(node)) !== JSON.stringify(lookOf(before));
};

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
};

/** Tauscht die Signatur gegen die von `next`; `edited`: eine geänderte, mit Zustimmung. */
const replaceSignature = (
  { state, pics, held }: Input,
  editor: Editor,
  next: string,
  edited: boolean,
) => {
  const { html, images } = signatureForMail(next, held);
  const before = shownCids(editor.getHTML());
  const tr = swapped(editor, signatureIn(editor.state.doc), signatureNode(editor.schema, html));
  // Ohne Zustimmung gehört der Tausch zum Absender: Er gilt nicht als etwas Geschriebenes, und
  // Strg+Z holte sonst die Signatur des vorigen zurück. Geänderter Text muss zurückkommen können.
  editor.view.dispatch(tr.setMeta("preventUpdate", !edited).setMeta("addToHistory", edited));
  state.signature.current = next;
  const shown = shownCids(editor.getHTML());
  const gone = edited ? [] : before.filter((cid) => !shown.includes(cid));
  pics.setImages((current) => [...current.filter(({ cid }) => !gone.includes(cid)), ...images]);
};

const question = (address: string, next: string) =>
  next
    ? {
        title: m.mail_signature_replace_title(),
        text: m.mail_signature_replace_text({ address }),
        action: m.mail_signature_replace_action(),
        destructive: true,
      }
    : {
        title: m.mail_signature_remove_title(),
        text: m.mail_signature_remove_text({ address }),
        action: m.mail_signature_remove_action(),
        destructive: true,
      };

/** Nach dem Wechsel zu einem Absender: seine Signatur statt der in der Mail. */
export const useSignatureSwitch = (input: Input) => {
  const { state, editor } = input;
  const confirm = useConfirm();
  return async (sender: Identity): Promise<void> => {
    const next = signatureOf(sender);
    if (!editor || editor.isDestroyed || !state.initialized.current) return;
    if (next === state.signature.current) return;
    const placed = signatureIn(editor.state.doc);
    // Gelöscht: Sie war da und fehlt, oder ihr Block ist leer.
    if (placed ? isBlank(placed.node) && !placed.node.isAtom : state.signature.current) return;
    const edited = placed !== undefined && isEdited(placed.node, state.signature.current);
    if (edited) {
      // Erst im nächsten Takt hat die Auswahl unter „Von“ den Fokus zurück, und die Rückfrage gibt
      // ihn dorthin wieder ab.
      await new Promise((resolve) => setTimeout(resolve));
      if (!(await confirm(question(sender.email, next)))) return;
    }
    if (!editor.isDestroyed) replaceSignature(input, editor, next, edited);
  };
};
