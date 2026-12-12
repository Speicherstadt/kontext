import { describe, expect, it } from "vitest";
import { simplePdf } from "./pdf";

const pdf = simplePdf({
  letterhead: "Keller Elektro GmbH",
  colour: [0.1, 0.3, 0.6],
  lines: [{ text: "Angebot (Wartung) für Halle 2", bold: true }],
});
const text = Buffer.from(pdf).toString("latin1");

/**
 * Die CPU-Zeit dieses Prozesses für `run` in µs, die kleinste aus drei Läufen. Nicht die Uhr: Auf
 * einem ausgelasteten CI-Runner zählt sie die Arbeit aller anderen mit, und eine Grenze in
 * Sekunden wird auf richtigem Code rot (wie in src/lib/sender-check.test.ts).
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

describe("simplePdf", () => {
  it("is a PDF whose cross-reference table points at each object", () => {
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    const offsets = [...text.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(6);
    offsets.forEach((offset, index) => {
      expect(text.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
    const startxref = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(startxref).startsWith("xref")).toBe(true);
  });

  it("writes umlauts as one byte and escapes brackets", () => {
    expect(text).toContain("(Angebot \\(Wartung\\) für Halle 2)");
    expect(pdf.includes(0xfc)).toBe(true);
  });

  it("sets each line below the last: first its gap, then 1.55 times its size", () => {
    const layout = Buffer.from(
      simplePdf({
        letterhead: "Weber Haustechnik",
        colour: [0, 0, 0],
        lines: [
          { text: "Eins", size: 20 },
          { text: "Zwei", size: 10, gap: 6 },
          { text: "Drei", size: 10, bold: true },
        ],
      }),
    ).toString("latin1");
    // Von Hand: 740; 740 − 20 · 1,55 − 6 = 703; 703 − 10 · 1,55 = 687,5.
    expect(layout).toContain("BT /F1 20 Tf 56 740 Td (Eins) Tj ET");
    expect(layout).toContain("BT /F1 10 Tf 56 703 Td (Zwei) Tj ET");
    expect(layout).toContain("BT /F2 10 Tf 56 687.5 Td (Drei) Tj ET");
  });

  it("setzt auch sehr viele Zeilen in linearer Zeit", () => {
    // Geprüft wird das Wachstum, nicht die Dauer: Achtmal so viele Zeilen kosten linear etwa das
    // Zehnfache (gemessen), ein Fold, der die Liste der Operatoren je Zeile kopiert, über das
    // Hundertfache.
    const page = (count: number) => ({
      letterhead: "Weber Haustechnik",
      colour: [0, 0, 0] as [number, number, number],
      lines: Array.from({ length: count }, (_, index) => ({ text: `Zeile ${index}` })),
    });
    const [small, large] = [page(5_000), page(40_000)];
    expect(Buffer.from(simplePdf(large)).toString("latin1")).toContain("(Zeile 39999) Tj ET");
    const growth = cpuTime(() => simplePdf(large)) / cpuTime(() => simplePdf(small));
    expect(growth).toBeLessThan(40);
  }, 60_000);
});
