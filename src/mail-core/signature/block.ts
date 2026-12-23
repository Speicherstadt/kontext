/**
 * Eine Signatur aus dem HTML-Quelltext in der Mail: ein geschlossener Block, dessen HTML unverändert
 * hinausgeht. Der Editor kennt seinen Inhalt nicht und kürzt ihn darum nicht auf sein Schema; man
 * entfernt ihn als Ganzes, mit dem Knopf oder ausgewählt mit der Löschtaste.
 */
import { mergeAttributes, Node } from "@tiptap/core";
import { cleanSignature, markedSignature } from "@/lib/signature-html";
import { showSignature } from "@/mail-core/signature/frame";
import { m } from "@/paraglide/messages";

const rendered = (html: string): HTMLElement => {
  // Im eigenen Dokument gebaut, das keine Bilder lädt.
  const parsed = new DOMParser().parseFromString(markedSignature(html), "text/html");
  return parsed.body.firstElementChild as HTMLElement;
};

export const SignatureBlock = Node.create({
  name: "signatureBlock",
  group: "block",
  atom: true,
  isolating: true,
  // Vor dem Absatz, der sonst jedes <div> nimmt.
  priority: 1000,

  addAttributes: () => ({ html: { default: "", rendered: false } }),

  parseHTML: () => [
    {
      tag: "div[data-signature-html]",
      getAttrs: (element) => ({ html: cleanSignature(element.innerHTML) }),
    },
  ],

  renderHTML: ({ node }) => ({ dom: rendered(node.attrs.html as string) }),

  addNodeView:
    () =>
    ({ node, editor, getPos, HTMLAttributes }) => {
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
        "block w-full border-t border-border px-3 py-1.5 text-left text-[12px] text-muted hover:bg-hover hover:text-fg";
      remove.textContent = m.signature_block_remove();
      remove.addEventListener("click", () => {
        const from = getPos();
        if (from === undefined) return;
        editor
          .chain()
          .focus()
          .deleteRange({ from, to: from + node.nodeSize })
          .run();
      });
      dom.append(frame, remove);
      return {
        dom,
        ignoreMutation: () => true,
        stopEvent: (event) => event.target === remove,
      };
    },
});
