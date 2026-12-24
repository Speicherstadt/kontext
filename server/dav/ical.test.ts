// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sampleTask } from "../tasks/sample-task";
import { parseLines, readDate, readRepeat, readVtodo, toVtodo } from "./ical";

const todo = (lines: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VTODO", ...lines, "END:VTODO", "END:VCALENDAR"].join(
    "\r\n",
  );

describe("priority as in RFC 5545, 3.8.1.9", () => {
  it("goes there and back for every level", () => {
    for (const priority of ["high", "medium", "low", null] as const) {
      expect(readVtodo(toVtodo(sampleTask({ priority }), "t1"))?.priority).toBe(priority);
    }
  });

  it("writes 1, 5 and 9, and no line without a priority", () => {
    expect(toVtodo(sampleTask({ priority: "high" }), "t1")).toContain("\r\nPRIORITY:1\r\n");
    expect(toVtodo(sampleTask({ priority: "medium" }), "t1")).toContain("\r\nPRIORITY:5\r\n");
    expect(toVtodo(sampleTask({ priority: "low" }), "t1")).toContain("\r\nPRIORITY:9\r\n");
    expect(toVtodo(sampleTask({ priority: null }), "t1")).not.toContain("PRIORITY");
  });

  // "1-4 … HIGH, 5 … MEDIUM, 6-9 … LOW", 0 undefined; Thunderbird writes 1, 5 and 9.
  it.each([
    ["1", "high"],
    ["2", "high"],
    ["4", "high"],
    ["5", "medium"],
    ["6", "low"],
    ["7", "low"],
    ["9", "low"],
    ["0", null],
    ["10", null],
    ["hoch", null],
    ["", null],
  ])("reads PRIORITY:%s from a client", (value, priority) => {
    const text = todo([
      "UID:4f1c0e2a-thunderbird",
      "SUMMARY:Heizung Hoffmann",
      `PRIORITY:${value}`,
      "X-MOZ-GENERATION:2",
    ]);
    expect(readVtodo(text)?.priority).toBe(priority);
  });

  it("reads none without PRIORITY", () => {
    expect(readVtodo(todo(["UID:a", "SUMMARY:Ablage"]))?.priority).toBeNull();
  });
});

describe("tasks as VTODO", () => {
  it("writes title, notes, due time in UTC, repeat and reminder", () => {
    const text = toVtodo(
      sampleTask({
        title: "Angebot; Bad, OG",
        notes: "Zeile 1\nZeile 2",
        status: "doing",
        dueDate: "2026-10-27",
        dueTime: "14:00",
        repeat: "weekdays",
        remindAt: "2026-10-27T12:45:00.000Z",
      }),
      "t1",
    );
    expect(text).toContain("SUMMARY:Angebot\\; Bad\\, OG\r\n");
    expect(text).toContain("DESCRIPTION:Zeile 1\\nZeile 2\r\n");
    expect(text).toContain("STATUS:IN-PROCESS\r\n");
    expect(text).toContain("DUE:20261027T130000Z\r\n");
    expect(text).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR\r\n");
    expect(text).toContain("TRIGGER;VALUE=DATE-TIME:20261027T124500Z\r\n");
    expect(text.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
  });

  it("a day without time, and done", () => {
    const text = toVtodo(
      sampleTask({ status: "done", dueDate: "2026-10-27", completedAt: "2026-10-26T09:00:00Z" }),
      "t1",
    );
    expect(text).toContain("DUE;VALUE=DATE:20261027\r\n");
    expect(text).toContain("STATUS:COMPLETED\r\n");
    expect(text).toContain("COMPLETED:20261026T090000Z\r\n");
  });

  it("long lines fold and unfold to the same", () => {
    const title = "Ä".repeat(100);
    const parsed = readVtodo(toVtodo(sampleTask({ title }), "t1"));
    expect(parsed?.title).toBe(title);
  });

  it("reads what a client wrote: zone, alarm before the due time, repeat", () => {
    const parsed = readVtodo(
      todo([
        "UID:abc@tasks.org",
        "SUMMARY:Zählerstand",
        "DUE;TZID=Europe/Berlin:20261102T090000",
        "RRULE:FREQ=MONTHLY",
        "STATUS:NEEDS-ACTION",
        "BEGIN:VALARM",
        "TRIGGER:-PT15M",
        "ACTION:DISPLAY",
        "END:VALARM",
      ]),
    );
    expect(parsed).toEqual({
      uid: "abc@tasks.org",
      title: "Zählerstand",
      notes: "",
      state: "open",
      dueDate: "2026-11-02",
      dueTime: "09:00",
      remindAt: "2026-11-02T07:45:00.000Z",
      repeat: "monthly",
      priority: null,
    });
  });

  it("a due time in UTC becomes Berlin time; completed is done", () => {
    const parsed = readVtodo(
      todo(["UID:x", "SUMMARY:A", "DUE:20260710T080000Z", "COMPLETED:20260710T090000Z"]),
    );
    expect(parsed).toMatchObject({ dueDate: "2026-07-10", dueTime: "10:00", state: "done" });
  });

  it("a due time in another zone becomes Berlin time (RFC 5545 §3.3.5, form 3)", () => {
    const due = (line: string) => readVtodo(todo(["UID:x", "SUMMARY:A", line]));
    // New York on daylight time (UTC-4), Berlin already back on winter time (UTC+1).
    expect(due("DUE;TZID=America/New_York:20261030T080000")).toMatchObject({
      dueDate: "2026-10-30",
      dueTime: "13:00",
    });
    // Both on winter time: UTC-5 and UTC+1.
    expect(due("DUE;TZID=America/New_York:20261102T090000")).toMatchObject({
      dueDate: "2026-11-02",
      dueTime: "15:00",
    });
    // Half-hour offsets: 09:00 in Kolkata (UTC+5:30) is 04:30 in Berlin.
    expect(due("DUE;TZID=Asia/Kolkata:20261102T090000")).toMatchObject({ dueTime: "04:30" });
  });

  it("a zoned time around a switch: the first of two, before the gap (RFC 5545 §3.3.5)", () => {
    const at = (value: string, tzid: string) =>
      readDate({ name: "DUE", params: { TZID: tzid }, value })?.at.toISOString();
    // The RFC's own example: 02:30 does not exist that night and is 3:30 EDT.
    expect(at("20070311T023000", "America/New_York")).toBe("2007-03-11T07:30:00.000Z");
    expect(at("20260308T023000", "America/New_York")).toBe("2026-03-08T07:30:00.000Z");
    // 01:30 comes twice in New York, 02:30 in Berlin: the first is on summer time.
    expect(at("20261101T013000", "America/New_York")).toBe("2026-11-01T05:30:00.000Z");
    expect(at("20261025T023000", "Europe/Berlin")).toBe("2026-10-25T00:30:00.000Z");
    expect(at("20260310T090000", "America/New_York")).toBe("2026-03-10T13:00:00.000Z");
    expect(at("20260324T090000", "Europe/Berlin")).toBe("2026-03-24T08:00:00.000Z");
  });

  it('a TZID with the prefix "/" is read in the IANA zone it ends in', () => {
    const due = (tzid: string) =>
      readDate({ name: "DUE", params: { TZID: tzid }, value: "20261102T090000" });
    expect(due("/mozilla.org/20070129_1/America/New_York")).toMatchObject({
      day: "2026-11-02",
      time: "15:00",
    });
    expect(due("/freeassociation.sourceforge.net/Tzfile/America/New_York")).toMatchObject({
      time: "15:00",
    });
    expect(due("/example.org/Nowhere")).toMatchObject({ time: "09:00" });
  });

  it("a TZID with a fixed offset beyond the IANA names is read as that offset", () => {
    const due = readDate({
      name: "DUE",
      params: { TZID: "Etc/GMT-15" },
      value: "20261102T120000",
    });
    // 21:00 UTC am 1. November, 22:00 in Berlin
    expect(due).toMatchObject({ day: "2026-11-01", time: "22:00" });
  });

  it("a floating due time, or one in a zone Intl does not know, is Berlin time", () => {
    const due = (line: string) => readVtodo(todo(["UID:x", "SUMMARY:A", line]));
    expect(due("DUE:20261102T090000")).toMatchObject({ dueDate: "2026-11-02", dueTime: "09:00" });
    expect(due('DUE;TZID="W. Europe Standard Time":20261102T090000')).toMatchObject({
      dueDate: "2026-11-02",
      dueTime: "09:00",
    });
  });

  it("a due day or time that does not exist is no due date", () => {
    const due = (line: string) => readVtodo(todo(["UID:x", "SUMMARY:A", line]));
    for (const line of [
      "DUE;VALUE=DATE:20260431",
      "DUE;VALUE=DATE:20261305",
      "DUE;VALUE=DATE:20270229",
      "DUE:20261102T250000",
      "DUE;TZID=Europe/Berlin:20261102T096000",
    ]) {
      expect(due(line)).toMatchObject({ dueDate: null, dueTime: null, remindAt: null });
    }
    expect(due("DUE;VALUE=DATE:20280229")).toMatchObject({ dueDate: "2028-02-29" });
  });

  it("knows the repeats Kontext has, not finer ones", () => {
    expect(readRepeat("FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR")).toBe("weekdays");
    expect(readRepeat("FREQ=YEARLY")).toBe("yearly");
    expect(readRepeat("FREQ=WEEKLY;INTERVAL=2")).toBeNull();
    expect(readRepeat("FREQ=MONTHLY;BYMONTHDAY=15")).toBeNull();
    // Eine Frequenz außerhalb der Tabelle ist keine Wiederholung, wie sie auch heißt.
    for (const frequency of ["HOURLY", "constructor", "__proto__", "toString", "valueOf"]) {
      expect(readRepeat(`FREQ=${frequency}`)).toBeNull();
    }
    // Ein Teil der Regel zählt nur, wenn er in ihr steht.
    expect(readRepeat("FREQ=DAILY;constructor=x;toString=1")).toBe("daily");
  });

  it("reads quoted parameters with colons", () => {
    expect(parseLines('ATTENDEE;CN="Weber: Jonas":mailto:j@w.test')[0]).toEqual({
      name: "ATTENDEE",
      params: { CN: "Weber: Jonas" },
      value: "mailto:j@w.test",
    });
  });

  it("a line without a colon outside of quotes has no value", () => {
    expect(parseLines('X-A;CN="b:c')[0]).toEqual({ name: "X-A", params: { CN: "b:c" }, value: "" });
    expect(parseLines("x-b")[0]).toEqual({ name: "X-B", params: {}, value: "" });
    expect(parseLines('X-C;A="1";B="2:3":4:"5')[0]).toEqual({
      name: "X-C",
      params: { A: "1", B: "2:3" },
      value: '4:"5',
    });
  });

  it("takes the first finished alarm and keeps an alarm's lines out of the task", () => {
    const parsed = readVtodo(
      todo([
        "UID:x",
        "SUMMARY:A",
        "DUE:20261102T080000Z",
        // Begonnen und nie beendet: das nächste BEGIN fängt neu an.
        "BEGIN:VALARM",
        "TRIGGER:-PT1H",
        "BEGIN:VALARM",
        "DESCRIPTION:Alarmtext",
        "TRIGGER:-PT15M",
        "END:VALARM",
        "DESCRIPTION:Eigene Notiz",
        "BEGIN:VALARM",
        "TRIGGER:-PT5M",
        "END:VALARM",
        "END:VALARM",
        "PRIORITY:1",
      ]),
    );
    expect(parsed).toMatchObject({
      notes: "Eigene Notiz",
      remindAt: "2026-11-02T07:45:00.000Z",
      priority: "high",
    });
  });

  it("an END:VALARM without a BEGIN is no alarm: the one after it still reminds", () => {
    const parsed = readVtodo(
      todo([
        "UID:x",
        "SUMMARY:A",
        "DUE:20261102T080000Z",
        "END:VALARM",
        "BEGIN:VALARM",
        "TRIGGER:-PT30M",
        "END:VALARM",
      ]),
    );
    // Eine halbe Stunde vor 08:00 UTC.
    expect(parsed).toMatchObject({ remindAt: "2026-11-02T07:30:00.000Z" });
  });

  it("an alarm that never ends takes its lines with it and reminds of nothing", () => {
    const parsed = readVtodo(
      todo([
        "UID:x",
        "SUMMARY:A",
        "DUE:20261102T080000Z",
        "BEGIN:VALARM",
        "TRIGGER:-PT1H",
        "PRIORITY:1",
      ]),
    );
    expect(parsed).toMatchObject({ remindAt: null, priority: null });
  });

  it("a reminder so long before or after the due time that it is no day is none", () => {
    const reminded = (due: string, trigger: string) =>
      readVtodo(todo(["UID:x", "SUMMARY:A", due, "BEGIN:VALARM", trigger, "END:VALARM"]));
    // Ein Tag ist "YYYY-MM-DD" mit vierstelligem Jahr (ISO 8601): eine Stunde nach dem 31.12.9999,
    // 23:30 in Berlin, beginnt das Jahr 10000.
    expect(reminded("DUE:99991231T223000Z", "TRIGGER:PT1H")).toMatchObject({
      dueDate: "9999-12-31",
      dueTime: "23:30",
      remindAt: null,
    });
    expect(reminded("DUE:99991231T223000Z", "TRIGGER:-PT1H")).toMatchObject({
      remindAt: "9999-12-31T21:30:00.000Z",
    });
    // 211.000 Wochen (4.044 Jahre) vor dem 2.11.2026 liegt das Jahr 2019 v. Chr.
    expect(reminded("DUE:20261102T080000Z", "TRIGGER:-P211000W")).toMatchObject({
      dueDate: "2026-11-02",
      remindAt: null,
    });
    // 100 Millionen Wochen sind mehr, als ein Date fasst (±100 Millionen Tage um 1970, ECMA-262
    // 21.4.1.1); ebenso eine Zahl, die keine endliche mehr ist.
    for (const trigger of [
      "TRIGGER:-P100000000W",
      "TRIGGER:P100000000W",
      `TRIGGER:-PT${"9".repeat(400)}S`,
    ])
      expect(reminded("DUE:20261102T080000Z", trigger)).toMatchObject({
        dueDate: "2026-11-02",
        remindAt: null,
      });
  });
});
