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
import { useOfferUndo } from "./undo";

const TYPE = "application/x-kontext-mail";

export type DraggedMail = { accountId: string; from: string; email: EmailSummary };

const EML = "message/rfc822";

/**
 * Chromium's "DownloadURL" ("<type>:<name>:<absolute URL>"): dropped outside the browser, it
 * fetches the URL with the session's cookie and writes the file. Firefox and Safari have no way
 * for a page to drag a file out and ignore it. The name carries no colon (lib/compose.ts).
 */
export const emlDownload = (template: string, { accountId, email }: DraggedMail) => {
  if (!email.blobId) return undefined;
  const name = emlName(email.subject);
  return `${EML}:${name}:${fillTemplate(template, { accountId, blobId: email.blobId, name, type: EML })}`;
};

/** Starts the drag of a row: the mail for the folders here, the file for outside the browser. */
export const useStartMailDrag = () => {
  // The drag has to be filled while "dragstart" runs, so the session is read from the cache. The
  // demo answers downloads in the page (demo/install.ts), where the browser's own fetch finds none.
  const session = useSession().data;
  const template = import.meta.env.MODE === "demo" ? undefined : session?.downloadUrl;
  return (event: DragEvent, mail: DraggedMail) => {
    event.dataTransfer.setData(TYPE, JSON.stringify(mail));
    const file = template && emlDownload(template, mail);
    if (file) event.dataTransfer.setData("DownloadURL", file);
    // "copy" for the file manager, which takes no "move" from a page.
    event.dataTransfer.effectAllowed = "copyMove";
  };
};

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
  const offerUndo = useOfferUndo();
  const importEml = useEmlImport();
  const toast = useToast();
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
      // Into another mailbox (a copy, no way back) the notice comes without "Rückgängig".
      if (move) offerUndo(m.mail_moved({ folder: name }), [move]);
      else toast.show(m.mail_moved({ folder: name }));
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
