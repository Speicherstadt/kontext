import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { faceColor } from "@/lib/face-color";
import { Avatar } from "./avatar";

afterEach(cleanup);

const colour = faceColor("Anna Weber")!.split(" ");
const classes = (container: HTMLElement) => [...container.firstElementChild!.classList];

describe("Avatar", () => {
  it("zeigt ohne Foto die Initialen auf der Farbe des Namens", () => {
    const { container } = render(<Avatar name="Anna Weber" />);
    expect(container.textContent).toBe("AW");
    expect(classes(container)).toEqual(expect.arrayContaining(colour));
  });

  it("zeigt ein Foto ohne Farbe, und die Farbe, wenn es nicht lädt", () => {
    const { container } = render(<Avatar name="Anna Weber" photo="/anna.jpg" />);
    expect(classes(container)).not.toContain(colour[0]);
    fireEvent.error(container.querySelector("img")!);
    expect(container.textContent).toBe("AW");
    expect(classes(container)).toEqual(expect.arrayContaining(colour));
  });

  it("bleibt ohne Namen grau", () => {
    const { container } = render(<Avatar name="" />);
    expect(classes(container)).toContain("bg-subtle");
  });
});
