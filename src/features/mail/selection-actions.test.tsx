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
vi.mock("./queries", () => ({ useAllMailboxes: () => ({}), useMailAccounts: () => [] }));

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
});
