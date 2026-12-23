import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ContactCard } from "@/lib/jscontact";
import { ContactFacts } from "./contact-facts";

/** Eine Karte, wie sie aus einer vCard kommt (RFC 9553, `links`). */
const cardWith = (uri: string) =>
  ({
    "@type": "Card",
    version: "1.0",
    id: "c1",
    addressBookIds: { b1: true },
    links: { l1: { "@type": "Link", uri } },
  }) as unknown as ContactCard;

const question = () => screen.queryByRole("dialog", { name: "Link öffnen?" });

describe("ContactFacts: Webseite", () => {
  afterEach(cleanup);

  it("fragt nach, bevor eine auffällige Webseite öffnet", () => {
    render(<ContactFacts card={cardWith("https://bank.example@b.example/")} />);
    const link = screen.getByRole("link", { name: "bank.example@b.example/" });
    expect(fireEvent.click(link)).toBe(false);
    expect(question()?.textContent).toContain("b.example");
  });

  it("öffnet eine gewöhnliche Webseite sofort", () => {
    render(<ContactFacts card={cardWith("https://www.weber-haustechnik.test/")} />);
    const link = screen.getByRole("link", { name: "www.weber-haustechnik.test/" });
    expect(link.getAttribute("href")).toBe("https://www.weber-haustechnik.test/");
    fireEvent.click(link);
    expect(question()).toBeNull();
  });
});
