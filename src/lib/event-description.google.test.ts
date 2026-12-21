import { describe, expect, it } from "vitest";
import {
  descriptionHtml,
  descriptionText,
  isHtmlDescription,
  notesDocument,
  savedDescription,
} from "./event-description";

const GOOGLE = [
  `Hallo zusammen,<br><br>anbei die Agenda:<ul><li>Rückblick Q3</li></ul>` +
    `<b>Ort:</b> Besprechungsraum 2<br>Unterlagen: <a href="https://drive.google.com/drive/folders/abc">Ordner in Drive</a>`,
  "",
  "-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::~:~::-",
  "Mit Google Meet teilnehmen: https://meet.google.com/abc-defg-hij",
].join("\n");

const shown = (description: string) =>
  new DOMParser().parseFromString(
    notesDocument(descriptionHtml({ description }), false),
    "text/html",
  );

describe("Google-HTML in Notizen (#584), aus dem Review", () => {
  it("der Meet-Link im Textteil bleibt klickbar", () => {
    const links = [...shown(GOOGLE).querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("https://meet.google.com/abc-defg-hij");
  });

  it("zitiertes HTML (AC 3) bleibt Text", () => {
    for (const description of [
      "Im Editor mit <b>fett</b> hervorheben",
      "Zeilenumbruch: <br> oder <br/>",
    ])
      expect(isHtmlDescription({ description }), description).toBe(false);
  });

  it("über die Heuristik kommt kein Skript, Handler oder javascript: am Sanitizer vorbei", () => {
    const attacks = [
      `<a href="javascript:alert(1)">x</a><b>y</b>`,
      `<b onmouseover="alert(1)">x</b><br>`,
      `<a href="https://a.test"\nonclick="alert(1)">x</a><b>y</b>`,
      `<a href="jav&#x0A;ascript:alert(1)">x</a><br>`,
      `<b>x</b><a href="data:text/html,<script>alert(1)</script>">y</a>`,
      `<p style="background:url(https://evil.test/t.png)">x</p><br>`,
      `<html-blob><b>x</b></html-blob><a href="vbscript:x">y</a>`,
    ];
    for (const description of attacks) {
      const doc = shown(description);
      expect(doc.querySelector("script"), description).toBeNull();
      for (const el of doc.body.querySelectorAll("*"))
        for (const attr of el.attributes) {
          expect(attr.name, description).not.toMatch(/^on/i);
          expect(attr.value, description).not.toMatch(
            /^\s*(javascript|vbscript|data):|evil\.test/i,
          );
        }
    }
  });

  it("Speichern unverändert / geändert / Duplizieren", () => {
    const text = descriptionText({ description: GOOGLE, descriptionContentType: "text/plain" });
    expect(
      savedDescription(text, { description: GOOGLE, descriptionContentType: "text/plain" }),
    ).toEqual({
      description: GOOGLE,
      descriptionContentType: "text/plain",
    });
    const changed = savedDescription(`${text} x`, { description: GOOGLE });
    expect(isHtmlDescription(changed as never)).toBe(false);
  });
});
