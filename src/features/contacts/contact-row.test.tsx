import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Contact } from "@/contacts-core/queries";
import { ContactRow } from "./contact-row";

// Ein Link ohne Router: was er öffnet, prüft die E2E (e2e/contacts-menu.spec.ts).
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to: _to, search: _search, ...rest }: Record<string, unknown>) => (
    <a href="/contacts" {...rest}>
      {children as ReactNode}
    </a>
  ),
}));
vi.mock("@/components/use-media-query", () => ({ useMediaQuery: () => true }));

afterEach(cleanup);

const ada = {
  id: "1",
  uid: "u-1",
  accountId: "a",
  name: { full: "Ada Arnold" },
  addressBookIds: { b1: true },
} as Contact;

describe("ContactRow's box to pick it (#390)", () => {
  // Die Box liegt neben dem Menü der Zeile, nicht darin: Klick wählt aus, Rechtsklick bleibt beim Browser.
  it("picks with a click and leaves the right-click to the browser, while the line opens its menu", () => {
    const onPick = vi.fn();
    render(
      <ContactRow
        card={ada}
        active={false}
        ownAccount="a"
        book={undefined}
        group={false}
        picking={{ on: false, selected: false, onPick }}
        menu={<span>Eintrag</span>}
      />,
    );
    const box = screen.getByRole("checkbox", { name: "Ada Arnold auswählen" });

    fireEvent.click(box);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(false);

    expect(fireEvent.contextMenu(box)).toBe(true);
    expect(screen.queryByRole("menu")).toBeNull();

    expect(fireEvent.contextMenu(screen.getByRole("link"))).toBe(false);
    expect(screen.getByRole("menu")).toBeTruthy();
  });
});

it("am Tablet wählt beim Auswählen ein Tipp auf die Zeile, statt den Kontakt zu öffnen", () => {
  // `useMediaQuery` sagt hier zu allem ja: breit wie ein Tablet und mit dem Finger bedient.
  const onPick = vi.fn();
  render(
    <ContactRow
      card={ada}
      active={false}
      ownAccount="a"
      book={undefined}
      group={false}
      picking={{ on: true, selected: false, onPick }}
    />,
  );
  fireEvent.click(screen.getByRole("link"));
  expect(onPick).toHaveBeenCalledExactlyOnceWith(false);
});
