// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ensureServerAccount } from "../stalwart-setup";
import { createManagement, type Invocation } from "./management";
import { createResources } from "./resources";

/**
 * Wie Stalwart v1.3.2 antwortet: `x:Account/get` mit `ids: null` gibt die ersten 500 ohne Hinweis,
 * mit mehr als 500 `ids` lehnt es ab (registry_object_get in crates/jmap/src/registry/get.rs,
 * unwrap_ids in crates/jmap-proto/src/method/get.rs); `x:Account/query` nennt `limit`, wenn es
 * weniger gibt als gefragt (QueryResponseBuilder::new in crates/jmap/src/api/query.rs).
 */
const stalwartWith = (accounts: Record<string, unknown>[], { get = 500, query = 5000 } = {}) => {
  const requests: string[][] = [];
  const request = async (calls: Invocation[]): Promise<Invocation[]> => {
    requests.push(calls.map(([method]) => method));
    let ids: string[] = [];
    return calls.map(([method, args, id]): Invocation => {
      if (method === "x:Account/query") {
        const type = (args.filter as { "@type"?: string } | undefined)?.["@type"];
        const found = accounts.filter((account) => !type || account["@type"] === type);
        const from = Number(args.position ?? 0);
        const asked = Number(args.limit ?? query);
        ids = found.slice(from, from + Math.min(asked, query)).map((account) => String(account.id));
        return [method, { ids, ...(asked > query && { limit: query }) }, id];
      }
      if (method === "x:Account/get") {
        const wanted = args["#ids"] ? ids : (args.ids as string[] | null);
        if (wanted && wanted.length > get) throw new Error("requestTooLarge");
        const list = wanted
          ? accounts.filter((account) => wanted.includes(String(account.id)))
          : accounts.slice(0, get);
        return [method, { list }, id];
      }
      if (method === "x:Domain/get") return [method, { list: [{ id: "d", name: "firma.de" }] }, id];
      return [method, {}, id];
    });
  };
  return { request, requests };
};

const people = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `u${i}`, "@type": "User", domainId: "d" }));

describe("Firmen mit mehr als 500 Konten", () => {
  it("liest alle Konten, Seite um Seite", async () => {
    const { request, requests } = stalwartWith(people(1203));
    const accounts = await createManagement(request).listAccounts();
    expect(new Set(accounts.map(({ id }) => id)).size).toBe(1203);
    expect(requests).toHaveLength(3);
  });

  it("braucht für eine kleine Firma eine Anfrage", async () => {
    const { request, requests } = stalwartWith(people(12));
    expect(await createManagement(request).listAccounts()).toHaveLength(12);
    expect(requests).toHaveLength(1);
  });

  it("folgt einer kleineren Seitengröße von Stalwart", async () => {
    const { request } = stalwartWith(people(250), { query: 100 });
    expect(await createManagement(request).listAccounts()).toHaveLength(250);
  });

  it("findet einen Raum hinter den ersten 500 Konten", async () => {
    const room = { id: "r1", "@type": "Resource", name: "raum1", domainId: "d" };
    const { request } = stalwartWith([...people(500), room]);
    const list = await createResources(request).list([{ id: "d", name: "firma.de" }]);
    expect(list.map(({ id }) => id)).toEqual(["r1"]);
  });

  it("findet das Konto des Servers hinter den ersten 500 und legt keinen zweiten Schlüssel an", async () => {
    const own = {
      id: "k1",
      "@type": "User",
      name: "kontext-server",
      domainId: "d",
      roles: { "@type": "Custom", roleIds: { f: true } },
      credentials: { "0": { "@type": "ApiKey" } },
    };
    const { request } = stalwartWith([...people(500), own]);
    const result = await ensureServerAccount(request, () => request, {
      roleId: "f",
      newPassword: () => "zufällig",
    });
    expect(result.ok && result.value.messages.join()).toContain("hat schon einen API-Schlüssel");
  });
});
