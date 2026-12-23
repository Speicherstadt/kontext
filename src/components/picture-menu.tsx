/**
 * Das Menü beim Rechtsklick auf ein Bild (Foto im Chat, Bild im Anhang): kopieren und
 * herunterladen, darunter, was der Ort sonst anbietet. Es ersetzt das Menü des Browsers, das mit
 * Umschalt+Rechtsklick bleibt (context-menu.tsx).
 */
import { Download, Images } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { ContextMenu } from "@/components/ui/context-menu";
import { MenuItem, MenuSeparator } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { copyPicture } from "@/lib/copy-picture";
import { m } from "@/paraglide/messages";

const useCopyPicture = () => {
  const toast = useToast();
  return (url: string) =>
    copyPicture(url)
      .then(() => toast.show(m.picture_copied()))
      .catch((error: Error) => toast.show(m.common_error({ message: error.message }), "error"));
};

export const PictureMenu = ({
  name,
  url,
  onDownload,
  more,
  children,
}: {
  name: string;
  /** Das Original; ohne (noch nicht entschlüsselt oder geladen) bleibt das Menü des Browsers. */
  url: string | undefined;
  onDownload: () => void;
  /** Weitere Einträge des Ortes, etwa die Aktionen der Nachricht. */
  more?: ReactNode;
  children: ReactElement;
}) => {
  const copy = useCopyPicture();
  const items = url ? (
    <>
      <MenuItem onSelect={() => void copy(url)}>
        <Images size={16} /> {m.picture_copy()}
      </MenuItem>
      <MenuItem onSelect={onDownload}>
        <Download size={16} /> {m.chat_download()}
      </MenuItem>
      {more ? (
        <>
          <MenuSeparator />
          {more}
        </>
      ) : null}
    </>
  ) : null;
  return (
    <ContextMenu label={m.picture_menu({ name })} menu={items}>
      {children}
    </ContextMenu>
  );
};
