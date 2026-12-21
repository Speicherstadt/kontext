import { describe, expect, it } from "vitest";
import { createGraph } from "./graph";

const urls = { login: "https://login.test", graph: "https://graph.test/v1.0" };
const credentials = { tenantId: "t", clientId: "c", clientSecret: "s" };

/** A fetch that answers from a list and records the requests. */
const fakeFetch = (answers: Response[]) => {
  const requests: string[] = [];
  const fn = (async (input: string | URL | Request) => {
    requests.push(String(input));
    return answers.shift() ?? new Response("{}", { status: 500 });
  }) as typeof fetch;
  return { fn, requests };
};

const token = () => Response.json({ access_token: "x", expires_in: 3600 });

describe("createGraph", () => {
  it("gets a token, follows the pages and keeps the delta link", async () => {
    const { fn, requests } = fakeFetch([
      token(),
      Response.json({ value: [1], "@odata.nextLink": "https://graph.test/v1.0/next" }),
      Response.json({ value: [2], "@odata.deltaLink": "https://graph.test/v1.0/delta" }),
    ]);
    const result = await createGraph(credentials, urls, fn).all<number>("/items");
    expect(result).toEqual({ items: [1, 2], deltaLink: "https://graph.test/v1.0/delta" });
    expect(requests).toEqual([
      "https://login.test/t/oauth2/v2.0/token",
      "https://graph.test/v1.0/items",
      "https://graph.test/v1.0/next",
    ]);
  });

  it("waits when Graph throttles and tries again", async () => {
    const { fn } = fakeFetch([
      token(),
      new Response("{}", { status: 429, headers: { "retry-after": "0" } }),
      Response.json({ value: [] }),
    ]);
    expect(await createGraph(credentials, urls, fn).get("/x")).toEqual({ value: [] });
  });

  it("says why Microsoft refuses the app", async () => {
    const { fn } = fakeFetch([
      Response.json(
        { error_description: "AADSTS7000215: Invalid client secret.\r\nTrace" },
        { status: 401 },
      ),
    ]);
    expect(await createGraph(credentials, urls, fn).authorize()).toEqual({
      ok: false,
      error: "AADSTS7000215: Invalid client secret.",
    });
  });

  it("keeps the last delta link a page named and uses one token for all pages", async () => {
    const { fn, requests } = fakeFetch([
      token(),
      Response.json({ value: [1], "@odata.deltaLink": "a", "@odata.nextLink": "/zwei" }),
      Response.json({ value: [2, 3], "@odata.nextLink": "/drei" }),
      Response.json({ value: [] }),
    ]);
    const graph = createGraph(credentials, urls, fn);
    expect(await graph.all<number>("/eins")).toEqual({ items: [1, 2, 3], deltaLink: "a" });
    expect(requests.filter((url) => url.includes("oauth2"))).toHaveLength(1);
  });

  it("keeps the later of two delta links", async () => {
    const { fn } = fakeFetch([
      token(),
      Response.json({ value: [1], "@odata.deltaLink": "a", "@odata.nextLink": "/zwei" }),
      Response.json({ value: [2], "@odata.deltaLink": "b" }),
    ]);
    expect(await createGraph(credentials, urls, fn).all<number>("/eins")).toEqual({
      items: [1, 2],
      deltaLink: "b",
    });
  });

  it("ends at an empty link to the next page, and asks nothing for an empty address", async () => {
    const { fn, requests } = fakeFetch([
      token(),
      Response.json({ value: [1], "@odata.nextLink": "" }),
      Response.json({ value: [2] }),
    ]);
    const graph = createGraph(credentials, urls, fn);
    expect(await graph.all<number>("/eins")).toEqual({ items: [1], deltaLink: undefined });
    expect(requests).toHaveLength(2);
    expect(await graph.all<number>("")).toEqual({ items: [], deltaLink: undefined });
    expect(requests).toHaveLength(2);
  });

  it("follows thousands of pages", async () => {
    const pages = 3000;
    const fn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("oauth2")) return token();
      const page = Number(url.split("/").pop());
      return Response.json({
        value: [page],
        ...(page < pages ? { "@odata.nextLink": `https://graph.test/v1.0/${page + 1}` } : {}),
      });
    }) as typeof fetch;
    const { items, deltaLink } = await createGraph(credentials, urls, fn).all<number>("/1");
    expect(items).toHaveLength(pages);
    expect(items.at(-1)).toBe(pages);
    expect(deltaLink).toBeUndefined();
  });

  it("tries a throttled request six times, then gives Graph's answer as the error", async () => {
    const throttled = () => new Response("{}", { status: 429, headers: { "retry-after": "0" } });
    const five = fakeFetch([token(), ...Array.from({ length: 5 }, throttled), Response.json(7)]);
    expect(await createGraph(credentials, urls, five.fn).get("/x")).toBe(7);
    const six = fakeFetch([
      token(),
      ...Array.from({ length: 5 }, throttled),
      Response.json({ error: { message: "Zu viele Anfragen" } }, { status: 503 }),
      Response.json(7),
    ]);
    await expect(createGraph(credentials, urls, six.fn).get("/x")).rejects.toThrow(
      "Microsoft Graph 503: Zu viele Anfragen",
    );
    expect(six.requests).toHaveLength(7);
  });

  it("names the address when Graph gives no reason", async () => {
    const { fn } = fakeFetch([token(), new Response("nichts", { status: 404 })]);
    await expect(createGraph(credentials, urls, fn).get("/fehlt")).rejects.toThrow(
      "Microsoft Graph 404: /fehlt",
    );
  });
});
