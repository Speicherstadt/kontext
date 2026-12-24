import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import type { Picked } from "@/lib/selection";
import { useSelectionActions } from "./selection-actions";

const { setSeen, setFlagged } = vi.hoisted(() => ({
  setSeen: vi.fn(async () => undefined),
  setFlagged: vi.fn(async () => undefined),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/mail-core/actions", () => ({ useMailActions: () => ({ setSeen, setFlagged }) }));
vi.mock("./moved-notice", () => ({ useMovedNotice: () => vi.fn() }));
vi.mock("./queries", () => ({
  useAllMailboxes: () => ({
    jonas: [
      { id: "plan", role: "scheduled" },
      { id: "in", role: "inbox" },
      { id: "kunden", role: null, name: "Kunden", parentId: null, sortOrder: 0 },
    ],
  }),
  useMailAccounts: () => [{ id: "jonas", name: "jonas", isPersonal: true }],
}));

const mail = (accountId: string, id: string): Picked => ({
  accountId,
  email: { id, keywords: {}, mailboxIds: {}, from: [] } as unknown as EmailSummary,
});

describe("useSelectionActions", () => {
  it("marks the picked mails with one call per mailbox, each with its own", async () => {
    const picked = [mail("jonas", "m1"), mail("info", "m2"), mail("jonas", "m3")];
    const { result } = renderHook(() =>
      useSelectionActions({ picked, inJunk: false, onClear: vi.fn() }),
    );
    await act(async () => {
      result.current.markRead();
      result.current.markFlag();
    });
    const calls = [
      ["jonas", ["m1", "m3"], true],
      ["info", ["m2"], true],
    ];
    expect(setSeen.mock.calls).toEqual(calls);
    expect(setFlagged.mock.calls).toEqual(calls);
  });

  it("bietet für geplante Mails nur Löschen, nicht Archivieren, Spam oder Verschieben", () => {
    const offered = (folderId: string) => {
      const entry = mail("jonas", "m1");
      const picked = [{ ...entry, email: { ...entry.email, mailboxIds: { [folderId]: true } } }];
      const { result } = renderHook(() =>
        useSelectionActions({ picked, folderId, inJunk: false, onClear: vi.fn() }),
      );
      const { archive, toggleSpam, targets, toSnooze, archiveAndClear, remove } = result.current;
      const moves = [archive, toggleSpam, targets.length, toSnooze, archiveAndClear];
      return { moves: moves.map(Boolean), remove: Boolean(remove) };
    };
    expect(offered("plan")).toEqual({ moves: [false, false, false, false, false], remove: true });
    expect(offered("in")).toEqual({ moves: [true, true, true, true, true], remove: true });
  });
});
