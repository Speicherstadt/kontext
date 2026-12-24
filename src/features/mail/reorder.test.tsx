import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Spot } from "@/lib/folder-drop";
import { useDragRows, useReorder } from "./reorder";

afterEach(cleanup);

const List = ({ ids, onOrder }: { ids: string[]; onOrder: (ids: string[]) => void }) => {
  const reorder = useReorder();
  return ids.map((id) => {
    const drag = reorder(id, ids, onOrder)?.drag;
    return (
      <div key={id} data-testid={id} data-drop-side={drag?.side} {...drag?.row}>
        {id}
      </div>
    );
  });
};

const dataTransfer = { setData: vi.fn(), types: [], effectAllowed: "", dropEffect: "" };

/** jsdom kennt keine Maße: Jede Zeile liegt bei 0–20, `y` wählt die obere oder untere Hälfte. */
const drag = (type: "dragOver" | "drop", id: string, y: number) => {
  const row = screen.getByTestId(id);
  row.getBoundingClientRect = () => ({ top: 0, height: 20 }) as DOMRect;
  const event = createEvent[type](row, { dataTransfer });
  Object.defineProperty(event, "clientY", { value: y });
  fireEvent(row, event);
  return event;
};

it("setzt einen gezogenen Eintrag vor oder hinter die Zeile unter der Maus", () => {
  const onOrder = vi.fn();
  render(<List ids={["a", "b", "c"]} onOrder={onOrder} />);
  fireEvent.dragStart(screen.getByTestId("a"), { dataTransfer });

  // Vor b steht a schon: dort ist nichts abzulegen.
  expect(drag("dragOver", "b", 2).defaultPrevented).toBe(false);
  expect(drag("dragOver", "c", 18).defaultPrevented).toBe(true);
  expect(screen.getByTestId("c").dataset.dropSide).toBe("after");
  drag("drop", "c", 18);
  expect(onOrder).toHaveBeenCalledExactlyOnceWith(["b", "c", "a"]);
  expect(screen.getByTestId("c").dataset.dropSide).toBeUndefined();
});

it("nimmt nichts an, was nicht aus derselben Liste kommt", () => {
  const onOrder = vi.fn();
  render(<List ids={["a", "b"]} onOrder={onOrder} />);
  expect(drag("dragOver", "b", 18).defaultPrevented).toBe(false);
  drag("drop", "b", 18);
  expect(onOrder).not.toHaveBeenCalled();
});

const Rows = ({ onDrop }: { onDrop: (moved: string, spot: Spot, id: string) => void }) => {
  const dragRow = useDragRows();
  return ["a", "b"].map((id) => {
    const drag = dragRow(id, (moved, spot) => () => onDrop(moved, spot, id));
    return <div key={id} data-testid={id} data-drop-side={drag.side} {...drag.row} />;
  });
};

it("legt in der Mitte der Zeile hinein, am Rand davor oder dahinter", () => {
  const dropped = vi.fn();
  render(<Rows onDrop={dropped} />);
  for (const [y, spot] of [
    [2, "before"],
    [10, "into"],
    [18, "after"],
  ] as const) {
    fireEvent.dragStart(screen.getByTestId("a"), { dataTransfer });
    drag("dragOver", "b", y);
    const { dropSide, dropInto } = screen.getByTestId("b").dataset;
    expect([dropSide, dropInto]).toEqual(spot === "into" ? [undefined, ""] : [spot, undefined]);
    drag("drop", "b", y);
    expect(dropped).toHaveBeenLastCalledWith("a", spot, "b");
  }
});

const Fixed = () => {
  const dragRow = useDragRows();
  return <div data-testid="a" {...dragRow("a", () => undefined, false).row} />;
};

it("zieht nicht, was nicht gezogen werden darf, auch keinen Link", () => {
  render(<Fixed />);
  expect(fireEvent.dragStart(screen.getByTestId("a"), { dataTransfer })).toBe(false);
});
