import { describe, expect, it } from "vitest";
import { type Category, DEFAULT_CATEGORIES } from "./categories";
import { memoryCategoryStore } from "./memory-store";
import { createCategoryRoutes, type SessionAccount } from "./routes";

const setup = (accounts: SessionAccount[] | null) => {
  const { saved, store } = memoryCategoryStore();
  const app = createCategoryRoutes({ store, accountsOf: async () => accounts });
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { send, saved };
};

const own: SessionAccount = { id: "own", isReadOnly: false, isPersonal: true };
const category = (name: string): Category => ({
  keyword: name.toLowerCase(),
  name,
  color: "violet",
});
const adding = (...names: string[]) => ({ set: names.map(category), removed: [] });

describe("/api/categories", () => {
  it("lists the categories of the person's accounts only", async () => {
    const { send } = setup([own]);
    expect(await (await send("GET", "/")).json()).toEqual({ own: DEFAULT_CATEGORIES });
    expect((await setup(null).send("GET", "/")).status).toBe(401);
  });

  it("changes them only in an account the person may write to", async () => {
    const { send, saved } = setup([own, { id: "info", isReadOnly: true, isPersonal: false }]);
    expect((await send("PATCH", "/own", adding("Angebot"))).status).toBe(200);
    expect(saved.own).toEqual([...DEFAULT_CATEGORIES, category("Angebot")]);
    expect((await send("PATCH", "/info", adding("Angebot"))).status).toBe(403);
    expect((await send("PATCH", "/fremd", adding("Angebot"))).status).toBe(404);
    expect((await setup(null).send("PATCH", "/own", adding("Angebot"))).status).toBe(401);
    expect((await send("PATCH", "/own", { set: [{ keyword: "x" }], removed: [] })).status).toBe(
      400,
    );
    expect(Object.keys(saved)).toEqual(["own"]);
  });

  it("behält, was zwei Personen gleichzeitig anlegen", async () => {
    const { send, saved } = setup([own]);
    await Promise.all(["Anna", "Jonas"].map((name) => send("PATCH", "/own", adding(`Von${name}`))));
    expect(saved.own).toEqual([...DEFAULT_CATEGORIES, category("VonAnna"), category("VonJonas")]);
  });

  it("nennt die Grenze, wenn eine neue nicht mehr hineinpasst, und lässt die Liste", async () => {
    const { send, saved } = setup([own]);
    const names = Array.from({ length: 27 }, (_, i) => `K${i}`);
    expect((await send("PATCH", "/own", adding(...names))).status).toBe(200);
    const refused = await send("PATCH", "/own", adding("Zuviel"));
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toContain("30");
    expect(saved.own).toHaveLength(30);
  });
});
