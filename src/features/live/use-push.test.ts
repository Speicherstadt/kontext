import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { applyStateChange } from "./use-push";

/** Geladen: Postfächer von Max und von Sandra, die ihm etwas freigibt, und der Chat. */
const loaded = () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["session"], { accounts: { max: {}, sandra: {} } });
  const keys = [["max", "mailboxes"], ["sandra", "mailboxes"], ["chat"]];
  for (const key of keys) queryClient.setQueryData(key, []);
  const stale = () =>
    keys.filter((key) => queryClient.getQueryState(key)?.isInvalidated).map(([first]) => first);
  return { queryClient, stale };
};

describe("applyStateChange", () => {
  it("refreshes only the account that changed", () => {
    const { queryClient, stale } = loaded();
    applyStateChange(queryClient, { max: { Email: "2" } });
    expect(stale()).toEqual(["max"]);
  });

  // Stalwart meldet eine Freigabe nur im eigenen Konto; die Rechte stehen am Ordner des anderen.
  it("refreshes the others' accounts too when a share changed", () => {
    const { queryClient, stale } = loaded();
    applyStateChange(queryClient, { max: { ShareNotification: "2" } });
    expect(stale()).toEqual(["max", "sandra"]);
  });
});
