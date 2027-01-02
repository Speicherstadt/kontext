import { describe, expect, it } from "vitest";
import type { EmailSummary } from "@/model/jmap";
import { ASSIGNMENT_NAMESPACE } from "./assignment";
import { type MailNote, withNote } from "./mail-notes";
import { moveLoss } from "./move-loss";

const note: MailNote = { id: "n1", by: "anna", at: "2026-12-01T10:00:00Z", text: "Kulanz" };
const plain: Pick<EmailSummary, "metadata"> = {};
const noted = withNote(plain, "n1", note);
const assigned = { metadata: { [ASSIGNMENT_NAMESPACE]: { assignee: "anna" } } };
const done = { metadata: { [ASSIGNMENT_NAMESPACE]: { state: "done" } } };

describe("moveLoss", () => {
  it("nennt nichts, wo nichts zu verlieren ist", () => {
    expect(moveLoss([plain, { metadata: { "other.example": { x: 1 } } }])).toBeNull();
  });

  it("nennt Notizen und Zuweisung je für sich", () => {
    expect(moveLoss([noted])).toEqual({ notes: true, assignment: false, count: 1, total: 1 });
    expect(moveLoss([assigned])).toEqual({ notes: false, assignment: true, count: 1, total: 1 });
  });

  it("zählt „Erledigt“ ohne Person als Zuweisung", () => {
    expect(moveLoss([done])).toMatchObject({ assignment: true });
  });

  it("zählt bei mehreren Mails nur die betroffenen", () => {
    expect(moveLoss([plain, noted, withNote(assigned, "n1", note)])).toEqual({
      ...{ notes: true, assignment: true },
      ...{ count: 2, total: 3 },
    });
  });
});
