import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEmlImport } from "./eml-import";

const fake = vi.hoisted(() => ({
  show: vi.fn(),
  importEmlFiles: vi.fn(),
  importMbox: vi.fn(),
}));
vi.mock("@/auth/auth", () => ({ useClient: () => ({}) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ show: fake.show }) }));
vi.mock("@/jmap/eml-import", () => ({
  importEmlFiles: fake.importEmlFiles,
  importMbox: fake.importMbox,
}));

const client = new QueryClient();
const Wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const file = (name: string) => new File(["From: a@b.test\r\n\r\nHallo"], name);
const target = { accountId: "a", mailboxId: "inbox" };

/** Ein .mbox-Import, der die laufenden Zahlen meldet und dann sein Ergebnis gibt. */
const mbox =
  (pages: number[], outcome: { imported: number; failed: unknown[]; found: number }) =>
  async (...args: unknown[]) => {
    const onPage = args[4] as (count: number) => void;
    for (const count of pages) onPage(count);
    return outcome;
  };

const run = async (files: File[]) => {
  const { result } = renderHook(() => useEmlImport(), { wrapper: Wrapper });
  await act(() => result.current(target, files));
};

/** Methoden, die ein neues Array füllen; jedes Element darin ist kopiert. */
const COPYING = [
  "concat",
  "slice",
  "flat",
  "flatMap",
  "map",
  "filter",
  "toSpliced",
  "toSorted",
  "toReversed",
  "with",
] as const;

/** Wie die eingebauten Methoden (ECMA-262, Abschnitt 18): schreibbar, nicht aufzählbar. */
const method = (value: unknown) => ({
  value,
  writable: true,
  enumerable: false,
  configurable: true,
});

/**
 * Wie viele Elemente Arrays kopieren, während `action` läuft: jeder Schritt eines Array-Iterators
 * (Spread, Array.from, for…of, Destrukturierung) und jedes Element eines Arrays, das eine der
 * Methoden in COPYING neu anlegt.
 */
const copiedDuring = async (action: () => Promise<void>) => {
  let copied = 0;
  const iterator = Object.getPrototypeOf([][Symbol.iterator]()) as Iterator<unknown>;
  const step = iterator.next;
  const originals = COPYING.map((name) => [name, Array.prototype[name]] as const);
  iterator.next = function (this: Iterator<unknown>) {
    const result = step.call(this);
    if (!result.done) copied += 1;
    return result;
  };
  for (const [name, original] of originals) {
    const copy = original as (...args: unknown[]) => unknown[];
    Object.defineProperty(
      Array.prototype,
      name,
      method(function (this: unknown[], ...args: unknown[]) {
        const result = copy.apply(this, args);
        copied += result.length;
        return result;
      }),
    );
  }
  try {
    await action();
  } finally {
    iterator.next = step;
    for (const [name, original] of originals)
      Object.defineProperty(Array.prototype, name, method(original));
  }
  return copied;
};

describe("useEmlImport", () => {
  beforeEach(() => {
    fake.show.mockReset();
    fake.importEmlFiles.mockReset();
    fake.importMbox.mockReset();
  });

  it("zählt über .eml und alle .mbox weiter und meldet alle 500 Mails den Stand", async () => {
    fake.importEmlFiles.mockResolvedValue({
      imported: 3,
      failed: [{ name: "x.eml", reason: "kaputt" }],
    });
    fake.importMbox
      .mockImplementationOnce(mbox([400, 900], { imported: 900, failed: [], found: 900 }))
      .mockImplementationOnce(
        mbox([300, 600], {
          imported: 600,
          failed: [{ name: "c.mbox #5", reason: "zu groß" }],
          found: 601,
        }),
      )
      .mockImplementationOnce(mbox([], { imported: 0, failed: [], found: 0 }));

    await run([file("a.eml"), file("b.mbox"), file("c.mbox"), file("d.msg"), file("e.mbox")]);

    // 3 + 400 = 403 (noch nicht), 3 + 900 = 903 (gemeldet), 903 + 300 = 1203 (nur 300 mehr),
    // 903 + 600 = 1503 (gemeldet); am Ende 3 + 900 + 600.
    expect(fake.show.mock.calls).toEqual([
      ["Mails werden importiert …"],
      ["903 Mails importiert, es geht weiter …"],
      ["1503 Mails importiert, es geht weiter …"],
      ["1503 Mails importiert"],
      [
        "Nicht importiert: d.msg (Outlook-Format .msg wird nicht unterstützt), x.eml (kaputt), " +
          "c.mbox #5 (zu groß), e.mbox (keine Mails darin gefunden)",
        "error",
        { duration: 12_000 },
      ],
    ]);
  });

  it("sagt „1 Mail“ bei einer einzigen", async () => {
    fake.importEmlFiles.mockResolvedValue({ imported: 1, failed: [] });
    await run([file("a.eml")]);
    expect(fake.show.mock.calls).toEqual([["Mails werden importiert …"], ["1 Mail importiert"]]);
  });

  it("kopiert bei vielen .mbox-Dateien ohne Mails die Fehlerliste nicht je Datei", async () => {
    // Wird die Fehlerliste je Datei ganz kopiert, sind das hier 2000² / 2 Kopien statt einiger
    // je Datei. Gezählt statt gestoppt: Eine Grenze in Millisekunden wackelt auf einer vollen CI.
    fake.importEmlFiles.mockResolvedValue({ imported: 0, failed: [] });
    fake.importMbox.mockResolvedValue({ imported: 0, failed: [], found: 0 });
    const files = Array.from({ length: 2000 }, (_, index) => file(`${index}.mbox`));
    expect(await copiedDuring(() => run(files))).toBeLessThan(20 * files.length);
    expect(fake.show).toHaveBeenLastCalledWith(
      "Nicht importiert: 0.mbox (keine Mails darin gefunden), 1.mbox (keine Mails darin gefunden), " +
        "2.mbox (keine Mails darin gefunden), 3.mbox (keine Mails darin gefunden), " +
        "4.mbox (keine Mails darin gefunden), 5.mbox (keine Mails darin gefunden), " +
        "6.mbox (keine Mails darin gefunden), 7.mbox (keine Mails darin gefunden), " +
        "8.mbox (keine Mails darin gefunden), 9.mbox (keine Mails darin gefunden), … +1990",
      "error",
      { duration: 12_000 },
    );
  });

  it("meldet einen Abbruch als Fehler und sonst nichts mehr", async () => {
    fake.importEmlFiles.mockResolvedValue({ imported: 2, failed: [] });
    fake.importMbox.mockRejectedValue(new Error("offline"));
    await run([file("a.eml"), file("b.mbox"), file("d.msg")]);
    expect(fake.show.mock.calls).toEqual([
      ["Mails werden importiert …"],
      ["Das hat nicht geklappt: offline", "error"],
    ]);
  });
});
