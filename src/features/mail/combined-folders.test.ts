import { describe, expect, it } from "vitest";
import type { Mailbox } from "@/jmap/types";
import { assignmentConditions } from "@/lib/assignment";
import type { MailAccount } from "@/lib/mail-accounts";
import {
  COMBINED_FOLDERS,
  combinedFolder,
  combinedSources,
  FLAGGED,
  folderCount,
  isListed,
} from "./combined-folders";

const account = (id: string, isPersonal: boolean): MailAccount => ({
  id,
  name: `${id}@weber.test`,
  isPersonal,
  isReadOnly: false,
  kind: isPersonal ? "own" : "shared",
});
const box = (id: string, role: string | null, unreadEmails = 0, totalEmails = 0) =>
  ({ id, role, unreadEmails, totalEmails }) as Mailbox;

const own = account("jonas", true);
const info = account("info", false);
const mailboxes = {
  jonas: [box("j-in", "inbox", 3, 9), box("j-sent", "sent"), box("j-trash", "trash")],
  info: [
    box("i-in", "inbox", 2, 5),
    box("i-sent", "sent"),
    box("i-snz", "snoozed", 0, 4),
    box("i-plan", "scheduled", 0, 2),
    box("i-junk", "junk"),
  ],
};
const sources = (id: string) =>
  combinedSources(combinedFolder(id), [own, info], mailboxes, "jonas");

describe("combinedFolder", () => {
  it("finds the combined folder by its id in the address", () => {
    expect(combinedFolder("inbox").title()).toBe("Alle Posteingänge");
    expect(combinedFolder("sent").title()).toBe("Alle Gesendet");
    expect(combinedFolder("flagged").title()).toBe("Alle Markierten");
    expect(combinedFolder("snoozed").title()).toBe("Alle Wiedervorlagen");
    expect(combinedFolder("assigned").title()).toBe("Alle mir zugewiesenen");
  });

  it("keeps old and unknown addresses on Alle Posteingänge", () => {
    expect(combinedFolder("trash").id).toBe("inbox");
    expect(combinedFolder("").id).toBe("inbox");
  });

  it("has each id once", () => {
    const ids = COMBINED_FOLDERS.map((folder) => folder.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("combinedSources", () => {
  it("takes the folder with the role from every mailbox that has one", () => {
    expect(sources("sent").map(({ filter }) => filter)).toEqual([
      { mailboxId: "j-sent" },
      { mailboxId: "i-sent" },
    ]);
    expect(sources("snoozed").map(({ account: a }) => a.id)).toEqual(["info"]);
  });

  it("finds flagged mails in the whole mailbox, without trash and spam", () => {
    expect(sources("flagged").map(({ filter }) => filter)).toEqual([
      {
        where: {
          operator: "AND",
          conditions: [{ hasKeyword: "$flagged" }, { inMailboxOtherThan: ["j-trash"] }],
        },
      },
      {
        where: {
          operator: "AND",
          conditions: [{ hasKeyword: "$flagged" }, { inMailboxOtherThan: ["i-junk"] }],
        },
      },
    ]);
  });

  it("assigns only in shared mailboxes, by the same rule as the filter in one folder", () => {
    const assigned = sources("assigned");
    expect(assigned.map(({ account: a }) => a.id)).toEqual(["info"]);
    expect(assigned[0]!.filter).toEqual({
      where: {
        operator: "AND",
        conditions: [...assignmentConditions("mine", "jonas"), { inMailboxOtherThan: ["i-junk"] }],
      },
    });
    // Ohne angemeldete Person weiß niemand, wem zugewiesen ist.
    expect(combinedSources(combinedFolder("assigned"), [own, info], mailboxes, undefined)).toEqual(
      [],
    );
  });

  it("leaves out mailboxes whose folders are not loaded yet", () => {
    expect(
      combinedSources(combinedFolder("inbox"), [own, info], { info: mailboxes.info }, "jonas"),
    ).toHaveLength(1);
  });
});

describe("„Markiert“ in einem Postfach", () => {
  it("fragt genau das ab, was dieses Postfach zu „Alle Markierten“ beiträgt", () => {
    expect(FLAGGED.title()).toBe("Markiert");
    expect(combinedSources(FLAGGED, [info], mailboxes, undefined)).toEqual(
      sources("flagged").filter(({ account: a }) => a.id === "info"),
    );
  });
});

describe("folderCount", () => {
  it("counts unread mails in the inboxes, all mails on Wiedervorlage, nothing in Sent", () => {
    expect(folderCount(combinedFolder("inbox"), sources("inbox"))).toBe(5);
    expect(folderCount(combinedFolder("snoozed"), sources("snoozed"))).toBe(4);
    expect(folderCount(combinedFolder("scheduled"), sources("scheduled"))).toBe(2);
    expect(folderCount(combinedFolder("sent"), sources("sent"))).toBe(0);
  });

  it("shows Alle mir zugewiesenen with one shared mailbox, the others from two mailboxes", () => {
    const shownFrom = Object.fromEntries(COMBINED_FOLDERS.map((f) => [f.id, f.shownFrom]));
    expect(shownFrom).toEqual({
      inbox: 2,
      assigned: 1,
      flagged: 2,
      snoozed: 2,
      scheduled: 1,
      sent: 2,
    });
  });
});

describe("isListed", () => {
  const scheduled = combinedFolder("scheduled");
  const filled = (account: MailAccount, totalEmails: number) => ({
    ...sources("scheduled")[0]!,
    account,
    box: box("plan", "scheduled", 0, totalEmails),
  });

  it("zeigt Alle Geplanten schon, wenn nur in einem anderen Postfach etwas wartet", () => {
    expect(isListed(scheduled, [filled(info, 1)], undefined)).toBe(true);
    expect(isListed(scheduled, [filled(own, 1)], undefined)).toBe(false);
  });

  it("lässt es leer weg, außer es ist offen", () => {
    expect(isListed(scheduled, [filled(own, 0), filled(info, 0)], undefined)).toBe(false);
    expect(isListed(scheduled, [], "scheduled")).toBe(true);
  });
});

describe("showsHeld", () => {
  it("lets only Alle Geplanten and Alle Gesendet mark the mails the server still holds", () => {
    const marked = COMBINED_FOLDERS.filter((folder) => folder.showsHeld).map((folder) => folder.id);
    expect(marked).toEqual(["scheduled", "sent"]);
  });
});
