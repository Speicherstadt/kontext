import { act, cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import type { SenderWarning } from "@/lib/sender-check";

// Mit dem echten Knopf samt Hinweis (tooltip.tsx): Der beschreibt den Link, sobald er den Fokus hat.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to: _to, search: _search, ...props }: ComponentProps<"a"> & Record<string, unknown>) => (
    <a href="#reply" {...props} />
  ),
}));
vi.mock("@/mail-core/reply-addresses", () => ({ useReplyAddresses: () => ({ of: () => [] }) }));
vi.mock("./message-details", () => ({
  useSenderWarnings: (): SenderWarning[] => [
    {
      kind: "replyTo",
      replyTo: "petra@konto-wechsel.example",
      from: "petra@keller-elektro.test",
    },
  ],
}));

import { ReplyButtons } from "./reply-buttons";

afterEach(cleanup);

const email = {
  id: "m1",
  from: [{ name: "Petra Keller", email: "petra@keller-elektro.test" }],
  replyTo: [{ name: "Petra Keller", email: "petra@konto-wechsel.example" }],
  to: [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.test" }],
  cc: null,
  keywords: {},
  mailboxIds: {},
} as unknown as EmailDetail;

describe("„Allen antworten“ unter einer Absender-Warnung, mit dem Screenreader", () => {
  it("nennt die Adresse einmal, nicht im Namen und im Hinweis noch einmal", () => {
    render(<ReplyButtons accountId="a" email={email} />);
    // Der Name (aus dem Text im Link oder aria-label) nennt die Adresse schon.
    const all = screen.getByRole("link", {
      name: /^Allen antworten.*petra@konto-wechsel\.example/,
    });
    act(() => all.focus());
    // Der Hinweis beschreibt den Link, solange er steht: Die Adresse darin hört man ein zweites Mal.
    const described = document.getElementById(all.getAttribute("aria-describedby") ?? "");
    expect(described).not.toBeNull();
    expect(described?.textContent).not.toContain("petra@konto-wechsel.example");
  });
});
