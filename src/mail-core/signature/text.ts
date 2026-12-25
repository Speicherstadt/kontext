/**
 * Eine Signatur aus dem Editor in der Mail: bearbeitbar wie jeder Text, aber in einem eigenen Block,
 * an dem Kontext sie beim Absenderwechsel wiederfindet (features/mail/composer-signature.ts). Man
 * sieht ihn nicht.
 */
import { findParentNode, Node } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TEXT_MARK } from "@/lib/signature-html";

/** Ob in der Signatur nichts mehr steht, auch kein Bild. */
export const isBlank = (node: ProseMirrorNode): boolean => {
  const shown: ProseMirrorNode[] = [];
  node.descendants((child) => {
    if (child.isText ? child.text?.trim() : child.isAtom && child.type.name !== "hardBreak")
      shown.push(child);
  });
  return shown.length === 0;
};

/**
 * Wer im Menü „Signatur“ eine wählt, dessen Wahl steht als Wert am Kennzeichen, damit auch ein
 * Entwurf sie behält; leer folgt die Signatur dem Absender.
 */
export const signatureChoice = (mark: string) => ({
  default: "",
  rendered: false,
  parseHTML: (element: HTMLElement) => element.getAttribute(mark) ?? "",
});

export const SignatureText = Node.create({
  name: "signatureText",
  group: "block",
  content: "block+",
  // Löschtasten an ihrem Rand ziehen keine Zeile hinein oder heraus.
  isolating: true,
  selectable: false,
  // Vor dem Absatz, der sonst jedes <div> nimmt.
  priority: 1000,

  addAttributes: () => ({ choice: signatureChoice(TEXT_MARK) }),

  parseHTML: () => [{ tag: `div[${TEXT_MARK}]` }],

  renderHTML: ({ node }) => ["div", { [TEXT_MARK]: node.attrs.choice }, 0],

  /** Leer geschrieben geht mit der nächsten Löschtaste auch ihr Block. */
  addKeyboardShortcuts() {
    const removeBlank = () => {
      const { selection } = this.editor.state;
      const signature = findParentNode(({ type }) => type === this.type)(selection);
      if (!selection.empty || !signature || !isBlank(signature.node)) return false;
      return this.editor.commands.deleteNode(this.type);
    };
    return { Backspace: removeBlank, Delete: removeBlank };
  },
});
