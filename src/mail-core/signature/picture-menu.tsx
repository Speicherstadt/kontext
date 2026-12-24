/**
 * Das Menü an einem Bild der Signatur: aus der Zwischenablage einfügen oder eine Datei wählen. Es
 * öffnet sich dort, wo das Bild steht, für einen Platzhalter wie für ein vorhandenes Bild.
 */
import { ClipboardPaste, ImageUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MenuContent, MenuItem, MenuLabel, MenuRoot, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { PICTURE_TYPES, pictures } from "@/mail-core/insert-image";
import { m } from "@/paraglide/messages";

export type PictureTarget = {
  /** Woran das Menü hängt. */
  element: Element;
  /** Was über dem Bild zu sagen ist, etwa seine Größe. */
  info?: string;
  onFile: (file: File) => void;
  /** Gibt den Fokus zurück, damit danach auch Strg+V hier landet. */
  focus: () => void;
};

/** Das Bild aus der Zwischenablage; null, wenn keines darin ist. Wirft ohne Erlaubnis. */
const pictureFromClipboard = async (): Promise<File | null> => {
  const items = await navigator.clipboard.read();
  const found = items.flatMap((item) =>
    item.types.filter((type) => PICTURE_TYPES.includes(type)).map((type) => ({ item, type })),
  )[0];
  if (!found) return null;
  return new File([await found.item.getType(found.type)], "", { type: found.type });
};

/** Das erste Bild aus gewählten Dateien; ist keines dabei, sagt es ein Hinweis: Der Dateidialog lässt auch anderes zu, etwa SVG. */
export const usePictureCheck = () => {
  const toast = useToast();
  return (files: FileList | File[] | null): File | null => {
    const [file] = pictures(files);
    if (!file && files?.length) toast.show(m.signature_picture_format(), "error");
    return file ?? null;
  };
};

export const usePictureMenu = () => {
  const toast = useToast();
  const pictureFrom = usePictureCheck();
  const input = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<PictureTarget | null>(null);
  const [at, setAt] = useState<DOMRect | null>(null);
  const [open, setOpen] = useState(false);

  // Der Anker steht fest auf dem Bildschirm; rollt die Seite, geht er mit dem Bild mit. Das Menü zu
  // schließen ginge nicht: Am Handy rollt sie nach dem Antippen oft noch aus.
  useEffect(() => {
    if (!open || !target) return;
    const follow = () => setAt(target.element.getBoundingClientRect());
    document.addEventListener("scroll", follow, true);
    return () => document.removeEventListener("scroll", follow, true);
  }, [open, target]);

  const paste = async () => {
    try {
      const file = await pictureFromClipboard();
      if (file) target?.onFile(file);
      else toast.show(m.signature_clipboard_empty(), "error");
    } catch {
      toast.show(m.signature_clipboard_denied(), "error");
    }
  };

  const menu = (
    <>
      <MenuRoot open={open} onOpenChange={setOpen}>
        <MenuTrigger asChild>
          <span
            aria-hidden="true"
            tabIndex={-1}
            className="pointer-events-none fixed"
            style={{ left: at?.left, top: at?.top, width: at?.width, height: at?.height }}
          />
        </MenuTrigger>
        <MenuContent
          align="start"
          aria-label={m.signature_picture_menu()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            target?.focus();
          }}
        >
          {target?.info ? <MenuLabel>{target.info}</MenuLabel> : null}
          <MenuItem onSelect={() => void paste()}>
            <ClipboardPaste size={16} />
            {m.signature_picture_paste()}
          </MenuItem>
          <MenuItem onSelect={() => input.current?.click()}>
            <ImageUp size={16} />
            {m.signature_picture_file()}
          </MenuItem>
        </MenuContent>
      </MenuRoot>
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES.join(",")}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = pictureFrom(event.target.files);
          if (file) target?.onFile(file);
          event.target.value = "";
        }}
      />
    </>
  );
  return {
    menu,
    openAt: (next: PictureTarget) => {
      setTarget(next);
      setAt(next.element.getBoundingClientRect());
      setOpen(true);
    },
  };
};
