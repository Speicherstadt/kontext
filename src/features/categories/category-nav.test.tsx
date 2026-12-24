import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CategoryNav } from "./category-nav";

vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("./queries", () => ({ useCategories: () => [] }));
vi.mock("./category-dialog", () => ({ CategoryDialog: () => null }));

afterEach(cleanup);

it("nennt das Postfach, zu dem die Kategorien gehören", () => {
  render(
    <CategoryNav
      accountId="b"
      mailbox="info@weber.test"
      mailboxLabel="info@weber.test"
      activeQuery={undefined}
      navClass={() => ""}
    />,
  );
  const nav = screen.getByRole("navigation", { name: "Kategorien von info@weber.test" });
  expect(nav.textContent).toContain("info@weber.test");
});
