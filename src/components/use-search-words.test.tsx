import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSearchWords } from "./use-search-words";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

afterEach(() => {
  cleanup();
  navigate.mockReset();
});

const Field = ({ q }: { q?: string }) => {
  const [words, setWords] = useSearchWords(q);
  return <input aria-label="Suche" value={words} onChange={(e) => setWords(e.target.value)} />;
};
const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Suche" });

describe("useSearchWords", () => {
  it("übernimmt den Text der Adresse, auch in einer schon offenen Ansicht, und nimmt ihn dort weg", () => {
    const { rerender } = render(<Field />);
    expect(field().value).toBe("");
    expect(navigate).not.toHaveBeenCalled();
    rerender(<Field q="hoffmann" />);
    expect(field().value).toBe("hoffmann");
    const { search, replace } = navigate.mock.calls[0]![0];
    expect(replace).toBe(true);
    expect(search({ q: "hoffmann", view: "month" })).toEqual({ q: undefined, view: "month" });
  });

  it("übernimmt denselben Text nach dem Leeren noch einmal", () => {
    const { rerender } = render(<Field q="hoffmann" />);
    rerender(<Field />);
    fireEvent.change(field(), { target: { value: "" } });
    expect(field().value).toBe("");
    rerender(<Field q="hoffmann" />);
    expect(field().value).toBe("hoffmann");
  });
});
