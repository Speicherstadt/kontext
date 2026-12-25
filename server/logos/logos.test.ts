// @vitest-environment node
/** Logos von der Anfrage bis zum Bild, in echtem SQLite mit den Migrationen des Projekts. */
import { describe, expect, it } from "vitest";
import { MAX_DOMAINS } from "./store";
import { png } from "./test-images";
import { AWAY, NONE, switchedOn } from "./test-setup";

const DAY = 86_400_000;

describe("Logos der Absender", () => {
  it("holt ein Logo einmal für alle und gibt es als Bild aus", async () => {
    const { ask, app, fetched, told } = await switchedOn();
    expect(await ask("firma.de", "ohne.de")).toEqual({});
    expect(told.changes).toBe(1);
    const logos = await ask("firma.de", "ohne.de");
    expect(Object.keys(logos)).toEqual(["firma.de"]);
    expect(fetched.sort()).toEqual(["firma.de", "ohne.de"]);

    const image = await app.request(`/firma.de?v=${logos["firma.de"]}`);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(png(96));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(image.headers.get("content-security-policy")).toBe("sandbox");
    expect((await app.request("/ohne.de")).status).toBe(404);
  });

  it("antwortet auf eine unbekannte Domain wie auf eine ohne Logo", async () => {
    const { ask, app } = await switchedOn();
    await ask("ohne.de");
    const answers = await Promise.all(
      ["ohne.de", "neu.de"].map(async (domain) => {
        const list = await app.request("/", {
          method: "POST",
          body: JSON.stringify({ domains: [domain] }),
        });
        const image = await app.request(`/${domain}`);
        return [list.status, await list.text(), image.status, await image.text()];
      }),
    );
    expect(answers[0]).toEqual(answers[1]);
  });

  it("fragt nur registrierte Domains ab, keine Hosts und keine Mailanbieter", async () => {
    const { ask, fetched } = await switchedOn();
    await ask(
      "intern.firma.de",
      "gmail.com",
      "127.0.0.1",
      "localhost",
      "firma.de/pfad",
      "FIRMA.de",
    );
    expect(fetched).toEqual([]);
  });

  it("will eine Anmeldung und eine Liste", async () => {
    const { app, signedIn } = await switchedOn();
    expect((await app.request("/", { method: "POST", body: "{}" })).status).toBe(400);
    signedIn.is = false;
    expect((await app.request("/", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await app.request("/firma.de")).status).toBe(401);
  });

  it("sieht nach einem Monat wieder nach und behält das Logo, wenn die Website weg ist", async () => {
    const { ask, clock, web, fetched, runner } = await switchedOn();
    await ask("firma.de");
    clock.now += 29 * DAY;
    await runner.tick();
    expect(fetched).toEqual(["firma.de"]);
    clock.now += 2 * DAY;
    web["firma.de"] = AWAY;
    await runner.tick();
    expect(fetched).toEqual(["firma.de", "firma.de"]);
    expect(Object.keys(await ask("firma.de"))).toEqual(["firma.de"]);
    clock.now += 31 * DAY;
    web["firma.de"] = NONE;
    await runner.tick();
    expect(await ask("firma.de")).toEqual({});
  });

  it("vergisst Domains, nach denen lange niemand fragt", async () => {
    const { ask, clock, store, runner } = await switchedOn();
    await ask("firma.de");
    clock.now += 60 * DAY;
    await ask("firma.de");
    clock.now += 60 * DAY;
    await runner.tick();
    expect(await store.read("firma.de")).not.toBeNull();
    clock.now += 31 * DAY;
    await runner.tick();
    expect(await store.read("firma.de")).toBeNull();
  });

  it("holt und zeigt ausgeschaltet nichts mehr", async () => {
    const { ask, app, store, fetched } = await switchedOn();
    await ask("firma.de");
    await store.setEnabled(false);
    expect((await app.request("/firma.de")).status).toBe(404);
    expect(await ask("firma.de", "neu.de")).toEqual({});
    expect(fetched).toEqual(["firma.de"]);
    await store.setEnabled(true);
    await ask("firma.de");
    expect(Object.keys(await ask("firma.de"))).toEqual(["firma.de"]);
  });

  it("merkt sich nicht beliebig viele Domains", async () => {
    const { store } = await switchedOn();
    const many = (count: number, tag: string) =>
      Array.from({ length: count }, (_, index) => `${tag}${index}.de`);
    await store.ask(many(MAX_DOMAINS - 1, "a"));
    await store.ask(many(5, "b"));
    expect(await store.due(MAX_DOMAINS * 2)).toHaveLength(MAX_DOMAINS);
  });
});
