/**
 * The composer's action bar: the tools for the mail on the left, what ends writing on the right,
 * "Senden" last – where the eye ends up after writing. In the row stands what most mails need;
 * receipts and the reminder are in "Weitere Aktionen" (composer-switches.tsx). Attach and
 * "Vertraulich" carry their names where all of it fits; where the pane is narrow (a phone, or beside
 * folders and list) the other switches and "Als Entwurf speichern" move into the menu, too.
 *
 * The widths at which things change leave room for the longest row in German, with the button of
 * Dokumente and "Unterschreiben"; e2e/composer-width.spec.ts holds them to it.
 */
import { KeyRound, Paperclip, Search, Send, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { ComposerChoices } from "./composer-choices";
import { AutosaveNote, SaveDraftButton } from "./composer-draft-tools";
import {
  focusMore,
  MoreMenus,
  NAMED,
  SwitchButtons,
  type SwitchProps,
  togglesOf,
} from "./composer-switches";
import { SendLater } from "./send-later";

type Props = SwitchProps & {
  /** What happens to whom when sent confidentially. */
  encryptNote: string;
  /** Recipients without a key, while it is not chosen yet how they get the mail (link-choice.ts). */
  linkChoice: LinkChoice | null;
  /** How long the links of "Vertraulich senden" stay; null when no one gets a link. */
  linkDays: number | null;
  onLinkDays: (days: number) => void;
  sending: boolean;
  canSend: boolean;
  onSendLater: (at: Date) => void;
  savedAt: Date | null;
  onAttach: (files: FileList | null) => void;
  /** Further ways to attach, beside the file picker (from Dokumente). */
  attachMore?: ReactNode;
  onSaveDraft: () => void;
  onDiscard: () => void;
};

export type LinkChoice = {
  missing: string[];
  finding: boolean;
  onFind: () => void;
  onLink: () => void;
  onPlain: () => void;
};

/** Once `busy` is over and has taken the focused button away (or locked it), the focus goes on. */
const useFocusAfter = (busy: boolean, focus: () => void) => {
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !busy && document.activeElement === document.body) focus();
    was.current = busy;
  });
};

/** No key for some recipients: what to do is asked, never decided for one (#402). */
const LinkChoiceNote = ({ choice }: { choice: LinkChoice }) => {
  const find = useRef<HTMLButtonElement>(null);
  // Nothing found.
  useFocusAfter(choice.finding, () => find.current?.focus());
  return (
    <div
      role="status"
      className="flex flex-col gap-2.5 rounded-[10px] border border-border bg-subtle p-3"
    >
      <div className="flex items-start gap-2.5">
        <KeyRound size={16} className="mt-px shrink-0 text-muted" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="break-words text-[13px] font-medium">
            {m.secure_missing_key({ names: choice.missing.join(", ") })}
          </span>
          <span className="text-[12px] text-muted">{m.secure_missing_key_hint()}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pl-7">
        <Button type="button" variant="outline" size="sm" onClick={choice.onLink}>
          {m.secure_choose_link()}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={choice.onPlain}>
          {m.secure_choose_plain()}
        </Button>
        <Button
          ref={find}
          type="button"
          variant="ghost"
          size="sm"
          className="text-accent"
          disabled={choice.finding}
          onClick={choice.onFind}
        >
          <Search size={14} aria-hidden="true" />
          {choice.finding ? m.secure_finding_key() : m.secure_find_key()}
        </Button>
      </div>
    </div>
  );
};

const signNote = (signWith: "smime" | "pgp") =>
  signWith === "smime" ? m.sign_on_smime() : m.sign_on_pgp();

const DiscardButton = ({ onDiscard }: { onDiscard: () => void }) => (
  <Button
    variant="ghost"
    size="icon"
    aria-label={m.mail_discard()}
    title={m.mail_discard()}
    tooltipSide="top"
    onClick={onDiscard}
  >
    <Trash2 size={16} />
  </Button>
);

/** Below the bar: what signing or encrypting does to whom, why not, or what is still to choose. */
const StatusLines = ({
  encrypt,
  encryptBlocked,
  encryptNote,
  linkChoice,
  sign,
  signWith,
}: Props) => (
  <>
    {!encrypt && sign && signWith ? (
      <p role="status" className="m-0 truncate text-[12px] text-accent">
        {signNote(signWith)}
      </p>
    ) : null}
    {encrypt && !encryptBlocked && linkChoice ? (
      <LinkChoiceNote choice={linkChoice} />
    ) : encrypt ? (
      // A line of its own below the buttons, so what happens (or why not) stays in sight.
      <p
        role="status"
        className={cn("m-0 text-[12px]", encryptBlocked ? "text-warn" : "text-accent")}
      >
        {encryptBlocked ?? `${encryptNote} ${m.pgp_send_draft_hint()}`}
      </p>
    ) : null}
  </>
);

/** "Senden" and "Später senden"; held back while it is not chosen how recipients without a key get it. */
const SendButtons = ({ sending, canSend, encrypt, linkChoice, onSendLater }: Props) => {
  const disabled = sending || !canSend || Boolean(encrypt && linkChoice);
  const submit = useRef<HTMLButtonElement>(null);
  // Sending failed.
  useFocusAfter(sending, () => submit.current?.focus());
  return (
    <span className="order-last ml-auto flex">
      <Button
        ref={submit}
        type="submit"
        variant="primary"
        disabled={disabled}
        aria-busy={sending}
        title={m.mail_send()}
        shortcut="send"
        tooltipSide="top"
        className="rounded-r-none pointer-coarse:before:right-0!"
      >
        {/* Both names on top of each other: the button keeps its width while sending. */}
        <span className="grid place-items-center">
          <span
            aria-hidden={sending}
            className={cn(
              "col-start-1 row-start-1 flex items-center gap-2",
              sending && "invisible",
            )}
          >
            <Send size={16} /> {m.mail_send()}
          </span>
          <span
            aria-hidden={!sending}
            className={cn("col-start-1 row-start-1", !sending && "invisible")}
          >
            {m.mail_sending()}
          </span>
        </span>
      </Button>
      <SendLater disabled={disabled} onPick={onSendLater} />
    </span>
  );
};

/** At a finger's touch the buttons take 44 px, 4 px around each: the gap between two is 8 px. */
const TOUCH =
  "pointer-coarse:[&_button]:relative pointer-coarse:[&_button]:before:absolute pointer-coarse:[&_button]:before:-inset-1";

const AttachButton = ({ named, onAttach }: { named: string; onAttach: Props["onAttach"] }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => onAttach(e.target.files)}
      />
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.mail_attach()}
        title={m.mail_attach()}
        tooltipSide="top"
        className={cn("text-[13px]", named)}
        onClick={() => fileInput.current?.click()}
      >
        <Paperclip size={16} />
        <span className="hidden">{m.mail_attach_short()}</span>
      </Button>
    </>
  );
};

/** Discard, attach and the switches on the left; the autosave note, save as draft and send on the right. */
export const ComposerActions = (props: Props) => {
  const { encrypt, encryptBlocked, linkChoice, signWith, onSaveDraft } = props;
  const toggles = togglesOf(props);
  const named = signWith ? NAMED.signable : NAMED.plain;
  const bar = useRef<HTMLFieldSetElement>(null);
  // Not on "Senden": a second Enter on the choice would send the mail at once.
  useFocusAfter(Boolean(encrypt && !encryptBlocked && linkChoice), () => focusMore(bar.current));
  return (
    // A container: what fits depends on the pane, which beside folders and list is narrow even on a
    // wide screen. "Senden" keeps its place: what does not fit goes above it, never "Senden" below.
    // A fieldset: while sending all of it is locked, so "Verwerfen" does not look like a way to stop.
    <fieldset
      ref={bar}
      disabled={props.sending}
      className={cn("@container m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0", TOUCH)}
    >
      <div className="flex flex-wrap items-center gap-2">
        {/* First for Tab, right after the text; in sight at the far right (order-last). */}
        <SendButtons {...props} />
        {/* Discarding at the far left, away from sending at the far right. */}
        <DiscardButton onDiscard={props.onDiscard} />
        <AttachButton named={named} onAttach={props.onAttach} />
        {props.attachMore}
        <SwitchButtons toggles={toggles} named={named} />
        <MoreMenus toggles={toggles} onSaveDraft={encrypt ? null : onSaveDraft} />
        <ComposerChoices
          linkDays={encrypt && !encryptBlocked && !linkChoice ? props.linkDays : null}
          onLinkDays={props.onLinkDays}
          followUp={props.followUp}
          onFollowUp={props.onFollowUp}
          signable={!encrypt && signWith !== null}
        />
        <AutosaveNote savedAt={props.savedAt} />
        {/* Encrypted, nothing is saved as a draft (composer-draft.ts); the room goes to sending. */}
        {encrypt ? null : <SaveDraftButton onSaveDraft={onSaveDraft} />}
      </div>
      <StatusLines {...props} />
    </fieldset>
  );
};
