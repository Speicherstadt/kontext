/**
 * Eine Signatur aus dem HTML-Quelltext in der Mail: ein geschlossener Block, dessen HTML unverändert
 * hinausgeht. Der Editor kennt seinen Inhalt nicht und kürzt ihn darum nicht auf sein Schema; man
 * entfernt ihn als Ganzes, mit dem Knopf oder ausgewählt mit der Löschtaste.
 */
import { type Editor, type JSONContent, mergeAttributes, Node } from "@tiptap/core";
import { cleanSignature, HTML_MARK, markedSignature } from "@/lib/signature-html";
import { showSignature } from "@/mail-core/signature/frame";
import { signatureChoice } from "@/mail-core/signature/text";
import { m } from "@/paraglide/messages";

const rendered = (html: string, choice: string): HTMLElement => {
  // Im eigenen Dokument gebaut, das keine Bilder lädt.
  const parsed = new DOMParser().parseFromString(markedSignature(html), "text/html");
  const element = parsed.body.firstElementChild as HTMLElement;
  element.setAttribute(HTML_MARK, choice);
  return element;
};

type Options = {
  /** Nach „Signatur entfernen“; `restore` setzt sie wieder ein (am Handy fehlt Strg+Z). */
  onRemoved?: (restore: () => void) => void;
};

const countBlocks = ({ state }: Editor): number => {
  const found: string[] = [];
  state.doc.descendants((node) => {
    if (node.type.name === "signatureBlock") found.push(node.type.name);
  });
  return found.length;
};

/**
 * Setzt den Block wieder dorthin, wo er stand; mitten in einem Absatz dahinter. Sind es schon wieder
 * mehr als `left`, hat Strg+Z im Text ihn zurückgeholt.
 */
const restoreAt = (editor: Editor, position: number, content: JSONContent, left: number) => {
  if (editor.isDestroyed || countBlocks(editor) > left) return;
  const { doc } = editor.state;
  const at = doc.resolve(Math.min(position, doc.content.size));
  editor
    .chain()
    .insertContentAt(at.depth ? at.after(1) : at.pos, content)
    .run();
};

export const SignatureBlock = Node.create<Options>({
  name: "signatureBlock",
  group: "block",
  atom: true,
  isolating: true,
  // Vor dem Absatz, der sonst jedes <div> nimmt.
  priority: 1000,

  addOptions: () => ({ onRemoved: undefined }),

  addAttributes: () => ({
    html: { default: "", rendered: false },
    choice: signatureChoice(HTML_MARK),
  }),

  parseHTML: () => [
    {
      tag: "div[data-signature-html]",
      getAttrs: (element) => ({ html: cleanSignature(element.innerHTML) }),
    },
  ],

  renderHTML: ({ node }) => ({
    dom: rendered(node.attrs.html as string, node.attrs.choice as string),
  }),

  addNodeView() {
    const { onRemoved } = this.options;
    return ({ node, editor, getPos, HTMLAttributes }) => {
      const dom = document.createElement("div");
      for (const [name, value] of Object.entries(mergeAttributes(HTMLAttributes)))
        dom.setAttribute(name, String(value));
      dom.className = "signature-block";
      dom.contentEditable = "false";
      const frame = document.createElement("div");
      frame.setAttribute("role", "group");
      frame.setAttribute("aria-label", m.signature_block());
      showSignature(frame, node.attrs.html as string);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className =
        "block w-full border-t border-border px-3 py-1.5 text-left text-[12px] text-muted hover:bg-hover hover:text-fg focus-visible:-outline-offset-2";
      // Mit der Tastatur: Pfeil runter wählt den Block, die Löschtaste entfernt ihn. Tab geht vom Text
      // weiter zu „Senden“ (DESIGN.md, „Mail schreiben“).
      remove.tabIndex = -1;
      remove.textContent = m.signature_block_remove();
      remove.addEventListener("click", () => {
        const from = getPos();
        if (from === undefined) return;
        editor
          .chain()
          .focus()
          .deleteRange({ from, to: from + node.nodeSize })
          .run();
        const left = countBlocks(editor);
        onRemoved?.(() => restoreAt(editor, from, node.toJSON(), left));
      });
      dom.append(frame, remove);
      return {
        dom,
        ignoreMutation: () => true,
        stopEvent: (event) => event.target === remove,
      };
    };
  },
});
