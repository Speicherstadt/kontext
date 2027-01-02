/** Während Kontext vor dem Verschieben am Server nachfragt, bleibt neu Ausgewähltes ausgewählt. */
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Row } from "./list-frame";
import { useListPicks } from "./list-picks";
import { useRowMenu } from "./row-menu";
import { useSelectionActions } from "./selection-actions";

const server = vi.hoisted(() => ({ answer: (_loss: null) => {} }));
const actions = vi.hoisted(() => ({
  lossOnMove: () =>
    new Promise<null>((resolve) => {
      server.answer = resolve;
    }),
  moveTo: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => async () => undefined }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => actions }));
vi.mock("./queries", () => ({ useMailAccounts: () => [], useAllMailboxes: () => ({}) }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => () => "" }));
vi.mock("./undo", () => ({ useOfferUndo: () => vi.fn(), useSayMove: () => vi.fn() }));

const row = (id: string, account: string) =>
  ({
    account: { id: account },
    email: { id, mailboxIds: { in: true }, keywords: {} } as unknown as EmailSummary,
  }) as unknown as Row;

/** Die Liste mit ihrer Auswahl und, für sich, was mit ihr verschiebt: Leiste oder Zeilenmenü. */
const setup = (rows: Row[]) => {
  actions.moveTo.mockClear();
  const list = renderHook(() => useListPicks(rows, (r) => r.account!.id, "in", undefined));
  const bar = renderHook(() => {
    const { picked, clear, unpick } = list.result.current;
    const input = { picked, folderId: "in", inJunk: false, onClear: clear, onMoved: unpick };
    return useSelectionActions(input);
  });
  const pick = (key: string) => {
    act(() => list.result.current.pick(key, false));
  };
  return {
    bar,
    pick,
    move: () =>
      act(() => bar.result.current.moveTo({ accountId: "me", mailbox: { id: "x" }, label: "X" })),
    answered: async () => {
      await act(async () => server.answer(null));
      await waitFor(() => expect(actions.moveTo).toHaveBeenCalled());
      return list.result.current.picked.map((p) => `${p.accountId}/${p.email.id}`);
    },
  };
};

it("behält, was man während der Nachfrage am Server dazu auswählt", async () => {
  const { bar, pick, move, answered } = setup([row("1", "info"), row("2", "info")]);
  pick("info/1");
  bar.rerender();
  move();
  pick("info/2");
  expect(await answered()).toEqual(["info/2"]);
});

it("behält es auch, wenn das Zeilenmenü mit der Wahl schon zu ist", async () => {
  const { bar, pick, move, answered } = setup([row("1", "info"), row("2", "info")]);
  pick("info/1");
  bar.rerender();
  move();
  bar.unmount();
  pick("info/2");
  expect(await answered()).toEqual(["info/2"]);
});

// JMAP-Ids gelten nur je Konto (RFC 8620 §1.2).
it("hält dieselbe Id in einem anderen Postfach für eine andere Mail", async () => {
  const { bar, pick, move, answered } = setup([row("1", "info"), row("1", "jonas")]);
  pick("info/1");
  bar.rerender();
  move();
  pick("jonas/1");
  expect(await answered()).toEqual(["jonas/1"]);
});

/** Verschiebt die fünfte Zeile über ihr Menü, mit den Props, die useRowMenu ihm gibt. */
const moveFifth = async (before: (picks: ReturnType<typeof useListPicks>) => void) => {
  actions.moveTo.mockClear();
  const rows = ["1", "2", "3", "4", "5"].map((id) => row(id, "info"));
  const list = renderHook(() => {
    const picks = useListPicks(rows, () => "info", "in", undefined);
    const where = { folderId: "in", inJunk: false, isDraft: false };
    return { picks, menu: useRowMenu(picks, () => "info", where) };
  });
  act(() => before(list.result.current.picks));
  const { props } = list.result.current.menu.menuFor(rows[4]!) as unknown as {
    props: Parameters<typeof useSelectionActions>[0];
  };
  const menu = renderHook(() => useSelectionActions(props));
  act(() => menu.result.current.moveTo({ accountId: "me", mailbox: { id: "x" }, label: "X" }));
  await act(async () => server.answer(null));
  await waitFor(() => expect(actions.moveTo).toHaveBeenCalled());
  return list;
};

it("bleibt im Auswahlmodus, wenn man eine andere Zeile über ihr Menü verschiebt", async () => {
  const list = await moveFifth((picks) => picks.setSelecting(true));
  expect(list.result.current.picks.selecting).toBe(true);
});

it("beginnt einen Bereich danach weiter bei der zuletzt gewählten Mail", async () => {
  const list = await moveFifth((picks) => picks.pick("info/1", false));
  act(() => list.result.current.picks.pick("info/3", true));
  const picked = list.result.current.picks.picked.map(({ email }) => email.id);
  expect(picked).toEqual(["1", "2", "3"]);
});
