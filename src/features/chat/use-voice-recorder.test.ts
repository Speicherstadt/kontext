import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVoiceRecorder } from "./use-voice-recorder";

const audio = vi.hoisted(() => ({ letGo: vi.fn(), hold: vi.fn() }));
vi.mock("@/lib/audio-session", () => ({ holdMicrophone: audio.hold }));
vi.mock("@/chat-core/voice-message", () => ({ stopVoiceMessage: vi.fn() }));

const DENIED = "Kein Zugriff aufs Mikrofon. Bitte in den Einstellungen des Browsers erlauben.";

const getUserMedia = vi.fn<() => Promise<MediaStream>>();
const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] } as unknown as MediaStream;

type Recorder = {
  state: string;
  mimeType: string;
  start: () => void;
  stop: () => void;
  onstop?: (() => void) | null;
};
const recorders: Recorder[] = [];

/** Ein MediaRecorder, der nur mitschreibt, ob er läuft; „stop“ meldet erst der Test. */
function FakeRecorder(this: Recorder) {
  this.state = "inactive";
  this.mimeType = "audio/webm";
  this.start = () => {
    this.state = "recording";
  };
  this.stop = () => {
    this.state = "inactive";
  };
  recorders.push(this);
}
FakeRecorder.isTypeSupported = () => true;

beforeEach(() => {
  audio.letGo.mockReset();
  audio.hold.mockReset().mockReturnValue(audio.letGo);
  getUserMedia.mockReset();
  track.stop.mockReset();
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
  });
});

/** Eine Antwort des Browsers, die der Test erst später gibt (Promise.withResolvers ist ES2024). */
const pending = () => {
  let resolve: (value: MediaStream) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<MediaStream>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useVoiceRecorder: start", () => {
  it("meldet die Verweigerung, gibt das Mikrofon frei und lässt einen neuen Versuch zu", async () => {
    getUserMedia.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    const onError = vi.fn();
    const { result } = renderHook(() => useVoiceRecorder({ onError }));
    await act(() => result.current.start());
    expect(onError).toHaveBeenCalledWith(DENIED);
    expect(audio.letGo).toHaveBeenCalledOnce();
    expect(result.current.recording).toBe(false);

    getUserMedia.mockResolvedValue(stream);
    await act(() => result.current.start());
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(result.current.recording).toBe(true);
  });

  it("nimmt auf, wenn das Mikrofon kommt, und gibt es nicht vorher frei", async () => {
    getUserMedia.mockResolvedValue(stream);
    const onError = vi.fn();
    const { result } = renderHook(() => useVoiceRecorder({ onError }));
    await act(() => result.current.start());
    expect(result.current.recording).toBe(true);
    expect(onError).not.toHaveBeenCalled();
    expect(audio.letGo).not.toHaveBeenCalled();
    expect(track.stop).not.toHaveBeenCalled();
  });

  it("gibt das Mikrofon gleich wieder frei, wenn das Gespräch inzwischen zu ist", async () => {
    const answer = pending();
    getUserMedia.mockReturnValue(answer.promise);
    const onError = vi.fn();
    const { result, unmount } = renderHook(() => useVoiceRecorder({ onError }));
    const started = result.current.start();
    unmount();
    answer.resolve(stream);
    await started;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(audio.letGo).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });

  it("sagt nichts, wenn die Verweigerung erst nach dem Schließen kommt", async () => {
    const answer = pending();
    getUserMedia.mockReturnValue(answer.promise);
    const onError = vi.fn();
    const { result, unmount } = renderHook(() => useVoiceRecorder({ onError }));
    const started = result.current.start();
    unmount();
    answer.reject(new Error("denied"));
    await started;
    expect(audio.letGo).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("useVoiceRecorder: die Zeit", () => {
  const recorded = async () => {
    vi.useFakeTimers();
    getUserMedia.mockResolvedValue(stream);
    const { result } = renderHook(() => useVoiceRecorder({ onError: vi.fn() }));
    await act(() => result.current.start());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.seconds).toBe(2);
    return { result, recorder: recorders.at(-1)! };
  };

  it("steht, wenn die Aufnahme von selbst endet, etwa ohne Mikrofon", async () => {
    const { result, recorder } = await recorded();
    // Alle Spuren zu Ende: Der Browser hält die Aufnahme an und meldet „stop“.
    recorder.state = "inactive";
    recorder.onstop?.();
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.seconds).toBe(2);
  });

  it("steht gleich mit dem Beenden, auch bevor der Browser „stop“ meldet", async () => {
    const { result } = await recorded();
    act(() => void result.current.stop());
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.seconds).toBe(2);
  });
});
