import { afterEach, describe, expect, it, vi } from "vitest";
import { startRinging } from "./ringtone";

const setAudioContext = (value: unknown) =>
  Object.defineProperty(window, "AudioContext", { value, configurable: true, writable: true });

/** Ein AudioContext zum Mitschreiben: welche Töne starten und ob er geschlossen wird. */
const fakeContext = () => {
  const tones: number[] = [];
  const close = vi.fn(() => Promise.resolve());
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
  const context = {
    currentTime: 0,
    destination: {},
    close,
    createGain: () => ({ gain: param(), connect: vi.fn() }),
    createOscillator: () => {
      const tone = { frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      tone.start.mockImplementation(() => tones.push(tone.frequency.value));
      return tone;
    },
  };
  return { context, tones, close };
};

afterEach(() => {
  setAudioContext(undefined);
  vi.useRealTimers();
});

describe("startRinging", () => {
  it("bleibt still, wo der Browser kein Web Audio hat", () => {
    setAudioContext(undefined);
    expect(() => startRinging()()).not.toThrow();
  });

  it("bleibt still, wo der Browser den AudioContext verweigert", () => {
    setAudioContext(
      vi.fn(() => {
        throw new Error("NotAllowedError");
      }),
    );
    expect(() => startRinging()()).not.toThrow();
  });

  it("klingelt mit zwei Tönen alle vier Sekunden und schließt den Kontext beim Aufhören", () => {
    vi.useFakeTimers();
    const { context, tones, close } = fakeContext();
    setAudioContext(
      vi.fn(function fakeAudioContext() {
        return context;
      }),
    );
    const stop = startRinging();
    expect(tones).toEqual([440, 480]);
    // 1200 ms Ton und 2800 ms Pause.
    vi.advanceTimersByTime(4000);
    expect(tones).toEqual([440, 480, 440, 480]);
    stop();
    expect(close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(8000);
    expect(tones).toHaveLength(4);
  });
});
