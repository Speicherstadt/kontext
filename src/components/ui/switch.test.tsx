import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useHint } from "./field";
import { Switch } from "./switch";

afterEach(cleanup);

const Row = () => {
  const { describedBy, hint } = useHint("Gilt nur für dieses Gerät.");
  return (
    <>
      <Switch checked={false} onChange={() => undefined} aria-describedby={describedBy}>
        Benachrichtigen
      </Switch>
      {hint}
    </>
  );
};

describe("Switch", () => {
  it("is named by its text and described by the hint next to it", () => {
    render(<Row />);
    screen.getByRole("switch", {
      name: "Benachrichtigen",
      description: "Gilt nur für dieses Gerät.",
    });
  });

  it("has no description of its own without a hint", () => {
    render(<Switch checked onChange={() => undefined} label="Aktiv" />);
    const toggle = screen.getByRole("switch", { name: "Aktiv" });
    expect(toggle.getAttribute("aria-describedby")).toBeNull();
  });
});
