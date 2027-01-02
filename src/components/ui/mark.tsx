/**
 * Marken neben einem Namen oder in einer Zeile („Erster Kontakt“, „Ähnliche Domain“, „Geplant …“):
 * eine Pille aus Symbol und Text. Die Erklärung kommt als Hinweis der App, nie als `title`, und
 * steht für Screenreader dabei. In einem Link oder Knopf ist die Marke ein Label (`Mark`, oder nur
 * ihr Symbol: `MarkSymbol`), weil darin kein Knopf stehen darf; sonst ein Knopf, der die Erklärung
 * auch beim Antippen zeigt (`ExplainedMark`).
 */
import { cva } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { cn } from "@/lib/cn";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "./popover";
import { Tooltip } from "./tooltip";

export type MarkTone = "neutral" | "accent" | "warn" | "danger";

/**
 * Neutral mit Rahmen auf `bg`: `bg-subtle` verschwände auf einer Zeile unter der Maus (`--hover`).
 * Die übrigen tragen ihn durchsichtig: Mit erzwungenen Farben, die jede Tönung entfernen, zeichnet
 * ihn der Browser, und die Warnung wirkt nicht schwächer als der neutrale Hinweis.
 */
export const markStyle = cva(
  "inline-flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-[11px] font-medium",
  {
    variants: {
      tone: {
        neutral: "border-border bg-bg text-muted",
        accent: "border-transparent bg-accent/10 text-accent-ink",
        warn: "border-transparent bg-warn/10 text-warn",
        danger: "border-transparent bg-danger/10 text-danger",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

type MarkProps = {
  icon?: LucideIcon;
  tone?: MarkTone;
  /** Was die Marke bedeutet; ohne sagt ihr Text alles. */
  hint?: string;
  children: string;
};

const MarkText = ({ icon: Icon, children }: Pick<MarkProps, "icon" | "children">) => (
  <>
    {Icon ? <Icon size={12} aria-hidden="true" className="shrink-0" /> : null}
    <span>{children}</span>
  </>
);

export const Mark = ({ tone, hint, ...text }: MarkProps) => {
  const mark = (
    <span className={markStyle({ tone })}>
      <MarkText {...text} />
      {hint ? <span className="sr-only"> · {hint}</span> : null}
    </span>
  );
  return hint ? <Tooltip label={hint}>{mark}</Tooltip> : mark;
};

const SYMBOL_TONE: Record<MarkTone, string | undefined> = {
  // Die Farbe der Zeile, in der es steht.
  neutral: undefined,
  accent: "text-accent-ink",
  warn: "text-warn",
  danger: "text-danger",
};

/** Nur das Symbol, ohne Fläche; der Hinweis sagt alles, auch den Namen. */
export const MarkSymbol = ({
  icon: Icon,
  tone = "neutral",
  hint,
}: Required<Pick<MarkProps, "icon" | "hint">> & Pick<MarkProps, "tone">) => (
  <Tooltip label={hint}>
    <span className={cn("inline-flex h-[18px] shrink-0 items-center", SYMBOL_TONE[tone])}>
      <Icon size={12} aria-hidden="true" />
      <span className="sr-only">{hint}</span>
    </span>
  </Tooltip>
);

/**
 * Die Marke als Knopf: Antippen, Klick und Enter zeigen die Erklärung, die Maus darüber und der
 * Fokus der Tastatur auch als Hinweis. Ein Screenreader hört sie als Beschreibung, ohne zu öffnen.
 */
export const ExplainedMark = ({
  tone,
  hint,
  more,
  ...text
}: Omit<MarkProps, "hint"> & {
  hint: string;
  /** Unter der Erklärung, etwa ein Link dorthin. */
  more?: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  // Kehrt der Fokus nach dem Schließen hierher zurück, öffnete er den Hinweis mit demselben Text
  // gleich wieder: erst, wenn Fokus oder Maus die Marke verlassen hatten. Nach einem Klick daneben
  // kehrt er nicht zurück, und es gibt nichts zu merken.
  const [explained, setExplained] = useState(false);
  const hintId = useId();
  const forget = () => {
    if (!open) setExplained(false);
  };
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <Tooltip label={open || explained ? undefined : hint} described>
        <PopoverTrigger
          type="button"
          aria-describedby={hintId}
          onBlur={forget}
          // Auch beim Kommen: Verließ die Maus die Marke, solange die Erklärung offen war, tat `forget` nichts.
          onPointerEnter={forget}
          onPointerLeave={forget}
          // Nicht `tap-area` (44 px): Marken brechen übereinander um, ihre Flächen überlappten, und ein
          // Tipp träfe die Nachbarin. So sind es 26 px (WCAG 2.5.8: 24), bei 8 px Zeilenabstand (gerechnet ab der Innenkante des Rahmens).
          className={cn(
            markStyle({ tone }),
            "relative hover:border-current pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-[5px]",
          )}
        >
          <MarkText {...text} />
        </PopoverTrigger>
      </Tooltip>
      <span id={hintId} hidden>
        {hint}
      </span>
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        onCloseAutoFocus={() => setExplained(true)}
        aria-label={text.children}
        className="z-50 flex max-w-72 flex-col items-start gap-1 rounded-lg border border-border bg-bg px-3 py-2 text-[13px] text-fg shadow-lg"
      >
        <p className="m-0 text-balance">{hint}</p>
        {more}
      </PopoverContent>
    </PopoverRoot>
  );
};
