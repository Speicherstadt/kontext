/** The editor of the mail's text: formatting, links, pictures pasted or dropped in. */
import Placeholder from "@tiptap/extension-placeholder";
import { useEditor } from "@tiptap/react";
import type { RefObject } from "react";
import { useToast } from "@/components/ui/toast";
import { withoutSignatureMarks } from "@/lib/signature-html";
import { pictures } from "@/mail-core/insert-image";
import { richText, spellChecked } from "@/mail-core/rich-text";
import { SignatureBlock } from "@/mail-core/signature/block";
import { SignatureText } from "@/mail-core/signature/text";
import { m } from "@/paraglide/messages";
import type { ComposerState } from "./composer-state";

/**
 * `insertPictures`: pictures pasted or dropped into the text; set once the pictures hook has the
 * editor. Every change after the form is filled counts for the autosave.
 */
export const useComposerEditor = (
  state: ComposerState,
  insertPictures: RefObject<(files: File[]) => void>,
) => {
  const toast = useToast();
  return useEditor({
    extensions: [
      ...richText({ autolink: true }),
      SignatureBlock.configure({
        onRemoved: (restore) =>
          toast.show(m.signature_block_removed(), "info", {
            action: { label: m.mail_undo(), run: restore },
            duration: 8000,
          }),
      }),
      SignatureText,
      Placeholder.configure({ placeholder: m.mail_body_placeholder() }),
    ],
    onUpdate: () => {
      if (state.initialized.current) state.setChanges((n) => n + 1);
    },
    editorProps: {
      // Strg+Enter sendet (composer-keys.ts); Tiptap würde davor noch eine Zeile umbrechen.
      handleKeyDown: (_view, event) => event.key === "Enter" && (event.ctrlKey || event.metaKey),
      // Aus einer gelesenen Mail kopiert, ist eine Signatur gewöhnlicher Text und nicht die des
      // Absenders. Was der Editor selbst kopiert hat (prosemirror-view, clipboard.ts), bleibt.
      transformPastedHTML: (html) =>
        html.includes("data-pm-slice") ? html : withoutSignatureMarks(html),
      handlePaste: (_view, event) => {
        const files = pictures(event.clipboardData?.files);
        if (!files.length) return false;
        insertPictures.current(files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        const files = moved ? [] : pictures(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        insertPictures.current(files);
        return true;
      },
      attributes: {
        "aria-label": m.mail_body_placeholder(),
        role: "textbox",
        "aria-multiline": "true",
        ...spellChecked(),
      },
    },
  });
};
