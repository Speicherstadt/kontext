/**
 * Addresses as chips, with suggestions while typing: To/Cc/Bcc/Reply-To in the composer (label in the
 * line) and the attendees of an appointment (a boxed field under its label, like the others).
 * While the hint „Extern“ is on, addresses outside the company are marked as chips and as suggestions.
 */
import { Globe, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@/components/use-media-query";
import type { EmailAddress } from "@/jmap/types";
import { parseAddresses } from "@/lib/addresses";
import { cn } from "@/lib/cn";
import { isExternal } from "@/lib/external-hint";
import { displayName } from "@/lib/format";
import type { Suggestion } from "@/lib/groups";
import { useInsideDomains } from "@/mail-core/external-hint";
import { m } from "@/paraglide/messages";

type Props = {
  label: string;
  value: EmailAddress[];
  onChange: (value: EmailAddress[]) => void;
  /** Colleagues, contacts, and groups that add all their members. */
  suggestions: Suggestion[];
  autoFocus?: boolean;
  boxed?: boolean;
  /** Shown while there are no chips. */
  placeholder?: string;
};

/** Escape closes the list until the text changes; up and down pick a suggestion. */
const matchesOf = (
  text: string,
  suggestions: Suggestion[],
  value: EmailAddress[],
  dismissed: boolean,
) => {
  const needle = text.trim().toLowerCase();
  if (needle.length < 1 || dismissed) return [];
  const taken = new Set(value.map((a) => a.email.toLowerCase()));
  return suggestions
    .filter((a) => !taken.has(a.email.toLowerCase()))
    .filter(
      (a) =>
        a.email.toLowerCase().includes(needle) || (a.name ?? "").toLowerCase().includes(needle),
    )
    .slice(0, 6);
};

/** The typed text, its suggestions, and turning it into chips. */
const useRecipientInput = ({
  value,
  onChange,
  suggestions,
  boxed,
}: Pick<Props, "value" | "onChange" | "suggestions" | "boxed">) => {
  const [text, setText] = useState("");
  const [highlight, setHighlight] = useState(0);
  // Escape closes the list until the text changes.
  const [dismissed, setDismissed] = useState(false);
  const matches = useMemo(
    () => matchesOf(text, suggestions, value, dismissed),
    [text, suggestions, value, dismissed],
  );
  const add = (addresses: EmailAddress[]) => {
    const known = new Set(value.map((a) => a.email.toLowerCase()));
    onChange([...value, ...addresses.filter((a) => !known.has(a.email.toLowerCase()))]);
    setText("");
    setHighlight(0);
  };
  /** A group stands for its members. */
  const pick = (suggestion: Suggestion) => add(suggestion.members ?? [suggestion]);
  /** Turns what was typed into chips; keeps text that is not an address yet. */
  const commit = (): boolean => {
    const { addresses, invalid } = parseAddresses(text);
    if (addresses.length === 0) return false;
    add(addresses);
    setText(invalid.join(", "));
    return true;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (matches.length > 0 && event.key === "Escape") {
      setDismissed(true);
    } else if (matches.length > 0 && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setHighlight(
        (h) => (h + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length,
      );
    } else if (
      event.key === "Enter" ||
      event.key === "," ||
      event.key === ";" ||
      event.key === "Tab"
    ) {
      if (matches.length > 0 && event.key !== ",") {
        event.preventDefault();
        pick(matches[highlight] ?? matches[0]!);
      } else if (text.trim()) {
        // Half-typed text never submits the form around the field.
        if (commit() || event.key === "Enter") event.preventDefault();
      } else if (boxed && event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
        // In a dialog, one Enter too many (after an address or its "×") would save the appointment
        // and send the invitations. The composer goes on to the next field instead.
        event.preventDefault();
      }
    } else if (event.key === "Backspace" && !text && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };
  const type = (next: string) => {
    setText(next);
    setHighlight(0);
    setDismissed(false);
  };
  return { text, type, highlight, matches, pick, commit, onKeyDown };
};

/** Whether an address goes outside the company; never while the hint „Extern“ is off. */
type Outside = (address: string) => boolean;

/**
 * The globe of the hint „Extern“, with "Extern" for screen readers; on chips and suggestions,
 * where the name needs the room more than the word.
 */
const ExternalGlobe = () => (
  <span title={m.mail_recipient_external_title()} className="flex shrink-0 text-warn">
    <Globe size={12} aria-hidden="true" />
    <span className="sr-only">{m.mail_external()}</span>
  </span>
);

/**
 * The addresses as chips, each with its "entfernen". One going outside the company is tinted in
 * the colour of the hint and carries the globe, so a wrongly picked suggestion shows while writing.
 */
const Chips = ({
  value,
  onChange,
  boxed,
  outside,
  onRemoved,
}: Pick<Props, "value" | "onChange" | "boxed"> & {
  outside: Outside;
  onRemoved: (byKeyboard: boolean) => void;
}) => (
  <>
    {value.map((address) => {
      const external = outside(address.email);
      return (
        <span
          key={address.email}
          title={address.email}
          className={cn(
            // `relative`: über der Tippfläche des × davor, sonst entfernte ein Tipp hier jene Adresse.
            "relative inline-flex h-6 cursor-default min-w-0 items-center gap-1 rounded-full border pr-1 pl-2.5 text-[13px]",
            // In the line, with room for the field beside it.
            boxed ? "max-w-full" : "max-w-[calc(100%-24px)] pointer-coarse:max-w-[calc(100%-50px)]",
            external ? "border-warn/40 bg-warn/10" : "border-border",
          )}
        >
          {external ? <ExternalGlobe /> : null}
          {/* One line: a long address is cut short (the whole one is in the title), not wrapped
              out of the chip. */}
          <span className="min-w-0 truncate">{displayName(address)}</span>
          <button
            type="button"
            aria-label={
              external
                ? m.mail_recipient_remove_external({ address: address.email })
                : m.mail_recipient_remove({ address: address.email })
            }
            onClick={(event) => {
              onChange(value.filter((a) => a !== address));
              onRemoved(event.detail === 0);
            }}
            className="tap-area flex size-4 shrink-0 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
          >
            <X size={12} />
          </button>
        </span>
      );
    })}
  </>
);

/** The suggestions below the field; a click picks without the field losing the focus. */
const SuggestionList = ({
  id,
  boxed,
  input,
  outside,
}: {
  id: string;
  boxed?: boolean;
  input: ReturnType<typeof useRecipientInput>;
  outside: Outside;
}) => (
  <div
    id={id}
    role="listbox"
    className={cn(
      "absolute top-full z-20 m-0 mt-1 list-none rounded-xl border border-border bg-bg p-1 shadow-lg",
      boxed ? "left-0 w-[min(360px,100%)]" : "left-14.5 w-[min(360px,calc(100%-58px))]",
    )}
  >
    {input.matches.map((address, index) => (
      <div
        key={address.email}
        role="option"
        tabIndex={-1}
        aria-selected={index === input.highlight}
        onMouseDown={(event) => {
          event.preventDefault();
          input.pick(address);
        }}
        className={cn(
          "flex cursor-pointer flex-col rounded-lg px-2.5 py-1.5",
          index === input.highlight && "bg-hover",
        )}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-[14px]">{address.name ?? address.email}</span>
          {/* A group stands for several addresses; its members are marked once they are chips. */}
          {!address.members && outside(address.email) ? <ExternalGlobe /> : null}
        </span>
        {address.members ? (
          <span className="text-[12px] text-muted">
            {m.contacts_group_count({ count: address.members.length })}
          </span>
        ) : address.name ? (
          <span className="text-[12px] text-muted">{address.email}</span>
        ) : null}
      </div>
    ))}
  </div>
);

/** Das Feld als Kasten unter seiner Beschriftung; auch ein Klick auf seinen Rand geht ins Feld. */
const Box = ({
  label,
  inputId,
  onFocusField,
  children,
}: {
  label: string;
  inputId: string;
  onFocusField: () => void;
  children: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={inputId} className="self-start text-[13px] text-muted">
      {label}
    </label>
    {/* biome-ignore lint/a11y/noStaticElementInteractions: das Feld darin ist das Bedienelement */}
    <div
      onMouseDown={(event) => {
        if (event.button !== 0 || event.target !== event.currentTarget) return;
        event.preventDefault();
        onFocusField();
      }}
      className="relative flex pointer-coarse:min-h-11 min-h-9 flex-1 cursor-text flex-wrap items-center gap-1.5 rounded-lg border border-border bg-bg px-2 py-0.5 focus-within:border-muted focus-ring-within"
    >
      {children}
    </div>
  </div>
);

export const RecipientField = ({
  label,
  value,
  onChange,
  suggestions,
  autoFocus,
  boxed,
  placeholder,
}: Props) => {
  const input = useRecipientInput({ value, onChange, suggestions, boxed });
  const inside = useInsideDomains();
  const outside: Outside = (address) => inside !== null && isExternal(address, inside);
  const listId = useId();
  const inputId = useId();
  const field = useRef<HTMLInputElement>(null);
  const finger = useMediaQuery("(pointer: coarse)");
  // The "×" goes away with its chip, so the focus goes on in the field; not after a tap, which
  // would open the on-screen keyboard.
  const onRemoved = (byKeyboard: boolean) => {
    if (byKeyboard || !finger) field.current?.focus();
  };
  const open = input.matches.length > 0;
  const entry = (
    <>
      <Chips
        value={value}
        onChange={onChange}
        boxed={boxed}
        outside={outside}
        onRemoved={onRemoved}
      />
      <input
        ref={field}
        id={inputId}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        autoFocus={autoFocus}
        placeholder={value.length ? undefined : placeholder}
        value={input.text}
        onChange={(e) => input.type(e.target.value)}
        onKeyDown={input.onKeyDown}
        onBlur={() => {
          if (input.text.trim()) input.commit();
        }}
        className={cn(
          "relative h-7 pointer-coarse:h-10 flex-1 border-0 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted",
          // In the line, the field is no taller than a chip, so all its rows are alike.
          boxed ? "px-1" : "-my-0.5 pointer-coarse:-my-2",
          // Beside a chip it takes what is left, a row of its own only to type in. Not for the focus
          // alone: losing it would move everything below, and the tap that took it would miss.
          !boxed && value.length && !input.text ? "min-w-4 pointer-coarse:min-w-11" : "min-w-16",
        )}
      />
      {open ? <SuggestionList id={listId} boxed={boxed} input={input} outside={outside} /> : null}
    </>
  );
  if (boxed)
    return (
      <Box label={label} inputId={inputId} onFocusField={() => field.current?.focus()}>
        {entry}
      </Box>
    );
  // The label keeps its place on the left; only the chips and the input wrap beside it.
  return (
    <div className="relative flex min-w-0 flex-1 items-start gap-2.5 py-1 pointer-coarse:py-2">
      <label
        htmlFor={inputId}
        className="min-w-12 shrink-0 whitespace-nowrap text-[13px] leading-7 text-muted"
      >
        {label}
      </label>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-0.5">{entry}</div>
    </div>
  );
};
