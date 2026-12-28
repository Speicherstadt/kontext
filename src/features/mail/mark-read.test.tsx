/** `useMarkRead` allein: was es sich ohne Netz, ohne Recht und beim Zurückwechseln merkt. */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { readingOffline } from "@/lib/reading-offline";

const stub = vi.hoisted(() => ({
  restored: false,
  actions: {
    setSeen: vi.fn(async (_ids: string[], _seen: boolean) => undefined),
    setCategory: vi.fn(async () => undefined),
  },
}));
vi.mock("@/components/restored-place", () => ({ useRestored: () => stub.restored }));
vi.mock("@/mail-core/actions", () => ({ useEmailActions: () => stub.actions }));

import { useMarkRead } from "./mail-parts";

const box = (maySetSeen: boolean) =>
  ({ id: "inbox", role: "inbox", myRights: { maySetSeen } }) as unknown as Mailbox;
const mail = (id: string, seen: boolean) => ({ id, keywords: seen ? { $seen: true } : {} });
type P = {
  email: unknown;
  may?: boolean;
  loading?: boolean;
  copies?: unknown[];
  copiesLoading?: boolean;
};
const NONE: unknown[] = [];
const Open = ({ email, may = true, loading = false, copies = NONE, copiesLoading = false }: P) => {
  useMarkRead("a", box(may), email as never, { loading, copies: copies as never, copiesLoading });
  return null;
};
const marked = () => stub.actions.setSeen.mock.calls.flatMap(([ids]) => ids);

afterEach(() => {
  cleanup();
  stub.restored = false;
  readingOffline.set(false);
  stub.actions.setSeen.mockClear();
});

it("lässt die Mail ungelesen, wenn man ohne Netz zurückwechselt und dann weiterklickt", () => {
  render(<Open email={mail("r1", true)} />).unmount();
  readingOffline.set(true);
  stub.restored = true;
  const unread = mail("r1", false);
  const { rerender } = render(<Open email={unread} />);
  stub.restored = false;
  rerender(<Open email={unread} />);
  act(() => readingOffline.set(false));
  expect(marked()).toEqual([]);
});

it("liest eine ungelesene Mail beim erneuten Wählen, auch wenn dazwischen eine ohne Recht offen war", () => {
  const { rerender } = render(<Open email={mail("p1", true)} />);
  rerender(<Open email={mail("p1", false)} />);
  expect(marked()).toEqual([]);
  rerender(<Open email={mail("p2", false)} may={false} />);
  rerender(<Open email={mail("p1", false)} />);
  expect(marked()).toEqual(["p1"]);
});

it("lässt eine ohne Netz geöffnete Mail ungelesen, wenn man sie nach dem Neuladen so markiert", () => {
  readingOffline.set(true);
  const { rerender } = render(<Open email={mail("n1", true)} />);
  act(() => readingOffline.set(false));
  rerender(<Open email={mail("n1", true)} loading />);
  rerender(<Open email={mail("n1", true)} />);
  rerender(<Open email={mail("n1", false)} />);
  expect(marked()).toEqual([]);
});

it("lässt nach dem Zurückwechseln auch die als ungelesen markierte Kopie ungelesen", () => {
  render(<Open email={mail("k1", true)} copies={[mail("k2", true)]} />).unmount();
  stub.restored = true;
  render(<Open email={mail("k1", false)} copies={[mail("k2", false)]} />);
  expect(marked()).toEqual([]);
});

it("liest eine Kopie, die nur auf dem Gerät noch als gelesen stand", () => {
  readingOffline.set(true);
  const email = mail("c1", true);
  const old = [mail("c2", true)];
  const { rerender } = render(<Open email={email} copies={old} />);
  act(() => readingOffline.set(false));
  rerender(<Open email={email} copies={old} loading copiesLoading />);
  rerender(<Open email={email} copies={[mail("c2", false)]} />);
  expect(marked()).toEqual(["c2"]);
});

it("lässt eine Kopie ungelesen, die man nach dem Neuladen so markiert", () => {
  readingOffline.set(true);
  const email = mail("d1", true);
  const old = [mail("d2", true)];
  const { rerender } = render(<Open email={email} copies={old} />);
  act(() => readingOffline.set(false));
  rerender(<Open email={email} copies={old} loading copiesLoading />);
  rerender(<Open email={email} copies={old} />);
  rerender(<Open email={email} copies={[mail("d2", false)]} />);
  expect(marked()).toEqual([]);
});
