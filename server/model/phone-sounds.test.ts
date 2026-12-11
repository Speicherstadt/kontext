// @vitest-environment node
import { describe, expect, it } from "vitest";
import { encodeWav, isPhoneWav, soundId, soundLength, wavInfo } from "./phone-sounds";

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const u16 = (value: number) => [value & 0xff, value >> 8];
const u32 = (value: number) => [...u16(value & 0xffff), ...u16(value >>> 16)];

/** Ein Chunk nach RIFF: Kennung, Länge (little endian), Inhalt, bei ungerader Länge ein Füllbyte. */
const chunk = (id: string, payload: number[]) => [
  ...ascii(id),
  ...u32(payload.length),
  ...payload,
  ...(payload.length % 2 ? [0] : []),
];

/** "fmt " mit 8 kHz, mono, 16 Bit; `tag` 1 ist PCM, 3 wären Gleitkommazahlen. */
const fmt = (tag: number) => [
  ...u16(tag),
  ...u16(1),
  ...u32(8000),
  ...u32(16000),
  ...u16(2),
  ...u16(16),
];

const riff = (...chunks: number[][]) => {
  const body = chunks.flat();
  return new Uint8Array([...ascii("RIFF"), ...u32(4 + body.length), ...ascii("WAVE"), ...body]);
};

/**
 * CPU-Zeit eines Aufrufs, die kleinste aus drei Läufen: Anders als die Wanduhr zählt sie andere
 * Prozesse auf der CI nicht mit, und das Minimum glättet Pausen für GC und JIT.
 */
const cpuTime = (run: () => unknown): number =>
  Math.min(
    ...Array.from({ length: 3 }, () => {
      const started = process.cpuUsage();
      run();
      const { user, system } = process.cpuUsage(started);
      return user + system;
    }),
  );

describe("WAV for the telephone", () => {
  it("reads back what it encodes", () => {
    const wav = encodeWav(new Int16Array(8000 * 3));
    expect(wavInfo(wav)).toEqual({ sampleRate: 8000, channels: 1, bits: 16, seconds: 3 });
    expect(isPhoneWav(wavInfo(wav))).toBe(true);
  });

  it("turns down other rates, too long files and what is no WAV", () => {
    expect(isPhoneWav(wavInfo(encodeWav(new Int16Array(48000), 48000)))).toBe(false);
    expect(isPhoneWav(wavInfo(encodeWav(new Int16Array(8000 * 181))))).toBe(false);
    expect(
      wavInfo(new TextEncoder().encode("ID3 not a wave file at all, sorry about that.....")),
    ).toBe(null);
  });

  it("counts to the end when Asterisk has not written the length yet", () => {
    const wav = encodeWav(new Int16Array(8000 * 2));
    new DataView(wav.buffer).setUint32(40, 0xffffffff, true);
    expect(wavInfo(wav)?.seconds).toBe(2);
  });

  it("walks past other chunks, odd ones with their pad byte (RIFF), to fmt and data", () => {
    const list = chunk("LIST", [1, 2, 3]);
    expect(list).toHaveLength(12);
    const wav = riff(list, chunk("fmt ", fmt(1)), chunk("data", new Array(16000).fill(0)));
    expect(wavInfo(wav)).toEqual({ sampleRate: 8000, channels: 1, bits: 16, seconds: 1 });
  });

  it("takes only PCM, and data only after its format", () => {
    const data = chunk("data", new Array(16000).fill(0));
    expect(wavInfo(riff(chunk("fmt ", fmt(3)), data))).toBe(null);
    expect(wavInfo(riff(data, chunk("fmt ", fmt(1))))).toBe(null);
    expect(wavInfo(riff(chunk("fmt ", fmt(1)), chunk("LIST", new Array(20).fill(0))))).toBe(null);
  });

  it("reads a recording of an hour from its chunk heads, without walking through its data", () => {
    // Eine Stunde Telefon-Audio: 8000 Samples je Sekunde zu zwei Bytes, knapp 58 MB.
    const length = 8000 * 2 * 3600;
    const hour = new Uint8Array(44 + length);
    hour.set(encodeWav(new Int16Array(0)));
    new DataView(hour.buffer).setUint32(40, length, true);
    // Zum Vergleich 80 KB mit zehntausend leeren Chunks vor "fmt " und "data".
    const heads = riff(
      ...Array.from({ length: 10_000 }, () => chunk("JUNK", [])),
      chunk("fmt ", fmt(1)),
      chunk("data", []),
    );
    expect(wavInfo(heads)?.seconds).toBe(0);
    expect(wavInfo(hour)?.seconds).toBe(3600);
    // Zwei Köpfe bis "data" kosten weniger als zehntausend, gleich wie groß die Datei dahinter ist.
    expect(cpuTime(() => wavInfo(hour))).toBeLessThan(cpuTime(() => wavInfo(heads)));
  });

  it("walks through a million empty chunks before fmt and data without running out of stack", () => {
    const empty = 1_000_000;
    const head = riff(chunk("fmt ", fmt(1)), chunk("data", new Array(16000).fill(0)));
    const wav = new Uint8Array(head.length + empty * 8);
    wav.set(head.subarray(0, 12));
    // Je acht Bytes ein Chunk "JUNK" der Länge null, danach "fmt " und "data".
    Array.from({ length: empty }, (_, index) => wav.set(chunk("JUNK", []), 12 + index * 8));
    wav.set(head.subarray(12), 12 + empty * 8);
    expect(wavInfo(wav)).toEqual({ sampleRate: 8000, channels: 1, bits: 16, seconds: 1 });
  });

  it("names a sound by its content and shows its length", async () => {
    const id = await soundId(encodeWav(new Int16Array(10)));
    expect(id).toMatch(/^[a-f0-9]{24}$/);
    expect(await soundId(encodeWav(new Int16Array(10)))).toBe(id);
    expect(soundLength(65)).toBe("1:05");
  });
});
