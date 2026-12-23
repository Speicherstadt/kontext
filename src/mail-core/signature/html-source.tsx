/** Die Signatur als HTML-Quelltext: das Feld, ihre Bilder und die Vorschau. */
import { FileCode2, ImageUp } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { base64ToBytes } from "@/lib/bytes";
import { cn } from "@/lib/cn";
import { formatSize } from "@/lib/format";
import { decodeHtmlFile } from "@/lib/html-file";
import {
  type SignaturePicture,
  type SignatureSource,
  signaturePictures,
  unfoldPictures,
} from "@/lib/signature-html";
import { PICTURE_TYPES } from "@/mail-core/insert-image";
import { showSignature } from "@/mail-core/signature/frame";
import { pictureName } from "@/mail-core/signature/use-signature";
import { m } from "@/paraglide/messages";

/** Ein Knopf, der nach einer Datei fragt. */
const FileButton = ({
  accept,
  label,
  onFile,
  children,
}: {
  accept: string;
  /** Der Name für Screenreader, wo der Text allein nicht sagt, wofür. */
  label?: string;
  onFile: (file: File) => void;
  children: ReactNode;
}) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        onClick={() => input.current?.click()}
      >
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

const sizeOf = (uri: string) => formatSize(base64ToBytes(uri.split(",")[1] ?? "").length);

const stateText = ({ src, state }: SignaturePicture, pictures: Record<string, string>) => {
  if (state === "embedded") return m.signature_picture_embedded({ size: sizeOf(pictures[src]!) });
  return state === "web" ? m.signature_picture_web() : m.signature_picture_missing();
};

const PictureRow = ({
  picture,
  name,
  pictures,
  onFile,
}: {
  picture: SignaturePicture;
  name: string;
  pictures: Record<string, string>;
  onFile: (file: File) => void;
}) => {
  const missing = picture.state === "missing";
  return (
    <li className="flex items-center gap-3 px-3 py-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[13px]">{name}</span>
        <span className={cn("text-[12px]", missing ? "text-warn" : "text-muted")}>
          {stateText(picture, pictures)}
        </span>
      </div>
      <FileButton
        accept={PICTURE_TYPES.join(",")}
        label={
          missing
            ? m.signature_picture_upload_label({ name })
            : m.signature_picture_replace_label({ name })
        }
        onFile={onFile}
      >
        <ImageUp size={14} />
        {missing ? m.signature_picture_upload() : m.signature_picture_replace()}
      </FileButton>
    </li>
  );
};

const Preview = ({ html }: { html: string }) => {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (host.current) showSignature(host.current, html);
  }, [html]);
  return (
    <section aria-label={m.signature_preview()} className="flex flex-col gap-1.5">
      <span className="text-[13px] text-muted">{m.signature_preview()}</span>
      {html.trim() ? (
        <div className="overflow-hidden rounded-lg border border-border">
          <div ref={host} />
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">{m.signature_preview_empty()}</p>
      )}
    </section>
  );
};

export const HtmlSource = ({
  source,
  label,
  filled = (html) => html,
  onChange,
  onPicture,
}: {
  source: SignatureSource;
  /** Wessen Signatur es ist; der Name des Feldes beginnt damit. */
  label: string;
  filled?: (html: string) => string;
  onChange: (html: string) => void;
  onPicture: (picture: SignaturePicture, file: File) => void;
}) => {
  const pictures = signaturePictures(source);
  const load = async (file: File) =>
    onChange(decodeHtmlFile(new Uint8Array(await file.arrayBuffer())));
  return (
    <div className="flex flex-col gap-3">
      <Field label={m.signature_html_label()} hint={m.signature_html_hint()}>
        <Textarea
          aria-label={`${label}, ${m.signature_html_label()}`}
          value={source.html}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          rows={10}
          className="font-mono text-[12px]"
        />
      </Field>
      <div>
        <FileButton accept=".html,.htm,text/html" onFile={(file) => void load(file)}>
          <FileCode2 size={14} />
          {m.signature_html_file()}
        </FileButton>
      </div>
      {pictures.length ? (
        <section aria-label={m.signature_pictures()} className="flex flex-col gap-1.5">
          <span className="text-[13px] text-muted">{m.signature_pictures()}</span>
          <ul className="m-0 list-none divide-y divide-border rounded-lg border border-border p-0">
            {pictures.map((picture, index) => (
              <PictureRow
                key={picture.src}
                picture={picture}
                name={pictureName(picture.label, index)}
                pictures={source.pictures}
                onFile={(file) => onPicture(picture, file)}
              />
            ))}
          </ul>
        </section>
      ) : null}
      <Preview html={filled(unfoldPictures(source))} />
    </div>
  );
};
