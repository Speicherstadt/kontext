/**
 * What the mail and signature editors can write: StarterKit (with links), indents, font size, text
 * and highlight colour, and tables. Everything goes out as inline styles, since mail programs drop a
 * <style> block or ignore classes (Outlook, Gmail); a table brings its lines and spacing along.
 */
import { Extension, type Extensions, type NodeViewRendererProps } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { BackgroundColor, Color, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { Plugin } from "@tiptap/pm/state";
import type { NodeView } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import { GAP_SELECTOR, pictureSource, toGap } from "@/lib/signature-gaps";
import { Indent } from "@/mail-core/indent";
import { pastedTextHtml } from "@/mail-core/pasted-text";
import { gapButton } from "@/mail-core/signature/gap";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";

const TABLE = "border-collapse:collapse;margin:8px 0";
const CELL = "border:1px solid #d4d4d8;padding:4px 8px;vertical-align:top;text-align:left";

/**
 * A table's or cell's own inline style: the one it came with (a quoted mail's layout table, a
 * draft) stays as it was, without lines of ours; one made here starts with `made`.
 */
const ownStyle = (made: string) => ({
  style: {
    default: made,
    // "" rather than null, which would fall back to the default and add our lines.
    parseHTML: (element: HTMLElement) => element.getAttribute("style") ?? "",
    renderHTML: ({ style }: { style?: string }) => (style ? { style } : {}),
  },
});

/** "Normal" is no size at all: the text keeps the reader's own. */
export const FONT_SIZES: { label: () => string; size: string | null }[] = [
  { label: m.fmt_size_small, size: "12px" },
  { label: m.fmt_size_normal, size: null },
  { label: m.fmt_size_large, size: "18px" },
  { label: m.fmt_size_huge, size: "24px" },
];

/** Colours that read on white and on the dark backgrounds some mail programs use. */
export const TEXT_COLORS: { label: () => string; color: string | null }[] = [
  { label: m.fmt_color_auto, color: null },
  { label: m.fmt_color_gray, color: "#6b7280" },
  { label: m.fmt_color_red, color: "#dc2626" },
  { label: m.fmt_color_orange, color: "#ea580c" },
  { label: m.fmt_color_green, color: "#16a34a" },
  { label: m.fmt_color_blue, color: "#2563eb" },
  { label: m.fmt_color_purple, color: "#7c3aed" },
];

export const HIGHLIGHTS: { label: () => string; color: string | null }[] = [
  { label: m.fmt_highlight_none, color: null },
  { label: m.fmt_highlight_yellow, color: "#fef08a" },
  { label: m.fmt_highlight_green, color: "#bbf7d0" },
  { label: m.fmt_highlight_blue, color: "#bfdbfe" },
  { label: m.fmt_highlight_pink, color: "#fbcfe8" },
  { label: m.fmt_highlight_gray, color: "#e5e7eb" },
];

/** A picture's gap: its button, selected by a click, so that a paste lands in it. */
const gapView = ({ node, editor, getPos }: NodeViewRendererProps): NodeView => {
  const img = document.createElement("img");
  toGap(img, node.attrs.missing);
  img.alt = node.attrs.alt ?? "";
  if (node.attrs.width) img.width = node.attrs.width;
  const dom = gapButton(img);
  dom.addEventListener("click", () => {
    const at = getPos();
    if (at !== undefined) editor.commands.setNodeSelection(at);
  });
  return {
    dom,
    // Drawn anew once it holds its picture, or another name or width.
    update: (next) => next.type === node.type && next.eq(node),
    ignoreMutation: () => true,
    stopEvent: (event) => !/^(drag|drop)/.test(event.type),
  };
};

/**
 * An image in the text of a mail, resized by dragging its corners; it keeps its Content-ID
 * (`data-cid`, lib/inline-images.ts) and never grows past the width of the text. One that carries
 * its data (`data:`) stays only with a Content-ID, which sends it as a part of its own (a
 * signature's, lib/signature-html.ts): many mail programs do not show `data:`.
 */
const MailImage = Image.extend({
  parseHTML() {
    return [
      { tag: this.options.allowBase64 ? "img[src]" : 'img[src]:not([src^="data:"])' },
      { tag: "img[data-cid][src]" },
      ...(this.options.allowBase64 ? [{ tag: GAP_SELECTOR }] : []),
    ];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      cid: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-cid"),
        renderHTML: (attributes: { cid?: string | null }) =>
          attributes.cid ? { "data-cid": attributes.cid } : {},
      },
      /** What a picture that did not come along was called; its gap stands here (signature/gap.ts). */
      missing: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.matches(GAP_SELECTOR) ? pictureSource(element) : null,
        renderHTML: ({ missing }: { missing?: string | null }) =>
          missing == null ? {} : { "data-picture": missing },
      },
    };
  },
  /** Tiptap's view leaves a width set otherwise than by its handles undrawn: a new view draws it. */
  addNodeView() {
    const create = this.parent?.();
    if (!create) return null;
    return (props) => {
      if (props.node.attrs.missing !== null) return gapView(props);
      const view = create(props);
      const update = view.update?.bind(view);
      view.update = (node, ...rest) =>
        node.attrs.width === props.node.attrs.width && Boolean(update?.(node, ...rest));
      return view;
    };
  },
});

const mailImage = (embedded: boolean) =>
  MailImage.configure({
    inline: true,
    allowBase64: embedded,
    HTMLAttributes: { style: "max-width:100%;height:auto" },
    // Small enough for the icons of a signature.
    resize: { enabled: true, minWidth: 16, minHeight: 8, alwaysPreserveAspectRatio: true },
  });

/**
 * The mail editor's spell checking: the browser's own, in the app's language (a mail has no
 * language of its own). Said outright, since otherwise whether and in which language a browser
 * checks a contenteditable is up to it.
 */
export const spellChecked = () => ({ spellcheck: "true", lang: getLocale() });

/**
 * Plain text from the clipboard read as paragraphs and lists (pasted-text.ts) and then pasted like
 * HTML, so it fits where it lands as copied HTML does. A single line, text with HTML beside it (a
 * web page, a mail) and text in a code block are left to ProseMirror.
 */
const PlainTextPaste = Extension.create({
  name: "plainTextPaste",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const data = event.clipboardData;
            const text = data?.getData("text/plain");
            if (!text || data?.getData("text/html")) return false;
            if (view.state.selection.$from.parent.type.spec.code) return false;
            // With an empty event: this one's text would land here again.
            const again = new Event("paste") as ClipboardEvent;
            // A single line belongs to the sentence it lands in: "1. FC Köln" is no list.
            if (!text.trim().includes("\n")) return view.pasteText(text, again);
            return view.pasteHTML(pastedTextHtml(text), again);
          },
        },
      }),
    ];
  },
});

/** `embedded`: pictures carry their data in the text (a signature, which has no parts of its own). */
export const richText = ({ autolink = false, embedded = false } = {}): Extensions => [
  mailImage(embedded),
  StarterKit.configure({ link: { openOnClick: false, autolink } }),
  Indent,
  PlainTextPaste,
  TextStyle,
  FontSize,
  Color,
  BackgroundColor,
  Table.extend({
    addAttributes() {
      return { ...this.parent?.(), ...ownStyle(TABLE) };
    },
  }).configure({ resizable: false }),
  TableRow,
  TableHeader.extend({
    addAttributes() {
      return { ...this.parent?.(), ...ownStyle(`${CELL};font-weight:600`) };
    },
  }),
  TableCell.extend({
    addAttributes() {
      return { ...this.parent?.(), ...ownStyle(CELL) };
    },
  }),
];
