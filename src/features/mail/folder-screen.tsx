/**
 * Der Kopf des Ordner-Bildschirms am Handy: Leiste, Titel und Feld an denselben Stellen und in
 * denselben Größen wie über der Mailliste (list-frame.tsx), damit beim Wechsel nichts springt.
 */
import { ListFilter } from "lucide-react";
import { useRef } from "react";
import { m } from "@/paraglide/messages";
import { ListHeading } from "./list-heading";
import { PhoneBar } from "./phone-bar";
import { ClearFieldButton, FIELD_CLASS, FIELD_INPUT_CLASS } from "./search-box";

/** Ohne Autofokus: Die Tastatur verdeckte sonst gleich die Ordner. */
const FolderFilter = ({ text, onText }: { text: string; onText: (text: string) => void }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <label className={FIELD_CLASS}>
      <ListFilter size={16} />
      <input
        ref={input}
        type="search"
        aria-label={m.mail_folder_filter()}
        placeholder={m.mail_folder_filter()}
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onText("");
          // Die Treffer stehen schon da: „Suchen“ auf der Tastatur gibt nur den Blick darauf frei.
          if (event.key === "Enter") input.current?.blur();
        }}
        className={FIELD_INPUT_CLASS}
      />
      {text ? (
        <ClearFieldButton
          label={m.mail_folder_filter_clear()}
          onClear={() => {
            onText("");
            input.current?.focus();
          }}
        />
      ) : null}
    </label>
  );
};

export const FolderScreenHead = ({
  accountLabel,
  ...filter
}: {
  /** Derselbe Text wie im Knopf über der Liste. */
  accountLabel: string;
  text: string;
  onText: (text: string) => void;
}) => (
  <header>
    <PhoneBar accountLabel={accountLabel} open />
    <div className="enter-below-head flex flex-col gap-3 px-4 pt-3">
      <ListHeading title={m.mail_folder_screen()} unread={0} />
      <FolderFilter {...filter} />
    </div>
  </header>
);
