import { describe, expect, it } from "vitest";
import type { Invocation, JmapClient } from "./client";
import { listPrincipals } from "./principals";

const people = Array.from({ length: 703 }, (_, i) => `p${i}`);

/** Wie Stalwart v1.3.2: mehr als 500 `ids` in einem `Principal/get` lehnt es ganz ab (unwrap_ids). */
const client = {
  request: async (calls: Invocation[]): Promise<Invocation[]> => {
    const [query, get] = calls;
    const from = Number(query![1].position ?? 0);
    const ids = people.slice(from, from + Number(query![1].limit ?? 5000));
    if (ids.length > 500) throw new Error("requestTooLarge");
    return [
      [query![0], { ids, total: people.length }, query![2]],
      [get![0], { list: ids.map((id) => ({ id })) }, get![2]],
    ];
  },
} as unknown as JmapClient;

describe("listPrincipals", () => {
  it("nennt in einer Firma mit mehr als 500 Personen alle", async () => {
    const list = await listPrincipals(client, "a");
    expect(list.map(({ id }) => id)).toEqual(people);
  });
});
