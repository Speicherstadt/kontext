import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTLE_MS, watchForWaiting } from "./watch-for-waiting";

/** Wie ein Install ausgeht; „activated“ wartet nur einen Augenblick, weil kein Tab die alte hält. */
type Outcome = "installed" | "activated" | "redundant";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setup = ({ active = true, controlled = true, installing = false } = {}) => {
  const early = new EventTarget();
  const registration = Object.assign(new EventTarget(), {
    installing: installing ? early : null,
    waiting: null as EventTarget | null,
    active: active ? new EventTarget() : null,
  });
  const container = Object.assign(new EventTarget(), {
    controller: controlled ? new EventTarget() : null,
  });
  const onWaiting = vi.fn();
  const onTakenOver = vi.fn();
  const stop = watchForWaiting(
    registration as unknown as ServiceWorkerRegistration,
    container as unknown as ServiceWorkerContainer,
    { onWaiting, onTakenOver },
  );
  const settle = (worker: EventTarget, outcome: Outcome) => {
    registration.installing = null;
    registration.waiting = outcome === "redundant" ? null : worker;
    worker.dispatchEvent(new Event("statechange"));
    if (outcome === "activated") {
      registration.waiting = null;
      registration.active = worker;
      worker.dispatchEvent(new Event("statechange"));
    }
    vi.advanceTimersByTime(SETTLE_MS);
  };
  /** Ein Update, dessen Install so ausgeht. */
  const update = (outcome: Outcome) => {
    const worker = new EventTarget();
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    settle(worker, outcome);
  };
  const takeOver = () => container.dispatchEvent(new Event("controllerchange"));
  return {
    registration,
    onWaiting,
    onTakenOver,
    stop,
    update,
    takeOver,
    settleEarly: () => settle(early, "installed"),
  };
};

describe("watchForWaiting", () => {
  it("meldet eine wartende Version auch nach gescheiterten Installationen", () => {
    const { onWaiting, update } = setup();
    update("redundant");
    update("redundant");
    expect(onWaiting).not.toHaveBeenCalled();
    update("installed");
    expect(onWaiting).toHaveBeenCalledTimes(1);
  });

  it("meldet den ersten Install nicht als neue Version", () => {
    const { onWaiting, update } = setup({ active: false, controlled: false });
    update("installed");
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it("meldet keine Version, die gleich übernimmt, etwa nach Strg+Umschalt+R im einzigen Tab", () => {
    const { onWaiting, update } = setup({ controlled: false });
    update("activated");
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it("meldet eine Version, deren Install beim Start schon läuft", () => {
    const { onWaiting, settleEarly } = setup({ installing: true });
    settleEarly();
    expect(onWaiting).toHaveBeenCalledTimes(1);
  });

  it("lädt einen Tab ohne Controller nicht neu: Ihn übernimmt sie auch ohne Klick", () => {
    const { onWaiting, onTakenOver, update, takeOver } = setup({ controlled: false });
    update("installed");
    takeOver();
    expect(onWaiting).toHaveBeenCalledTimes(1);
    expect(onTakenOver).not.toHaveBeenCalled();
  });

  it("meldet die Übernahme auch, bevor die Wartezeit um ist, etwa in einem verborgenen Tab", () => {
    const { registration, onTakenOver, takeOver } = setup();
    const worker = new EventTarget();
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    registration.waiting = worker;
    worker.dispatchEvent(new Event("statechange"));
    registration.waiting = null;
    takeOver();
    expect(onTakenOver).toHaveBeenCalledTimes(1);
  });

  it("meldet einmal, dass die neue Version den Tab übernommen hat", () => {
    const { onTakenOver, update, takeOver } = setup();
    update("installed");
    update("installed");
    takeOver();
    takeOver();
    expect(onTakenOver).toHaveBeenCalledTimes(1);
  });

  it("hört nach dem Aufräumen auf", () => {
    const { onWaiting, stop, update } = setup();
    stop();
    update("installed");
    expect(onWaiting).not.toHaveBeenCalled();
  });

  it("meldet auch nicht mehr, wenn das Aufräumen in die Wartezeit fällt", () => {
    const { onWaiting, stop, registration } = setup();
    const worker = new EventTarget();
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    registration.waiting = worker;
    worker.dispatchEvent(new Event("statechange"));
    stop();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(onWaiting).not.toHaveBeenCalled();
  });
});
