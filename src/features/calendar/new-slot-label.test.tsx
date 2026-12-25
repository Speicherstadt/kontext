import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search, params, ...rest }: Record<string, unknown>) => (
    <a {...rest}>{children as never}</a>
  ),
  useNavigate: () => vi.fn(),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it.each([
  ["de", "Neuer Termin, Montag, 21. Dezember, 14:00"],
  ["en", "New event, Monday 21 December, 14:00"],
])(
  "liest den Tag einer freien Stunde in der Sprache der Oberfläche vor: %s",
  async (language, name) => {
    localStorage.setItem("kontext.language", language);
    vi.resetModules();
    const { WeekGrid } = await import("./week-grid");
    render(<WeekGrid days={["2026-12-21"]} events={[]} isInvitation={() => false} />);
    expect(screen.getByLabelText(name)).toBeTruthy();
  },
);
