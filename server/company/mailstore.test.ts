import { describe, expect, it } from "vitest";
import { createMailstore } from "./mailstore";
import type { StalwartRequest } from "./management";

/** Wie Stalwart: höchstens 16 Aufrufe je Anfrage (`maxMethodCalls`), sonst HTTP 400. */
const stalwartLike = () => {
  const requests: number[] = [];
  const request = (async (calls) => {
    requests.push(calls.length);
    if (calls.length > 16) throw new Error("Stalwart-Verwaltung: 400");
    return calls.map(([method, { accountId }, id]) => [
      method,
      { list: [{ id: `inbox-${accountId}`, role: "inbox", shareWith: null }] },
      id,
    ]);
  }) as StalwartRequest;
  const unused = async () => "";
  return { mailstore: createMailstore(request, unused, unused), requests };
};

const mailboxes = (count: number) => Array.from({ length: count }, (_, index) => `g${index}`);

describe("Ordner der gemeinsamen Postfächer", () => {
  it.each([
    [0, []],
    [16, [16]],
    [42, [16, 16, 10]],
  ])("liest sie bei %i Postfächern in Anfragen, die Stalwart annimmt", async (count, sizes) => {
    const { mailstore, requests } = stalwartLike();
    const folders = await mailstore.listFolders(mailboxes(count));
    expect(requests).toEqual(sizes);
    expect(Object.keys(folders)).toEqual(mailboxes(count));
    for (const [id, list] of Object.entries(folders)) expect(list[0]!.id).toBe(`inbox-${id}`);
  });
});
