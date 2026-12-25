import { describe, expect, it } from "vitest";
import type { EmailSummary } from "@/model/jmap";
import { ASSIGNMENT_NAMESPACE } from "./assignment";
import type { ChannelSummary } from "./chat";
import type { InboxMail } from "./notifications";
import type { PhoneCall } from "./phone";
import {
  dayPart,
  mailsBesideAssigned,
  missedCalls,
  newSince,
  startTasks,
  todaysEvents,
  unreadChannels,
  withInvitations,
} from "./start-day";
import type { Task } from "./tasks";

const at = (time: string) => new Date(time);

describe("dayPart", () => {
  it("richtet sich nach der Uhr in Berlin, auch über die Zeitumstellung", () => {
    expect(dayPart(at("2026-12-15T04:30:00Z"))).toBe("morning");
    expect(dayPart(at("2026-12-15T11:00:00Z"))).toBe("day");
    expect(dayPart(at("2026-07-15T10:00:00Z"))).toBe("day");
    expect(dayPart(at("2026-12-15T17:00:00Z"))).toBe("evening");
    expect(dayPart(at("2026-12-15T01:00:00Z"))).toBe("evening");
  });
});

describe("todaysEvents", () => {
  const event = (key: string, start: string, end: string) => ({
    key,
    start: at(start),
    end: at(end),
  });
  const list = [
    event("morgen", "2026-12-15T23:00:00Z", "2026-12-16T00:00:00Z"),
    event("abends", "2026-12-15T22:30:00Z", "2026-12-15T23:30:00Z"),
    event("messe", "2026-12-13T23:00:00Z", "2026-12-16T23:00:00Z"),
    event("vorbei", "2026-12-15T07:00:00Z", "2026-12-15T08:00:00Z"),
    event("läuft", "2026-12-15T08:30:00Z", "2026-12-15T09:30:00Z"),
  ];

  it("nennt, was heute noch läuft oder kommt, auch was gestern begann", () => {
    expect(todaysEvents(list, at("2026-12-15T09:00:00Z")).map(({ key }) => key)).toEqual([
      "messe",
      "läuft",
      "abends",
    ]);
  });

  it("wechselt um Mitternacht in Berlin den Tag", () => {
    expect(todaysEvents(list, at("2026-12-15T22:59:00Z")).map(({ key }) => key)).toEqual([
      "messe",
      "abends",
    ]);
    expect(todaysEvents(list, at("2026-12-15T23:00:00Z")).map(({ key }) => key)).toEqual([
      "messe",
      "abends",
      "morgen",
    ]);
  });

  it("lässt offenen Einladungen Platz, auch an einem vollen Tag", () => {
    expect(withInvitations([1, 2, 3, 4, 5, 6], ["a", "b", "c"], 5)).toEqual({
      events: [1, 2, 3],
      invitations: ["a", "b"],
    });
    expect(withInvitations([1], ["a", "b", "c", "d", "e"], 5)).toEqual({
      events: [1],
      invitations: ["a", "b", "c", "d"],
    });
    expect(withInvitations([1, 2, 3, 4, 5, 6], [], 5).events).toHaveLength(5);
  });
});

describe("startTasks", () => {
  const task = (id: string, over: Partial<Task> = {}) =>
    ({
      id,
      title: id,
      accountId: "me",
      assigneeId: null,
      assignedBy: null,
      assignedAt: null,
      status: "open",
      dueDate: null,
      dueTime: null,
      ...over,
    }) as Task;
  const now = at("2026-12-15T09:00:00Z");

  it("ordnet: überfällig (die älteste zuerst), heute, neu zugewiesen, die nächsten Tage", () => {
    const tasks = [
      task("nächste Woche", { dueDate: "2026-12-22" }),
      task("morgen", { dueDate: "2026-12-16" }),
      task("neu", { assigneeId: "me", assignedBy: "anna", assignedAt: "2026-12-15T08:00:00Z" }),
      task("heute", { dueDate: "2026-12-15" }),
      task("gestern", { dueDate: "2026-12-14", dueTime: "08:00" }),
      task("uralt", { dueDate: "2026-11-01", dueTime: "18:00" }),
      task("ohne Tag"),
      task("fertig", { dueDate: "2026-12-14", status: "done" }),
      task("von Anna", { accountId: "info", assigneeId: "anna", dueDate: "2026-12-14" }),
    ];
    const { list, overdue } = startTasks(tasks, "me", now);
    expect(list.map(({ id }) => id)).toEqual(["uralt", "gestern", "heute", "neu", "morgen"]);
    expect(overdue).toBe(2);
  });
});

describe("neue Mails", () => {
  const mail = (id: string, metadata?: object, receivedAt = "2026-12-15T08:00:00Z"): InboxMail => ({
    accountId: "info",
    label: "info@",
    email: {
      id,
      receivedAt,
      metadata: metadata && { [ASSIGNMENT_NAMESPACE]: metadata },
    } as unknown as EmailSummary,
  });

  it("lässt weg, was offen mir zugewiesen ist und schon in der anderen Kachel steht", () => {
    const list = [
      mail("frei"),
      mail("meine", { assignee: "me" }),
      mail("erledigt", { assignee: "me", state: "done" }),
      mail("annas", { assignee: "anna" }),
    ];
    expect(mailsBesideAssigned(list, "me").map(({ email }) => email.id)).toEqual([
      "frei",
      "erledigt",
      "annas",
    ]);
  });

  it("zählt, was nach dem letzten Besuch kam; ohne Besuch nichts", () => {
    const list = [mail("alt", undefined, "2026-12-15T07:00:00Z"), mail("neu")];
    expect(newSince(list, Date.parse("2026-12-15T07:30:00Z"))).toBe(1);
    expect(newSince(list, 0)).toBe(0);
  });
});

describe("missedCalls", () => {
  const call = (id: string, startedAt: string, over: Partial<PhoneCall> = {}) =>
    ({
      id,
      direction: "in",
      state: "ended",
      outcome: "missed",
      remote: "+491701234567",
      startedAt,
      ...over,
    }) as PhoneCall;
  const now = at("2026-12-15T09:00:00Z");
  const ids = (calls: PhoneCall[]) => missedCalls(calls, now).map(({ id }) => id);

  it("nennt je Nummer den letzten, unbekannte jeden für sich, ältere als drei Tage nicht", () => {
    expect(
      ids([
        call("1", "2026-12-15T07:00:00Z"),
        call("2", "2026-12-15T08:00:00Z"),
        call("3", "2026-12-14T08:00:00Z", { remote: "" }),
        call("4", "2026-12-14T09:00:00Z", { remote: "" }),
        call("5", "2026-12-10T09:00:00Z", { remote: "+4972231" }),
      ]),
    ).toEqual(["2", "4", "3"]);
  });

  it("ist erledigt, sobald danach mit der Nummer gesprochen wurde, in jeder Richtung", () => {
    const missed = call("1", "2026-12-15T07:00:00Z");
    const later = { startedAt: "2026-12-15T08:00:00Z" };
    expect(
      ids([missed, call("2", later.startedAt, { direction: "out", outcome: "answered" })]),
    ).toEqual([]);
    expect(ids([missed, call("2", later.startedAt, { outcome: "elsewhere" })])).toEqual([]);
    expect(
      ids([missed, call("2", later.startedAt, { direction: "out", outcome: "unanswered" })]),
    ).toEqual(["1"]);
    expect(ids([missed, call("2", "2026-12-15T06:00:00Z", { outcome: "answered" })])).toEqual([
      "1",
    ]);
  });
});

describe("unreadChannels", () => {
  it("nennt ungelesene, Erwähnungen zuerst, dann die neuesten; stumme nicht", () => {
    const channel = (id: string, lastMessageAt: string, over: Partial<ChannelSummary> = {}) =>
      ({ id, unread: 1, mentions: 0, muted: false, lastMessageAt, ...over }) as ChannelSummary;
    const list = [
      channel("alt", "2026-12-14"),
      channel("gelesen", "2026-12-15", { unread: 0 }),
      channel("neu", "2026-12-15"),
      channel("stumm", "2026-12-15", { muted: true }),
      channel("erwähnt", "2026-12-13", { mentions: 1 }),
    ];
    expect(unreadChannels(list).map(({ id }) => id)).toEqual(["erwähnt", "neu", "alt"]);
  });
});
