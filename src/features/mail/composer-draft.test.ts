import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Identity, Mailbox } from "@/jmap/types";
import { FLUSH_LIMIT_MS } from "@/lib/draft-flush";
import { type DraftInput, useComposerDraft } from "./composer-draft";
import type { OutgoingMail } from "./composer-files";
import { switchSender, useComposerState } from "./composer-state";

const navigate = vi.fn();
/** Fragt vor jedem anderen Weg aus dem Formular (`useBlocker`), ob er gesperrt ist. */
type Way = { pathname: string; search: Record<string, unknown> };
const way = vi.hoisted(() => ({
  blocked: async (_ways: { current: Way; next: Way }) => false,
  asksOnUnload: (): boolean => false,
}));
vi.mock("@tanstack/react-router", () => ({
  useBlocker: (options: {
    shouldBlockFn: typeof way.blocked;
    enableBeforeUnload: () => boolean;
  }) => {
    way.blocked = options.shouldBlockFn;
    way.asksOnUnload = options.enableBeforeUnload;
  },
  useNavigate: () => navigate,
}));
const confirm = vi.fn(async (_question: { title: string }) => true);
vi.mock("@/components/ui/confirm", () => ({ useConfirm: () => confirm }));
beforeEach(() => {
  navigate.mockReset();
  confirm.mockReset().mockResolvedValue(true);
  document.body.innerHTML = "";
});

/** A mail being written whose draft is refused, as for a file left in a mailbox that is gone. */
const writing = (
  over: Partial<DraftInput> = {},
  sourceEmailId?: string,
  subject = "Angebot",
  initialized = true,
) => {
  const show = vi.fn();
  const draftMail = vi.fn(async (): Promise<OutgoingMail> => {
    throw new Error("blobNotFound");
  });
  const { result, rerender, unmount } = renderHook(() => {
    const state = useComposerState(over.mode ?? "new", sourceEmailId, "info");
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
      ...over,
    } as unknown as DraftInput);
    return { state, draft };
  });
  result.current.state.initialized.current = initialized;
  rerender();
  if (subject) act(() => result.current.state.setSubject(subject));
  return { result, show, draftMail, rerender, unmount };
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

  it("keeps it open without a sender or a folder for drafts, where nothing can be saved", async () => {
    for (const missing of [{ identity: undefined }, { drafts: undefined }]) {
      const { result, show } = writing(missing);
      await act(() => result.current.draft.close());
      expect(navigate).not.toHaveBeenCalled();
      expect(show).toHaveBeenCalledOnce();
    }
  });

  // Das Formular lässt sich ausfüllen, bevor die Absender da sind (composer-fill.ts, `keep`).
  it("keeps it open while the senders have not loaded", async () => {
    const { result, show } = writing({ identity: undefined });
    result.current.state.initialized.current = false;
    await act(() => result.current.draft.close());
    expect(navigate).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledOnce();
  });
});

describe("the autosave of a mail nobody has written in", () => {
  it("leaves an answer as it was opened alone, and saves it once something is written", async () => {
    vi.useFakeTimers();
    const { result, rerender, draftMail } = writing({ mode: "reply" }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.initialized.current = true;
    });
    rerender();
    await act(() => vi.advanceTimersByTimeAsync(2500));
    expect(draftMail).not.toHaveBeenCalled();
    act(() => result.current.state.setChanges((n) => n + 1));
    await act(() => vi.advanceTimersByTimeAsync(2500));
    vi.useRealTimers();
    expect(draftMail).toHaveBeenCalledOnce();
  });

  it("brings a draft it has written back to what the mail holds again", async () => {
    vi.useFakeTimers();
    const { result, rerender, draftMail } = writing({ mode: "reply" }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.initialized.current = true;
    });
    rerender();
    act(() => result.current.state.setSubject("Re: Angebot 2"));
    await act(() => vi.advanceTimersByTimeAsync(2500));
    result.current.state.savedDraft.current = { accountId: "info", id: "m1" };
    act(() => result.current.state.setSubject("Re: Angebot"));
    await act(() => vi.advanceTimersByTimeAsync(2500));
    vi.useRealTimers();
    expect(draftMail).toHaveBeenCalledTimes(2);
  });
});

const HERE: Way = { pathname: "/mail/a/inbox", search: { compose: "new" } };
const leaving = (next: Way = { pathname: "/calendar", search: {} }) =>
  act(() => way.blocked({ current: HERE, next }));

describe("leaving the form for another area", () => {
  it("saves no draft of a mail as it was opened: an answer, or a new one with only its signature", async () => {
    const { result, rerender, draftMail } = writing({ mode: "reply" }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.setChanges((n) => n + 1);
      result.current.state.initialized.current = true;
    });
    rerender();
    expect(await leaving()).toBe(false);
    expect(draftMail).not.toHaveBeenCalled();
  });

  it("saves what was written since, and stays where that is refused", async () => {
    const { draftMail } = writing({ mode: "reply" });
    expect(await leaving()).toBe(true);
    expect(draftMail).toHaveBeenCalledOnce();
  });
});

describe("leaving a mail while its save hangs", () => {
  it("goes on after a while, and then no longer says that the mail stays open", async () => {
    const saving = Promise.withResolvers<OutgoingMail>();
    vi.useFakeTimers();
    const { show, unmount } = writing({ draftMail: () => saving.promise });
    const blocked = way.blocked({ current: HERE, next: { pathname: "/calendar", search: {} } });
    await act(() => vi.advanceTimersByTimeAsync(FLUSH_LIMIT_MS + 100));
    vi.useRealTimers();
    expect(await blocked).toBe(false);
    unmount();
    saving.reject(new Error("offline"));
    await vi.waitFor(() => expect(show).toHaveBeenCalledOnce());
    expect(show.mock.calls[0]?.[0]).toContain("offline");
    expect(show.mock.calls[0]?.[0]).not.toMatch(/bleibt offen|stays open/);
  });
});

describe("leaving a mail with „Vertraulich senden“ on, of which there is no draft", () => {
  const confidential = (mode: DraftInput["mode"] = "new", subject = "Gehalt") => {
    const form = writing({ mode }, undefined, subject);
    act(() => form.result.current.state.setEncrypt(true));
    return form;
  };

  it("asks first and stays open after a no, on closing and on any other way", async () => {
    confirm.mockResolvedValue(false);
    const { result } = confidential();
    await act(() => result.current.draft.close());
    expect(navigate).not.toHaveBeenCalled();
    expect(await leaving()).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(way.asksOnUnload()).toBe(true);
  });

  it("goes after a yes", async () => {
    const { result } = confidential();
    expect(await leaving()).toBe(false);
    await act(() => result.current.draft.close());
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("does not ask for an answer as it was opened, nor for a normal mail", async () => {
    const { result } = confidential("reply", "");
    expect(await leaving()).toBe(false);
    await act(() => result.current.draft.close());
    writing();
    await leaving();
    expect(way.asksOnUnload()).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does not ask where the form stays, as for another filter of the list", async () => {
    confidential();
    expect(await leaving({ ...HERE, search: { compose: "new", unread: true } })).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does not ask when the open mail closes beside an answer to another card (`source`)", async () => {
    confidential("reply");
    const answering = { compose: "reply", source: "m1" };
    const current = { ...HERE, search: { ...answering, email: "m2" } };
    const blocked = await act(() => way.blocked({ current, next: { ...HERE, search: answering } }));
    expect(blocked).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("discarding a mail whose draft is just being refused", () => {
  it("closes it, as the notice says", async () => {
    const refused = Promise.withResolvers<OutgoingMail>();
    vi.useFakeTimers();
    const { result } = writing({ draftMail: () => refused.promise });
    await act(() => vi.advanceTimersByTimeAsync(2500));
    vi.useRealTimers();
    expect(result.current.state.saving.current).not.toBeNull();
    await act(async () => {
      const discarding = result.current.draft.discard();
      refused.reject(new Error("blobNotFound"));
      await discarding.catch(() => undefined);
    });
    expect(navigate).toHaveBeenCalledOnce();
  });
});

describe("the autosave", () => {
  const autosave = async () => {
    await act(() => vi.advanceTimersByTimeAsync(2500));
    vi.useRealTimers();
  };

  it("makes no draft of an answer as it was opened", async () => {
    vi.useFakeTimers();
    const { result, rerender, draftMail } = writing({ mode: "reply" }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.initialized.current = true;
    });
    rerender();
    await autosave();
    expect(draftMail).not.toHaveBeenCalled();
  });

  it("still writes the draft of an answer once a saved change is taken back", async () => {
    vi.useFakeTimers();
    const { result, rerender, draftMail } = writing({ mode: "reply" }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.initialized.current = true;
    });
    rerender();
    act(() => result.current.state.setSubject("Re: Angebot intern"));
    act(() => result.current.draft.markSaved());
    result.current.state.savedDraft.current = { accountId: "info", id: "e9" };
    act(() => result.current.state.setSubject("Re: Angebot"));
    await autosave();
    expect(draftMail).toHaveBeenCalledOnce();
  });

  it("writes the draft again when only the sender or „Antwort an“ changes", async () => {
    const changes: ((state: ReturnType<typeof useComposerState>) => void)[] = [
      (state) => state.setIdentityId("i2"),
      (state) => state.setReplyTo([{ name: null, email: "service@example.test" }]),
    ];
    for (const change of changes) {
      vi.useFakeTimers();
      const { result, draftMail } = writing();
      act(() => result.current.draft.markSaved());
      act(() => change(result.current.state));
      await act(() => vi.advanceTimersByTimeAsync(2500));
      vi.useRealTimers();
      expect(draftMail).toHaveBeenCalledOnce();
    }
  });
});

describe("the question before discarding", () => {
  /** Filled by the app (composer-fill.ts), nothing written yet. */
  const filled = (over: Partial<DraftInput> = {}, sourceEmailId?: string) => {
    const call = vi.fn(async () => ({}));
    const form = writing(
      { client: { call } as unknown as DraftInput["client"], ...over },
      sourceEmailId,
      "",
    );
    return { ...form, call, discard: () => act(() => form.result.current.draft.discard()) };
  };

  it("keeps the mail and its draft when the answer is no", async () => {
    confirm.mockResolvedValue(false);
    const { result, discard, call } = filled({ mode: "draft" }, "e1");
    await discard();
    expect(confirm).toHaveBeenCalledOnce();
    expect(call).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(result.current.state.savedDraft.current).toEqual({ accountId: "info", id: "e1" });
  });

  it("removes an opened draft only after a yes, also when nothing was changed", async () => {
    const { discard, call } = filled({ mode: "draft" }, "e1");
    await discard();
    expect(confirm).toHaveBeenCalledOnce();
    expect(call).toHaveBeenCalledWith("Email/set", { accountId: "info", destroy: ["e1"] });
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("does not ask for an answer as it was opened", async () => {
    const { discard } = filled({ mode: "reply" });
    await discard();
    expect(confirm).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("asks once something was written", async () => {
    const { result, discard } = filled({ mode: "reply" });
    act(() => result.current.state.setSubject("Re: Angebot"));
    await discard();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("asks for a change of the text or any other field, a swapped file and one still uploading", async () => {
    const file = (name: string) => ({ blobId: name, name, type: "text/plain", size: 3 });
    const person = [{ name: null, email: "kunde@example.test" }];
    const changes: ((state: ReturnType<typeof useComposerState>) => void)[] = [
      // Every change of the text (composer-editor.ts).
      (state) => state.setChanges((n) => n + 1),
      (state) => state.setTo(person),
      (state) => state.setCc(person),
      (state) => state.setBcc(person),
      (state) => state.setReplyTo(person),
      (state) => state.setAttachments([file("neu.txt")]),
      (state) => state.setUploading(1),
    ];
    for (const change of changes) {
      confirm.mockClear();
      const { result, rerender } = writing({ mode: "forward" }, undefined, "", false);
      act(() => {
        result.current.state.setSubject("Fwd: Angebot");
        result.current.state.setAttachments([file("alt.txt")]);
        result.current.state.initialized.current = true;
      });
      rerender();
      act(() => change(result.current.state));
      await act(() => result.current.draft.discard());
      expect(confirm).toHaveBeenCalledOnce();
    }
  });

  it("does not ask for another sender alone, whose „Antwort an“ comes along", async () => {
    const own = { id: "i1", replyTo: null } as Identity;
    const info = { id: "i2", replyTo: [{ name: null, email: "service@example.test" }] } as Identity;
    const { result, rerender } = writing({ mode: "reply", identity: info }, undefined, "", false);
    act(() => {
      result.current.state.setSubject("Re: Angebot");
      result.current.state.initialized.current = true;
    });
    rerender();
    act(() => switchSender(result.current.state, own, info));
    expect(result.current.state.replyTo).toEqual(info.replyTo);
    await act(() => result.current.draft.discard());
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does not ask because the autosave gave a file its blob in the draft", async () => {
    const file = { blobId: "b1", name: "alt.txt", type: "text/plain", size: 3 };
    const { result, rerender } = writing({ mode: "forward" }, undefined, "", false);
    act(() => {
      result.current.state.setAttachments([file]);
      result.current.state.initialized.current = true;
    });
    rerender();
    act(() => result.current.state.setAttachments([{ ...file, blobId: "b2" }]));
    await act(() => result.current.draft.discard());
    expect(confirm).not.toHaveBeenCalled();
  });

  it("asks for what was written before the form was filled", async () => {
    const { result, rerender } = writing({}, undefined, "", false);
    act(() => result.current.state.setSubject("Angebot"));
    result.current.state.initialized.current = true;
    rerender();
    await act(() => result.current.draft.discard());
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("does not ask when everything written is gone again", async () => {
    const { result, discard } = filled();
    act(() => result.current.state.setSubject("Neu"));
    act(() => result.current.state.setSubject(""));
    await discard();
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("the focus after leaving the form", () => {
  const list = () => document.querySelector("[data-skip-target]");
  const main = () => document.querySelector("main");
  /** As the page is once the form is gone; jsdom lays nothing out, so `offsetParent` is set here. */
  const page = () => {
    document.body.innerHTML = "<input /><section data-skip-target></section><main></main>";
    for (const el of document.querySelectorAll("section, main"))
      Object.defineProperty(el, "offsetParent", { value: document.body });
  };

  /** `email`: the mail the address names while writing. */
  const left = async (mode: DraftInput["mode"] = "new", email?: string) => {
    navigate.mockImplementation(async ({ search }) => search({ email }));
    const { result, unmount } = writing({ mode });
    await act(() => result.current.draft.leave());
    unmount();
    await new Promise((resolve) => setTimeout(resolve));
  };

  it("goes to the list after a new mail", async () => {
    page();
    await left();
    expect(document.activeElement).toBe(list());
  });

  it("goes to the mail still open after an answer", async () => {
    page();
    await left("reply", "e1");
    expect(document.activeElement).toBe(main());
  });

  it("goes to the list after several mails forwarded as files, where none is open", async () => {
    page();
    await left("forwardEml");
    expect(document.activeElement).toBe(list());
  });

  it("is left alone when the form goes without being left, as with another folder", async () => {
    page();
    writing().unmount();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(document.body);
  });

  it("stays where it was put meanwhile", async () => {
    page();
    const field = document.querySelector("input");
    field?.focus();
    await left();
    expect(document.activeElement).toBe(field);
  });
});
