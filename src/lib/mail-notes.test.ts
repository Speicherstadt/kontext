import { describe, expect, it } from "vitest";
import { ASSIGNMENT_NAMESPACE, assignmentPatch, withAssignment } from "./assignment";
import {
  type MailNote,
  NOTE_MAX,
  newNoteId,
  notePatch,
  notesOf,
  noteText,
  withNote,
} from "./mail-notes";

const note = (id: string, at: string, extra: Partial<MailNote> = {}): MailNote => ({
  id,
  by: "anna",
  at,
  text: `Notiz ${id}`,
  ...extra,
});
const mailWith = (...notes: MailNote[]) =>
  notes.reduce((mail, one) => withNote(mail, one.id, one), { metadata: {} });

describe("notesOf", () => {
  it("gibt die Notizen einer Mail in der Reihenfolge, in der sie geschrieben wurden", () => {
    const mail = mailWith(
      note("nb", "2026-12-02T10:00:00Z"),
      note("na", "2026-12-01T10:00:00Z", { edited: "2026-12-03T10:00:00Z" }),
    );
    expect(notesOf(mail).map((one) => one.id)).toEqual(["na", "nb"]);
    expect(notesOf(mail)[0]!.edited).toBe("2026-12-03T10:00:00Z");
  });

  it("überspringt, was keine Notiz ist, und fremde Metadaten", () => {
    const metadata = {
      [ASSIGNMENT_NAMESPACE]: { assignee: "anna" },
      "other.example": { text: "x", by: "y", at: "2026-12-01T10:00:00Z" },
      "n1.notes.kontext.firsttris.github.io": { text: 5, by: "anna", at: "2026-12-01T10:00:00Z" },
      "n2.notes.kontext.firsttris.github.io": { text: "ok", by: "anna", at: "irgendwann" },
    };
    expect(notesOf({ metadata })).toEqual([]);
    expect(notesOf({})).toEqual([]);
  });
});

describe("notePatch", () => {
  it("schreibt jede Notiz in ihren eigenen Namensraum und fasst sonst nichts an", () => {
    // Belegt an Stalwart 1.3.2: Zwei erste Notizen in einem gemeinsamen Namensraum überschreiben sich.
    const patch = notePatch("n1", note("n1", "2026-12-01T10:00:00Z"));
    expect(Object.keys(patch)).toEqual(["metadata/n1.notes.kontext.firsttris.github.io"]);
    expect(Object.keys(assignmentPatch({ assignee: "anna", done: false }))).not.toContain(
      Object.keys(patch)[0],
    );
    expect(notePatch("n1", null)).toEqual({
      "metadata/n1.notes.kontext.firsttris.github.io": null,
    });
  });

  it("bleibt auch mit der längsten Notiz unter Stalwarts 8 KiB je Namensraum", () => {
    const longest = note("n".repeat(20), new Date(0).toISOString(), {
      text: noteText("€".repeat(NOTE_MAX * 2)),
      edited: new Date(0).toISOString(),
    });
    const [value] = Object.values(notePatch(longest.id, longest));
    expect(new TextEncoder().encode(JSON.stringify(value)).length).toBeLessThan(8000);
  });

  it("nimmt Text aus anderen Programmen ohne die Steuerzeichen, die Stalwart ablehnt", () => {
    // PowerPoint und Word setzen für einen weichen Umbruch \v; Tab und Umbruch sind erlaubt
    // (crates/types/src/metadata/json.rs, `is_control`).
    expect(noteText("Zeile eins\vZeile zwei\f\tEnde\u0000\u007f\u001b\n")).toBe(
      "Zeile eins\nZeile zwei\n\tEnde",
    );
  });

  it("vergibt Kennungen, die Stalwart als Namen annimmt, jede nur einmal", () => {
    const ids = Array.from({ length: 200 }, newNoteId);
    expect(new Set(ids).size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9]{0,62}$/);
  });
});

describe("withNote", () => {
  it("ändert und löscht nur die eine Notiz; eine Zuweisung lässt alle stehen", () => {
    const mail = mailWith(note("na", "2026-12-01T10:00:00Z"), note("nb", "2026-12-02T10:00:00Z"));
    expect(notesOf(withNote(mail, "na", null)).map((one) => one.id)).toEqual(["nb"]);
    expect(notesOf(withAssignment(mail, { assignee: null, done: true }))).toHaveLength(2);
  });
});
