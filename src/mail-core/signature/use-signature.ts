/**
 * Eine Signatur beim Bearbeiten: im Editor oder als HTML-Quelltext. Der Quelltext gewinnt, solange
 * man in ihm steht; zurück im Editor bleibt nur, was der Editor kennt, darum fragt der Wechsel.
 */
import { type Editor, useEditor } from "@tiptap/react";
import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatSize } from "@/lib/format";
import { htmlToText } from "@/lib/html";
import {
  foldPictures,
  isHtmlSignature,
  losesFormatting,
  markedSignature,
  type SignaturePicture,
  type SignatureSource,
  signaturePictures,
  unfoldPictures,
  unmarkedSignature,
  withoutMissingPictures,
} from "@/lib/signature-html";
import { pictures as pictureFiles } from "@/mail-core/insert-image";
import { richText } from "@/mail-core/rich-text";
import { type ShrunkPicture, shrinkDataUri, shrinkPicture } from "@/mail-core/signature/shrink";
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

const useSignatureEditor = (content: string, label: string, onError: (message: string) => void) => {
  const insert = async (files: File[], view: { insert: (attrs: object) => void }) => {
    for (const file of files) {
      try {
        const { uri, width } = await shrinkPicture(file);
        view.insert({ src: uri, width, alt: file.name.replace(/\.[^.]+$/, "") });
      } catch (error) {
        onError(m.common_error({ message: (error as Error).message }));
      }
    }
  };
  const editor = useEditor({
    extensions: richText({ embedded: true }),
    content,
    editorProps: {
      attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true" },
      // Aus Word und Outlook kommt neben dem HTML auch ein Bild des Ganzen; das HTML gilt.
      handlePaste: (_view, event) => {
        const files = pictureFiles(event.clipboardData?.files);
        if (!files.length || event.clipboardData?.getData("text/plain")) return false;
        insertPictures(files);
        return true;
      },
      handleDrop: (_view, event, _slice, moved) => {
        const files = moved ? [] : pictureFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        insertPictures(files);
        return true;
      },
      transformPastedHTML: (html) => {
        const { html: kept, missing } = withoutMissingPictures(html);
        if (missing.length)
          onError(m.signature_paste_missing({ names: missing.map(pictureName).join(", ") }));
        shrinkPasted(kept);
        return kept;
      },
    },
  });
  /** Bilder, die mit HTML kamen, kleiner, sobald sie gezeichnet sind; bis dahin stehen sie groß da. */
  const shrinkPasted = (html: string) => {
    const pasted = foldPictures({ html, pictures: {} });
    for (const { src, width } of signaturePictures(pasted)) {
      const uri = pasted.pictures[src];
      if (!uri) continue;
      // Lässt es sich nicht lesen, bleibt es, wie es kam.
      void shrinkDataUri(uri, width).then(
        (small) => editor && replacePicture(editor, uri, small),
        () => undefined,
      );
    }
  };
  const insertPictures = (files: File[]) =>
    void insert(files, {
      insert: (attrs) =>
        editor?.chain().focus().insertContent({ type: "image", attrs }).run() ?? false,
    });
  return { editor, insertPictures };
};

const useHtmlSource = (start: string, onError: (message: string) => void) => {
  const [source, setSource] = useState<SignatureSource>(() =>
    foldPictures({ html: start, pictures: {} }),
  );
  const setPicture = (src: string, uri: string) =>
    setSource((current) => ({ ...current, pictures: { ...current.pictures, [src]: uri } }));

  /** Neuer Quelltext: Bilder darin bekommen ihren Namen und werden verkleinert. */
  const change = (html: string) => {
    const next = foldPictures({ html, pictures: source.pictures });
    setSource(next);
    const added = signaturePictures(next).filter(
      ({ src, state }) => state === "embedded" && !Object.hasOwn(source.pictures, src),
    );
    for (const { src, width } of added) {
      // Lässt es sich nicht lesen, bleibt es, wie es kam.
      void shrinkDataUri(next.pictures[src]!, width).then(
        ({ uri }) => setPicture(src, uri),
        () => undefined,
      );
    }
  };

  const upload = async ({ src, width }: SignaturePicture, file: File) => {
    try {
      setPicture(src, (await shrinkPicture(file, width)).uri);
    } catch (error) {
      onError(m.common_error({ message: (error as Error).message }));
    }
  };
  return { source, change, upload };
};

/** `start`: die gespeicherte Signatur; `label`: der Name des Feldes für Screenreader. */
export const useSignature = (start: string, label: string) => {
  const toast = useToast();
  const confirm = useConfirm();
  const onError = (message: string) => toast.show(message, "error");
  const fromHtml = isHtmlSignature(start);
  const [mode, setMode] = useState<SignatureMode>(fromHtml ? "html" : "editor");
  const { editor, insertPictures } = useSignatureEditor(fromHtml ? "" : start, label, onError);
  const { source, change, upload } = useHtmlSource(
    fromHtml ? unmarkedSignature(start) : "",
    onError,
  );
  const written = () => (!editor || editor.isEmpty ? "" : editor.getHTML());

  const switchTo = async (next: SignatureMode) => {
    if (next === mode || !editor) return;
    if (next === "html") {
      change(written());
      setMode(next);
      return;
    }
    const html = unfoldPictures(source);
    editor.commands.setContent(html);
    // Für ein fehlendes Bild steht in `html` schon sein Text; auch das ginge verloren.
    const loses =
      signaturePictures(source).some(({ state }) => state === "missing") ||
      losesFormatting(html, editor.getHTML());
    const sure =
      !loses ||
      (await confirm({
        title: m.signature_to_editor_title(),
        text: m.signature_to_editor_text(),
        action: m.signature_to_editor_action(),
      }));
    if (sure) setMode(next);
  };

  /** Die Signatur zum Speichern, oder null: zu groß, oder die Person lädt fehlende Bilder noch hoch. */
  const finish = async (): Promise<{ html: string; text: string } | null> => {
    const missing =
      mode === "html"
        ? signaturePictures(source).flatMap(({ label: name, state }, index) =>
            state === "missing" ? [pictureName(name, index)] : [],
          )
        : [];
    const unfolded = mode === "html" ? unfoldPictures(source) : written();
    const html = mode === "html" && unfolded.trim() ? markedSignature(unfolded) : unfolded;
    const size = byteLength(html);
    if (size > SIGNATURE_MAX_BYTES) {
      const max = formatSize(SIGNATURE_MAX_BYTES);
      onError(m.signature_too_large({ size: formatSize(size), max }));
      return null;
    }
    if (
      missing.length &&
      !(await confirm({
        title: m.signature_missing_title(),
        text: m.signature_missing_text({ names: missing.join(", ") }),
        action: m.signature_missing_action(),
      }))
    )
      return null;
    return { html, text: htmlToText(html) };
  };

  return { mode, switchTo, editor, insertPictures, source, change, upload, finish, label };
};

export type SignatureInputState = ReturnType<typeof useSignature>;
