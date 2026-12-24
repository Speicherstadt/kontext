/** Die Signatur als HTML-Quelltext: das Feld und die Vorschau, in der man ihre Bilder einsetzt. */
import { FileCode2, ImagePlus } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { forWhitePaper } from "@/lib/copied-mail";
import { decodeHtmlFile } from "@/lib/html-file";
import type { SignaturePicture, SignatureSource } from "@/lib/signature-html";
import { pastedSource } from "@/lib/signature-paste";
import { PICTURE_TYPES, pictures } from "@/mail-core/insert-image";
import { usePictureCheck } from "@/mail-core/signature/picture-menu";
import { Preview } from "@/mail-core/signature/preview";
import { rangeIn, type SourceRange } from "@/mail-core/signature/use-html-source";
import { m } from "@/paraglide/messages";

/** Ein Knopf, der nach einer Datei fragt. */
const FileButton = ({
  accept,
  onFile,
  children,
}: {
  accept: string;
  onFile: (file: File) => void;
  children: ReactNode;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = "";
        }}
      />
    </>
  );
};

export const HtmlSource = ({
  source,
  label,
  filled = (html) => html,
  onChange,
  onPicture,
  onInsert,
  onPasteHtml,
}: {
  source: SignatureSource;
  /** Wessen Signatur es ist; der Name des Feldes beginnt damit. */
  label: string;
  filled?: (html: string) => string;
  onChange: (html: string) => void;
  onPicture: (picture: SignaturePicture, file: File) => void;
  /** Neue Bilder an der Stelle, an der man im Quelltext steht. */
  onInsert: (files: File[], at: SourceRange | null) => void;
  /** Eine sichtbare Signatur, die jemand kopiert hat, als ihr HTML. */
  onPasteHtml: (html: string, at: SourceRange | null) => void;
}) => {
  // Bleibt, wenn der Fokus zum Knopf geht; null, solange niemand im Feld war.
  const cursor = useRef<SourceRange | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const remember = ({ selectionStart, selectionEnd, value }: HTMLTextAreaElement) => {
    cursor.current = { start: selectionStart, end: selectionEnd, html: value };
  };
  // Setzt die App den Text, springt der Cursor im Browser ans Ende. Ohne Fokus bleibt die Auswahl des
  // Feldes, wie sie ist: Safari holte ihn sonst dorthin.
  useLayoutEffect(() => {
    const before = cursor.current;
    const at = rangeIn(source.html, before);
    cursor.current = at;
    if (at && at !== before && field.current === document.activeElement)
      field.current?.setSelectionRange(at.start, at.end);
  }, [source.html]);
  const confirm = useConfirm();
  const pictureFrom = usePictureCheck();
  const load = async (file: File) => {
    const html = decodeHtmlFile(new Uint8Array(await file.arrayBuffer()));
    const sure =
      !source.html.trim() ||
      (await confirm({
        title: m.signature_html_replace_title(),
        text: m.signature_html_replace_text(),
        action: m.signature_html_replace_action(),
      }));
    if (!sure) return;
    cursor.current = null;
    onChange(html);
  };
  return (
    <div className="flex flex-col gap-3">
      <Field label={m.signature_html_label()} hint={m.signature_html_hint()}>
        <Textarea
          ref={field}
          aria-label={`${label}, ${m.signature_html_label()}`}
          value={source.html}
          onChange={(event) => {
            remember(event.target);
            onChange(event.target.value);
          }}
          onSelect={(event) => remember(event.currentTarget)}
          onPaste={(event) => {
            const { files } = event.clipboardData;
            const getData = (type: string) => event.clipboardData.getData(type);
            const html = pastedSource(forWhitePaper(getData("text/html")), getData("text/plain"));
            // Neben Text ist das Bild nur eine Ansicht davon (Word, Outlook); der Text gilt.
            const alone = getData("text/plain") ? [] : pictures(files);
            if (!alone.length && html === null) return;
            event.preventDefault();
            remember(event.currentTarget);
            if (alone.length) onInsert(alone, cursor.current);
            else if (html !== null) onPasteHtml(html, cursor.current);
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          rows={10}
          className="font-mono text-[12px]"
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <FileButton accept=".html,.htm,text/html" onFile={(file) => void load(file)}>
          <FileCode2 size={14} />
          {m.signature_html_file()}
        </FileButton>
        <FileButton
          accept={PICTURE_TYPES.join(",")}
          onFile={(file) => {
            const picture = pictureFrom([file]);
            if (picture) onInsert([picture], cursor.current);
          }}
        >
          <ImagePlus size={14} />
          {m.mail_insert_image()}
        </FileButton>
      </div>
      <Preview source={source} filled={filled} onPicture={onPicture} />
    </div>
  );
};
