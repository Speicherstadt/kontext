import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveReconnected, watchForUpdates } from "./watch-for-updates";

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const focus = () => window.dispatchEvent(new Event("focus"));
const becomes = (state: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
const network = (online: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);

describe("watchForUpdates", () => {
  const update = vi.fn<() => Promise<ServiceWorkerRegistration>>();
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    update.mockReset().mockResolvedValue({} as ServiceWorkerRegistration);
    stop = watchForUpdates({ update });
  });
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("sucht in einer durchgehend sichtbaren App alle 10 Minuten", () => {
    vi.advanceTimersByTime(10 * MINUTE - 1);
    expect(update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20 * MINUTE);
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("sucht, wenn das Fenster den Fokus bekommt", () => {
    focus();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("sucht, wenn die App sichtbar wird, nicht wenn sie verschwindet", () => {
    becomes("hidden");
    expect(update).not.toHaveBeenCalled();
    becomes("visible");
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("sucht, wenn die Live-Verbindung wieder steht", () => {
    liveReconnected();
    vi.advanceTimersByTime(0);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("sucht bei mehreren Anlässen innerhalb einer Minute nur einmal", () => {
    becomes("visible");
    focus();
    vi.advanceTimersByTime(MINUTE - 1);
    focus();
    expect(update).toHaveBeenCalledTimes(1);
    // Nur die Rückkehr der Live-Verbindung wird nachgeholt.
    vi.advanceTimersByTime(MINUTE);
    expect(update).toHaveBeenCalledTimes(1);
    focus();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("holt die Suche nach einem Neuaufbau nach, einmal, sobald die Minute um ist", () => {
    focus();
    vi.advanceTimersByTime(20 * SECOND);
    liveReconnected();
    vi.advanceTimersByTime(10 * SECOND);
    liveReconnected();
    vi.advanceTimersByTime(30 * SECOND - 1);
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(update).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5 * MINUTE);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("holt auch nach drei Neuaufbauten in einer Minute nur eine Suche nach", () => {
    focus();
    for (const _ of [1, 2, 3]) {
      vi.advanceTimersByTime(10 * SECOND);
      liveReconnected();
    }
    vi.advanceTimersByTime(MINUTE);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("holt nichts nach, wenn nach dem Ruhezustand schon ein anderer Anlass gesucht hat", () => {
    focus();
    vi.advanceTimersByTime(20 * SECOND);
    liveReconnected();
    // Im Ruhezustand läuft die Uhr weiter, die Timer nicht.
    vi.setSystemTime(Date.now() + 60 * MINUTE);
    focus();
    expect(update).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(MINUTE);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("sucht weiter, wenn die Uhr zurückgestellt wurde", () => {
    focus();
    vi.setSystemTime(Date.now() - 60 * MINUTE);
    focus();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("sucht ohne Netz nicht, danach beim nächsten Anlass sofort", () => {
    network(false);
    focus();
    becomes("visible");
    liveReconnected();
    vi.advanceTimersByTime(10 * MINUTE);
    expect(update).not.toHaveBeenCalled();
    network(true);
    focus();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("sucht weiter, nachdem eine Suche gescheitert ist", () => {
    update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    focus();
    vi.advanceTimersByTime(MINUTE);
    focus();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("hört nach dem Aufräumen auf", () => {
    focus();
    liveReconnected();
    stop();
    vi.advanceTimersByTime(30 * MINUTE);
    focus();
    becomes("visible");
    liveReconnected();
    vi.advanceTimersByTime(MINUTE);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
