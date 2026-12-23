/** Das Feld für eine Signatur: Umschalter „Editor / HTML“ und darunter, was gewählt ist. */
import { EditorContent } from "@tiptap/react";
import { Button } from "@/components/ui/button";
import { EditorToolbar } from "@/mail-core/editor-toolbar";
import { InsertImageButton } from "@/mail-core/insert-image";
import { HtmlSource } from "@/mail-core/signature/html-source";
import { EditPictureButton } from "@/mail-core/signature/picture-dialog";
import type { SignatureInputState, SignatureMode } from "@/mail-core/signature/use-signature";
import { m } from "@/paraglide/messages";

const MODES: [SignatureMode, () => string][] = [
  ["editor", m.signature_mode_editor],
  ["html", m.signature_mode_html],
];

export const SignatureInput = ({
  signature,
  filled,
}: {
  signature: SignatureInputState;
  /** Setzt für die Vorschau Platzhalter ein (die Firmen-Signatur). */
  filled?: (html: string) => string;
}) => {
  const { mode, switchTo, editor, insertPictures, source, change, upload, label } = signature;
  return (
    <div className="flex flex-col gap-2">
      <fieldset
        aria-label={m.signature_mode()}
        className="m-0 flex w-fit gap-0.5 rounded-lg border border-border p-0.5"
      >
        {MODES.map(([value, name]) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={mode === value ? "subtle" : "ghost"}
            aria-pressed={mode === value}
            onClick={() => void switchTo(value)}
          >
            {name()}
          </Button>
        ))}
      </fieldset>
      {mode === "editor" ? (
        <div className="overflow-hidden rounded-lg border border-border">
          {editor ? (
            <EditorToolbar
              editor={editor}
              extra={
                <>
                  <InsertImageButton onFiles={insertPictures} />
                  <EditPictureButton editor={editor} />
                </>
              }
            />
          ) : null}
          <EditorContent editor={editor} className="editor-content min-h-[140px]" />
        </div>
      ) : (
        <HtmlSource
          source={source}
          label={label}
          filled={filled}
          onChange={change}
          onPicture={(picture, file) => void upload(picture, file)}
        />
      )}
    </div>
  );
};
