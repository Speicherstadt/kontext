import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { CalendarEvent } from "@/lib/jscalendar";
import { useEventActions } from "./event-actions";
import { flushDeletions, useShownEvents } from "./pending-delete";
import type { CalendarRef } from "./queries";

const remove = vi.hoisted(() => vi.fn(async (_change: unknown): Promise<void> => undefined));
const deleteFollowing = vi.hoisted(() => vi.fn(async (_instance: unknown) => undefined));
vi.mock("./mutations", () => ({
  useEventMutations: () => ({ respond: {}, remove: { mutateAsync: remove } }),
}));
vi.mock("./split-series", () => ({ useSplitSeries: () => ({ deleteFollowing }) }));
vi.mock("./queries", async (actual) => ({
  ...(await actual<object>()),
  useCalendarRefs: () => ({
    calendars: [
      {
        accountId: "a",
        isPersonal: true,
        isOwner: true,
        ownerEmail: "jonas@weber.test",
        calendar: { id: "c1" },
        mayWrite: true,
        visible: true,
      } as CalendarRef,
    ],
  }),
  useMyAddresses: () => ["jonas@weber.test"],
}));

const event = (id: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  accountId: "a",
  calendarIds: { c1: true },
  title: "Wochenrunde",
  start: "2026-12-14T09:00:00",
  duration: "PT1H",
  ...more,
});

const date = (id: string, day: string): CalendarEvent =>
  event(id, {
    start: `2026-12-${day}T09:00:00`,
    baseEventId: "s1",
    recurrenceId: `2026-12-${day}T09:00:00`,
  });

const series = event("s1", {
  start: "2026-12-07T09:00:00",
  recurrenceRule: { "@type": "RecurrenceRule", frequency: "weekly" },
});
const dates = [date("s1-1", "07"), date("s1-2", "14"), date("s1-3", "21")];
const second = dates[1]!;
const single = event("e1", { title: "Baubesprechung" });
const all = [single, ...dates];

const Page = ({ target }: { target: CalendarEvent }) => {
  const actions = useEventActions(target, series);
  return (
    <>
      <p data-testid="shown">
        {useShownEvents(all)
          .map((shown) => shown.id)
          .join(" ")}
      </p>
      <button type="button" onClick={() => void actions.removeOne()}>
        einen
      </button>
      <button type="button" onClick={() => void actions.removeFollowing?.()}>
        folgende
      </button>
      <button type="button" onClick={() => void actions.removeSeries()}>
        Serie
      </button>
    </>
  );
};

/** Derselbe Termin, dieselbe Id, in zwei Konten. */
const Both = () => (
  <p data-testid="both">
    {useShownEvents([single, { ...single, accountId: "b" }])
      .map((shown) => shown.accountId)
      .join(" ")}
  </p>
);

/** Die gespeicherte Serie, wie die Suche sie nennt. */
const Hit = () => <p data-testid="hit">{useShownEvents([event("s1")]).length}</p>;

const shownIds = () => screen.getByTestId("shown").textContent;
const click = (name: string) => act(() => screen.getByRole("button", { name }).click());
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const press = (init: KeyboardEventInit) => act(() => void fireEvent.keyDown(document.body, init));
const leaving = () => {
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  return unload.defaultPrevented;
};

const open = (target: CalendarEvent) =>
  render(
    <ToastProvider>
      <Page target={target} />
    </ToastProvider>,
  );

beforeEach(() => vi.useFakeTimers());

afterEach(async () => {
  await act(() => flushDeletions());
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const EVERY = "e1 s1-1 s1-2 s1-3";

const cases = [
  {
    name: "einen Termin",
    target: single,
    button: "einen",
    left: "s1-1 s1-2 s1-3",
    title: "Baubesprechung",
    deleted: () => expect(remove).toHaveBeenCalledWith({ event: single }),
  },
  {
    name: "nur diesen Termin einer Serie",
    target: second,
    button: "einen",
    left: "e1 s1-1 s1-3",
    title: "Wochenrunde",
    deleted: () => expect(remove).toHaveBeenCalledWith({ event: second }),
  },
  {
    name: "diesen und alle folgenden",
    target: second,
    button: "folgende",
    left: "e1 s1-1",
    title: "Wochenrunde",
    deleted: () => expect(deleteFollowing).toHaveBeenCalledWith(second),
  },
  {
    name: "die ganze Serie",
    target: second,
    button: "Serie",
    left: "e1",
    title: "Wochenrunde",
    deleted: () => expect(remove).toHaveBeenCalledWith({ event: second, id: "s1" }),
  },
];

const nothingDeleted = () => {
  expect(remove).not.toHaveBeenCalled();
  expect(deleteFollowing).not.toHaveBeenCalled();
};

describe("Rückgängig nach dem Löschen eines Termins", () => {
  // Ein Einzeltermin kann in der Ansicht eine eigene Id tragen, die Suche nennt ihn mit der
  // gespeicherten (`baseEventId`).
  it("blendet einen Einzeltermin auch unter seiner gespeicherten Id aus", async () => {
    open(event("e1-view", { baseEventId: "e1" }));
    await click("einen");

    expect(shownIds()).toBe("s1-1 s1-2 s1-3");
  });

  it("lässt die Serie in der Suche stehen, wenn nur ein Termin daraus gelöscht wird", async () => {
    render(
      <ToastProvider>
        <Page target={dates[1]!} />
        <Hit />
      </ToastProvider>,
    );
    await click("einen");

    expect(screen.getByTestId("hit").textContent).toBe("1");
  });

  it.each(cases)("$name: erst ausgeblendet, nach der Meldung gelöscht", async (it) => {
    open(it.target);
    await click(it.button);

    expect(shownIds()).toBe(it.left);
    expect(screen.getByRole("status").textContent).toContain(`„${it.title}“ gelöscht`);
    await wait(9999);
    nothingDeleted();

    await wait(1);
    it.deleted();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each(cases)("$name: „Rückgängig“ bringt ihn zurück, ohne Anfrage", async (it) => {
    open(it.target);
    await click(it.button);
    await click("Rückgängig");

    expect(shownIds()).toBe(EVERY);
    await wait(10_000);
    nothingDeleted();
  });

  it.each([
    ["z", {}],
    ["Strg+Z", { ctrlKey: true }],
    ["Cmd+Z", { metaKey: true }],
  ])("nimmt das letzte Löschen mit %s zurück, wie in Mail", async (_, modifiers) => {
    open(single);
    await click("einen");
    await press({ key: "z", ...modifiers });

    expect(shownIds()).toBe(EVERY);
    await wait(10_000);
    nothingDeleted();
  });

  it("bleibt gelöscht, wenn `z` erst nach der Meldung kommt", async () => {
    open(single);
    await click("einen");
    await wait(10_000);
    await press({ key: "z" });

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("wartet mit dem Löschen, solange die Maus auf der Meldung steht", async () => {
    open(single);
    await click("einen");
    fireEvent.pointerEnter(screen.getByRole("status"));
    await wait(60_000);
    nothingDeleted();

    await click("Rückgängig");
    expect(shownIds()).toBe(EVERY);
    await wait(10_000);
    nothingDeleted();
  });

  it("nimmt die Meldung weg, wenn das Löschen beginnt, damit „Rückgängig“ nichts verspricht", async () => {
    const answer = Promise.withResolvers<void>();
    remove.mockReturnValueOnce(answer.promise);
    open(single);
    await click("einen");
    const flushed = flushDeletions();
    await act(async () => undefined);

    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => {
      answer.resolve();
      await flushed;
    });
  });

  it("fragt nach, solange ein Löschen wartet und der Tab geschlossen wird", async () => {
    open(single);
    expect(leaving()).toBe(false);

    await click("einen");
    expect(leaving()).toBe(true);

    await wait(10_000);
    expect(leaving()).toBe(false);
  });

  it("löscht sofort, wenn die App nicht warten kann (Abmelden)", async () => {
    open(single);
    await click("einen");
    await act(() => flushDeletions());

    expect(remove).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("zeigt den Termin wieder und meldet den Fehler, wenn das Löschen scheitert", async () => {
    remove.mockRejectedValueOnce(new Error("Server nicht erreichbar"));
    open(single);
    await click("einen");
    await wait(10_000);

    expect(shownIds()).toBe(EVERY);
    expect(screen.getByRole("alert").textContent).toContain("Server nicht erreichbar");
  });

  it("lässt den Termin mit derselben Id in einem anderen Konto stehen", async () => {
    render(
      <ToastProvider>
        <Page target={single} />
        <Both />
      </ToastProvider>,
    );
    await click("einen");

    expect(screen.getByTestId("both").textContent).toBe("b");
  });

  it("löscht nacheinander, damit das zweite die Änderung des ersten sieht", async () => {
    const first = Promise.withResolvers<void>();
    remove.mockReturnValueOnce(first.promise);
    open(second);
    await click("einen");
    await click("folgende");
    await wait(10_000);

    expect(deleteFollowing).not.toHaveBeenCalled();
    await act(async () => first.resolve());
    expect(deleteFollowing).toHaveBeenCalledTimes(1);
  });
});
