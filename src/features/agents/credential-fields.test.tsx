import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { m } from "@/paraglide/messages";
import { WriteChoice } from "./credential-fields";

afterEach(cleanup);

describe("Schreibrecht eines Agenten", () => {
  it("heißt nach dem Recht und wird durch den Hinweis beschrieben, der nicht im Namen steht", () => {
    render(<WriteChoice checked={false} onChange={() => undefined} />);
    const box = screen.getByRole("checkbox", {
      name: m.agents_write(),
      description: m.agents_write_hint(),
    });
    expect(box.closest("label")?.textContent).toBe(m.agents_write());
  });
});
