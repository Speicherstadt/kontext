/**
 * Die Zeile einer Kachel: ein DOM für beide Breiten. Am Handy zwei Zeilen wie in der Mailliste,
 * oben der Name und rechts die Zeit; ab `md` eine, deren Spalten in allen Kacheln untereinander
 * stehen. Die Platzhalter (tile-placeholder.tsx) nehmen dieselben Bausteine.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Eine Zeile, in Maßen, Ecken, Hover und Fokus wie eine Mail in der Liste. */
export const ROW =
  "flex rounded-[10px] text-fg no-underline hover:bg-hover focus-visible:-outline-offset-2 md:h-10 md:items-center pointer-coarse:md:h-11";

/** Links das Bild oder Symbol, in der Breite der Bilder in der Mailliste. */
export const RowIcon = ({ children }: { children?: ReactNode }) => (
  <span className="flex w-10 shrink-0 justify-center pt-3 pl-2 md:items-center md:pt-0">
    {children}
  </span>
);

export const RowText = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span
    className={cn(
      // Ganze Pixel je Zeile: So hoch sind auch die Platzhalter.
      "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-0.5 py-3 pr-3 pl-2 leading-5 md:flex md:items-baseline md:gap-4 md:py-0",
      className,
    )}
  >
    {children}
  </span>
);

/** Die erste Spalte ab `md`, in jeder Kachel gleich breit: wer, bei Terminen wann. */
export const FIRST_COLUMN = "md:w-40 md:shrink-0 lg:w-48";

/** Wer es ist, am Handy die erste Zeile. */
export const RowName = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn("min-w-0 truncate", FIRST_COLUMN, className)}>{children}</span>
);

/** Worum es geht: am Handy die zweite Zeile, ab `md` die Mitte; beides auch leer, damit jede Zeile gleich ist. */
export const RowMain = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn("col-span-2 row-start-2 min-h-5 min-w-0 md:flex-1", className)}>
    {children}
  </span>
);

/** Rechts am Rand: Zeichen und Zeit. */
export const RowEnd = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn("col-start-2 row-start-1 flex shrink-0 items-baseline gap-2", className)}>
    {children}
  </span>
);

/**
 * Die Zeit rechts, enger als der Name: So macht ihre Schrift die Zeile nicht höher. Ab `md` so breit wie
 * „31.12.25“, damit die Zeichen davor untereinander stehen.
 */
export const RowTime = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 font-mono text-[12px] leading-4 text-muted md:w-16 md:text-right">
    {children}
  </span>
);

/** Eine leere Kachel: am Handy Titel und Satz untereinander, ab `md` nebeneinander, der Satz dort, wo in den anderen Kacheln die Mitte beginnt. */
export const EMPTY_TITLE = "basis-full md:w-52 md:basis-auto lg:w-60";
export const EMPTY_TEXT = "text-[13px] font-normal text-muted md:leading-4";
