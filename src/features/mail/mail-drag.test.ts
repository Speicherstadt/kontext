import { describe, expect, it } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { downloadEntry } from "@/lib/file-drag";
import { emlFile } from "./mail-drag";

const TEMPLATE = "https://mail.weber.test/jmap/download/{accountId}/{blobId}/{name}?accept={type}";

const drag = (email: Partial<EmailSummary>) => ({
  accountId: "a1",
  from: "inbox",
  email: { id: "e1", subject: "Angebot Bad", ...email } as EmailSummary,
});

const emlDownload = (...args: Parameters<typeof emlFile>) => {
  const file = emlFile(...args);
  return file && downloadEntry(file);
};

describe("emlFile", () => {
  it("names type, file and URL for Chromium's DownloadURL", () => {
    expect(emlDownload(TEMPLATE, drag({ blobId: "b1" }))).toBe(
      "message/rfc822:Angebot Bad.eml:https://mail.weber.test/jmap/download/a1/b1/Angebot%20Bad.eml?accept=message%2Frfc822",
    );
  });

  it("keeps colons out of the file name, which end it", () => {
    expect(emlDownload(TEMPLATE, drag({ blobId: "b1", subject: "AW: Re: Termin" }))).toMatch(
      /^message\/rfc822:AW Re Termin\.eml:https:/,
    );
  });

  it("gives nothing for a mail without its blob", () => {
    expect(emlDownload(TEMPLATE, drag({}))).toBeUndefined();
  });
});
