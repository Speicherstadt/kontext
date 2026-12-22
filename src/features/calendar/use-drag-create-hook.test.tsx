import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDragCreate } from "./use-drag-create";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const opened = vi.fn();
const Column = () => {
  const { handlers } = useDragCreate(60);
  return (
    <div data-testid="column" {...handlers("2026-12-22")}>
      <a data-new-slot data-testid="hour" href="/calendar?event=new" onClick={opened}>
        10:00
      </a>
    </div>
  );
};

describe("useDragCreate", () => {
  it("opens only the span pulled open within one hour, not the hour's link", () => {
    const { getByTestId } = render(<Column />);
    const hour = getByTestId("hour");
    fireEvent.pointerDown(hour, { button: 0, clientX: 10, clientY: 605 });
    fireEvent.pointerMove(window, { clientX: 10, clientY: 640 });
    fireEvent.pointerUp(window, { clientX: 10, clientY: 640 });
    fireEvent.click(hour);

    expect(opened).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    const { search } = navigate.mock.calls[0]![0] as { search: (prev: object) => object };
    expect(search({ view: "day" })).toEqual({
      view: "day",
      event: "new",
      start: "2026-12-22T10:00",
      end: "2026-12-22T10:45",
    });
  });

  it("leaves a click without pulling to the hour's link", () => {
    const { getByTestId } = render(<Column />);
    const hour = getByTestId("hour");
    fireEvent.pointerDown(hour, { button: 0, clientX: 10, clientY: 605 });
    fireEvent.pointerMove(window, { clientX: 11, clientY: 606 });
    fireEvent.pointerUp(window, { clientX: 11, clientY: 606 });
    fireEvent.click(hour);

    expect(opened).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });
});
