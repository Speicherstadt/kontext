// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryCategoryStore } from "../categories/memory-store";
import { createCategoryRoutes, type SessionAccount } from "../categories/routes";
import { viewerOf } from "../chat/routes";
import type { PhotoStore } from "../photos/store";
import type { Snippet } from "../snippets/snippets";
import type { SnippetStore } from "../snippets/store";
import { memorySnoozeStore } from "../snooze/memory-store";
import { createHub } from "./hub";
import { createLiveRoutes } from "./routes";
import { announceSharedData } from "./shared-data";

const own = (id: string): SessionAccount => ({ id, isPersonal: true, isReadOnly: false });
const info: SessionAccount = { id: "info", isPersonal: false, isReadOnly: false };

/** Lässt laufen, was schon ansteht: die Frage nach dem Zugriff und das Schreiben in den Strom. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Ein Server mit der Live-Verbindung; `access` ist, was Stalwart gerade für jede Person nennt. */
const setup = () => {
  const access: Record<string, SessionAccount[] | null | Error> = {
    anna: [own("anna"), info],
    max: [own("max")],
  };
  const accountsOf = async (request: Request) => {
    const accounts = access[request.headers.get("x-person") ?? ""] ?? null;
    if (accounts instanceof Error) throw accounts;
    return accounts;
  };
  const hub = createHub();
  const live = createLiveRoutes({
    hub,
    viewerOf: async (request) => {
      const accounts = await accountsOf(request);
      return accounts && viewerOf(accounts);
    },
  });
  /** Ein offener Tab: was er hört (ohne, wer da ist) und ob seine Verbindung noch steht. */
  const open = async (person: string) => {
    const leaving = new AbortController();
    const response = await live.request("/", {
      headers: { "x-person": person },
      signal: leaving.signal,
    });
    const tab = { text: "", ended: false };
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    void (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        tab.text += value;
      }
      tab.ended = true;
    })();
    closing.push(() => void reader.cancel());
    await settled();
    return {
      heard: () =>
        [...tab.text.matchAll(/^data: (.*)$/gm)]
          .map(([, data]) => JSON.parse(data!) as { type: string })
          .filter(({ type }) => type !== "presence"),
      ended: () => tab.ended,
    };
  };
  return { access, accountsOf, hub, open, tell: announceSharedData(hub) };
};

const closing: (() => void)[] = [];
afterEach(() => {
  for (const close of closing.splice(0)) close();
});

const categoryStore = () => memoryCategoryStore().store;

describe("geteilte Daten über die Live-Verbindung", () => {
  it("meldet Kategorien in jedem Tab derer, die das Postfach öffnen können, ohne Inhalt", async () => {
    const { accountsOf, open, tell } = setup();
    const [first, second, max] = [await open("anna"), await open("anna"), await open("max")];
    const app = createCategoryRoutes({ store: tell.categories(categoryStore()), accountsOf });
    const patch = (person: string, accountId: string) =>
      app.request(`/${accountId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-person": person },
        body: JSON.stringify({
          set: [{ keyword: "geheim", name: "Geheim", color: "violet" }],
          removed: [],
        }),
      });
    expect((await patch("anna", "info")).status).toBe(200);
    expect((await patch("max", "info")).status).toBe(404);
    await settled();
    expect(first.heard()).toEqual([{ type: "categories", accountId: "info" }]);
    expect(second.heard()).toEqual([{ type: "categories", accountId: "info" }]);
    expect(max.heard()).toEqual([]);
  });

  it("schickt entzogenen Mitgliedern nichts mehr, auch in der noch offenen Verbindung", async () => {
    const { access, open, tell } = setup();
    const anna = await open("anna");
    access.anna = [own("anna")];
    await tell.categories(categoryStore()).update("info", () => []);
    await settled();
    expect(anna.heard()).toEqual([]);
    // Auch ein Ende der Verbindung verriete, dass gerade etwas geschah.
    expect(anna.ended()).toBe(false);
  });

  it("beendet die Verbindung, wenn sich der Zugriff nicht klären lässt: Die App holt dann nach", async () => {
    for (const unclear of [null, new Error("Stalwart ist weg")]) {
      const { access, open, tell } = setup();
      const anna = await open("anna");
      access.anna = unclear;
      await tell.categories(categoryStore()).update("info", () => []);
      await vi.waitFor(() => expect(anna.ended()).toBe(true));
      expect(anna.heard()).toEqual([]);
    }
  });

  it("meldet nichts, wenn das Speichern scheitert", async () => {
    const { open, tell } = setup();
    const anna = await open("anna");
    const store = tell.categories({
      ...categoryStore(),
      update: () => Promise.reject(new Error("voll")),
    });
    await expect(store.update("info", () => [])).rejects.toThrow("voll");
    // Abgelehnt, weil die Liste voll ist: nichts gespeichert, nichts zu melden.
    expect(await tell.categories(categoryStore()).update("info", () => null)).toBeNull();
    await settled();
    expect(anna.heard()).toEqual([]);
  });

  it("meldet angelegte, geänderte und gelöschte Textbausteine", async () => {
    const { open, tell } = setup();
    const [anna, max] = [await open("anna"), await open("max")];
    const snippet: Snippet = {
      id: "s1",
      accountId: "info",
      title: "Termin",
      body: "Guten Tag",
      createdBy: "jonas",
      updatedAt: "",
    };
    // let: der Speicher des Tests, den das Löschen leert
    let kept: Snippet | null = snippet;
    const memory: SnippetStore = {
      list: async () => [],
      get: async () => kept,
      create: async () => snippet,
      update: async () => kept,
      remove: async () => {
        kept = null;
      },
    };
    const store = tell.snippets(memory);
    const news = { type: "snippets", accountId: "info" };
    await store.create(snippet, "jonas");
    await settled();
    expect(anna.heard()).toEqual([news]);
    await store.update("s1", { title: "Anders" });
    await settled();
    expect(anna.heard()).toEqual([news, news]);
    await store.remove("s1");
    await settled();
    expect(anna.heard()).toEqual([news, news, news]);
    // Nichts mehr da: nichts zu melden.
    await store.remove("s1");
    await store.update("s1", { title: "Weg" });
    await settled();
    expect(anna.heard()).toHaveLength(3);
    expect(max.heard()).toEqual([]);
  });

  it("meldet Wiedervorlagen je Postfach einmal, auch erledigte", async () => {
    const { open, tell } = setup();
    const [anna, max] = [await open("anna"), await open("max")];
    const store = tell.snoozes(memorySnoozeStore().store);
    const snooze = (accountId: string, emailId: string) => ({
      accountId,
      emailId,
      until: "2026-12-28T07:00:00.000Z",
      by: "jonas",
    });
    await store.put([snooze("info", "m1"), snooze("info", "m2"), snooze("max", "m1")], "jonas");
    await settled();
    expect(anna.heard()).toEqual([{ type: "snoozes", accountId: "info" }]);
    expect(max.heard()).toEqual([{ type: "snoozes", accountId: "max" }]);
    await store.remove("info", ["m1"]);
    await settled();
    expect(anna.heard()).toHaveLength(2);
    expect(max.heard()).toHaveLength(1);
  });

  it("meldet ein neues und ein entferntes Profilfoto allen, ohne zu sagen, wessen", async () => {
    const { access, open, tell } = setup();
    const [anna, max] = [await open("anna"), await open("max")];
    const photos: PhotoStore = {
      list: async () => ({}),
      read: async () => null,
      save: async () => 1,
      remove: async () => undefined,
    };
    await tell.photos(photos).save("jonas", new Uint8Array());
    await settled();
    expect(anna.heard()).toEqual([{ type: "photos" }]);
    access.max = null; // abgemeldet
    await tell.photos(photos).remove("jonas");
    await settled();
    expect(anna.heard()).toHaveLength(2);
    expect(max.heard()).toEqual([{ type: "photos" }]);
  });
});
