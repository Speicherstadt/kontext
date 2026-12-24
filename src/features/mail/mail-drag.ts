/**
 * Drag and drop of mails from the list onto a folder or a mailbox in the sidebar. The drag carries
 * the mail and where it comes from; dropping moves it like "Verschieben nach …" does, also into
 * another mailbox. On a phone there is no dragging, the menu does the same. Files (.eml) dropped
 * onto a folder are imported into it (eml-import.tsx). Dropped outside the browser, on the desktop
 * or in a folder of the file manager, the mail becomes the file "<Betreff>.eml".
 */
import { useNavigate } from "@tanstack/react-router";
import { type DragEvent, useState } from "react";
import { useSession } from "@/auth/session";
import { useToast } from "@/components/ui/toast";
import { fillTemplate } from "@/jmap/client";
import type { EmailSummary } from "@/jmap/types";
import { emlName } from "@/lib/compose";
import { useMailActions } from "@/mail-core/actions";
import { m } from "@/paraglide/messages";
import { useEmlImport } from "./eml-import";
import { useMovedNotice } from "./moved-notice";
import { useSayMove } from "./undo";

const TYPE = "application/x-kontext-mail";

export type DraggedMail = { accountId: string; from: string; email: EmailSummary };

const EML = "message/rfc822";

/**
 * Chromiums „DownloadURL“ („<Typ>:<Name>:<absolute URL>“): Außerhalb des Browsers abgelegt, lädt
 * er die URL mit dem Cookie der Sitzung und schreibt die Datei, aber nur unter Windows und macOS
 * (Chromium: content/browser/renderer_host/data_transfer_util.cc `ParseDownloadMetadata`,
 * content/browser/web_contents/web_contents_view_aura.cc `PrepareDragForDownload`). Andere Browser
 * ignorieren den Eintrag. Der Name enthält keinen Doppelpunkt (lib/compose.ts).
 */
export const emlDownload = (template: string, { accountId, email }: DraggedMail) => {
  if (!email.blobId) return undefined;
  const name = emlName(email.subject);
  return `${EML}:${name}:${fillTemplate(template, { accountId, blobId: email.blobId, name, type: EML })}`;
};

/** Beginnt das Ziehen einer Zeile: die Mail für die Ordner hier, die Datei für außerhalb. */
export const useStartMailDrag = () => {
  // Der Drag muss noch während „dragstart“ gefüllt werden, darum kommt die Sitzung aus dem Cache.
  // Die Demo beantwortet Downloads in der Seite (demo/install.ts); der Browser selbst fände nichts.
  const session = useSession().data;
  const template = import.meta.env.MODE === "demo" ? undefined : session?.downloadUrl;
  return (event: DragEvent, mail: DraggedMail) => {
    event.dataTransfer.setData(TYPE, JSON.stringify(mail));
    const file = template && emlDownload(template, mail);
    if (file) event.dataTransfer.setData("DownloadURL", file);
    // „copy“ für das Ablegen außerhalb des Browsers, „move“ für die Ordner hier.
    event.dataTransfer.effectAllowed = "copyMove";
  };
};

/** Ob gerade eine Mail gezogen wird; ihr Inhalt ist erst beim Ablegen lesbar. */
export const dragsMail = (event: DragEvent) => event.dataTransfer.types.includes(TYPE);

const readMailDrag = (event: DragEvent): DraggedMail | undefined => {
  const data = event.dataTransfer.getData(TYPE);
  return data ? (JSON.parse(data) as DraggedMail) : undefined;
};

type Target = { accountId: string; mailboxId: string };

/**
 * Props that make an element a drop target. While a mail is over it, it carries `data-drop-over`
 * for the highlight.
 */
export const useMailDrop = () => {
  const { moveTo } = useMailActions();
  const sayMove = useSayMove();
  const importEml = useEmlImport();
  const toast = useToast();
  const movedNotice = useMovedNotice();
  const navigate = useNavigate();
  const [over, setOver] = useState<string | null>(null);

  const drop = async (mail: DraggedMail, target: Target, name: string) => {
    if (mail.accountId === target.accountId && mail.from === target.mailboxId) return;
    // The moved mail may be the open one; it is gone from here, so the pane closes.
    void navigate({
      to: ".",
      search: (prev) =>
        prev.email === mail.email.id ? { ...prev, email: undefined, account: undefined } : prev,
    });
    try {
      const move = await moveTo(mail.accountId, [mail.email], mail.from, target);
      sayMove(movedNotice(mail.accountId, target.accountId, name), move);
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    }
  };

  return (target: Target, name: string) => {
    const key = `${target.accountId}/${target.mailboxId}`;
    return {
      "data-drop-over": over === key ? "" : undefined,
      onDragOver: (event: DragEvent) => {
        const types = event.dataTransfer.types;
        const isFile = types.includes("Files");
        if (!types.includes(TYPE) && !isFile) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = isFile ? "copy" : "move";
        setOver(key);
      },
      onDragLeave: () => setOver((current) => (current === key ? null : current)),
      onDrop: (event: DragEvent) => {
        setOver(null);
        if (event.dataTransfer.files.length) {
          event.preventDefault();
          void importEml(target, [...event.dataTransfer.files]);
          return;
        }
        const mail = readMailDrag(event);
        if (!mail) return;
        event.preventDefault();
        void drop(mail, target, name);
      },
    };
  };
};
