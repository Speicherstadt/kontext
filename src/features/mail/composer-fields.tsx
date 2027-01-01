/** The parts of the composer around the editor: header fields and attachments. */
import { Paperclip, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { optionsOf, Select, type SelectEntry } from "@/components/ui/select";
import type { OutgoingAttachment } from "@/jmap/mail";
import type { EmailAddress } from "@/jmap/types";
import { cn } from "@/lib/cn";
import { formatSize } from "@/lib/format";
import type { Suggestion } from "@/lib/groups";
import { RecipientField } from "@/mail-core/recipient-field";
import { m } from "@/paraglide/messages";
import { getLocale } from "@/paraglide/runtime";

type FieldsProps = {
  /** The addresses one can send from (sender-options.ts). */
  senders: SelectEntry[];
  identityId: string;
  onIdentity: (id: string) => void;
  to: EmailAddress[];
  onTo: (value: EmailAddress[]) => void;
  cc: EmailAddress[];
  onCc: (value: EmailAddress[]) => void;
  bcc: EmailAddress[];
  onBcc: (value: EmailAddress[]) => void;
  showCopies: boolean;
  onShowCopies: () => void;
  replyTo: EmailAddress[];
  onReplyTo: (value: EmailAddress[]) => void;
  showReplyTo: boolean;
  onShowReplyTo: () => void;
  subject: string;
  onSubject: (value: string) => void;
  subjectField: RefObject<HTMLInputElement | null>;
  suggestions: Suggestion[];
  autoFocusTo: boolean;
};

/** The sender: a choice when there are several, else just the address. */
const Sender = ({
  senders,
  identityId,
  onIdentity,
}: Pick<FieldsProps, "senders" | "identityId" | "onIdentity">) => {
  const [only, ...more] = optionsOf(senders);
  if (only && !more.length) {
    return (
      <output
        aria-label={m.mail_from()}
        className="flex min-w-0 flex-1 items-center gap-2 text-[14px]"
      >
        {/* As in Select: the name keeps its room, a long hint is cut first. */}
        <span className={cn("truncate", only.hint && "max-w-[70%] shrink-0")}>{only.label}</span>
        {only.hint ? <span className="min-w-0 truncate text-muted">{only.hint}</span> : null}
      </output>
    );
  }
  return (
    <Select
      aria-label={m.mail_from()}
      value={identityId}
      onValueChange={onIdentity}
      options={senders}
      variant="ghost"
      size="sm"
      showHint
      className="-ml-2.5 w-auto max-w-full flex-initial text-[14px]"
    />
  );
};

const revealClass =
  "tap-area h-7 my-1 shrink-0 text-[13px] pointer-coarse:my-2 text-muted hover:text-fg";

/** To, Cc/Bcc and „Antwort an“, the last two shown when asked for. */
const Recipients = (props: FieldsProps) => {
  const { showCopies, onShowCopies, showReplyTo, onShowReplyTo, suggestions } = props;
  // The button goes away with the click; the focus goes on to the field it brought.
  const [revealed, setRevealed] = useState<"copies" | "replyTo" | null>(null);
  const reveal = (which: "copies" | "replyTo", show: () => void) => () => {
    setRevealed(which);
    show();
  };
  return (
    <>
      <div className="flex items-start gap-2">
        <RecipientField
          label={m.mail_to()}
          value={props.to}
          onChange={props.onTo}
          suggestions={suggestions}
          autoFocus={props.autoFocusTo}
        />
        {!showCopies ? (
          <button type="button" onClick={reveal("copies", onShowCopies)} className={revealClass}>
            {m.mail_cc()} / {m.mail_bcc()}
          </button>
        ) : null}
        {!showReplyTo ? (
          <button
            type="button"
            onClick={reveal("replyTo", onShowReplyTo)}
            // On a phone the address needs the room; it comes with „Cc / Bcc“.
            className={cn(revealClass, !showCopies && "max-md:hidden")}
          >
            {m.mail_reply_to_field()}
          </button>
        ) : null}
      </div>
      {showCopies ? (
        <>
          <RecipientField
            label={m.mail_cc()}
            value={props.cc}
            onChange={props.onCc}
            suggestions={suggestions}
            autoFocus={revealed === "copies"}
          />
          <RecipientField
            label={m.mail_bcc()}
            value={props.bcc}
            onChange={props.onBcc}
            suggestions={suggestions}
          />
        </>
      ) : null}
      {showReplyTo ? (
        <RecipientField
          label={m.mail_reply_to_field()}
          value={props.replyTo}
          onChange={props.onReplyTo}
          suggestions={suggestions}
          autoFocus={revealed === "replyTo"}
        />
      ) : null}
    </>
  );
};

/** From, the recipients and the subject. */
export const ComposerFields = (props: FieldsProps) => (
  <div className="flex flex-col border-b border-border px-3 py-1 text-[13px]">
    <div className="flex h-9 pointer-coarse:h-11 items-center gap-2.5">
      <span className="w-12 shrink-0 text-muted">{m.mail_from()}</span>
      <Sender senders={props.senders} identityId={props.identityId} onIdentity={props.onIdentity} />
    </div>
    <Recipients {...props} />
    <label className="flex h-9 pointer-coarse:h-11 items-center gap-2.5 border-t border-border">
      <span className="w-12 shrink-0 text-muted">{m.mail_subject()}</span>
      <input
        ref={props.subjectField}
        value={props.subject}
        onChange={(e) => props.onSubject(e.target.value)}
        aria-label={m.mail_subject()}
        spellCheck
        lang={getLocale()}
        className="h-8 pointer-coarse:h-10 min-w-0 flex-1 border-0 bg-transparent text-[14px] text-fg outline-none"
      />
    </label>
  </div>
);

/** The attached files, each with a button to remove it. */
export const AttachmentList = ({
  attachments,
  uploading,
  onRemove,
}: {
  attachments: OutgoingAttachment[];
  uploading: number;
  onRemove: (file: OutgoingAttachment) => void;
}) => {
  const list = useRef<HTMLUListElement>(null);
  const newest = attachments.at(-1)?.blobId;
  // Die Liste ist in der Höhe begrenzt, damit dem Text Platz bleibt: Was dazukommt, soll man sehen.
  useEffect(() => {
    if (list.current && (newest || uploading)) list.current.scrollTop = list.current.scrollHeight;
  }, [newest, uploading]);
  return attachments.length > 0 || uploading > 0 ? (
    <ul
      ref={list}
      aria-label={m.mail_attachments()}
      className="m-0 flex shrink-0 list-none flex-wrap gap-2 border-t border-border p-2.5 max-h-20 overflow-y-auto md:max-h-40"
    >
      {attachments.map((file) => (
        <li
          key={file.blobId}
          className="flex items-center gap-2 rounded-lg border border-border py-1 pr-1 pl-2.5 text-[13px]"
        >
          <Paperclip size={14} className="text-muted" />
          <span className="max-w-[200px] truncate">{file.name}</span>
          <span className="text-muted">{formatSize(file.size)}</span>
          <button
            type="button"
            aria-label={m.mail_attachment_remove({ name: file.name })}
            onClick={() => onRemove(file)}
            className="tap-area flex size-6 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
          >
            <X size={12} />
          </button>
        </li>
      ))}
      {uploading > 0 ? (
        <li className="px-2 py-1 text-[13px] text-muted">{m.common_loading()}</li>
      ) : null}
    </ul>
  ) : null;
};
