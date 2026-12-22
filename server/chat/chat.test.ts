import { describe, expect, it } from "vitest";
import {
  canSee,
  channelLabel,
  channelName,
  directKey,
  fitsConfidential,
  fold,
  newChannelSchema,
  newMessageSchema,
  notifyWho,
  reactionSchema,
  retentionCutoff,
  retentionSchema,
  toggleReaction,
  voiceType,
} from "./chat";
import { chatNotice, messageSummary } from "./summary";

const jonas = { me: "jonas", accountIds: ["jonas", "info"] };
const max = { me: "max", accountIds: ["max"] };

describe("canSee", () => {
  it("shows #allgemein to everyone", () => {
    expect(canSee({ kind: "team", accountId: null, members: [] }, max)).toBe(true);
  });

  it("shows a mailbox channel to whoever can open the mailbox", () => {
    const info = { kind: "mailbox" as const, accountId: "info", members: [] };
    expect(canSee(info, jonas)).toBe(true);
    expect(canSee(info, max)).toBe(false);
  });

  it("shows named and direct channels to their members only", () => {
    const direct = { kind: "direct" as const, accountId: null, members: ["jonas", "anna"] };
    expect(canSee(direct, jonas)).toBe(true);
    expect(canSee(direct, max)).toBe(false);
  });
});

describe("channelName", () => {
  it("makes a short name with dashes", () => {
    expect(channelName("  #Baustelle Hoffmann ")).toBe("baustelle-hoffmann");
    expect(channelName("Bad_OG: Fliesen!")).toBe("bad-og-fliesen");
    expect(channelName("Größe – Übersicht")).toBe("größe-übersicht");
  });

  it("refuses a name without letters", () => {
    expect(newChannelSchema.safeParse({ name: " # ! ", members: [] }).success).toBe(false);
  });
});

describe("directKey", () => {
  it("is the same for the same people in any order", () => {
    expect(directKey(["b", "a", "b"])).toBe(directKey(["a", "b"]));
  });
});

describe("notifyWho", () => {
  const message = { authorId: "jonas", mentions: ["max", "anna", "jonas"] };
  const none = { readers: [], muted: [] };

  it("tells the others in a direct conversation, mentioned or not", () => {
    expect(
      notifyWho(
        { kind: "direct", members: ["jonas", "sandra"] },
        { ...message, mentions: [] },
        none,
      ),
    ).toEqual(["sandra"]);
  });

  it("tells mentioned members of a channel only, never the author", () => {
    expect(notifyWho({ kind: "channel", members: ["jonas", "max"] }, message, none)).toEqual([
      "max",
    ]);
    expect(notifyWho({ kind: "team", members: [] }, message, none)).toEqual(["max", "anna"]);
  });

  it("in a mailbox channel only who has read in it, and nobody who muted it", () => {
    expect(
      notifyWho({ kind: "mailbox", members: [] }, message, {
        readers: ["anna", "max"],
        muted: ["max"],
      }),
    ).toEqual(["anna"]);
  });
});

describe("chatNotice", () => {
  it("names who wrote and where, and leads to the message", () => {
    const channel = { id: "c1", kind: "channel" as const };
    const message = { id: "m1", text: "Rohr bestellen", files: [], cards: [] };
    expect(chatNotice(channel, message, "Jonas Weber", "#baustelle")).toEqual({
      title: "Jonas Weber in #baustelle",
      body: "Rohr bestellen",
      url: "/chat?channel=c1&message=m1",
      tag: "chat-c1",
    });
    expect(chatNotice({ id: "d", kind: "direct" }, message, "Sandra Klein", "").title).toBe(
      "Sandra Klein",
    );
    expect(
      channelLabel({ kind: "mailbox", name: null, accountId: "i" }, () => "info@weber.test"),
    ).toBe("info@");
  });
});

describe("messageSummary of a voice message", () => {
  const file = (name: string, type: string) => ({ id: "f1", name, type, size: 10 });
  it("names a voice message, other files by their name", () => {
    expect(
      messageSummary({ text: "", files: [file("Sprachnachricht.webm", "audio/webm")], cards: [] }),
    ).toBe("Sprachnachricht");
    expect(
      messageSummary({ text: "", files: [file("plan.pdf", "application/pdf")], cards: [] }),
    ).toBe("plan.pdf");
    expect(
      messageSummary({ text: "Hör mal", files: [file("a.webm", "audio/webm")], cards: [] }),
    ).toBe("Hör mal");
  });
});

describe("voiceType", () => {
  it("names the audio of a voice message by its extension", () => {
    expect(voiceType("Sprachnachricht.webm")).toBe("audio/webm");
    expect(voiceType("Sprachnachricht.M4A")).toBe("audio/mp4");
    expect(voiceType("aufnahme.ogg")).toBe("audio/ogg");
    expect(voiceType("plan.pdf")).toBeUndefined();
    // Was jedes Objekt erbt, ist keine Endung einer Aufnahme.
    for (const extension of ["constructor", "__proto__", "tostring", "valueof"]) {
      expect(voiceType(`Sprachnachricht.${extension}`)).toBeUndefined();
    }
  });
});

describe("messageSummary of a call", () => {
  const line = (durationS: number | null, meeting = false, video = false) =>
    messageSummary({
      text: "",
      files: [],
      cards: [],
      call: { video, meeting, participants: ["jonas"], durationS },
    });

  it("names missed calls, calls, video calls and meetings", () => {
    expect(line(null)).toBe("Verpasster Anruf");
    expect(line(60)).toBe("Anruf");
    expect(line(60, false, true)).toBe("Videoanruf");
    expect(line(60, true, true)).toBe("Besprechung");
  });
});

describe("reactions, search, keeping", () => {
  it("adds and takes away one person's emoji, in the order they came", () => {
    let list = toggleReaction([], "👍", "jonas", true);
    list = toggleReaction(list, "🎉", "max", true);
    list = toggleReaction(list, "👍", "max", true);
    list = toggleReaction(list, "👍", "max", true);
    expect(list).toEqual([
      { emoji: "👍", members: ["jonas", "max"] },
      { emoji: "🎉", members: ["max"] },
    ]);
    expect(toggleReaction(list, "🎉", "max", false)).toEqual([
      { emoji: "👍", members: ["jonas", "max"] },
    ]);
  });

  it("takes emojis with skin tone or joined, not words or digits", () => {
    const ok = (emoji: string) => reactionSchema.safeParse({ emoji, on: true }).success;
    expect(["👍", "👍🏽", "❤️", "👩‍🔧", "✅", "🇩🇪", "🏴󠁧󠁢󠁥󠁮󠁧󠁿", "1️⃣", "🫶", "👨‍👩‍👧"].every(ok)).toBe(true);
    expect(["ok", "12", "#", "", "👍 ok", "👍👍", "🇩", "🇩🇪🇫🇷", "1", "x".repeat(40)].some(ok)).toBe(
      false,
    );
  });

  it("folds umlauts for the search", () => {
    expect(fold("ÖLWECHSEL Übergabe Straße")).toBe("ölwechsel übergabe straße");
  });

  it("keeps for ever with 0 days, else cuts off by the days", () => {
    const now = new Date("2026-10-25T12:00:00Z");
    expect(retentionCutoff(0, now)).toBeNull();
    expect(retentionCutoff(30, now)?.toISOString()).toBe("2026-09-25T12:00:00.000Z");
    expect(retentionSchema.safeParse({ days: 365 }).success).toBe(true);
    expect(retentionSchema.safeParse({ days: 7 }).success).toBe(false);
  });

  it("tells who wrote in the thread of an answer, and leads into it", () => {
    const channel = { kind: "channel" as const, members: ["jonas", "max", "anna"] };
    const who = notifyWho(channel, { authorId: "max", mentions: [] }, { readers: [], muted: [] }, [
      "jonas",
      "max",
    ]);
    expect(who).toEqual(["jonas"]);
    const notice = chatNotice(
      { id: "c1", kind: "channel" },
      { id: "m2", text: "Ich", files: [], cards: [], parentId: "m1" },
      "Max",
      "#lager",
    );
    expect(notice.title).toBe("Max antwortet in #lager");
    expect(notice.url).toBe("/chat?channel=c1&message=m1&thread=m1");
  });
});

describe("confidential messages", () => {
  const armored = "-----BEGIN PGP MESSAGE-----\n\nwcBMA\n-----END PGP MESSAGE-----";
  it("are named, never shown, and not searchable", async () => {
    const { foldedOf } = await import("./message-parts");
    expect(messageSummary({ text: armored, files: [], cards: [] })).toBe("Vertrauliche Nachricht");
    expect(foldedOf(armored, [])).toBe("");
    expect(fitsConfidential({ text: armored })).toBe(true);
    expect(fitsConfidential({ text: "Gehalt" })).toBe(false);
    expect(fitsConfidential({ text: armored, fileIds: ["f"] })).toBe(false);
  });
});

describe("message formatting marker", () => {
  it("accepts only the small, explicit markdown marker", () => {
    expect(newMessageSchema.parse({ text: "**Plan**", format: "markdown" }).format).toBe(
      "markdown",
    );
    expect(newMessageSchema.parse({ text: "Alt" }).format).toBeNull();
    expect(newMessageSchema.safeParse({ text: "Alt", format: "html" }).success).toBe(false);
  });

  it("shows a marked message in previews without its marks, an older one as it is", () => {
    const text = "**Plan** _fertig_, siehe [Liste](https://example.test/l)\n- eins";
    const none = { files: [], cards: [] };
    expect(messageSummary({ ...none, text, format: "markdown" })).toBe(
      "Plan fertig, siehe Liste\neins",
    );
    expect(messageSummary({ ...none, text })).toBe(text);
    expect(messageSummary({ ...none, text, format: null })).toBe(text);
  });

  it("keeps the marks out of the push notification and its length", () => {
    const notice = chatNotice(
      { id: "c1", kind: "channel" },
      { id: "m1", text: "**Rohr** bestellt", format: "markdown", files: [], cards: [] },
      "Max",
      "#lager",
    );
    expect(notice.body).toBe("Rohr bestellt");
  });

  it("searches a marked message by its words, not by its marks", async () => {
    const { foldedOf } = await import("./message-parts");
    expect(foldedOf("**Rohr** DN 50 _morgen_", [], "markdown")).toBe("rohr dn 50 morgen");
    expect(foldedOf("**Rohr** DN 50 _morgen_", [])).toBe("**rohr** dn 50 _morgen_");
    expect(foldedOf("**Rohr** [Liste](https://example.test/l)", [], "markdown")).toBe("rohr liste");
  });

  it("names a confidential message as such, marked or not", () => {
    const armored = "-----BEGIN PGP MESSAGE-----\n\nwcBMA\n-----END PGP MESSAGE-----";
    expect(messageSummary({ text: armored, format: "markdown", files: [], cards: [] })).toBe(
      "Vertrauliche Nachricht",
    );
  });
});
