/** The calendar page's keys (src/lib/shortcuts.ts lists them). */
import { usePrintKey } from "@/components/use-print-key";
import { useShortcuts } from "@/components/use-shortcuts";

type Patch = {
  date?: string;
  view?: "day" | "week" | "month" | "agenda";
  event?: string;
  start?: string;
};

type Keys = {
  selected: string;
  phone: boolean;
  go: (patch: Patch) => void;
  /** To the previous or next day, week or month, whatever the view shows. */
  step: (direction: 1 | -1) => void;
  print: () => void;
  /** „Heute“ holt auch den kleinen Monat zurück, selbst wenn heute schon gewählt ist. */
  resetMonth: () => void;
};

/** On a calendar's checkbox, too: its closed context menu leaves the focus there. */
export const useCalendarKeys = ({ selected, phone, go, step, print, resetMonth }: Keys) => {
  usePrintKey(print);
  useShortcuts(
    {
      c: () => go({ event: "new", start: `${selected}T09:00` }),
      t: () => {
        resetMonth();
        go({ date: undefined });
      },
      left: () => step(-1),
      right: () => step(1),
      d: () => go({ view: "day" }),
      w: phone ? undefined : () => go({ view: "week" }),
      m: () => go({ view: "month" }),
      l: () => go({ view: "agenda" }),
      p: print,
    },
    { onCheckbox: true },
  );
};
