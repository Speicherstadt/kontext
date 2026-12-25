// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "../../server/categories/categories";
import { handleApi } from "./api";
import { createStore, type Store } from "./store";

const ORIGIN = "https://demo.test";

const call = async (store: Store, method: string, path: string, body?: unknown) => {
  const request = new Request(`${ORIGIN}${path}`, { method, body: JSON.stringify(body) });
  const response = await handleApi(store, request, new URL(request.url));
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
};

describe("Kategorien in der Demo", () => {
  it("wendet die Änderungen des Dialogs an wie der Server, mit derselben Grenze", async () => {
    const store = { ...createStore(), user: "jonas" };
    const angebot = { keyword: "angebot", name: "Angebot", color: "red" };
    const added = await call(store, "PATCH", "/api/categories/jonas", {
      set: [angebot],
      removed: ["erledigt"],
    });
    expect(added.status).toBe(200);
    const after = [...DEFAULT_CATEGORIES.filter((c) => c.keyword !== "erledigt"), angebot];
    expect((await call(store, "GET", "/api/categories")).json.jonas).toEqual(after);

    const many = Array.from({ length: 28 }, (_, i) => ({
      ...angebot,
      keyword: `k${i}`,
      name: `${i}`,
    }));
    const refused = await call(store, "PATCH", "/api/categories/jonas", { set: many, removed: [] });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toContain("30");
    expect((await call(store, "GET", "/api/categories")).json.jonas).toEqual(after);
  });
});
