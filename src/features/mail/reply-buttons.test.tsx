import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EmailDetail } from "@/jmap/types";
import type { SenderWarning } from "@/lib/sender-check";

const stub = vi.hoisted(() => ({ warnings: [] as SenderWarning[], mine: [] as string[] }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#reply">{children}</a>,
}));
// Der Knopf zeigt seine Klassen, damit der Test sieht, ob er rot ist.
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div data-testid="button" className={className}>
      {children}
    </div>
  ),
}));
// Wie der echte Hook: In „Gesendet“ hängt von der Mail ab, wer „ich“ ist.
vi.mock("@/mail-core/reply-addresses", () => ({
  useReplyAddresses: () => ({
    of: (_accountId: string, original?: { mailboxIds: Record<string, boolean> }) =>
      original?.mailboxIds.sent ? ["petra@keller-elektro.test"] : stub.mine,
  }),
}));
vi.mock("./message-details", () => ({ useSenderWarnings: () => stub.warnings }));

import { ReplyButtons } from "./reply-buttons";

afterEach(() => {
  cleanup();
  stub.warnings = [];
  stub.mine = [];
});

// Petra schreibt von ihrer Adresse, Antworten gehen aber an ein fremdes Konto (Reply-To).
const email = {
  id: "m1",
  from: [{ name: "Petra Keller", email: "petra@keller-elektro.test" }],
  replyTo: [{ name: "Petra Keller", email: "petra@konto-wechsel.example" }],
  to: [{ name: "Jonas Weber", email: "jonas@weber-haustechnik.test" }],
  cc: null,
  keywords: {},
  mailboxIds: {},
} as unknown as EmailDetail;

const warned: SenderWarning = {
  kind: "replyTo",
  replyTo: "petra@konto-wechsel.example",
  from: "petra@keller-elektro.test",
};

const buttons = (shown = email) => {
  const view = render(<ReplyButtons accountId="a" email={shown} />);
  const [reply, all] = view.getAllByTestId("button");
  return { reply: reply!, all: all! };
};

describe("ReplyButtons unter einer Absender-Warnung", () => {
  it("lässt die Knöpfe neutral und färbt nur die Adresse", () => {
    // Rot heißt in der App „gefährlich“ (Löschen). Antworten ist erlaubt; man soll nur sehen, wohin.
    stub.warnings = [warned];
    const { reply } = buttons();
    expect(reply.className).not.toMatch(/danger/);
    const address = reply.querySelector(".text-danger");
    expect(address?.textContent).toContain("konto-wechsel.example");
    expect(address?.textContent).not.toContain("Antworten");
  });

  it("warnt bei „Allen antworten“ wie bei „Antworten“, weil die Antwort auch dorthin geht", () => {
    stub.warnings = [warned];
    const { all } = buttons();
    expect(all.className).not.toMatch(/danger/);
    expect(all.textContent).toContain("petra@konto-wechsel.example");
    expect(all.querySelector(".text-danger")).not.toBeNull();
  });

  it("zeigt ohne Warnung weder Adresse noch Warnfarbe", () => {
    const { reply, all } = buttons();
    expect(reply.textContent).toContain("Antworten an Petra");
    expect(all.textContent).toBe("Allen antworten");
    expect(reply.querySelector(".text-danger")).toBeNull();
    expect(all.querySelector(".text-danger")).toBeNull();
  });
});

describe("ReplyButtons bei einer eigenen Mail", () => {
  it("nennt den Empfänger, wenn der Absender eine der eigenen Adressen ist", () => {
    stub.mine = ["petra@keller-elektro.test"];
    expect(buttons().reply.textContent).toContain("Antworten an Jonas");
  });
});

describe("ReplyButtons in „Gesendet“", () => {
  it("fragt mit der Mail, wer „ich“ ist", () => {
    const { reply } = buttons({ ...email, mailboxIds: { sent: true } });
    expect(reply.textContent).toContain("Antworten an Jonas");
  });
});
