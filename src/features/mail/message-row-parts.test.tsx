import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailSummary } from "@/jmap/types";
import { m } from "@/paraglide/messages";
import type { Row } from "./list-frame";
import { MarksLine, TopLine } from "./message-row-parts";

vi.mock("@/mail-core/external-hint", () => ({
  useInsideDomains: () => null,
  useShieldedDomains: () => [],
  useTrustedDomains: () => [],
  useCompanyDomains: () => [],
}));
vi.mock("@/directory/queries", () => ({ useColleagueNames: () => [] }));

const INFO = "info@weber-haustechnik.test";

const email: EmailSummary = {
  id: "e1",
  threadId: "t1",
  mailboxIds: { inbox: true },
  keywords: {},
  from: [{ name: "Anna Weber", email: "anna@weber-haustechnik.test" }],
  to: null,
  subject: "Angebot Bad",
  receivedAt: "2026-10-28T09:00:00Z",
  preview: "Hallo",
  hasAttachment: false,
  size: 100,
};

/** Die Zeile in einem Link wie in der Liste: Ein Screenreader liest den Namen des Links. */
const renderLine = (row: Row, addressedTo?: string) =>
  render(
    <a href="/mail">
      <MarksLine
        row={row}
        shared={false}
        addressedTo={addressedTo}
        hasTask={false}
        history={{ firstContact: false, earlierSpam: false }}
        categories={[]}
      />
    </a>,
  );

afterEach(cleanup);

/** Der Name, den ein Screenreader dem Link gibt. */
const linkName = () => {
  let found = "";
  screen.getByRole("link", {
    name: (name) => {
      found = name;
      return true;
    },
  });
  return found;
};

describe("MarksLine's badges for a screen reader (#562)", () => {
  it("names the shared mailbox a mail is in, as its hint says", () => {
    renderLine({
      email,
      account: { id: "info", label: INFO, title: `Gemeinsames Postfach ${INFO}` },
    });
    const name = linkName();
    expect(name).toContain(`Gemeinsames Postfach ${INFO}`);
    expect(name.split(INFO)).toHaveLength(2);
  });

  it("names the mailbox by its label where it has no hint", () => {
    renderLine({ email, account: { id: "info", label: INFO } });
    expect(linkName().split(INFO)).toHaveLength(2);
  });

  it("names the own address a mail went to", () => {
    renderLine({ email }, "jonas@weber-solar.test");
    expect(linkName()).toContain("Ging an jonas@weber-solar.test");
  });
});

describe("TopLine for a screen reader (#706)", () => {
  const renderTop = (unread: boolean) =>
    render(
      <a href="/mail">
        <TopLine row={{ email }} who="Anna Weber" unread={unread} />
      </a>,
    );

  it("says „Ungelesen“ before the sender of an unread mail", () => {
    renderTop(true);
    expect(linkName()).toMatch(/^Ungelesen, ?Anna Weber/);
  });

  it("adds nothing to a read mail", () => {
    renderTop(false);
    expect(linkName()).toMatch(/^Anna Weber/);
  });
});

describe("MarksLine's paper clip", () => {
  it("keeps its width where the badges fill the row (#752)", () => {
    renderLine({ email: { ...email, hasAttachment: true } });
    expect(screen.getByLabelText(m.mail_attachments()).classList).toContain("shrink-0");
  });
});
