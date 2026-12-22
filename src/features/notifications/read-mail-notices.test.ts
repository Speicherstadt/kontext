import { describe, expect, it, vi } from "vitest";
import type { JmapClient } from "@/jmap/client";
import { closeReadMailNotices, mailOfNotice, readOn } from "./read-mail-notices";

const notice = (tag: string, url?: string) => ({
  tag,
  data: url === undefined ? undefined : { url },
  close: vi.fn(),
});

describe("mailOfNotice", () => {
  it("finds the mail a notification of a single mail opens", () => {
    expect(mailOfNotice(notice("mail-m1", "/mail/jonas/inbox?email=m1"))).toEqual({
      accountId: "jonas",
      id: "m1",
    });
  });

  it("leaves summaries, reminders and other notifications alone", () => {
    expect(mailOfNotice(notice("mail-jonas", "/mail/jonas/inbox"))).toBeNull();
    expect(mailOfNotice(notice("chat-1", "/chat/c1?email=m1"))).toBeNull();
    expect(mailOfNotice(notice("mail-m2", "/mail/jonas/inbox?email=m1"))).toBeNull();
    expect(mailOfNotice(notice("mail-m1"))).toBeNull();
  });
});

describe("closeReadMailNotices", () => {
  it("closes the notifications of mails read or gone, asking once per account", async () => {
    const read = notice("mail-m1", "/mail/jonas/inbox?email=m1");
    const unread = notice("mail-m2", "/mail/jonas/inbox?email=m2");
    const gone = notice("mail-x9", "/mail/info/inbox?email=x9");
    const summary = notice("mail-info", "/mail/info/inbox");
    const readOf = vi.fn(async (accountId: string) => (accountId === "jonas" ? ["m1"] : ["x9"]));
    await closeReadMailNotices([read, unread, gone, summary], readOf);
    expect(readOf).toHaveBeenCalledWith("jonas", ["m1", "m2"]);
    expect(readOf).toHaveBeenCalledWith("info", ["x9"]);
    expect(read.close).toHaveBeenCalled();
    expect(gone.close).toHaveBeenCalled();
    expect(unread.close).not.toHaveBeenCalled();
    expect(summary.close).not.toHaveBeenCalled();
  });

  it("closes every notification of the same mail, and asks for it once", async () => {
    const first = notice("mail-m1", "/mail/jonas/inbox?email=m1");
    const second = notice("mail-m1", "/mail/jonas/inbox?email=m1");
    const readOf = vi.fn(async () => ["m1"]);
    await closeReadMailNotices([first, second], readOf);
    expect(readOf.mock.calls).toEqual([["jonas", ["m1"]]]);
    expect(first.close).toHaveBeenCalled();
    expect(second.close).toHaveBeenCalled();
  });
});

describe("readOn", () => {
  it("counts a mail as read when it has $seen or the server no longer knows it", async () => {
    const call = vi.fn(async () => ({
      list: [
        { id: "m1", keywords: { $seen: true } },
        { id: "m2", keywords: {} },
      ],
      notFound: ["m3"],
    }));
    const readOf = readOn({ call } as unknown as JmapClient);
    expect(await readOf("jonas", ["m1", "m2", "m3"])).toEqual(["m1", "m3"]);
    expect(call).toHaveBeenCalledWith("Email/get", {
      accountId: "jonas",
      ids: ["m1", "m2", "m3"],
      properties: ["keywords"],
    });
  });
});
