import { expect, it } from "vitest";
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
