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

/** Ein MediaRecorder, der nur mitschreibt, ob er läuft. */
function FakeRecorder(this: { state: string; mimeType: string; start: () => void }) {
  this.state = "inactive";
  this.mimeType = "audio/webm";
  this.start = () => {
    this.state = "recording";
  };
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
