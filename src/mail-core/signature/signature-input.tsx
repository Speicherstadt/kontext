/** Das Feld für eine Signatur: Umschalter „Editor / HTML“ und darunter, was gewählt ist. */
import { EditorContent } from "@tiptap/react";
import { cn } from "@/lib/cn";
import { pictureSource } from "@/lib/signature-gaps";
import { EditorToolbar } from "@/mail-core/editor-toolbar";
import { InsertImageButton } from "@/mail-core/insert-image";
import { HtmlSource } from "@/mail-core/signature/html-source";
import { EditPictureButton } from "@/mail-core/signature/picture-dialog";
import { usePictureMenu } from "@/mail-core/signature/picture-menu";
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
  const {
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
    label,
  } = signature;
  const { menu, openAt } = usePictureMenu();
  /** Ein Platzhalter im Text öffnet sein Menü; danach ist er ausgewählt, und Strg+V füllt ihn. */
  const openGap = (target: Element) => {
    const element = target.closest(".picture-gap");
    if (!element || !editor) return;
    const at = editor.state.selection.from;
    openAt({
      element,
      onFile: (file) => void fill(pictureSource(element), file),
      focus: () => void editor.chain().focus().setNodeSelection(at).run(),
    });
  };
  return (
    <div className="flex flex-col gap-2">
      {/* biome-ignore lint/a11y/useSemanticElements: auf einem <fieldset> wirkt `segments` nicht */}
      <div
        role="group"
        aria-label={m.signature_mode()}
        className="segments flex w-fit gap-0.5 rounded-[10px] bg-subtle p-1"
      >
        {MODES.map(([value, name]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => void switchTo(value)}
            className={cn(
              "tap-area h-7 rounded-md px-3 text-[13px]",
              mode === value ? "bg-bg font-medium text-fg shadow-sm" : "text-muted hover:text-fg",
            )}
          >
            {name()}
          </button>
        ))}
      </div>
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
          <EditorContent
            editor={editor}
            className="editor-content on-paper min-h-[140px] bg-bg text-fg"
            onClick={(event) => openGap(event.target as Element)}
          />
          {menu}
        </div>
      ) : (
        <HtmlSource
          source={source}
          label={label}
          filled={filled}
          onChange={change}
          onPicture={(picture, file) => void upload(picture, file)}
          onInsert={(files, at) => void insert(files, at)}
          onPasteHtml={(html, at) => void paste(html, at)}
        />
      )}
    </div>
  );
};
