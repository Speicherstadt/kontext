import { describe, expect, it, vi } from "vitest";
import { formatDuration, keepLatest, liveLevel, recordingType, voiceFile, waveform } from "./voice";

describe("voice messages", () => {
  it("record in Opus where the browser can, else in what it has", () => {
    expect(recordingType(() => true)).toBe("audio/webm;codecs=opus");
    expect(recordingType((type) => type === "audio/mp4")).toBe("audio/mp4");
    expect(recordingType(() => false)).toBeUndefined();
  });

  it("go up as one file named for its format, without the codecs", () => {
    const webm = voiceFile([new Blob(["a"]), new Blob(["b"])], "audio/webm;codecs=opus");
    expect([webm.name, webm.type, webm.size]).toEqual(["Sprachnachricht.webm", "audio/webm", 2]);
    expect(voiceFile([new Blob(["a"])], "audio/mp4").name).toBe("Sprachnachricht.m4a");
    expect(voiceFile([new Blob(["a"])], "").type).toBe("audio/webm");
  });

  it("show their length as m:ss", () => {
    expect(formatDuration(7.4)).toBe("0:07");
    expect(formatDuration(102)).toBe("1:42");
    expect(formatDuration(725)).toBe("12:05");
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("0:00");
    expect(formatDuration(Number.NaN)).toBe("0:00");
  });

  it("draw the loudest of each stretch against the loudest of all", () => {
    const samples = [0, 0.1, -0.2, 0.05, 0, 0, 0.4, -0.1];
    expect(waveform(samples, 4)).toEqual([0.25, 0.5, 0.08, 1]);
    expect(waveform([0, 0, 0, 0], 2)).toEqual([0.08, 0.08]);
    expect(waveform([0.5], 3)).toEqual([1, 0.08, 0.08]);
  });

  it("draw the waveform of a long message from the samples in place, without a copy per bar", () => {
    // Fünf Minuten, wie voice-message.tsx sie mit 44,1 kHz dekodiert: 13,2 Millionen Proben, und
    // das Bild entsteht im Hauptthread. Eine Kopie je Balken (Array.from) kostete dort ein
    // Vielfaches der Schleife von main. Belegt ohne Wanduhr, die in der CI schwankt: Während des
    // Zeichnens entsteht keine Folge so lang wie eine Strecke, weder Array noch Typed Array.
    const samples = new Float32Array(44_100 * 60 * 5).map((_, index) => Math.sin(index / 7));
    const typedArray = Object.getPrototypeOf(Float32Array);
    const copies = [
      vi.spyOn(Array, "from"),
      vi.spyOn(Array.prototype, "slice"),
      vi.spyOn(Array.prototype, "map"),
      vi.spyOn(typedArray, "from"),
      vi.spyOn(typedArray.prototype, "slice"),
      vi.spyOn(typedArray.prototype, "map"),
      vi.spyOn(typedArray.prototype, "filter"),
    ];
    // Die Länge jeder Folge, die eine dieser Funktionen anlegt, vor mockRestore gesammelt (das
    // leert die Aufzeichnung) und ohne die belauschten Funktionen selbst.
    const lengths: number[] = [];
    let bars: number[] = [];
    try {
      bars = waveform(samples, 48);
    } finally {
      for (const spy of copies) {
        for (const { value } of spy.mock.results) {
          lengths.push((value as { length?: number } | undefined)?.length ?? 0);
        }
        spy.mockRestore();
      }
    }
    expect(Math.max(0, ...lengths)).toBeLessThan(samples.length / 48);
    expect(bars).toHaveLength(48);
    expect(bars.every((bar) => bar > 0.99)).toBe(true);
  });

  it("show the microphone's level while recording, silence as a dot", () => {
    expect(liveLevel(new Uint8Array(64).fill(128))).toBe(0.08);
    expect(liveLevel(Uint8Array.from([128, 255, 0, 128]))).toBeCloseTo(1);
    expect(liveLevel(Uint8Array.from([128, 160, 96]))).toBeCloseTo(0.5);
    // Nur das letzte Byte weicht ab: √(127/128) ≈ 0,996.
    expect(liveLevel(Uint8Array.from([128, 128, 255]))).toBeCloseTo(0.996);
  });

  it("keep only the latest levels, the newest last", () => {
    expect(keepLatest([0.1, 0.2], 0.3, 2)).toEqual([0.2, 0.3]);
    expect(keepLatest([], 0.5, 3)).toEqual([0.5]);
  });
});
