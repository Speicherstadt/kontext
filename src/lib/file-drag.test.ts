import type { DragEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bringsFiles, downloadEntry, dragOutFile } from "./file-drag";

const photo = { name: "Bad.jpg", type: "image/jpeg", url: "/api/chat/files/f1" };

/** Ein Drag, der schon Dateien trägt, wie Chromium ihn bei einem <img> beginnt. */
const startDrag = (file = photo) => {
  const data = new Map<string, string>([["Files", ""]]);
  const dataTransfer = {
    get types() {
      return [...data.keys()];
    },
    setData: (type: string, value: string) => void data.set(type, value),
  } as unknown as DataTransfer;
  dragOutFile({ dataTransfer } as DragEvent, file);
  return { data, dataTransfer };
};

afterEach(() => vi.unstubAllEnvs());

describe("downloadEntry", () => {
  it("macht aus einer relativen Adresse eine absolute", () => {
    expect(downloadEntry(photo)).toBe(
      `image/jpeg:Bad.jpg:${window.location.origin}/api/chat/files/f1`,
    );
  });

  it("lässt eine blob:-Adresse, wie sie ist", () => {
    const url = "blob:https://mail.weber.test/1f";
    expect(downloadEntry({ ...photo, url })).toBe(`image/jpeg:Bad.jpg:${url}`);
  });

  it("lässt Name und Typ des Absenders die Adresse nicht verschieben", () => {
    const url = "https://mail.weber.test/f1";
    const entry = downloadEntry({ name: "a:https://x.test/b.exe", type: "image/png:b:c", url });
    expect(entry.split(":")).toHaveLength(4);
    expect(entry).toMatch(/^application\/octet-stream:[^:]+:https:\/\/mail\.weber\.test\/f1$/);
  });
});

describe("dragOutFile", () => {
  it("lässt in der Demo nur weg, was nicht in der Seite liegt", () => {
    vi.stubEnv("MODE", "demo");
    expect(startDrag().data.has("DownloadURL")).toBe(false);
    expect(startDrag({ ...photo, url: "blob:http://demo/1" }).data.has("DownloadURL")).toBe(true);
  });
});

describe("bringsFiles", () => {
  it("nimmt Dateien von außen, kein Bild auf dem Weg aus diesem Fenster", () => {
    expect(bringsFiles({ types: ["Files"] } as unknown as DataTransfer)).toBe(true);
    expect(bringsFiles(startDrag().dataTransfer)).toBe(false);
  });

  it("nimmt keinen Text", () => {
    expect(bringsFiles({ types: ["text/plain"] } as unknown as DataTransfer)).toBe(false);
  });
});
