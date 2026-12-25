/**
 * Suchfeld und Treffer als Combobox mit Liste (WAI-ARIA APG, „Combobox Pattern“:
 * https://www.w3.org/WAI/ARIA/apg/patterns/combobox/): Der Fokus bleibt im Feld, die Pfeiltasten
 * wählen über `aria-activedescendant`.
 */
import { Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Highlighted } from "@/components/highlighted";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import type { Group, Hit } from "./hit";

type Props = {
  text: string;
  onText: (text: string) => void;
  groups: Group[];
  /** Es kommen noch Treffer. */
  searching: boolean;
  /** Bereiche, die nicht antworten. */
  unanswered: string[];
  onPick: (hit: Hit) => void;
  onClose: () => void;
};

const Option = ({
  hit,
  id,
  active,
  onHover,
  onPick,
}: {
  hit: Hit;
  id: string;
  active: boolean;
  onHover: () => void;
  onPick: () => void;
}) => (
  // biome-ignore lint/a11y/useKeyWithClickEvents: Die Tasten nimmt das Feld, es behält den Fokus
  <div
    id={id}
    role="option"
    tabIndex={-1}
    aria-selected={active}
    onMouseDown={(event) => event.preventDefault()}
    onMouseMove={active ? undefined : onHover}
    onClick={onPick}
    className={cn(
      "flex min-h-11 scroll-my-2 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 md:min-h-9",
      active && "bg-hover",
    )}
  >
    <hit.icon size={16} aria-hidden="true" className="shrink-0 text-muted" />
    <span className="flex min-w-0 flex-1 flex-col">
      <span className={cn("truncate text-[14px]", hit.more ? "text-muted" : "text-fg")}>
        <Highlighted text={hit.title} terms={hit.terms} />
      </span>
      {hit.detail ? (
        <span className="truncate text-[12px] text-muted">
          <Highlighted text={hit.detail} terms={hit.terms} />
        </span>
      ) : null}
    </span>
  </div>
);

/** Was die Suche gerade tut, zu lesen und zu hören. */
const statusText = ({ text, groups, searching, unanswered }: Props): string => {
  const count = groups.flatMap(({ hits }) => hits).filter(({ more }) => !more).length;
  if (!text.trim()) return "";
  if (searching) return m.search_all_running();
  const found = count ? m.search_results({ count }) : m.mail_empty_search();
  if (!unanswered.length) return found;
  return `${found}. ${m.search_all_no_answer({ areas: unanswered.join(", ") })}`;
};

const KEYS = ["ArrowDown", "ArrowUp", "Enter", "Escape"];

export const SearchList = (props: Props) => {
  const { text, onText, groups, onPick, onClose } = props;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string>();
  const hits = groups.flatMap((group) => group.hits);
  // Nach der Kennung, nicht nach der Stelle: Später geladene Gruppen schieben sich darüber.
  const active = hits.find((hit) => hit.id === chosen) ?? hits[0];
  const optionId = (hit: Hit) => `${id}-${hit.id}`;

  // Nicht `autoFocus`: Der Dialog merkt sich erst nach dem Einhängen, was vorher den Fokus hatte.
  useEffect(() => input.current?.focus(), []);

  const step = (by: 1 | -1) => {
    if (!active) return;
    const next = hits[(hits.indexOf(active) + by + hits.length) % hits.length]!;
    setChosen(next.id);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  };
  const run = (key: string) => {
    if (key === "ArrowDown") step(1);
    else if (key === "ArrowUp") step(-1);
    else if (key === "Escape") onClose();
    else if (active) onPick(active);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter und Pfeile gehören der Eingabemethode, solange sie Vorschläge zeigt.
    if (event.nativeEvent.isComposing || !KEYS.includes(event.key)) return;
    event.preventDefault();
    run(event.key);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <label className="flex h-11 shrink-0 items-center gap-2 rounded-lg border border-border px-3 text-muted focus-ring-within md:h-9">
        <Search size={16} aria-hidden="true" />
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-label={m.search_all_open()}
          aria-expanded={hits.length > 0}
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={active ? optionId(active) : undefined}
          autoComplete="off"
          enterKeyHint="go"
          placeholder={m.search_all_placeholder()}
          value={text}
          onChange={(event) => {
            onText(event.target.value);
            setChosen(undefined);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 border-0 bg-transparent text-[16px] text-fg outline-none md:text-[14px]"
        />
      </label>
      <p role="status" className="m-0 min-h-[18px] shrink-0 px-1 text-[12px] text-muted">
        {statusText(props)}
      </p>
      <div
        id={id}
        role="listbox"
        aria-label={m.search_all_open()}
        className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2"
      >
        {groups.map((group) => (
          // biome-ignore lint/a11y/useSemanticElements: ein <fieldset> gehört in keine Liste
          <div key={group.id} role="group" aria-labelledby={`${id}-${group.id}`} className="pb-2">
            <div
              id={`${id}-${group.id}`}
              role="presentation"
              className="px-2.5 pt-1 pb-1 text-[12px] font-medium text-muted"
            >
              {group.label}
            </div>
            {group.hits.map((hit) => (
              <Option
                key={hit.id}
                hit={hit}
                id={optionId(hit)}
                active={hit === active}
                onHover={() => setChosen(hit.id)}
                onPick={() => onPick(hit)}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
