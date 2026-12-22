import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { ComposerFields } from "./composer-fields";

vi.mock("@/mail-core/external-hint", () => ({ useInsideDomains: () => null }));

afterEach(cleanup);

const none = () => undefined;

const Fields = () => {
  const [copies, setCopies] = useState(false);
  const [replyTo, setReplyTo] = useState(false);
  return (
    <ComposerFields
      senders={[]}
      identityId=""
      onIdentity={none}
      to={[]}
      onTo={none}
      cc={[]}
      onCc={none}
      bcc={[]}
      onBcc={none}
      showCopies={copies}
      onShowCopies={() => setCopies(true)}
      replyTo={[]}
      onReplyTo={none}
      showReplyTo={replyTo}
      onShowReplyTo={() => setReplyTo(true)}
      subject=""
      onSubject={none}
      subjectField={{ current: null }}
      suggestions={[]}
      autoFocusTo={false}
    />
  );
};

it("„Antwort an“ geöffnet, geht es in seinem Feld weiter", () => {
  render(<Fields />);
  fireEvent.click(screen.getByRole("button", { name: m.mail_reply_to_field() }));
  expect(document.activeElement).toBe(
    screen.getByRole("combobox", { name: m.mail_reply_to_field() }),
  );
});
