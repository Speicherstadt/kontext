import { describe, expect, it } from "vitest";
import { COMBINED_FOLDERS, combinedFolder } from "./combined-folders";

describe("combinedFolder", () => {
  it("finds the combined folder by the role in the address", () => {
    expect(combinedFolder("inbox").title()).toBe("Alle Posteingänge");
    expect(combinedFolder("sent").title()).toBe("Alle Gesendet");
  });

  it("keeps old and unknown addresses on Alle Posteingänge", () => {
    expect(combinedFolder("trash").role).toBe("inbox");
    expect(combinedFolder("").role).toBe("inbox");
  });

  it("counts unread mails only where the single folder does", () => {
    expect(combinedFolder("inbox").countsUnread).toBe(true);
    expect(combinedFolder("sent")).toMatchObject({
      countsUnread: false,
      pinsResurfaced: false,
      showsRecipient: true,
    });
  });

  it("has each role once", () => {
    const roles = COMBINED_FOLDERS.map((folder) => folder.role);
    expect(new Set(roles).size).toBe(roles.length);
  });
});
