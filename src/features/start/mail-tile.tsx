/** Eine Mail als Zeile, ab `md` mit Vorschau: „Neue Mails“ und „Mir zugewiesen“. */
import { Link } from "@tanstack/react-router";
import { LockKeyhole, Paperclip } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { isFlagged, isUnread } from "@/jmap/mail";
import { categoriesOn } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { listDate } from "@/lib/format";
import type { InboxMail } from "@/lib/notifications";
import { encryptedPreview } from "@/lib/pgp-mail";
import type { Picture } from "@/lib/photo";
import { rowFace } from "@/lib/row-face";
import { useShownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import { CategoryChips } from "../categories/category-chips";
import { useCategoryMap } from "../categories/queries";
import { FlagMark, MailboxBadge, Sender } from "../mail/message-row-parts";
import { usePictureOf } from "../photos/queries";
import { ROW, RowEnd, RowIcon, RowMain, RowName, RowText, RowTime } from "./tile-row";

/** `folder`: die Ordner-ID, in der sie liegt, oder „inbox“. */
export type StartMail = InboxMail & { folder: string };

/** „info@“: Die Domain ist die eigene; ganz steht die Adresse im Hinweis. */
const mailboxShort = (address: string) => address.slice(0, address.lastIndexOf("@") + 1) || address;

const MailRow = ({ mail, picture }: { mail: StartMail; picture: Picture }) => {
  const { accountId, email, label, folder } = mail;
  const unread = isUnread(email);
  const subject = useShownSubject(email);
  const categories = categoriesOn(email.keywords, useCategoryMap()[accountId] ?? []);
  const encrypted = encryptedPreview(email.preview, email["header:Content-Type"]);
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
          <RowName className={cn(unread && "font-semibold")}>
            <Sender who={name} unread={unread} />
          </RowName>
          <RowMain className="flex items-center gap-1.5 overflow-hidden md:items-baseline md:gap-2">
            {encrypted ? (
              <LockKeyhole
                size={12}
                role="img"
                aria-label={m.pgp_encrypted()}
                className="shrink-0 text-accent-ink md:self-center"
              />
            ) : null}
            {/* Am Handy behält der Betreff fast die halbe Zeile, davor kürzen sich die Abzeichen. Ab
                `md` folgt die Vorschau; bleibt für sie kein Wort Platz, bricht sie um und
                verschwindet, statt als ein halber Buchstabe dazustehen. */}
            <span className="contents md:flex md:h-5 md:min-w-[45%] md:flex-1 md:flex-wrap md:items-baseline lg:min-w-[55%] md:gap-x-2 md:overflow-hidden md:leading-5">
              <span
                className={cn(
                  "min-w-[45%] flex-1 truncate md:max-w-full md:min-w-0 md:flex-initial",
                  unread && "font-semibold",
                )}
              >
                {subject || m.mail_no_subject()}
              </span>
              <span className="hidden min-w-16 flex-1 truncate text-[13px] text-muted md:block">
                {encrypted ? null : email.preview}
              </span>
            </span>
            <span className="contents md:flex md:min-w-0 md:items-center md:gap-2 md:self-center">
              {label ? <MailboxBadge label={mailboxShort(label)} title={label} /> : null}
              <CategoryChips categories={categories} max={1} />
            </span>
          </RowMain>
          <RowEnd>
            {isFlagged(email) ? <FlagMark className="md:self-center" /> : null}
            {email.hasAttachment && !encrypted ? (
              <Paperclip
                size={12}
                aria-label={m.mail_attachments()}
                className="hidden shrink-0 text-muted md:block md:self-center"
              />
            ) : null}
            <RowTime>{listDate(email.receivedAt, new Date())}</RowTime>
          </RowEnd>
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
