// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ensureServerAccount } from "../stalwart-setup";
import { createManagement, createRequest, type Invocation } from "./management";
import { createResources } from "./resources";

/**
 * Wie Stalwart v1.3.2 antwortet: `x:Account/get` mit `ids: null` gibt die ersten 500 ohne Hinweis,
 * mit mehr als 500 `ids` lehnt es ab (registry_object_get in crates/jmap/src/registry/get.rs,
 * unwrap_ids in crates/jmap-proto/src/method/get.rs). `x:Account/query` gibt höchstens
 * `maxQueryResults` und sagt es nicht: `limit` fehlt in der Antwort, anders als RFC 8620 §5.5 es will
 * (extract_parameters in crates/jmap/src/registry/query.rs); nur `total` nennt alle, wenn gefragt.
 * `afterPage` ändert die Konten zwischen zwei Anfragen.
 */
const stalwartWith = (
  accounts: Record<string, unknown>[],
  { get = 500, query = 5000, afterPage = () => {} } = {},
) => {
  const requests: string[][] = [];
  const request = async (calls: Invocation[]): Promise<Invocation[]> => {
    requests.push(calls.map(([method]) => method));
    let ids: string[] = [];
    const answers = calls.map(([method, args, id]): Invocation => {
      if (method === "x:Account/query") {
        const type = (args.filter as { "@type"?: string } | undefined)?.["@type"];
        const found = accounts.filter((account) => !type || account["@type"] === type);
        const from = Number(args.position ?? 0);
        const asked = Number(args.limit ?? query);
        ids = found.slice(from, from + Math.min(asked, query)).map((account) => String(account.id));
        return [method, { ids, ...(args.calculateTotal === true && { total: found.length }) }, id];
      }
      if (method === "x:Account/get") {
        const wanted = args["#ids"] ? ids : (args.ids as string[] | null);
        if (wanted && wanted.length > get) throw tooLarge();
        const list = wanted
          ? accounts.filter((account) => wanted.includes(String(account.id)))
          : accounts.slice(0, get);
        return [method, { list }, id];
      }
      if (method === "x:Domain/get") return [method, { list: [{ id: "d", name: "firma.de" }] }, id];
      return [method, {}, id];
    });
    afterPage();
    return answers;
  };
  return { request, requests };
};

const tooLarge = () =>
  Object.assign(new Error("The number of ids requested exceeds the maximum"), {
    type: "requestTooLarge",
  });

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

  it("nimmt kleinere Seiten, wo Stalwart weniger Konten auf einmal gibt", async () => {
    const { request } = stalwartWith(people(250), { get: 100 });
    const accounts = await createManagement(request).listAccounts();
    expect(new Set(accounts.map(({ id }) => id)).size).toBe(250);
  });

  it("lässt niemanden aus, wenn währenddessen ein Konto verschwindet", async () => {
    const accounts = people(1203);
    const { request } = stalwartWith(accounts, {
      afterPage: () => {
        if (accounts.length === 1203) accounts.splice(3, 1);
      },
    });
    const ids = (await createManagement(request).listAccounts()).map(({ id }) => id);
    expect(ids).toContain("u500");
    expect(ids).toHaveLength(new Set(ids).size);
    expect(new Set(ids).size).toBe(1203);
  });

  it("reicht jeden anderen Fehler sofort durch", async () => {
    const request = vi.fn(async () => {
      throw new Error("Stalwart-Verwaltung: 503");
    });
    await expect(createManagement(request).listAccounts()).rejects.toThrow("503");
    expect(request).toHaveBeenCalledOnce();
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

describe("ein abgelehnter Aufruf", () => {
  it("behält die Art des Fehlers: Daran erkennt das Lesen zu große Seiten", async () => {
    const error = ["error", { type: "requestTooLarge", description: "Too many ids" }, "0"];
    vi.stubGlobal("fetch", async () => Response.json({ methodResponses: [error] }));
    const asked = createRequest("http://stalwart.test", "API_x")([["x:Account/get", {}, "0"]]);
    await expect(asked).rejects.toMatchObject({
      message: "Too many ids",
      type: "requestTooLarge",
    });
    vi.unstubAllGlobals();
  });
});
