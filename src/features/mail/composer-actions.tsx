/**
 * The composer's action bar: the tools for the mail (attach, switches) on the left, what ends
 * writing on the right, "Senden" last – where the eye ends up after writing. On a phone (below
 * `md`) only attach, "Weitere Aktionen", discard and send stay in the row; the switches and "Als
 * Entwurf speichern" move into the menu, so every action fits on a 360–412 px screen. From `md`
 * on, all of them stand in the row.
 */
import {
  AlarmClock,
  KeyRound,
  LockKeyhole,
  LockKeyholeOpen,
  MailCheck,
  MoreHorizontal,
  PackageCheck,
  Paperclip,
  Save,
  Search,
  Send,
  Signature,
  Trash2,
} from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import { defaultFollowUp, FollowUpSelect } from "./follow-up-select";
import { SendLater } from "./send-later";
import { LINK_DAY_CHOICES } from "./use-encrypted-send";

const ON = "bg-accent/10 text-accent-ink hover:bg-accent/15";
const WARN = "bg-warn/10 text-warn hover:bg-warn/15";

/**
 * A switch of the mail being written: a pressed button on the desktop, a menu check on phones. Its
 * tooltip is its name; what it does stands in the line below the bar.
 */
type Toggle = {
  label: string;
  /** The tooltip, where the name alone does not say what it does. */
  hint?: string;
  icon: ReactNode;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The look while it is on. */
  onClass: string;
};

type Props = {
  receipt: boolean;
  onReceipt: (on: boolean) => void;
  /** Ask the receiving server for a delivery report (DSN). */
  delivery: boolean;
  onDelivery: (on: boolean) => void;
  /** "Erinnern, wenn keine Antwort kommt": when, or null. */
  followUp: Date | null;
  onFollowUp: (at: Date | null) => void;
  encrypt: boolean;
  onEncrypt: (on: boolean) => void;
  /** Why it cannot be encrypted now, or null. */
  encryptBlocked: string | null;
  /** What happens to whom when sent confidentially. */
  encryptNote: string;
  /** Recipients without a key, while it is not chosen yet how they get the mail (link-choice.ts). */
  linkChoice: LinkChoice | null;
  /** How long the links of "Vertraulich senden" stay; null when no one gets a link. */
  linkDays: number | null;
  onLinkDays: (days: number) => void;
  /** Signed only, not encrypted; with what (null: no key or certificate for this address). */
  sign: boolean;
  onSign: (on: boolean) => void;
  signWith: "smime" | "pgp" | null;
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

/** No key for some recipients: what to do is asked, never decided for one (#402). */
const LinkChoiceNote = ({ choice }: { choice: LinkChoice }) => (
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

const signNote = (signWith: "smime" | "pgp") =>
  signWith === "smime" ? m.sign_on_smime() : m.sign_on_pgp();

/** The switches that apply now, in the order they are shown. */
const togglesOf = (p: Props): Toggle[] => [
  {
    label: m.mail_receipt_request(),
    icon: <MailCheck size={16} />,
    on: p.receipt,
    onChange: p.onReceipt,
    onClass: ON,
  },
  {
    label: m.mail_dsn_request(),
    icon: <PackageCheck size={16} />,
    on: p.delivery,
    onChange: p.onDelivery,
    onClass: ON,
  },
  {
    label: m.mail_follow_up(),
    hint: m.mail_follow_up_hint(),
    icon: <AlarmClock size={16} />,
    on: p.followUp !== null,
    onChange: (on) => p.onFollowUp(on ? defaultFollowUp(new Date()) : null),
    onClass: ON,
  },
  {
    label: m.pgp_send_toggle(),
    hint: m.pgp_send_toggle_hint(),
    icon: p.encrypt ? <LockKeyhole size={16} /> : <LockKeyholeOpen size={16} />,
    on: p.encrypt,
    onChange: p.onEncrypt,
    onClass: p.encryptBlocked ? WARN : ON,
  },
  ...(!p.encrypt && p.signWith
    ? [
        {
          label: m.sign_toggle(),
          icon: <Signature size={16} />,
          on: p.sign,
          onChange: p.onSign,
          onClass: ON,
        },
      ]
    : []),
];

/** Where it is narrow: the switches and "Als Entwurf speichern"; the trigger shows when a switch is on. */
const MoreMenu = ({ toggles, onSaveDraft }: { toggles: Toggle[]; onSaveDraft: () => void }) => {
  // A warning (encryption blocked) wins over the plain "on" look of an earlier switch.
  const active =
    toggles.find((toggle) => toggle.on && toggle.onClass === WARN) ??
    toggles.find((toggle) => toggle.on);
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={m.mail_more()}
          title={m.mail_more()}
          tooltipSide="top"
          className={cn("@lg:hidden", active?.onClass)}
        >
          <MoreHorizontal size={16} />
        </Button>
      </MenuTrigger>
      <MenuContent side="top" align="end">
        {toggles.map((toggle) => (
          <MenuCheckboxItem
            key={toggle.label}
            checked={toggle.on}
            onCheckedChange={(on) => toggle.onChange(on === true)}
          >
            {toggle.icon} {toggle.label}
          </MenuCheckboxItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={onSaveDraft}>
          <Save size={16} /> {m.mail_save_draft()}
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
};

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
  return (
    <span className="order-last ml-auto flex">
      <Button
        type="submit"
        variant="primary"
        disabled={disabled}
        title={m.mail_send()}
        shortcut="send"
        tooltipSide="top"
        className="rounded-r-none"
      >
        <Send size={16} /> {sending ? m.mail_sending() : m.mail_send()}
      </Button>
      <SendLater disabled={disabled} onPick={onSendLater} />
    </span>
  );
};

/** How long the links of "Vertraulich senden" stay. */
const LinkDaysSelect = ({ days, onPick }: { days: number; onPick: (days: number) => void }) => (
  <Select
    aria-label={m.secure_link_days()}
    title={m.secure_link_days()}
    value={String(days)}
    onValueChange={(value) => onPick(Number(value))}
    options={LINK_DAY_CHOICES.map((choice) => ({
      value: String(choice),
      label: m.secure_link_days_option({ days: choice }),
    }))}
    size="sm"
    className="w-auto shrink-0"
  />
);

/** "Als Entwurf speichern": only the icon where the name does not fit, sooner beside a reminder's time. */
const SaveDraftButton = ({ tight, onSaveDraft }: { tight: boolean; onSaveDraft: () => void }) => (
  <Button
    variant="ghost"
    size="sm"
    aria-label={m.mail_save_draft()}
    title={m.mail_save_draft()}
    tooltipSide="top"
    className="hidden @lg:inline-flex"
    onClick={onSaveDraft}
  >
    <Save size={16} className={tight ? "@[51rem]:hidden" : "@[39rem]:hidden"} />
    <span className={cn("hidden", tight ? "@[51rem]:inline" : "@[39rem]:inline")}>
      {m.mail_save_draft()}
    </span>
  </Button>
);

/** Discard, attach and the switches on the left; the autosave note, save as draft and send on the right. */
export const ComposerActions = (props: Props) => {
  const { savedAt, onAttach, attachMore, onSaveDraft, onDiscard } = props;
  const { encrypt, encryptBlocked, linkChoice, linkDays, onLinkDays, followUp, onFollowUp } = props;
  const fileInput = useRef<HTMLInputElement>(null);
  const toggles = togglesOf(props);
  const asksDays = encrypt && !encryptBlocked && !linkChoice && linkDays !== null;
  return (
    // A container: what fits depends on the pane, which beside folders and list is narrow even on a
    // wide screen. "Senden" keeps its place: what does not fit goes above it, never "Senden" below.
    <div className="@container flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          onChange={(e) => onAttach(e.target.files)}
        />
        {/* First for Tab, right after the text; in sight at the far right (order-last). */}
        <SendButtons {...props} />
        {/* Discarding at the far left, away from sending at the far right. */}
        <DiscardButton onDiscard={onDiscard} />
        <Button
          variant="ghost"
          size="icon"
          aria-label={m.mail_attach()}
          title={m.mail_attach()}
          tooltipSide="top"
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip size={16} />
        </Button>
        {attachMore}
        {toggles.map((toggle) => (
          <Button
            key={toggle.label}
            variant="ghost"
            size="icon"
            aria-label={toggle.label}
            title={toggle.hint ?? toggle.label}
            tooltipSide="top"
            aria-pressed={toggle.on}
            onClick={() => toggle.onChange(!toggle.on)}
            className={cn("hidden @lg:inline-flex", toggle.on && toggle.onClass)}
          >
            {toggle.icon}
          </Button>
        ))}
        <MoreMenu toggles={toggles} onSaveDraft={onSaveDraft} />
        {asksDays || followUp ? (
          // A line of its own above the buttons where the row is too narrow for it.
          <div
            className={cn(
              "order-first flex basis-full flex-wrap gap-2",
              asksDays && followUp
                ? "@[51rem]:order-none @[51rem]:basis-auto"
                : "@[43rem]:order-none @[43rem]:basis-auto",
            )}
          >
            {asksDays ? <LinkDaysSelect days={linkDays} onPick={onLinkDays} /> : null}
            {followUp ? <FollowUpSelect at={followUp} onPick={onFollowUp} /> : null}
          </div>
        ) : null}
        {/* Takes the room that is left and is cut short in it, so it never makes the row wrap. */}
        <div className="flex min-w-0 flex-1 justify-end">
          {savedAt ? (
            <span
              role="status"
              className="hidden min-w-0 truncate text-[12px] text-muted sm:inline"
            >
              {m.mail_draft_autosaved({
                time: savedAt.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }),
              })}
            </span>
          ) : null}
        </div>
        {/* Encrypted, nothing is saved as a draft (composer-draft.ts); the room goes to sending. */}
        {encrypt ? null : <SaveDraftButton tight={followUp !== null} onSaveDraft={onSaveDraft} />}
      </div>
      <StatusLines {...props} />
    </div>
  );
};
