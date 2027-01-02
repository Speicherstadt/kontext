/** The parts of a mail's line in the list (message-row.tsx): the box to pick, the top line, the marks. */
import {
  AlarmClock,
  AtSign,
  CalendarClock,
  CornerUpLeft,
  Flag,
  ListChecks,
  LockKeyhole,
  Paperclip,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Highlighted } from "@/components/highlighted";
import { Avatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip } from "@/components/ui/tooltip";
import { isFlagged } from "@/jmap/mail";
import type { Category } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { listDate } from "@/lib/format";
import { encryptedPreview } from "@/lib/pgp-mail";
import type { Picture } from "@/lib/photo";
import { sendTimeLabel } from "@/lib/schedule";
import { m } from "@/paraglide/messages";
import { CategoryChips } from "../categories/category-chips";
import { ExternalMark } from "./external-mark";
import { FirstContactMark } from "./first-contact-mark";
import type { Row } from "./list-frame";
import { NotesMark } from "./notes";
import { OverdueMark } from "./overdue";
import type { Answer, Group } from "./use-thread-info";

/**
 * Its own column the height of the line, beside the link: a click a bit off the box still picks and
 * never opens the mail. It shows the picture until the box is wanted: with the mouse only over this
 * column, so the pictures stay put while the mouse moves through the list.
 */
export const PickColumn = ({
  boxShown,
  selected,
  subject,
  face,
  onPick,
}: {
  boxShown: boolean;
  selected: boolean;
  subject: string | null;
  face: { name: string } & Picture;
  onPick: (shift: boolean) => void;
}) => (
  // A click on the box itself bubbles here too; a label would not hand on a Shift-click
  // beside the box to it.
  // biome-ignore lint/a11y/noStaticElementInteractions: the checkbox inside is the control
  // biome-ignore lint/a11y/useKeyWithClickEvents: Space on the checkbox clicks it, which bubbles here
  <div
    onClick={(event) => onPick(event.shiftKey)}
    className="group/pick relative w-10 shrink-0 cursor-pointer pt-3 pl-2"
  >
    {boxShown ? null : (
      <Avatar
        {...face}
        size={28}
        // Not in the way of a click: the box below it takes it, the column the rest.
        className="pointer-events-none absolute top-3 left-2 group-hover/pick:opacity-0 group-has-[:focus-visible]:opacity-0"
      />
    )}
    <Checkbox
      checked={selected}
      readOnly
      aria-label={m.mail_select({ subject: subject || m.mail_no_subject() })}
      className={cn(
        // In the middle of the picture's place.
        "mt-1.5 ml-1.5 block size-4",
        // Under the picture, still there for the keyboard; shown on hover of the column and on focus.
        !boxShown &&
          "opacity-0 group-hover/pick:opacity-100 group-has-[:focus-visible]:opacity-100",
      )}
    />
  </div>
);

/** Der Absender, bei einer ungelesenen Mail mit dem Punkt davor. */
export const Sender = ({
  who,
  unread,
  highlight,
}: {
  who: string;
  unread: boolean;
  highlight?: Row["highlight"];
}) => (
  <>
    {unread ? (
      <>
        {/* Erzwungene Farben verwerfen den Akzent; eine Farbe des Systems hält den Punkt sichtbar. */}
        <span
          aria-hidden="true"
          className="mr-1.5 mb-px inline-block size-1.5 rounded-full bg-accent align-middle forced-colors:bg-[CanvasText]"
        />
        <span className="sr-only">{m.mail_filter_unread()}, </span>
      </>
    ) : null}
    <Highlighted text={who || "—"} terms={highlight} />
  </>
);

export const FlagMark = ({ className }: { className?: string }) => (
  <Flag
    size={12}
    className={cn("shrink-0 fill-flag-ink text-flag-ink", className)}
    aria-label={m.mail_flagged()}
  />
);

/** Who, how many in the conversation, whose task it is in the team, the flag and the date. */
export const TopLine = ({
  row,
  who,
  unread,
  group,
  assignment,
}: {
  row: Row;
  who: string;
  unread: boolean;
  group?: Group;
  /** Wem die Mail zugewiesen ist: hier statt unter den Abzeichen, wo volle Zeilen es abschnitten. */
  assignment?: ReactNode;
}) => (
  <span className="flex items-baseline gap-2">
    <span className={cn("min-w-0 truncate", unread && "font-semibold")}>
      <Sender who={who} unread={unread} highlight={row.highlight} />
      {group && group.count > 1 ? (
        <span className="sr-only">, {m.mail_thread_count({ count: group.count })}</span>
      ) : null}
    </span>
    {/* Neben den Namen, nicht darin: Kürzen Abzeichen und Flagge sie, bleibt die Zahl stehen. */}
    {group && group.count > 1 ? (
      <span aria-hidden="true" className="-ml-0.5 shrink-0 font-mono text-[12px] text-muted">
        {group.count}
      </span>
    ) : null}
    {assignment}
    {isFlagged(row.email) ? <FlagMark className="ml-auto" /> : null}
    <span
      className={cn(
        "shrink-0 font-mono text-[12px] text-muted",
        !isFlagged(row.email) && "ml-auto",
      )}
    >
      {listDate(row.email.receivedAt, new Date())}
    </span>
  </span>
);

const PILL =
  "inline-flex h-[18px] shrink-0 items-center gap-1 rounded-full px-1.5 text-[11px] font-medium";

/**
 * Ein Abzeichen mit Adresse. Ein Grid, keine Flexbox: Seine letzte Spalte schrumpft bis auf die
 * Mindestbreite, die sie bekommt, das Abzeichen in der Zeile nicht weiter. Eine Flexbox zählte die
 * ganze Adresse als Mindestbreite und schrumpfte nie, mit `min-w-0` dagegen bis auf nichts.
 */
const BADGE =
  "grid items-center gap-1 rounded-md bg-subtle px-1.5 text-[11px] font-medium text-muted";

/**
 * Die eigene Adresse, an die eine Mail ging, wenn es nicht die Hauptadresse des Postfachs ist. Wird
 * es eng, kürzt sich zuerst der Name vor dem @, die Domain erst danach: Sie unterscheidet die
 * Adressen.
 */
export const AddressedBadge = ({ address }: { address: string }) => {
  const at = address.lastIndexOf("@");
  return (
    // Im Link der Zeile: Der Hinweis erscheint beim Darüberfahren, ein Screenreader liest den Satz.
    <Tooltip label={m.mail_sent_to_address({ address })}>
      <span className={cn(BADGE, "grid-cols-[auto_minmax(2.5rem,max-content)]")}>
        <AtSign size={12} aria-hidden="true" />
        <span aria-hidden="true" className="flex min-w-0">
          {/* Weicht fast allein: Die Domain schrumpft erst, wenn vom Namen „…“ bleibt. */}
          <span className="min-w-3 shrink-[999] truncate">{address.slice(0, at)}</span>
          <span className="min-w-3 truncate">{address.slice(at)}</span>
        </span>
        <span className="sr-only">{m.mail_sent_to_address({ address })}</span>
      </span>
    </Tooltip>
  );
};

/**
 * Das Abzeichen des Postfachs in einer gemeinsamen Liste. Der Name bis zum @ bleibt immer: Er
 * unterscheidet info@ von rechnung@, neben einer Aufgabe bleibt so mehr als das Symbol.
 */
export const MailboxBadge = ({ label, title }: { label: string; title: string }) => {
  const at = label.lastIndexOf("@") + 1;
  return (
    <Tooltip label={title}>
      <span
        className={cn(
          BADGE,
          // Ohne Domain („info@“ auf der Startseite) bliebe hinter dem @ eine Lücke.
          at === label.length
            ? "grid-cols-[auto_auto_auto]"
            : "grid-cols-[auto_auto_minmax(1rem,max-content)]",
        )}
      >
        <Users size={12} aria-hidden="true" />
        {/* Beide Teile in einem Element, damit die Adresse am Stück im DOM steht; als Subgrid
            behalten sie die Spalten des Abzeichens. */}
        <span aria-hidden="true" className="col-span-2 grid grid-cols-subgrid">
          <span className="whitespace-nowrap">{label.slice(0, at)}</span>
          {/* Direkt hinter dem @, ohne Abstand. */}
          <span className="-ml-1 truncate">{label.slice(at)}</span>
        </span>
        <span className="sr-only">{title}</span>
      </span>
    </Tooltip>
  );
};

/** Where it is and whose: the folder (search) and the account's badge (combined lists). */
const Place = ({ row }: { row: Row }) => (
  <>
    {row.folder ? (
      <span className="shrink-0 rounded-md border border-border px-1.5 text-[11px] text-muted">
        {row.folder}
      </span>
    ) : null}
    {row.account?.label ? (
      <MailboxBadge label={row.account.label} title={row.account.title ?? row.account.label} />
    ) : null}
  </>
);

/** Held to go out later, or on Wiedervorlage. */
const Timing = ({ sendAt, snoozedUntil }: Pick<Row, "sendAt" | "snoozedUntil">) => (
  <>
    {sendAt ? (
      <span className={cn(PILL, "bg-warn/10 text-warn")}>
        <CalendarClock size={12} aria-hidden="true" />
        {Date.parse(sendAt) <= Date.now()
          ? m.mail_delivery_on_its_way()
          : m.mail_scheduled_at({ when: sendTimeLabel(new Date(sendAt)) })}
      </span>
    ) : null}
    {snoozedUntil ? (
      <span className={cn(PILL, "bg-accent/10 text-accent-ink")}>
        <AlarmClock size={12} aria-hidden="true" />
        {Date.parse(snoozedUntil) <= Date.now()
          ? m.mail_snoozed_soon()
          : m.mail_snoozed_until({ when: sendTimeLabel(new Date(snoozedUntil)) })}
      </span>
    ) : null}
  </>
);

/** Answered, and in a shared mailbox by whom. */
const Answered = ({ answer, shared }: { answer?: Answer; shared: boolean }) => (
  <span
    title={
      answer
        ? m.mail_answered_by({ name: answer.name, when: listDate(answer.at, new Date()) })
        : m.mail_answered()
    }
    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted"
  >
    <CornerUpLeft size={12} aria-label={m.mail_answered()} />
    {shared && answer ? `${answer.name.split(" ")[0]} · ${listDate(answer.at, new Date())}` : null}
  </span>
);

/** The preview, or for an encrypted mail the lock and, once opened here, its real start. */
const Preview = ({ row, openedPreview }: { row: Row; openedPreview?: string | null }) => {
  const { email, highlight } = row;
  if (encryptedPreview(email.preview, email["header:Content-Type"]))
    return (
      <>
        <span className="flex shrink-0 items-center gap-1 text-accent-ink">
          <LockKeyhole size={12} aria-hidden="true" /> {m.pgp_encrypted()}
        </span>
        {openedPreview ? <span className="min-w-0 flex-1 truncate">{openedPreview}</span> : null}
      </>
    );
  return (
    <>
      {email.hasAttachment ? (
        <Paperclip size={12} className="shrink-0" aria-label={m.mail_attachments()} />
      ) : null}
      {/* Füllt, was frei ist (Basis 0), aber nie weniger als ein kurzes Wort: Wird die Zeile zu
          voll, kürzen sich davor erst die Abzeichen mit Adresse und die Kategorien; was dann noch
          fehlt, schneidet die Zeile hinten ab. */}
      <span className="min-w-10 flex-1 truncate">
        <Highlighted text={email.preview} terms={highlight} />
      </span>
    </>
  );
};

/** The third line: the sender's marks, timing, place, answered, task, categories and the preview. */
export const MarksLine = ({
  row,
  readers,
  answer,
  shared,
  noted = false,
  overdue = 0,
  addressedTo,
  firstContact,
  hasTask,
  categories,
  openedPreview,
}: {
  row: Row;
  /** Who is at the mail right now (readers.tsx). */
  readers?: ReactNode;
  answer?: Answer;
  shared: boolean;
  /** It has an internal note (notes.tsx). */
  noted?: boolean;
  /** Open for more than this many working days (overdue.tsx). */
  overdue?: number;
  addressedTo?: string | null;
  firstContact?: boolean;
  hasTask: boolean;
  categories: Category[];
  openedPreview?: string | null;
}) => (
  // Never wider than the row: what does not fit is cut here, not drawn over the date's column.
  <span className="flex min-w-0 items-center gap-1.5 overflow-hidden text-[13px] text-muted">
    {/* Zuerst: Eine Warnung zum Absender darf nicht das sein, was abgeschnitten wird. */}
    <ExternalMark
      from={row.email.from?.[0]}
      authenticationResults={row.email["header:Authentication-Results:asText:all"]}
      symbolOnly
    />
    {readers}
    {overdue ? <OverdueMark days={overdue} /> : null}
    {firstContact ? <FirstContactMark /> : null}
    {/* Vor dem Postfach: In „Alle Geplanten“ und „Alle Wiedervorlagen“ ist die Zeit das Wichtigste. */}
    <Timing sendAt={row.sendAt} snoozedUntil={row.snoozedUntil} />
    <Place row={row} />
    {addressedTo ? <AddressedBadge address={addressedTo} /> : null}
    {row.email.keywords.$answered ? <Answered answer={answer} shared={shared} /> : null}
    {hasTask ? (
      <span className={cn(PILL, "bg-accent/10 text-accent-ink")}>
        <ListChecks size={12} aria-hidden="true" />
        {m.tasks_from_mail()}
      </span>
    ) : null}
    {row.inAttachment ? (
      <span className={cn(PILL, "bg-accent/10 text-accent-ink")}>
        <Paperclip size={12} aria-hidden="true" />
        {m.search_in_attachment()}
      </span>
    ) : null}
    {noted ? <NotesMark /> : null}
    <CategoryChips categories={categories} max={2} />
    <Preview row={row} openedPreview={openedPreview} />
  </span>
);
