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
  const scrollRef = useRef<HTMLDivElement>(null);
  /** Der Fokus geht aus der Leiste in die Liste: zuletzt gewählte Mail, offene, oberste. */
  const leave = () => {
    const keys = [picks.anchor?.key, open].filter((key) => key !== undefined);
    const rowOf = (key: string) => `[data-index="${order.indexOf(key)}"] a`;
    focusFirst(scrollRef.current, [...keys.map(rowOf), "[data-index] a"]);
  };
  return {
    selected,
    picked,
    clear,
    pick,
    opened,
    pickAll,
    selecting,
    setSelecting,
    scrollRef,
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

/** Die Zeile, auf deren Kästchen der Fokus steht; sonst -1. */
const checkedRow = (list: HTMLElement | null) => {
  const focus = document.activeElement;
  const row = focus?.matches("input") && list?.contains(focus) && focus.closest("[data-index]");
  return row ? Number(row.getAttribute("data-index")) : -1;
};

type Keys = {
  rows: Row[];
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
  search,
  isDraft,
  virtualizer,
  onSearch,
  pickOpen,
  onOpen,
}: Keys) => {
  const navigate = useNavigate();
  const step = (by: 1 | -1) => {
    const ticked = checkedRow(virtualizer.scrollElement);
    const current = ticked === -1 ? rows.findIndex((row) => isOpen(row, search)) : ticked;
    const next = rows[current === -1 ? 0 : current + by];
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
  // j und k auch direkt nach dem Ankreuzen, dann von der angekreuzten Mail aus.
  useShortcuts({ "/": onSearch, j: () => step(1), k: () => step(-1) }, { onCheckbox: true });
};
