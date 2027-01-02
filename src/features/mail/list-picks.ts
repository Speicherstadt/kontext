/** The list's picked mails, and moving through it with the keyboard (list-frame.tsx). */
import { useNavigate } from "@tanstack/react-router";
import type { Virtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { focusFirst } from "@/components/use-bar-focus";
import { useShortcuts } from "@/components/use-shortcuts";
import type { MailSearch } from "@/features/mail/search-params";
import {
  type Anchor,
  addRange,
  keepListed,
  type Picked,
  pickKey,
  rangeStart,
  toggleKey,
} from "@/lib/selection";
import type { Row } from "./list-frame";

/**
 * Picking rows: one by one, a range with Shift, or all; kept only while listed. Another folder or
 * search (`resetKey`) starts without a selection. `open` is the open mail's key, where a range can
 * begin too; from the URL, since its row may load only later.
 */
export const useListPicks = (
  rows: Row[],
  accountOf: (row: Row) => string,
  resetKey: string,
  open: string | undefined,
) => {
  const order = rows.map((row) => pickKey(accountOf(row), row.email.id));
  const [picks, setPicks] = useState<{ keys: Set<string>; anchor?: Anchor }>({ keys: new Set() });
  const [selecting, setSelecting] = useState(false);
  const selected = keepListed(picks.keys, order);
  const picked: Picked[] = rows
    .filter((row) => selected.has(pickKey(accountOf(row), row.email.id)))
    .map((row) => ({ accountId: accountOf(row), email: row.email }));
  const clear = () => {
    setPicks({ keys: new Set() });
    setSelecting(false);
  };
  /** Nimmt nur diese Mails aus der Auswahl, etwa nach dem Verschieben. */
  const unpick = (keys: string[]) => {
    setPicks((current) => ({
      ...current,
      keys: new Set([...current.keys].filter((key) => !keys.includes(key))),
    }));
    setSelecting(false);
  };
  const pick = (key: string, shift: boolean) =>
    setPicks((current) => ({
      keys: shift
        ? addRange(
            keepListed(current.keys, order),
            order,
            rangeStart(order, current.anchor, open),
            key,
          )
        : toggleKey(keepListed(current.keys, order), key),
      anchor: { key, open },
    }));
  // Told, not only read from the URL: opening the mail that is already open changes nothing there.
  const opened = (key: string) =>
    setPicks((current) => ({ ...current, anchor: { key, open: key } }));
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the list's identity matters
  useEffect(() => {
    setPicks({ keys: new Set() });
    setSelecting(false);
  }, [resetKey]);
  const pickAll = () => setPicks({ keys: new Set(order) });
  const listRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  /** Der Fokus geht aus der Leiste in die Liste: zuletzt gewählte Mail, offene, oberste. */
  const leave = () => {
    const keys = [picks.anchor?.key, open].filter((key) => key !== undefined);
    const rowOf = (key: string) => `[data-index="${order.indexOf(key)}"] a`;
    focusFirst(listRef.current, [...keys.map(rowOf), "[data-index] a"], frameRef.current);
  };
  return {
    selected,
    picked,
    /** Die Zeile der zuletzt gewählten oder geöffneten Mail, wie beim Bereich mit Shift. */
    start: order.indexOf(rangeStart(order, picks.anchor, open) ?? ""),
    clear,
    unpick,
    pick,
    opened,
    pickAll,
    selecting,
    setSelecting,
    listRef,
    frameRef,
    leave,
  };
};

/** Whether a row is the open mail. */
export const isOpen = (row: Row, search: MailSearch) =>
  row.email.id === search.email && (!row.account || row.account.id === search.account);

/** Moves the focus to a row's link, if it stands in the list; else Enter would open the old row. */
const focusRow = (list: HTMLElement | null, index: number) => {
  if (list?.contains(document.activeElement))
    list.querySelector<HTMLElement>(`[data-index="${index}"] a`)?.focus({ preventScroll: true });
};

type Keys = {
  rows: Row[];
  /** Die Zeile, von der j und k ausgehen (`start` aus useListPicks); -1, wenn es keine gibt. */
  from: number;
  search: MailSearch;
  isDraft: boolean;
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  onSearch: () => void;
  pickOpen: (row: Row) => void;
  onOpen: (row: Row) => void;
};

/** c: a new mail, /: the search, j / k: the next or previous mail, x: the open mail into the selection. */
export const useListKeys = ({
  rows,
  from,
  search,
  isDraft,
  virtualizer,
  onSearch,
  pickOpen,
  onOpen,
}: Keys) => {
  const navigate = useNavigate();
  const step = (by: 1 | -1) => {
    const next = rows[from === -1 ? 0 : from + by];
    if (!next) return;
    onOpen(next);
    virtualizer.scrollToIndex(rows.indexOf(next), { align: "auto" });
    focusRow(virtualizer.scrollElement, rows.indexOf(next));
    void navigate({
      to: ".",
      search: (prev) => ({
        ...prev,
        email: next.email.id,
        account: next.account?.id,
        compose: isDraft ? "draft" : undefined,
      }),
    });
  };
  useShortcuts({
    c: () => void navigate({ to: ".", search: { compose: "new" } }),
    // x: the open mail into the selection, as in Gmail.
    x: () => {
      const open = rows.find((row) => isOpen(row, search));
      if (open) pickOpen(open);
    },
  });
  // Auch direkt nach dem Ankreuzen, wenn der Fokus noch auf dem Kästchen steht.
  useShortcuts({ "/": onSearch, j: () => step(1), k: () => step(-1) }, { onCheckbox: true });
};
