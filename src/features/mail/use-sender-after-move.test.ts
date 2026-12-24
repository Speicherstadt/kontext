import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Identity } from "@/jmap/types";
import { useComposerState } from "./composer-state";
import { useSenderAfterMove } from "./use-sender-after-move";

const identity = (id: string, email: string) =>
  ({ id, email, name: "", replyTo: null }) as unknown as Identity;
// Identity ids count per account: the same id is another address elsewhere.
const INFO = [identity("b", "info@w.test")];
const OWN = [
  identity("a", "m.becker@w.test"),
  identity("b", "rechnung@w.test"),
  identity("c", "max@w.test"),
];

const writing = (
  sendAccountId: string,
  identities: Identity[],
  picked: string,
  switchSignature = vi.fn(),
) => {
  const view = renderHook(
    (props: { gone: boolean; sendAccountId: string; identities: Identity[] }) => {
      const state = useComposerState("new", undefined, "info");
      const { gone, sendAccountId: accountId } = props;
      useSenderAfterMove({
        state,
        isGone: (id) => gone && id !== "max",
        accountId,
        identities: props.identities,
        username: "max@w.test",
        switchSignature,
      });
      return state;
    },
    { initialProps: { gone: false, sendAccountId, identities } },
  );
  view.result.current.initialized.current = true;
  act(() => view.result.current.setIdentityId(picked));
  return view;
};

describe("a mailbox that goes while a mail is written in it", () => {
  it("leaves the mail with the own address and a draft to save", () => {
    const { result, rerender } = writing("info", INFO, "b");
    const before = result.current.changes;
    rerender({ gone: true, sendAccountId: "max", identities: [] });
    rerender({ gone: true, sendAccountId: "max", identities: OWN });
    expect(result.current.identityId).toBe("c");
    expect(result.current.changes).toBeGreaterThan(before);
  });

  it("takes the default „Antwort an“ of the mailbox that is gone along with its address", () => {
    const answersTo = (identity: Identity, email: string) =>
      ({ ...identity, replyTo: [{ name: null, email }] }) as Identity;
    const info = [answersTo(INFO[0]!, "team@w.test")];
    const own = OWN.map((each) => (each.id === "c" ? answersTo(each, "max.privat@w.test") : each));
    const { result, rerender } = writing("info", info, "b");
    act(() => result.current.setReplyTo(info[0]!.replyTo!));
    rerender({ gone: true, sendAccountId: "max", identities: own });
    expect(result.current.replyTo.map(({ email }) => email)).toEqual(["max.privat@w.test"]);
  });

  it("lets the signature follow to the own address, once", () => {
    const follow = vi.fn();
    const { rerender } = writing("info", INFO, "b", follow);
    expect(follow).not.toHaveBeenCalled();
    rerender({ gone: true, sendAccountId: "max", identities: OWN });
    rerender({ gone: true, sendAccountId: "max", identities: OWN });
    expect(follow.mock.calls).toEqual([[OWN[2]]]);
  });

  it("shows the „Antwort an“ that comes with the own address", () => {
    const replyTo = [{ name: null, email: "max.privat@w.test" }];
    const own = OWN.map((each) => (each.id === "c" ? { ...each, replyTo } : each));
    const { result, rerender } = writing("info", INFO, "b");
    rerender({ gone: true, sendAccountId: "max", identities: own });
    expect(result.current.replyTo).toEqual(replyTo);
    expect(result.current.showReplyTo).toBe(true);
  });

  it("keeps the own address already picked for an answer from a mailbox shared to read", () => {
    const { result, rerender } = writing("max", OWN, "a");
    rerender({ gone: true, sendAccountId: "max", identities: OWN });
    expect(result.current.identityId).toBe("a");
  });
});
