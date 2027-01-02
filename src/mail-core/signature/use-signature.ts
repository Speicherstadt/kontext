/**
 * Eine Signatur beim Bearbeiten: im Editor oder als HTML-Quelltext. Der Quelltext gewinnt, solange
 * man in ihm steht; zurück im Editor bleibt nur, was der Editor kennt, darum fragt der Wechsel.
 */
import type { Node } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { type Editor, useEditor } from "@tiptap/react";
import { useRef, useState } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { copiedPicture, forWhitePaper } from "@/lib/copied-mail";
import { formatSize } from "@/lib/format";
import { htmlToText } from "@/lib/html";
import {
  gapLabels,
  gapSources,
  gapsAsSource,
  PICTURE_SELECTOR,
  pictureSource,
  withoutGaps,
} from "@/lib/signature-gaps";
import {
  foldPictures,
  isHtmlSignature,
  losesFormatting,
  markedSignature,
  pastedWithGaps,
  signaturePictures,
  unfoldForEditing,
  unfoldPictures,
  unmarkedSignature,
} from "@/lib/signature-html";
import { pictures as pictureFiles } from "@/mail-core/insert-image";
import { richText } from "@/mail-core/rich-text";
import {
  altOf,
  type ShrunkPicture,
  shrinkDataUri,
  shrinkPicture,
} from "@/mail-core/signature/shrink";
import { useHtmlSource } from "@/mail-core/signature/use-html-source";
import { type Track, usePending } from "@/mail-core/signature/use-pending";
import { m } from "@/paraglide/messages";
import { byteLength, SIGNATURE_MAX_BYTES } from "../../../server/company/signature";

export type SignatureMode = "editor" | "html";

/** Wie ein Bild in Liste und Meldung heißt. */
export const pictureName = (label: string, index: number) =>
  label || m.signature_picture_unnamed({ number: index + 1 });

/** Tauscht ein Bild überall, wo es steht; eine eigene Breite behält es. */
const replacePicture = (editor: Editor, uri: string, small: ShrunkPicture) =>
  editor.commands.command(({ tr }) => {
    tr.doc.descendants((node, position) => {
      if (node.type.name !== "image" || node.attrs.src !== uri) return;
      const width = node.attrs.width ?? small.width;
      tr.setNodeMarkup(position, undefined, { ...node.attrs, src: small.uri, width });
    });
    return true;
  });

/** Ob an `position` der Platzhalter für `missing` steht; einer ohne Namen gilt nur, wo man steht. */
const isGap = (state: EditorState, node: Node, position: number, missing: string) =>
  node.type.name === "image" &&
  node.attrs.missing === missing &&
  (missing !== "" || position === state.selection.from);

/** Setzt ein Bild an die Stelle seines Platzhalters. */
const fillGap = (editor: Editor, missing: string, { uri, width }: ShrunkPicture, alt: string) =>
  editor.commands.command(({ tr, state }) => {
    tr.doc.descendants((node, position) => {
      if (!isGap(state, node, position, missing)) return;
      tr.setNodeMarkup(position, undefined, {
        ...node.attrs,
        src: uri,
        missing: null,
        width: node.attrs.width ?? width,
        alt: node.attrs.alt || alt,
      });
    });
    return true;
  });

/** Die Breite, die ein Platzhalter für sein Bild nennt. */
const gapWidth = (editor: Editor, missing: string): number | null => {
  const widths: (number | null)[] = [];
  editor.state.doc.descendants((node, position) => {
    if (isGap(editor.state, node, position, missing)) widths.push(Number(node.attrs.width) || null);
  });
  return widths[0] ?? null;
};

/** Der Verweis des ausgewählten Platzhalters, sonst null. */
const selectedGap = (editor: Editor | null): string | null =>
  editor?.isActive("image") ? (editor.getAttributes("image").missing ?? null) : null;

/** Bilder, die mit HTML kamen, kleiner, sobald sie gezeichnet sind; bis dahin stehen sie groß da. */
const shrinkPasted = (editor: () => Editor | null, html: string) => {
  const pasted = foldPictures({ html, pictures: {} });
  return Promise.all(
    signaturePictures(pasted).map(async ({ src, width }) => {
      const uri = pasted.pictures[src];
      if (!uri) return;
      // Lässt es sich nicht lesen, bleibt es, wie es kam.
      const small = await shrinkDataUri(uri, width).catch(() => null);
      const current = editor();
      if (small && current) replacePicture(current, uri, small);
    }),
  );
};

/** Was aus einer in Kontext geöffneten Mail kommt, hat Kontext noch (lib/copied-mail.ts). */
const fillCopied = async (html: string, fill: (src: string, file: File) => Promise<void>) => {
  for (const src of new Set(gapSources(html))) {
    const file = await copiedPicture(src);
    if (file) await fill(src, file);
  }
};

const useSignatureEditor = (
  content: string,
  label: string,
  onError: (message: string) => void,
  track: Track,
) => {
  const insert = async (files: File[], view: { insert: (attrs: object) => void }) => {
    for (const file of files) {
      try {
        const { uri, width } = await shrinkPicture(file);
        view.insert({ src: uri, width, alt: altOf(file) });
      } catch (error) {
        onError(m.common_error({ message: (error as Error).message }));
      }
    }
  };
  const editor = useEditor({
    extensions: richText({ embedded: true }),
    content,
    editorProps: {
      attributes: {
        "aria-label": label,
        role: "textbox",
        "aria-multiline": "true",
        // Über der Tastatur des iPhones (components/use-visible-height.ts).
        "data-show-caret": "",
      },
      // Aus Word und Outlook kommt neben dem HTML auch ein Bild des Ganzen; das HTML gilt.
      handlePaste: (_view, event) => {
        const files = pictureFiles(event.clipboardData?.files);
        if (!files.length || event.clipboardData?.getData("text/plain")) return false;
        const missing = selectedGap(editor);
        if (missing === null) insertPictures(files);
        else void fill(missing, files[0]!);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = moved ? [] : pictureFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        const gap = (event.target as Element).closest(PICTURE_SELECTOR);
        if (gap) {
          editor?.commands.setNodeSelection(view.posAtDOM(gap, 0));
          void fill(pictureSource(gap), files[0]!);
        } else insertPictures(files);
        return true;
      },
      transformPastedHTML: (html) => {
        const kept = pastedWithGaps(forWhitePaper(html));
        void track(shrinkPasted(() => editor, kept));
        void track(fillCopied(kept, fill));
        return kept;
      },
    },
  });
  const insertPictures = (files: File[]) =>
    void track(
      insert(files, {
        insert: (attrs) =>
          editor?.chain().focus().insertContent({ type: "image", attrs }).run() ?? false,
      }),
    );
  /** Das Bild für einen Platzhalter, in der Breite, die er nennt. */
  const fill = async (missing: string, file: File) => {
    if (!editor) return;
    try {
      const small = await shrinkPicture(file, gapWidth(editor, missing));
      fillGap(editor, missing, small, altOf(file));
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };
  return {
    editor,
    insertPictures,
    fill: (missing: string, file: File) => track(fill(missing, file)),
  };
};

/**
 * Die Signatur, wie sie geöffnet wurde, solange daran nichts geändert ist, sonst null: Der Editor
 * schreibt manches anders, als es gespeichert ist. `start` ist nach dem Speichern schon das Neue,
 * und das Feld bleibt dabei offen; darum gilt der Wert vom Öffnen.
 */
const useOpened = (start: string, mode: SignatureMode, ready: boolean, shown: () => unknown) => {
  const opened = useRef<{ start: string; mode: SignatureMode; shown: unknown } | null>(null);
  if (ready && !opened.current) opened.current = { start, mode, shown: shown() };
  return () => {
    const { current } = opened;
    return current && mode === current.mode && shown() === current.shown ? current.start : null;
  };
};

const toEditorQuestion = () => ({
  title: m.signature_to_editor_title(),
  text: m.signature_to_editor_text(),
  action: m.signature_to_editor_action(),
});

const missingQuestion = (missing: string[]) => ({
  title: m.signature_missing_title(),
  text: m.signature_missing_text({ names: missing.map(pictureName).join(", ") }),
  action: m.signature_missing_action(),
});

/** `start`: die gespeicherte Signatur; `label`: der Name des Feldes für Screenreader. */
export const useSignature = (start: string, label: string) => {
  const toast = useToast();
  const confirm = useConfirm();
  const onError = (message: string) => toast.show(message, "error");
  const fromHtml = isHtmlSignature(start);
  const [mode, setMode] = useState<SignatureMode>(fromHtml ? "html" : "editor");
  const { track, settled } = usePending();
  const { editor, insertPictures, fill } = useSignatureEditor(
    fromHtml ? "" : start,
    label,
    onError,
    track,
  );
  const { source, current, change, upload, insert, paste } = useHtmlSource(
    fromHtml ? unmarkedSignature(start) : "",
    onError,
    track,
  );
  const written = () => (!editor || editor.isEmpty ? "" : editor.getHTML());

  const unchanged = useOpened(start, mode, Boolean(editor), () =>
    mode === "html" ? current() : written(),
  );

  const switchTo = async (next: SignatureMode) => {
    if (next === mode || !editor) return;
    await settled();
    if (next === "html") {
      change(gapsAsSource(written()));
      setMode(next);
      return;
    }
    const html = unfoldForEditing(current());
    editor.commands.setContent(html);
    const loses = losesFormatting(html, editor.getHTML());
    const sure = !loses || (await confirm(toEditorQuestion()));
    if (sure) setMode(next);
  };

  /** Die Signatur zum Speichern, oder null: zu groß, oder die Person fügt fehlende Bilder noch ein. */
  const finish = async (): Promise<{ html: string; text: string } | null> => {
    await settled();
    // Unverändert bleibt sie Zeichen für Zeichen; an ihr erkennt Kontext, welche gewählt ist.
    const opened = unchanged();
    if (opened !== null) return { html: opened, text: htmlToText(opened) };
    const missing = gapLabels(mode === "html" ? unfoldForEditing(current()) : written());
    const unfolded = mode === "html" ? unfoldPictures(current()) : withoutGaps(written());
    const html = mode === "html" && unfolded.trim() ? markedSignature(unfolded) : unfolded;
    const size = byteLength(html);
    if (size > SIGNATURE_MAX_BYTES) {
      const max = formatSize(SIGNATURE_MAX_BYTES);
      onError(m.signature_too_large({ size: formatSize(size), max }));
      return null;
    }
    if (missing.length && !(await confirm(missingQuestion(missing)))) return null;
    return { html, text: htmlToText(html) };
  };

  return {
    mode,
    switchTo,
    editor,
    insertPictures,
    fill,
    source,
    change,
    upload,
    insert,
    paste,
    finish,
    label,
  };
};

export type SignatureInputState = ReturnType<typeof useSignature>;
