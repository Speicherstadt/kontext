import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useReorder } from "./reorder";

afterEach(cleanup);

const List = ({ ids, onOrder }: { ids: string[]; onOrder: (ids: string[]) => void }) => {
  const reorder = useReorder();
  return ids.map((id) => (
    <div key={id} data-testid={id} {...reorder(id, ids, onOrder)?.row}>
      {id}
    </div>
  ));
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
