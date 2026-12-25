import { describe, expect, it } from "vitest";
import { memorySnoozeStore } from "./memory-store";

const snooze = (emailId: string, until: string) => ({ accountId: "a", emailId, until, by: "a" });

it("lists a mailbox's times soonest first, like the SQLite store", async () => {
  const { store } = memorySnoozeStore();
  await store.put([snooze("late", "2026-10-26T20:00:00.000Z")], "u");
  await store.put([snooze("early", "2026-10-26T12:00:00.000Z")], "u");
  expect((await store.list("a")).map((row) => row.emailId)).toEqual(["early", "late"]);
});

it("replaces the time when a mail is put away again", async () => {
  const { store } = memorySnoozeStore();
  await store.put([snooze("m", "2026-10-26T12:00:00.000Z")], "u");
  await store.put([snooze("m", "2026-10-27T12:00:00.000Z")], "u");
  expect(await store.list("a")).toEqual([snooze("m", "2026-10-27T12:00:00.000Z")]);
});

it("gives what is due by now, the oldest first", async () => {
  const { store } = memorySnoozeStore();
  await store.put(
    [
      snooze("second", "2026-10-26T11:00:00.000Z"),
      snooze("first", "2026-10-26T10:00:00.000Z"),
      snooze("later", "2026-10-26T13:00:00.000Z"),
    ],
    "u",
  );
  const due = await store.due(new Date("2026-10-26T12:00:00.000Z"));
  expect(due.map((row) => row.emailId)).toEqual(["first", "second"]);
});

// Dieselbe Mail vor und nach dem Zusammenlegen ihrer Unterhaltung (Stalwart 1.3.2, #735).
describe("nach dem Zusammenlegen der Unterhaltung", () => {
  const [OLD, NEW] = ["caaaaaar", "buaaaaar"];
  const [first, second] = ["2026-10-26T12:00:00.000Z", "2026-10-27T12:00:00.000Z"];
  const other = { ...snooze(OLD, first), accountId: "b" };

  it("ersetzt eine neue Zeit den alten Eintrag, nur im selben Konto", async () => {
    const { store } = memorySnoozeStore();
    await store.put([snooze(OLD, first), snooze("buaaaaas", first), other], "u");
    const [before] = await store.due(new Date(first));
    await store.put([snooze(NEW, second)], "u");
    expect(await store.list("a")).toEqual([snooze("buaaaaas", first), snooze(NEW, second)]);
    expect(await store.list("b")).toEqual([other]);
    // Wann sie zuerst gemerkt wurde, bleibt: Danach sucht die Erinnerung ihre Mail (follow-up.ts).
    const due = await store.due(new Date(second));
    expect(due.find(({ emailId }) => emailId === NEW)?.createdAt).toBe(before!.createdAt);
  });

  it("entfernt das Zurückholen den alten Eintrag, fremde Kennungen nur als Ganzes", async () => {
    const { store } = memorySnoozeStore();
    await store.put([snooze(OLD, first), snooze("Mcaaaaaar", first), other], "u");
    await store.remove("a", [NEW, "Mbuaaaaar"]);
    expect(await store.list("a")).toEqual([snooze("Mcaaaaaar", first)]);
    expect(await store.list("b")).toEqual([other]);
  });
});
