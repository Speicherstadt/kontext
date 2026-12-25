/** Das ausgewählte Bild der Signatur bearbeiten: Alternativtext, Breite und Link. */
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { ImageUpscale } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/tooltip";
import { m } from "@/paraglide/messages";

type Picture = { alt: string; width: string; link: string };

const pictureOf = (editor: Editor): Picture => {
  const { alt, width } = editor.getAttributes("image");
  const { href } = editor.getAttributes("link");
  return { alt: alt ?? "", width: width ? String(width) : "", link: href ?? "" };
};

const isAddress = (link: string) => /^(https?:\/\/|mailto:|tel:)\S+$/i.test(link);

const apply = (editor: Editor, { alt, width, link }: Picture) => {
  const { from } = editor.state.selection;
  const chain = editor
    .chain()
    .focus()
    .updateAttributes("image", { alt, width: Number(width) || null, height: null })
    // Neue Attribute ersetzen das Bild, und die Auswahl fiele auf den Text davor.
    .setNodeSelection(from);
  (link ? chain.setLink({ href: link }) : chain.unsetLink()).run();
};

const PictureDialog = ({ editor, onClose }: { editor: Editor; onClose: () => void }) => {
  const [picture, setPicture] = useState(() => pictureOf(editor));
  const link = picture.link.trim();
  const invalid = link !== "" && !isAddress(link);
  const change = (part: Partial<Picture>) => setPicture({ ...picture, ...part });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Der Dialog liegt im Formular der Einstellungen: Es soll nicht mit abgeschickt werden.
    event.stopPropagation();
    if (invalid) return;
    apply(editor, { ...picture, alt: picture.alt.trim(), link });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={m.signature_picture_edit()}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label={m.signature_picture_alt()} hint={m.signature_picture_alt_hint()}>
          <Input value={picture.alt} onChange={(event) => change({ alt: event.target.value })} />
        </Field>
        <Field label={m.signature_picture_width()}>
          <Input
            type="number"
            min={16}
            max={1200}
            value={picture.width}
            onChange={(event) => change({ width: event.target.value })}
          />
        </Field>
        <Field
          label={m.signature_picture_link()}
          error={invalid ? m.signature_picture_link_invalid() : undefined}
        >
          <Input
            type="text"
            inputMode="url"
            value={picture.link}
            onChange={(event) => change({ link: event.target.value })}
          />
        </Field>
        <DialogActions>
          <Button type="button" variant="ghost" onClick={onClose}>
            {m.common_cancel()}
          </Button>
          <Button type="submit" variant="primary" disabled={invalid}>
            {m.signature_picture_apply()}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

/** Der Knopf der Leiste; bedienbar, solange ein Bild ausgewählt ist. */
export const EditPictureButton = ({ editor }: { editor: Editor }) => {
  const [open, setOpen] = useState(false);
  const selected = useEditorState({
    editor,
    selector: ({ editor: current }) => current.isActive("image"),
  });
  return (
    <>
      <Tooltip label={m.signature_picture_edit()}>
        <button
          type="button"
          aria-label={m.signature_picture_edit()}
          disabled={!selected}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setOpen(true)}
          className="tap-area flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg disabled:opacity-40"
        >
          <ImageUpscale size={16} />
        </button>
      </Tooltip>
      {open ? <PictureDialog editor={editor} onClose={() => setOpen(false)} /> : null}
    </>
  );
};
