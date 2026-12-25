import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/model/jmap";
import {
  ASSIGNMENT_NAMESPACE,
  assignablePeople,
  assignmentConditions,
  assignmentOf,
  assignmentPatch,
  finishedByArchiving,
  withAssignment,
} from "./assignment";

const NS = ASSIGNMENT_NAMESPACE;

describe("assignmentOf", () => {
  it("reads who and whether done, and nothing from an empty or foreign value", () => {
    expect(assignmentOf({ metadata: { [NS]: { assignee: "g", state: "done" } } })).toEqual({
      assignee: "g",
      done: true,
    });
    expect(assignmentOf({})).toEqual({ assignee: null, done: false });
    expect(assignmentOf({ metadata: { [NS]: { assignee: 7, state: "open" } } })).toEqual({
      assignee: null,
      done: false,
    });
  });
});

describe("assignmentPatch", () => {
  it("writes the whole namespace, and removes it when nothing is left", () => {
    expect(assignmentPatch({ assignee: "g", done: false })).toEqual({
      [`metadata/${NS}`]: { assignee: "g" },
    });
    expect(assignmentPatch({ assignee: null, done: true })).toEqual({
      [`metadata/${NS}`]: { state: "done" },
    });
    expect(assignmentPatch({ assignee: null, done: false })).toEqual({ [`metadata/${NS}`]: null });
  });
});

describe("withAssignment", () => {
  it("changes only Kontext's namespace", () => {
    const email = { metadata: { "other.example": { x: 1 }, [NS]: { assignee: "g" } } };
    expect(withAssignment(email, { assignee: "h", done: true }).metadata).toEqual({
      "other.example": { x: 1 },
      [NS]: { assignee: "h", state: "done" },
    });
    expect(withAssignment(email, { assignee: null, done: false }).metadata).toEqual({
      "other.example": { x: 1 },
    });
  });
});

describe("assignmentConditions", () => {
  it("asks Stalwart for the mails of one person not done, or for all not done", () => {
    const notDone = {
      operator: "NOT",
      conditions: [{ metadataTextEquals: { path: `${NS}/state`, value: "done" } }],
    };
    expect(assignmentConditions("mine", "g")).toEqual([
      { metadataTextEquals: { path: `${NS}/assignee`, value: "g" } },
      notDone,
    ]);
    expect(assignmentConditions("open", "g")).toEqual([notDone]);
  });
});

describe("assignablePeople", () => {
  const people = [{ id: "a" }, { id: "j" }, { id: "m" }];

  it("offers the mailbox's members and keeps whoever has the mail now", () => {
    expect(assignablePeople(people, ["a", "j"], null)).toEqual([{ id: "a" }, { id: "j" }]);
    expect(assignablePeople(people, ["a"], "m")).toEqual([{ id: "a" }, { id: "m" }]);
  });

  it("offers everyone while the members are not known", () => {
    expect(assignablePeople(people, undefined, null)).toEqual(people);
  });
});

describe("finishedByArchiving", () => {
  const box = (id: string, maySetMetadata = true) =>
    ({ id, myRights: { maySetMetadata } }) as unknown as Mailbox;
  const mail = (id: string, value: Record<string, unknown>, folders = ["inbox"]) => ({
    id,
    mailboxIds: Object.fromEntries(folders.map((folder) => [folder, true])),
    metadata: { [NS]: value },
  });
  const mine = mail("m1", { assignee: "g" });

  it("nimmt nur die offenen Mails von mir, eine schon erledigte nicht noch einmal", () => {
    const done = mail("m2", { assignee: "g", state: "done" });
    const hers = mail("m3", { assignee: "h" });
    expect(
      finishedByArchiving([mine, done, hers], [box("inbox"), box("archive")], "archive", "g"),
    ).toEqual({ m1: { assignee: "g", done: true } });
  });

  // Stalwart prüft alle Ordner der Mail und den neuen (crates/jmap/src/email/set.rs,
  // `may_write_shared`) und lehnt sonst auch das Verschieben ab.
  it("lässt sie offen, wenn das Recht nur im Archiv oder nur in einem ihrer Ordner fehlt", () => {
    const noArchive = [box("inbox"), box("archive", false)];
    expect(finishedByArchiving([mine], noArchive, "archive", "g")).toEqual({});
    const noInbox = [box("inbox", false), box("archive")];
    expect(finishedByArchiving([mine], noInbox, "archive", "g")).toEqual({});
    const inTwo = mail("m4", { assignee: "g" }, ["inbox", "projekt"]);
    const noProject = [box("inbox"), box("projekt", false), box("archive")];
    expect(finishedByArchiving([inTwo], noProject, "archive", "g")).toEqual({});
  });
});
