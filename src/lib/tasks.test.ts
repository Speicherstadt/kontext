import { describe, expect, it } from "vitest";
import type { EmailSummary } from "@/model/jmap";
import { sampleTask } from "../../server/tasks/sample-task";
import {
  column,
  columnLabel,
  dropPatch,
  dueGroup,
  dueLabel,
  groupByDue,
  inView,
  mailLink,
  newColumnId,
  parseQuickAdd,
  plainSubject,
  positionBetween,
  priorityRank,
  quickDays,
  repeatHint,
  type Task,
  taskMatches,
  tasksOfMail,
} from "./tasks";

const today = "2026-10-24"; // a Saturday

const task = (patch: Partial<Task> = {}): Task =>
  sampleTask({
    id: "t",
    accountId: "me",
    title: "Aufgabe",
    createdBy: "me",
    createdAt: "2026-10-20T10:00:00Z",
    updatedAt: "2026-10-20T10:00:00Z",
    ...patch,
  });

describe("views", () => {
  it("mine: assigned to me, or in my mailbox with nobody assigned", () => {
    expect(inView(task(), "mine", "me", today)).toBe(true);
    expect(inView(task({ assigneeId: "anna" }), "mine", "me", today)).toBe(false);
    expect(inView(task({ accountId: "info", assigneeId: "me" }), "mine", "me", today)).toBe(true);
    expect(inView(task({ accountId: "info" }), "mine", "me", today)).toBe(false);
  });

  it("today takes overdue too, upcoming the days after, done the finished", () => {
    expect(inView(task({ dueDate: "2026-10-20" }), "today", "me", today)).toBe(true);
    expect(inView(task({ dueDate: "2026-10-25" }), "today", "me", today)).toBe(false);
    expect(inView(task({ dueDate: "2026-10-25" }), "upcoming", "me", today)).toBe(true);
    expect(
      inView(task({ status: "done", completedAt: "2026-10-20T10:00:00Z" }), "mine", "me", today),
    ).toBe(false);
    expect(inView(task({ status: "done" }), "done", "me", today)).toBe(true);
    // Ticked off today: still there, at the end.
    const justNow = task({ status: "done", completedAt: "2026-10-24T09:00:00Z" });
    expect(inView(justNow, "mine", "me", today)).toBe(true);
    expect(inView(justNow, "today", "me", today)).toBe(true);
    expect(inView(justNow, "upcoming", "me", today)).toBe(false);
  });
});

describe("due dates", () => {
  it("groups by overdue, today, this week, later, none", () => {
    expect(dueGroup("2026-10-23", today)).toBe("overdue");
    expect(dueGroup(today, today)).toBe("today");
    expect(dueGroup("2026-10-30", today)).toBe("week");
    expect(dueGroup("2026-10-31", today)).toBe("later");
    expect(dueGroup(null, today)).toBe("none");
  });

  it("orders the list by due date and time, done last and newest first", () => {
    const groups = groupByDue(
      [
        task({ id: "a", dueDate: "2026-10-30" }),
        task({ id: "b", dueDate: today, dueTime: "14:00" }),
        task({ id: "c", dueDate: today, dueTime: "09:00" }),
        task({ id: "d", status: "done", completedAt: "2026-10-22T10:00:00Z" }),
        task({ id: "e", status: "done", completedAt: "2026-10-23T10:00:00Z" }),
      ],
      today,
    );
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ["Heute", ["c", "b"]],
      ["Diese Woche", ["a"]],
      ["Erledigt", ["e", "d"]],
    ]);
  });

  it("names the day as people say it", () => {
    expect(dueLabel(today, null, today)).toBe("Heute");
    expect(dueLabel("2026-10-25", "14:00", today)).toBe("Morgen, 14:00");
    expect(dueLabel("2026-10-30", null, today)).toBe("Fr., 30. Okt.");
    expect(dueLabel(null, null, today)).toBe("");
  });

  it("nennt, wann eine wiederkehrende Aufgabe wiederkommt; ohne Folgetermin nichts", () => {
    expect(repeatHint(task({ repeat: "daily", dueDate: today }), today)).toBe(
      "Erledigt kommt sie wieder: Morgen",
    );
    expect(repeatHint(task({ repeat: "weekly", dueDate: "2026-10-23" }), today)).toBe(
      "Erledigt kommt sie wieder: Fr., 30. Okt.",
    );
    expect(repeatHint(task({ repeat: null, dueDate: today }), today)).toBeNull();
    // Nach dem 31.12.9999 gibt es keinen Tag "YYYY-MM-DD" mehr.
    expect(repeatHint(task({ repeat: "yearly", dueDate: "9999-12-31" }), today)).toBeNull();
  });

  // Im Dialog „Neue Aufgabe“ und im Menü der Aufgabe.
  it("offers today, tomorrow and next Monday in one go", () => {
    expect(quickDays(today)).toEqual([
      { label: "Heute", day: today },
      { label: "Morgen", day: "2026-10-25" },
      { label: "Nächste Woche", day: "2026-10-26" },
    ]);
    // On a Monday the next one is a week away.
    expect(quickDays("2026-10-26")[2]?.day).toBe("2026-11-02");
  });
});

describe("priority", () => {
  it("ranks high before medium before low before none", () => {
    const ranks = (["low", null, "high", "medium"] as const).map(priorityRank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(
      (["high", "medium", "low", null] as const).map(priorityRank),
    );
    expect(priorityRank("high")).toBeLessThan(priorityRank("medium"));
    expect(priorityRank("medium")).toBeLessThan(priorityRank("low"));
    expect(priorityRank("low")).toBeLessThan(priorityRank(null));
  });

  it("orders a due group by priority first, then by time; other groups stay apart", () => {
    const groups = groupByDue(
      [
        task({ id: "a", dueDate: today, dueTime: "09:00" }),
        task({ id: "b", dueDate: today, dueTime: "14:00", priority: "low" }),
        task({ id: "c", dueDate: today, dueTime: "16:00", priority: "high" }),
        task({ id: "d", dueDate: today, dueTime: "10:00", priority: "high" }),
        task({ id: "e", dueDate: "2026-10-30", priority: "high" }),
        task({ id: "f", dueDate: "2026-10-26", priority: "medium" }),
      ],
      today,
    );
    expect(groups.map((g) => g.tasks.map((t) => t.id))).toEqual([
      ["d", "c", "b", "a"],
      ["e", "f"],
    ]);
  });

  it("a board by priority: priority, then due day and time (none last), then position", () => {
    const tasks = [
      task({ id: "none", position: 1 }),
      task({ id: "low", position: 2, priority: "low" }),
      task({ id: "mid-late", position: 3, priority: "medium", dueDate: "2026-10-30" }),
      task({ id: "mid-undated", position: 4, priority: "medium" }),
      task({ id: "mid-early", position: 5, priority: "medium", dueDate: "2026-10-26" }),
      task({
        id: "mid-early-9",
        position: 6,
        priority: "medium",
        dueDate: "2026-10-26",
        dueTime: "09:00",
      }),
      task({ id: "high-b", position: 8, priority: "high" }),
      task({ id: "high-a", position: 7, priority: "high" }),
      task({ id: "other", status: "done", priority: "high" }),
    ];
    expect(column(tasks, "open", "priority").map((t) => t.id)).toEqual([
      "high-a",
      "high-b",
      "mid-early-9",
      "mid-early",
      "mid-late",
      "mid-undated",
      "low",
      "none",
    ]);
    // By hand the position alone counts, as before.
    expect(column(tasks, "open", "manual").map((t) => t.id)).toEqual([
      "none",
      "low",
      "mid-late",
      "mid-undated",
      "mid-early",
      "mid-early-9",
      "high-a",
      "high-b",
    ]);
  });
});

describe("dropping a card", () => {
  const others = [{ position: 1 }, { position: 2 }];

  it("by hand: between its new neighbours, in its own column too", () => {
    expect(dropPatch({ status: "open" }, "open", 1, others, "manual")).toEqual({
      status: "open",
      position: 1.5,
    });
    expect(dropPatch({ status: "open" }, "done", 0, others, "manual")).toEqual({
      status: "done",
      position: 0,
    });
  });

  it("by priority: nothing within its column, only the column into another", () => {
    expect(dropPatch({ status: "open" }, "open", 0, others, "priority")).toBeNull();
    expect(dropPatch({ status: "done" }, "done", 1, others, "priority")).toBeNull();
    expect(dropPatch({ status: "open" }, "done", 1, others, "priority")).toEqual({
      status: "done",
    });
  });
});

describe("board", () => {
  it("lists a column in order and finds a place between neighbours", () => {
    const tasks = [
      task({ id: "a", position: 2 }),
      task({ id: "b", position: 1 }),
      task({ id: "c", status: "done" }),
    ];
    expect(column(tasks, "open").map((t) => t.id)).toEqual(["b", "a"]);
    expect(positionBetween(1, 2)).toBe(1.5);
    expect(positionBetween(undefined, 1)).toBe(0);
    expect(positionBetween(3)).toBe(4);
    expect(positionBetween()).toBe(1);
  });
});

describe("parseQuickAdd, englische Wörter", () => {
  it("legt das Beispiel aus dem Issue an", () => {
    expect(parseQuickAdd("Call back Hoffmann !high tomorrow", today)).toEqual({
      title: "Call back Hoffmann",
      dueDate: "2026-10-25",
      priority: "high",
    });
  });

  it("kennt today", () => {
    expect(parseQuickAdd("Call back today", today).dueDate).toBe(today);
  });

  // today ist Samstag, der 24.10.2026; erwartet ist je der nächste Tag dieses Namens.
  it.each([
    ["sunday", "2026-10-25"],
    ["monday", "2026-10-26"],
    ["tuesday", "2026-10-27"],
    ["wednesday", "2026-10-28"],
    ["thursday", "2026-10-29"],
    ["friday", "2026-10-30"],
    ["saturday", "2026-10-31"],
  ])("kennt %s", (word, dueDate) => {
    expect(parseQuickAdd(`Angebot Lang ${word}`, today)).toEqual({
      title: "Angebot Lang",
      dueDate,
      priority: null,
    });
  });

  it("kennt !medium und !low, auch in Großschreibung", () => {
    expect(parseQuickAdd("Check !medium", today).priority).toBe("medium");
    expect(parseQuickAdd("Check !LOW", today).priority).toBe("low");
    expect(parseQuickAdd("Check !High Tomorrow", today)).toEqual({
      title: "Check",
      dueDate: "2026-10-25",
      priority: "high",
    });
  });

  it("mischt Sprachen", () => {
    expect(parseQuickAdd("Rückruf !high morgen", today)).toEqual({
      title: "Rückruf",
      dueDate: "2026-10-25",
      priority: "high",
    });
    expect(parseQuickAdd("Call back !hoch tomorrow", today).priority).toBe("high");
  });

  it("nimmt kein englisches Kürzel als Tag", () => {
    expect(parseQuickAdd("Kabel Sat", today)).toEqual({
      title: "Kabel Sat",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Anruf mon", today).dueDate).toBeNull();
  });

  it("lässt tomorrow allein als Titel", () => {
    expect(parseQuickAdd("tomorrow", today)).toEqual({
      title: "tomorrow",
      dueDate: null,
      priority: null,
    });
  });

  it("nimmt nur das letzte Wort, ein Punkt oder Komma dahinter ist erlaubt", () => {
    expect(parseQuickAdd("Call back friday,", today).dueDate).toBe("2026-10-30");
    expect(parseQuickAdd("Call day after tomorrow", today).title).toBe("Call day after");
  });

  it("nimmt den heutigen Wochentag eine Woche später", () => {
    expect(parseQuickAdd("Report saturday", today).dueDate).toBe("2026-10-31");
  });
});

describe("parseQuickAdd", () => {
  it("takes a day from the last word", () => {
    expect(parseQuickAdd("Rückruf Hoffmann morgen", today)).toEqual({
      title: "Rückruf Hoffmann",
      dueDate: "2026-10-25",
      priority: null,
    });
    expect(parseQuickAdd("Angebot Lang Freitag", today)).toEqual({
      title: "Angebot Lang",
      dueDate: "2026-10-30",
      priority: null,
    });
    expect(parseQuickAdd("Bauamt anrufen sa", today).dueDate).toBe("2026-10-31");
    expect(parseQuickAdd("Rechnung 30.10.", today)).toEqual({
      title: "Rechnung",
      dueDate: "2026-10-30",
      priority: null,
    });
    expect(parseQuickAdd("Zertifikat 5.1.", today).dueDate).toBe("2027-01-05");
    // Mit ausgeschriebenem Jahr bleibt ein vergangener Tag in diesem Jahr.
    expect(parseQuickAdd("Nachtrag 5.1.2026", today).dueDate).toBe("2026-01-05");
    expect(parseQuickAdd("Heizung prüfen", today)).toEqual({
      title: "Heizung prüfen",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("morgen", today)).toEqual({
      title: "morgen",
      dueDate: null,
      priority: null,
    });
  });

  it("leaves a date that does not exist in the title", () => {
    expect(parseQuickAdd("Rechnung prüfen 31.4.", today)).toEqual({
      title: "Rechnung prüfen 31.4.",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Anruf 5.13.", today)).toEqual({
      title: "Anruf 5.13.",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Anruf 0.5.", today).dueDate).toBeNull();
  });

  it("takes 29 February only in a leap year", () => {
    expect(parseQuickAdd("Wartung 29.2.2028", today).dueDate).toBe("2028-02-29");
    expect(parseQuickAdd("Wartung 29.2.2027", today).dueDate).toBeNull();
    expect(parseQuickAdd("Wartung 29.2.", "2027-03-10").dueDate).toBe("2028-02-29");
  });

  it.each([
    ["!hoch Rohrbruch Keller heute"],
    ["Rohrbruch Keller !hoch heute"],
    ["Rohrbruch Keller heute !hoch"],
  ])("takes the priority from %s, wherever it stands", (text) => {
    expect(parseQuickAdd(text, today)).toEqual({
      title: "Rohrbruch Keller",
      dueDate: today,
      priority: "high",
    });
  });

  it("knows medium and low", () => {
    expect(parseQuickAdd("Rohrbruch Keller !mittel heute", today)).toEqual({
      title: "Rohrbruch Keller",
      dueDate: today,
      priority: "medium",
    });
    expect(parseQuickAdd("Rohrbruch Keller !niedrig heute", today)).toEqual({
      title: "Rohrbruch Keller",
      dueDate: today,
      priority: "low",
    });
  });

  it("takes a priority without a day", () => {
    expect(parseQuickAdd("Rohrbruch Keller !hoch", today)).toEqual({
      title: "Rohrbruch Keller",
      dueDate: null,
      priority: "high",
    });
  });

  it("leaves a word without exclamation mark and an unknown one in the title", () => {
    expect(parseQuickAdd("Regal hoch hängen", today)).toEqual({
      title: "Regal hoch hängen",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Anruf !dringend", today)).toEqual({
      title: "Anruf !dringend",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Regal  hoch  hängen", today).title).toBe("Regal  hoch  hängen");
  });

  it("ignores case and keeps the whole text as title when only the shortcut is typed", () => {
    expect(parseQuickAdd("Rohrbruch !Hoch", today).priority).toBe("high");
    expect(parseQuickAdd("!hoch", today)).toEqual({
      title: "!hoch",
      dueDate: null,
      priority: null,
    });
  });

  it("lets the last of several shortcuts win and removes all", () => {
    expect(parseQuickAdd("Rohrbruch !niedrig !hoch", today)).toEqual({
      title: "Rohrbruch",
      dueDate: null,
      priority: "high",
    });
  });

  // „Constructor“ ist ein gewöhnliches Wort (z. B. ein Firmenname), aber auch ein Schlüssel, den
  // jedes Objekt erbt: Es bleibt im Titel wie jedes andere Wort, ob in der Mitte oder am Ende.
  it("keeps a word that every object inherits as a key in the title", () => {
    expect(parseQuickAdd("Angebot Constructor GmbH", today)).toEqual({
      title: "Angebot Constructor GmbH",
      dueDate: null,
      priority: null,
    });
    expect(parseQuickAdd("Regale bestellen constructor", today)).toEqual({
      title: "Regale bestellen constructor",
      dueDate: null,
      priority: null,
    });
  });
});

describe("tasks and mails", () => {
  const mail = {
    id: "m1",
    threadId: "th1",
    subject: "AW: Re: Anfrage Wärmepumpe",
    from: [{ name: "Thomas Lang", email: "lang@x.de" }],
  } as unknown as EmailSummary;

  it("titles without reply prefixes and links the conversation", () => {
    expect(plainSubject(mail.subject ?? "")).toBe("Anfrage Wärmepumpe");
    const link = mailLink("info", mail);
    expect(link).toEqual({
      kind: "mail",
      accountId: "info",
      ref: "m1",
      threadId: "th1",
      label: "AW: Re: Anfrage Wärmepumpe",
      detail: "Thomas Lang",
    });
    const tasks = [task({ links: [link] }), task({ id: "x" })];
    expect(tasksOfMail(tasks, "m2", "th1")).toHaveLength(1);
    expect(tasksOfMail(tasks, "m3", "other")).toHaveLength(0);
  });
});

describe("columns", () => {
  it("names built-in columns unless renamed", () => {
    expect(columnLabel({ id: "doing", name: "" })).toBe("In Arbeit");
    expect(columnLabel({ id: "done", name: "Fertig" })).toBe("Fertig");
    expect(columnLabel({ id: "c-bestellt", name: "Bestellt" })).toBe("Bestellt");
  });

  it("makes a column id from its name, unique on the board", () => {
    expect(newColumnId("Bestellt", [])).toBe("c-bestellt");
    expect(newColumnId("Bestellt", ["c-bestellt"])).toBe("c-bestellt2");
    expect(newColumnId("Prüfen", [])).toBe("c-prufen");
    expect(newColumnId("?!", [])).toBe("c-spalte");
    expect(newColumnId("Ab", [])).toBe("c-abxx");
  });
});

describe("taskMatches", () => {
  const task = sampleTask({
    title: "Rückruf Hoffmann",
    notes: "Wegen Fußbodenheizung",
    checklist: [{ id: "c", text: "Angebot heraussuchen", done: false }],
  });

  it("finds a word in the title, the notes, the checklist or the assignee's name", () => {
    expect(taskMatches(task, "hoffmann", null)).toBe(true);
    expect(taskMatches(task, "FUSSBODEN", null)).toBe(false);
    expect(taskMatches(task, "fußboden", null)).toBe(true);
    expect(taskMatches(task, "angebot", null)).toBe(true);
    expect(taskMatches(task, "anna", "Anna Schmidt")).toBe(true);
    expect(taskMatches(task, "anna", null)).toBe(false);
  });

  it("needs every word, in any order", () => {
    expect(taskMatches(task, " heizung  rückruf ", null)).toBe(true);
    expect(taskMatches(task, "rückruf sommer", null)).toBe(false);
  });
});
