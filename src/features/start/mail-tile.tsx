/** Eine Mail als Zeile, wie in der Mailliste ohne Vorschau: „Neue Mails“ und „Mir zugewiesen“. */
import { Link } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { isFlagged, isUnread } from "@/jmap/mail";
import { categoriesOn } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { InboxMail } from "@/lib/notifications";
import { encryptedPreview } from "@/lib/pgp-mail";
import type { Picture } from "@/lib/photo";
import { rowFace } from "@/lib/row-face";
import { useShownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { CategoryChips } from "../categories/category-chips";
import { useCategoryMap } from "../categories/queries";
import { MailboxBadge, TopLine } from "../mail/message-row-parts";
import { usePictureOf } from "../photos/queries";
import { ROW, RowIcon, RowText } from "./tile";

/** `folder`: die Ordner-ID, in der sie liegt, oder „inbox“. */
export type StartMail = InboxMail & { folder: string };

/** „info@“: Die Domain ist die eigene; ganz steht die Adresse im Hinweis. */
const mailboxShort = (address: string) => address.slice(0, address.lastIndexOf("@") + 1) || address;

const MailRow = ({ mail, picture }: { mail: StartMail; picture: Picture }) => {
  const { accountId, email, label, folder } = mail;
  const unread = isUnread(email);
  const subject = useShownSubject(email);
  const categories = categoriesOn(email.keywords, useCategoryMap()[accountId] ?? []);
  const { name } = rowFace(email, { showRecipient: false });
  return (
    <li>
      <Link
        to="/mail/$accountId/$mailboxId"
        params={{ accountId, mailboxId: folder }}
        search={{ email: email.id }}
        className={cn(ROW, isFlagged(email) && "bg-flag hover:bg-flag-strong")}
      >
        <RowIcon>
          <Avatar name={name} {...picture} size={28} />
        </RowIcon>
        <RowText>
          <TopLine row={{ email }} who={name} unread={unread} />
          <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
            {encryptedPreview(email.preview, email["header:Content-Type"]) ? (
              <LockKeyhole
                size={12}
                role="img"
                aria-label={m.pgp_encrypted()}
                className="shrink-0 text-accent-ink"
              />
            ) : null}
            {/* Der Betreff behält fast die halbe Zeile, davor kürzen sich die Abzeichen. */}
            <span className={cn("min-w-[45%] flex-1 truncate", unread && "font-semibold")}>
              {subject || m.mail_no_subject()}
            </span>
            {label ? <MailboxBadge label={mailboxShort(label)} title={label} /> : null}
            <CategoryChips categories={categories} max={1} />
          </span>
        </RowText>
      </Link>
    </li>
  );
};

export const MailRows = ({ mails }: { mails: StartMail[] }) => {
  // Einmal für die ganze Kachel, wie in der Mailliste.
  const pictureOf = usePictureOf();
  return mails.map((mail) => (
    <MailRow
      key={`${mail.accountId}/${mail.email.id}`}
      mail={mail}
      picture={pictureOf(rowFace(mail.email, { showRecipient: false }).photo)}
    />
  ));
};
