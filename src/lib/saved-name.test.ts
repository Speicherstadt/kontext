// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cpuTime } from "./cpu-time";
import { fileRisk, needsZipCheck, zipRisk } from "./risky-attachment";
import { savedNames } from "./saved-name";
import { zipStored } from "./zip";

const OCTETS = "application/octet-stream";

describe("savedNames", () => {
  it("lässt den Vokaltrenner U+180E am Ende weg, wie Firefox", () => {
    // SanitizeFileName in uriloader/exthandler/nsExternalHelperAppService.cpp
    expect(savedNames("Angebot.pdf\u180e")).toEqual(["Angebot.pdf"]);
    expect(savedNames("Angebot.pdf \u180e. \u180e")).toEqual(["Angebot.pdf"]);
    expect(fileRisk(OCTETS, "setup.exe\u180e")).toBe("program");
  });

  it("lässt Leerraum in der Endung weg, wie Firefox", () => {
    expect(savedNames("Angebot 2026. p d\u00a0f")).toEqual(["Angebot 2026.pdf"]);
    for (const name of ["setup.e xe", "setup. exe", "setup.ex\u2003e", "setup.\ufeffexe"]) {
      expect(fileRisk(OCTETS, name)).toBe("program");
    }
    expect(needsZipCheck(OCTETS, "Fotos.z ip", 1000)).toBe(true);
    expect(fileRisk(OCTETS, "Angebot Nr. 5 vom Mai.pdf")).toBeNull();
  });

  it("lässt eine Versionsnummer am Ende weg, wie unzip", () => {
    // mapname in unix/unix.c und win32/win32.c von UnZip 6.0: „;1“ hinter dem Namen (VMS)
    expect(savedNames("Belege/Angebot.pdf;1")).toEqual(["Angebot.pdf"]);
    const zipOf = (name: string) => zipStored([{ name, data: new Uint8Array([1]) }]);
    for (const end of [";1", ";", ";12", "\n;1", " .;1"]) {
      expect(zipRisk(zipOf(`Belege/setup.exe${end}`))).toBe("riskyInArchive");
      expect(zipRisk(zipOf(`Belege/mehr.rar${end}`))).toBe("archiveInArchive");
      expect(zipRisk(zipOf(`Belege/Angebot.pdf${end}`))).toBeNull();
    }
    expect(savedNames("Angebot.pdf;1 .")).toEqual(["Angebot.pdf"]);
    expect(savedNames("Liste;2026.pdf")).toEqual(["Liste;2026.pdf"]);
  });

  it("behält einen Namen ohne Endung samt Leerraum darin", () => {
    expect(savedNames("Belege/Angebot Mai ")).toEqual(["Angebot Mai"]);
  });

  it("nimmt von einem Pfad den letzten Teil, von dem etwas übrig bleibt", () => {
    expect(savedNames("Belege/Angebot.pdf")).toEqual(["Angebot.pdf"]);
    expect(savedNames("Belege\\Angebot.pdf/. \n/..")).toEqual(["Angebot.pdf"]);
    expect(savedNames("/ ./")).toEqual([""]);
  });

  it("rechnet mit der Länge des Namens, nicht mit der Zahl seiner Teile", () => {
    const letters = "a".repeat(1_000_000);
    for (const part of [";", ";1", "a.", ". a", "\u180e"]) {
      const parts = part.repeat(1_000_000 / part.length);
      expect(cpuTime(() => savedNames(parts)) / cpuTime(() => savedNames(letters))).toBeLessThan(
        60,
      );
    }
  });
});
