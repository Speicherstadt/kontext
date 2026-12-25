import { describe, expect, it, vi } from "vitest";
import { dropDraft, settleDraft } from "./draft-place";

/** Ein Entwurf im eigenen Konto, während die Mail über info@ geht; `answer` ist Stalwarts Antwort. */
const setup = (answer: () => Record<string, unknown>) => {
  const show = vi.fn();
  const savedDraft = { current: { accountId: "own", id: "d1" } as unknown };
  const place = {
    state: { savedDraft },
    client: { call: async () => answer() },
    queryClient: { invalidateQueries: vi.fn() },
    toast: { show },
  } as unknown as Parameters<typeof settleDraft>[0];
  return { place, show, savedDraft };
};

const kept = () => ({ notDestroyed: { d1: { type: "forbidden", description: "nein" } } });
const offline = () => {
  throw new Error("offline");
};

describe("the draft left behind in the other account", () => {
  it.each([
    ["Stalwart refuses", kept],
    ["the connection is gone", offline],
  ])("says that it stays, when %s", async (_, answer) => {
    const { place, show, savedDraft } = setup(answer);
    await settleDraft(place, "info", null);
    expect(show.mock.calls).toEqual([[expect.stringContaining("Entwürfe"), "error"]]);
    expect(savedDraft.current).toBeNull();
  });

  it.each([
    ["it is removed", () => ({ destroyed: ["d1"] })],
    ["it was gone already", () => ({ notDestroyed: { d1: { type: "notFound" } } })],
  ])("says nothing, when %s", async (_, answer) => {
    const { place, show } = setup(answer);
    await settleDraft(place, "info", "d2");
    expect(show).not.toHaveBeenCalled();
  });
});

describe("a discarded draft", () => {
  it("says that it stays, when it cannot be removed", async () => {
    const { place, show } = setup(kept);
    await dropDraft(place, { accountId: "own", id: "d1" });
    expect(show).toHaveBeenCalledTimes(1);
  });
});
