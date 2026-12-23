import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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

const writing = (sendAccountId: string, identities: Identity[], picked: string) => {
  const view = renderHook(
    (props: { gone: boolean; sendAccountId: string; identities: Identity[] }) => {
      const state = useComposerState("new", undefined, "info");
      useSenderAfterMove({ ...props, state, username: "max@w.test" });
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

  it("keeps the own address already picked for an answer from a mailbox shared to read", () => {
    const { result, rerender } = writing("max", OWN, "a");
    rerender({ gone: true, sendAccountId: "max", identities: OWN });
    expect(result.current.identityId).toBe("a");
  });
});
