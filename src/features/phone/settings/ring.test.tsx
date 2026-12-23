import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { m } from "@/paraglide/messages";
import type { Admin } from "./api";
import { RingForm } from "./ring";

vi.mock("@/company-core/queries", () => ({ useCompany: () => ({ data: { employees: [] } }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock("./api", () => ({ send: vi.fn(), useAdminChange: () => ({ isPending: false }) }));

afterEach(cleanup);

const admin = { ring: [], ringMode: "all", ringStepSeconds: 10, forward: null } as unknown as Admin;

describe("Klingeln und Weiterleitung", () => {
  it("beschreibt die Nummer zur Weiterleitung durch den Hinweis, solange die Weiterleitung an ist", () => {
    render(<RingForm admin={admin} />);
    expect(screen.queryByRole("textbox", { name: m.phone_forward_number() })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: m.phone_forward() }));
    screen.getByRole("textbox", {
      name: m.phone_forward_number(),
      description: m.phone_forward_hint(),
    });
  });
});
