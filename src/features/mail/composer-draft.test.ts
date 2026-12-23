import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity, Mailbox } from "@/jmap/types";
import { type DraftInput, useComposerDraft } from "./composer-draft";
import type { OutgoingMail } from "./composer-files";
import { useComposerState } from "./composer-state";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
beforeEach(() => navigate.mockClear());

/** A mail being written whose draft is refused, as for a file left in a mailbox that is gone. */
const writing = () => {
  const show = vi.fn();
  const draftMail = vi.fn(async (): Promise<OutgoingMail> => {
    throw new Error("blobNotFound");
  });
  const { result } = renderHook(() => {
    const state = useComposerState("new", undefined, "info");
    const draft = useComposerDraft({
      state,
      client: {},
      queryClient: new QueryClient(),
      mode: "new",
      editor: null,
      pics: { images: [] },
      identity: { id: "i1" } as Identity,
      drafts: { id: "d1" } as Mailbox,
      draftMail,
      toast: { show },
    } as unknown as DraftInput);
    return { state, draft };
  });
  result.current.state.initialized.current = true;
  act(() => result.current.state.setSubject("Angebot"));
  return { result, show, draftMail };
};

describe("closing a mail that cannot be saved", () => {
  it("keeps it open and says why, also the second time", async () => {
    const { result, show, draftMail } = writing();
    await act(() => result.current.draft.close());
    await act(() => result.current.draft.close());
    expect(navigate).not.toHaveBeenCalled();
    expect(draftMail).toHaveBeenCalledTimes(2);
    expect(show.mock.calls.map(([text]) => text)).toEqual([
      expect.stringContaining("blobNotFound"),
      expect.stringContaining("blobNotFound"),
    ]);
  });

  it("keeps it open after the autosave failed on its own", async () => {
    vi.useFakeTimers();
    const { result } = writing();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    vi.useRealTimers();
    await act(() => result.current.draft.close());
    expect(navigate).not.toHaveBeenCalled();
  });
});
