import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { MailRows, type StartMail } from "./mail-tile";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/mail">{children}</a>,
}));
vi.mock("../photos/queries", () => ({ usePictureOf: () => () => ({}) }));
vi.mock("../categories/queries", () => ({ useCategoryMap: () => ({}) }));
afterEach(cleanup);

const show = (email: object) =>
  render(
    <ul>
      <MailRows
        mails={[
          {
            accountId: "a",
            label: "",
            folder: "inbox",
            email: {
              id: "1",
              subject: "Angebot",
              from: [{ name: "Petra Keller", email: "p@keller.test" }],
              receivedAt: "2026-12-15T07:00:00Z",
              keywords: {},
              ...email,
            },
          } as unknown as StartMail,
        ]}
      />
    </ul>,
  );

it("zeigt nach dem Betreff die Vorschau und das Zeichen für Anhänge", () => {
  show({ preview: "Anbei das Angebot", hasAttachment: true });
  const row = screen.getByRole("link").textContent!;
  expect(row.indexOf("Angebot")).toBeLessThan(row.indexOf("Anbei das Angebot"));
  screen.getByLabelText("Anhänge");
});

it("zeigt von einer verschlüsselten Mail nur das Schloss", () => {
  show({
    preview: "-----BEGIN PGP MESSAGE----- hQEMA",
    hasAttachment: true,
    "header:Content-Type": "multipart/encrypted",
  });
  expect(screen.getByRole("link").textContent).not.toContain("BEGIN PGP");
  expect(screen.queryByLabelText("Anhänge")).toBeNull();
  screen.getByRole("img", { name: "Verschlüsselt" });
});
