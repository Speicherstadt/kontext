import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ExternalAccount } from "@/external-accounts/api";
import { ExternalSection } from "./external-section";

const account = {
  id: "x",
  email: "jonas@gmx.example",
  name: "Jonas",
  provider: "gmx",
  status: "active",
  counts: { imported: 40, added: 0, failed: 0, categoriesLeftOut: ["Alt 31", "Alt 32"] },
  lastRunAt: null,
  lastError: null,
} as unknown as ExternalAccount;

vi.mock("@/external-accounts/queries", () => ({
  useExternalAccounts: () => ({ data: [account], isPending: false }),
  useExternalChange: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

afterEach(cleanup);

it("nennt Kategorien, die nicht mehr in das Postfach passten", () => {
  render(<ExternalSection />);
  expect(screen.getByRole("listitem", { name: "jonas@gmx.example" }).textContent).toMatch(
    /30.*: Alt 31, Alt 32/,
  );
});
