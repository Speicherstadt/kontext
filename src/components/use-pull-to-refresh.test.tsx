import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePullToRefresh } from "./use-pull-to-refresh";

const List = ({
  onRefresh,
  enabled = true,
}: {
  onRefresh: () => Promise<unknown>;
  enabled?: boolean;
}) => {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const refreshing = usePullToRefresh({ scroller, content, indicator }, enabled, onRefresh);
  return (
    <div ref={scroller} data-testid="rahmen">
      <span ref={indicator} />
      <div ref={content} data-testid="inhalt">
        {refreshing ? "lädt" : "bereit"}
      </div>
    </div>
  );
};

const finger = (x: number, y: number) => ({ identifier: 1, clientX: x, clientY: y });
const frame = () => screen.getByTestId("rahmen");
const shift = () => screen.getByTestId("inhalt").style.transform;
/** Zieht vom Punkt 100/100 aus; der Rückgabewert sagt, ob der Browser selbst scrollen darf. */
const drag = (dx: number, dy: number) => {
  fireEvent.touchStart(frame(), { touches: [finger(100, 100)] });
  return fireEvent.touchMove(frame(), { touches: [finger(100 + dx, 100 + dy)] });
};
const release = (dx: number, dy: number) =>
  fireEvent.touchEnd(frame(), { touches: [], changedTouches: [finger(100 + dx, 100 + dy)] });

describe("usePullToRefresh", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("lädt nach einem weiten Zug neu und geht danach zurück", async () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    render(<List onRefresh={onRefresh} />);
    expect(drag(0, 160)).toBe(false);
    expect(shift()).toBe("translateY(74px)");
    release(0, 160);
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(screen.getByText("lädt")).toBeTruthy();
    expect(shift()).toBe("translateY(56px)");
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByText("bereit")).toBeTruthy();
    expect(shift()).toBe("");
  });

  it("bricht nach einem kurzen Zug ab", () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    render(<List onRefresh={onRefresh} />);
    drag(0, 60);
    release(0, 60);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(shift()).toBe("");
  });

  it("bricht ab, wer weit zieht und wieder zurückgeht", () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    render(<List onRefresh={onRefresh} />);
    drag(0, 200);
    fireEvent.touchMove(frame(), { touches: [finger(100, 110)] });
    release(0, 10);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("lässt einen kleinen Ruck beim Tippen durch und hält den Browser danach auf", () => {
    render(<List onRefresh={vi.fn()} />);
    expect(drag(0, 5)).toBe(true);
    expect(drag(0, 8)).toBe(false);
    expect(shift()).toBe("");
  });

  it.each([
    ["Wischen zur Seite", 80, 10],
    ["Scrollen nach unten in der Liste", 0, -80],
  ])("lässt %s dem Browser und der Zeile", (_, dx, dy) => {
    render(<List onRefresh={vi.fn()} />);
    expect(drag(dx, dy)).toBe(true);
    expect(shift()).toBe("");
  });

  it("zieht nur am Anfang der Liste", () => {
    render(<List onRefresh={vi.fn()} />);
    frame().scrollTop = 40;
    expect(drag(0, 160)).toBe(true);
    expect(shift()).toBe("");
  });

  it("lässt einen zweiten Finger zoomen", () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    render(<List onRefresh={onRefresh} />);
    drag(0, 160);
    fireEvent.touchStart(frame(), { touches: [finger(100, 260), finger(200, 260)] });
    expect(shift()).toBe("");
    release(0, 160);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("lädt nicht doppelt und hört ohne Antwort nach zehn Sekunden auf zu warten", async () => {
    const onRefresh = vi.fn(() => new Promise(() => undefined));
    render(<List onRefresh={onRefresh} />);
    drag(0, 160);
    release(0, 160);
    drag(0, 160);
    release(0, 160);
    expect(onRefresh).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByText("bereit")).toBeTruthy();
  });

  it("geht zurück, wenn der Browser die Berührung abbricht", () => {
    const onRefresh = vi.fn(() => Promise.resolve());
    render(<List onRefresh={onRefresh} />);
    drag(0, 160);
    fireEvent.touchCancel(frame());
    expect(shift()).toBe("");
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("steht sofort wieder richtig, wenn es beim Laden ausgeschaltet wird", () => {
    const onRefresh = () => new Promise(() => undefined);
    const { rerender } = render(<List onRefresh={onRefresh} />);
    drag(0, 160);
    release(0, 160);
    expect(shift()).toBe("translateY(56px)");
    rerender(<List onRefresh={onRefresh} enabled={false} />);
    expect(shift()).toBe("");
  });

  it("tut ausgeschaltet nichts", () => {
    render(<List onRefresh={vi.fn()} enabled={false} />);
    expect(drag(0, 160)).toBe(true);
  });

  it("bleibt nicht hängen, wenn onRefresh mit einem Fehler ablehnt", async () => {
    const onRefresh = vi.fn(() => Promise.reject(new Error("kaputt")));
    render(<List onRefresh={onRefresh} />);
    drag(0, 160);
    release(0, 160);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(screen.getByText("bereit")).toBeTruthy();
    expect(shift()).toBe("");
    drag(0, 160);
    release(0, 160);
    expect(onRefresh).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(500));
  });
});
