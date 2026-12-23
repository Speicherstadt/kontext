import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import { KeepUnlockedSetting } from "./keep-unlocked";

vi.mock("@/lib/kept-key-store", () => ({ canKeepKeys: () => true }));
vi.mock("./kept-unlocked", () => ({
  lockKept: vi.fn(),
  setKeepFor: vi.fn(),
  useKeepFor: () => "reload",
}));
vi.mock("./queries", () => ({ useUnlockedKey: () => null }));

afterEach(cleanup);

describe("Schlüssel entsperrt lassen", () => {
  it("beschreibt die Auswahl durch den Hinweis, nicht durch den Namen", () => {
    render(<KeepUnlockedSetting />);
    screen.getByRole("combobox", {
      name: m.pgp_keep_unlocked(),
      description: m.pgp_keep_hint(),
    });
  });
});
