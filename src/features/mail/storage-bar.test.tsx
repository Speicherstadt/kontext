import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StorageBar } from "./storage-bar";

vi.mock("./queries", () => ({ useQuota: () => ({ data: { used: 1024, limit: 0 } }) }));

afterEach(cleanup);

it("nennt das Postfach, dessen Speicher sie zeigt", () => {
  render(<StorageBar accountId="b" mailboxLabel="info@weber.test" />);
  expect(screen.getByText("info@weber.test")).toBeTruthy();
});
