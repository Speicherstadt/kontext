/** The editor of the mail's text: formatting, links, pictures pasted or dropped in. */
import { getHTMLFromFragment } from "@tiptap/core";
import Placeholder from "@tiptap/extension-placeholder";
import { useEditor } from "@tiptap/react";
import { type RefObject, useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { words } from "@/lib/attachment-reminder";
import { withoutSignatureMarks } from "@/lib/signature-html";
import { pictures } from "@/mail-core/insert-image";
import { richText, spellChecked } from "@/mail-core/rich-text";
import { SignatureBlock } from "@/mail-core/signature/block";
import { SignatureText } from "@/mail-core/signature/text";
import { m } from "@/paraglide/messages";
import type { ComposerState } from "./composer-state";
import { caretMargin, caretThreshold } from "./use-text-in-view";

const textIn = (html: string) =>
  words(new DOMParser().parseFromString(html, "text/html").body.textContent ?? "");

/**
 * `insertPictures`: pictures pasted or dropped into the text; set once the pictures hook has the
 * editor. `signatureRestored`: called once „Rückgängig“ has put a removed signature back, for the
 * sender may have changed meanwhile. Every change after the form is filled counts for the autosave.
 */
export const useComposerEditor = (
  state: ComposerState,
  insertPictures: RefObject<(files: File[]) => void>,
  signatureRestored: RefObject<() => void>,
) => {
  const toast = useToast();
  /** Ohne den Editor gibt es nichts mehr, wohin „Rückgängig“ die Signatur zurücksetzen könnte. */
  const closeNotice = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => closeNotice.current?.(), []);
  /** Der Text der letzten Kopie aus diesem Editor. */
  const copied = useRef<string | null>(null);
  return useEditor({
    extensions: [
      ...richText({ autolink: true }),
      SignatureBlock.configure({
        onRemoved: (restore) => {
          closeNotice.current = toast.show(m.signature_block_removed(), "info", {
            undo: () => {
              restore();
              signatureRestored.current();
            },
          });
        },
      }),
      SignatureText,
      Placeholder.configure({ placeholder: m.mail_body_placeholder() }),
    ],
    onUpdate: () => {
      if (state.initialized.current) state.setChanges((n) => n + 1);
    },
    editorProps: {
      scrollThreshold: caretThreshold,
      scrollMargin: caretMargin,
      // Strg+Enter sendet (composer-keys.ts); Tiptap würde davor noch eine Zeile umbrechen.
      handleKeyDown: (_view, event) => event.key === "Enter" && (event.ctrlKey || event.metaKey),
      // Aus einer gelesenen Mail kopiert, ist eine Signatur gewöhnlicher Text und nicht die des
      // Absenders; der Tausch nähme ihn sonst ohne Rückfrage mit. Nur was dieser Editor selbst kopiert
      // hat, bleibt: Am Text verglichen, denn jede Marke im HTML kann eine fremde Mail auch tragen.
      transformCopied: (slice, view) => {
        copied.current = textIn(getHTMLFromFragment(slice.content, view.state.schema));
        return slice;
      },
      transformPastedHTML: (html) =>
        textIn(html) === copied.current ? html : withoutSignatureMarks(html),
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
