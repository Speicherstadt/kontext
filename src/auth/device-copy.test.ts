import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStore } from "@/lib/fixtures/offline-store";
import { changeOf, LIMITS } from "@/lib/offline-copy";
import { createDeviceCopy } from "./device-copy";
import { currentSession, rememberSignOut } from "./signed-out";

const NOW = Date.UTC(2026, 11, 25, 12);
const DAY = 86_400_000;

const changes = (user = "jonas", at = NOW) => [
  changeOf(["session"], { username: user, accounts: { [user]: {} } }, at)!,
  changeOf(["company", "idle-logout"], 0, at)!,
  changeOf(["second-step"], { from: null, locked: false, secondStep: null }, at)!,
  changeOf([user, "mailboxes"], [{ id: "in", role: "inbox" }], at)!,
  changeOf([user, "email", "m1"], { id: "m1", mailboxIds: { in: true }, subject: "Lohn" }, at)!,
];

const setup = () => {
  const memory = memoryStore();
  const clock = { now: NOW };
  /** Ein Fenster der App; alle teilen Speicher und localStorage. */
  const open = () => createDeviceCopy(memory.store, () => clock.now);
  return { ...memory, clock, open };
};

/** Angemeldet, und etwas liegt auf dem Gerät. */
const filled = async () => {
  const all = setup();
  const copy = all.open();
  currentSession.set("s1");
  await copy.claim();
  await copy.save("s1", changes());
  expect(all.state.values.size).toBe(5);
  return { ...all, copy };
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("Kopie auf dem Gerät", () => {
  it("gibt zurück, was zur Sitzung gehört, mit dem Stand", async () => {
    const { copy } = await filled();
    const entries = await copy.read();
    expect(entries).toContainEqual({
      key: ["jonas", "email", "m1"],
      data: { id: "m1", mailboxIds: { in: true }, subject: "Lohn" },
      at: NOW,
    });
  });

  it("speichert nichts, bevor der Server die Sitzung bestätigt hat", async () => {
    const { open, state } = setup();
    currentSession.set("s1");
    await open().save("s1", changes());
    expect(state.index).toBeNull();
  });

  it("leert beim Abmelden, auch wenn der Server es noch nicht bestätigt hat", async () => {
    const { copy, state } = await filled();
    rememberSignOut("s1");
    await copy.tidy();
    expect(state).toEqual({ index: null, values: new Map() });
  });

  it("ein anderes Fenster schreibt nach dem Abmelden nichts zurück", async () => {
    const { copy, open, state } = await filled();
    const other = open();
    rememberSignOut("s1");
    await copy.tidy();
    await other.save("s1", changes());
    expect(state.index).toBeNull();
  });

  it("auch nicht, wenn die Abmeldung schon erledigt ist und jemand Neues angemeldet ist", async () => {
    const { open, state } = await filled();
    const old = open();
    currentSession.set("s2");
    const next = open();
    await next.claim();
    await next.save("s2", changes("anna"));
    await old.save("s1", changes());
    expect(state.index?.session).toBe("s2");
    expect([...state.values.keys()].join()).not.toContain("jonas");
  });

  it("eine andere Anmeldung sieht nichts davon und räumt es weg", async () => {
    const { copy, state } = await filled();
    currentSession.set("s2");
    expect(await copy.read()).toBeNull();
    await copy.claim();
    expect(state.values.size).toBe(0);
    expect(state.index).toMatchObject({ session: "s2", entries: [] });
  });

  it("der nächste Start holt ein Leeren nach, das nicht mehr fertig wurde", async () => {
    const { open, state } = await filled();
    // Die Sitzung ist zu Ende, das Fenster ging vorher zu.
    currentSession.set(null);
    await open().tidy();
    expect(state.index).toBeNull();
  });

  it("ein Start ohne Netz lässt die Kopie der gültigen Sitzung liegen", async () => {
    const { copy, state } = await filled();
    await copy.tidy();
    expect(state.values.size).toBe(5);
  });

  it("nach einem 401 ist sie auch dann nicht mehr zu lesen, wenn das Leeren hängt", async () => {
    const { copy, store, open } = await filled();
    vi.spyOn(store, "update").mockReturnValue(new Promise(() => {}));
    void copy.forget();
    expect(await open().read()).toBeNull();
  });

  it("nach einem 401 leert es, und eine spätere Bestätigung beginnt von vorn", async () => {
    const { copy, state } = await filled();
    await copy.forget();
    expect(state.values.size).toBe(0);
    await copy.claim();
    await copy.save("s1", changes());
    expect(await copy.read()).toHaveLength(5);
  });

  it("was ein hängendes Leeren liegen ließ, kommt mit der nächsten Bestätigung nicht zurück", async () => {
    const { copy, store, open, state } = await filled();
    vi.spyOn(store, "update").mockReturnValueOnce(new Promise(() => {}));
    void copy.forget();
    await open().claim();
    expect(state.values.size).toBe(0);
    expect(await open().read()).toBeNull();
  });

  it("nach zu langer Zeit ohne Server ist sie leer", async () => {
    const { copy, state, clock } = await filled();
    clock.now = NOW + LIMITS.days * DAY + 1;
    expect(await copy.read()).toBeNull();
    expect(state.index).toBeNull();
  });

  it("zeigt Mails nicht mehr, die inzwischen zu alt sind", async () => {
    const { copy, clock } = await filled();
    clock.now = NOW + 6 * DAY;
    await copy.save("s1", [changeOf(["jonas", "mailboxes"], [{ id: "in" }], clock.now)!]);
    clock.now = NOW + 8 * DAY;
    const entries = await copy.read();
    expect(entries?.map(({ key }) => key[1])).not.toContain("email");
  });

  it("scheitert das Schreiben (Platz), geht alles weg statt halb zu bleiben", async () => {
    const { copy, state, broken } = await filled();
    broken.write = true;
    await copy.save("s1", changes());
    expect(state.index).toBeNull();
  });

  it.each([
    [
      "ist sie nicht zu lesen",
      (all: Awaited<ReturnType<typeof filled>>) => (all.broken.read = true),
    ],
    [
      "ist ein Inhalt kaputt",
      (all: Awaited<ReturnType<typeof filled>>) =>
        all.state.values.set(JSON.stringify(["jonas", "email", "m1"]), "{"),
    ],
    [
      "fehlt ein Inhalt",
      (all: Awaited<ReturnType<typeof filled>>) =>
        all.state.values.delete(JSON.stringify(["jonas", "email", "m1"])),
    ],
    [
      "ist sie aus einer anderen Fassung",
      (all: Awaited<ReturnType<typeof filled>>) => (all.state.index!.version = 0),
    ],
  ])("%s, geht sie weg", async (_name, damage) => {
    const all = await filled();
    damage(all);
    expect(await all.copy.read()).toBeNull();
    expect(all.state.index).toBeNull();
  });

  it.each([
    ["die Frist fürs Abmelden nach Inaktivität", "idle"],
    ["den Stand der Pflicht zur zweiten Stufe", "duty"],
  ])("ohne %s zeigt sie nichts", async (_name, missing) => {
    const { open } = setup();
    const copy = open();
    currentSession.set("s1");
    await copy.claim();
    await copy.save(
      "s1",
      changes().filter(({ meta }) => meta.kind !== missing),
    );
    expect(await copy.read()).toBeNull();
  });

  it("ohne gemerkte Sitzung (kein localStorage) behält sie nichts", async () => {
    const { open, state } = setup();
    expect(await open().claim()).toBeNull();
    expect(state.index).toBeNull();
  });
});
