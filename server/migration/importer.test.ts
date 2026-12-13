import { describe, expect, it } from "vitest";
import { createImporter } from "./importer";

type Call = [string, Record<string, unknown>, string];

/** Ein Stalwart mit `count` Mails e1…; beantwortet Email/query + Email/get in einer Anfrage. */
const account = (count: number) => {
  const queries: Record<string, unknown>[] = [];
  const request = async (calls: Call[]): Promise<Call[]> => {
    const [[, query, q], [, , g]] = calls as [Call, Call];
    queries.push(query);
    const position = query.position as number;
    const ids = Array.from({ length: count }, (_, n) => `e${n + 1}`).slice(
      position,
      position + (query.limit as number),
    );
    const list = ids.map((id) => ({ id, messageId: id === "e2" ? null : [`${id}@x`, `${id}@y`] }));
    return [
      ["Email/query", { ids }, q],
      ["Email/get", { list }, g],
    ];
  };
  const importer = createImporter(request as never, async () => "blob");
  return { importer, queries };
};

describe("knownMessageIds", () => {
  it("reads the account in pages of 500 until a page is not full", async () => {
    const { importer, queries } = account(1203);
    const known = await importer.knownMessageIds("a");
    expect(queries).toEqual([
      { accountId: "a", position: 0, limit: 500 },
      { accountId: "a", position: 500, limit: 500 },
      { accountId: "a", position: 1000, limit: 500 },
    ]);
    // Jede Mail außer e2 unter ihren beiden IDs.
    expect(known.size).toBe(2404);
    expect(known.get("e1203@y")).toBe("e1203");
    expect(known.has("e2@x")).toBe(false);
  });

  it("asks once more after a full last page, and only for mail since a date", async () => {
    const { importer, queries } = account(500);
    const known = await importer.knownMessageIds("a", new Date("2026-01-02T03:04:05.678Z"));
    expect(queries.map((query) => query.position)).toEqual([0, 500]);
    expect(queries[0]!.filter).toEqual({ after: "2026-01-02T03:04:05Z" });
    expect(known.size).toBe(998);
  });
});
