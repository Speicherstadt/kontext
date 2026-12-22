import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Problem } from "./problem";

describe("Problem", () => {
  it("sagt den Fehler an und ist ohne Text nicht da", () => {
    const { container, rerender } = render(<Problem text="Kennwort zu kurz" />);
    expect(screen.getByRole("alert").textContent).toBe("Kennwort zu kurz");
    rerender(<Problem text={null} />);
    expect(container.childElementCount).toBe(0);
  });
});
