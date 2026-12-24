import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ForeignLink } from "./foreign-link";

const drawn = (text: string) => {
  cleanup();
  render(<ForeignLink href="https://b.example/">{text}</ForeignLink>);
  return screen.getByRole("link");
};

describe("ForeignLink: die Reihenfolge im Text", () => {
  afterEach(cleanup);

  it("steht für sich, was auch davor steht", () => {
    expect(drawn("Plan").style.unicodeBidi).toBe("plaintext");
    // Ein PDI beendet ein Isolat (UAX #9, X6a), einen eigenen Block nicht.
    expect(drawn("\u2069תוכנית").style.display).toBe("inline-block");
  });

  it("zeichnet eine Adresse immer von links nach rechts", () => {
    for (const text of [
      "https://a.example/x",
      "\u070fb.example/\u070fa.example",
      "\u05c0b.example/\u05c0a.example",
      "\u07c0.b.example/\u07c0/a.example",
      "א.b.example/א/a.example",
    ]) {
      const { unicodeBidi, direction } = drawn(text).style;
      expect([unicodeBidi, direction], text).toEqual(["isolate", "ltr"]);
    }
  });

  it("zeigt seinen Text in der Reihenfolge, in der er geprüft wird", () => {
    expect(drawn("\u202eelpmaxe.a/x").textContent).toBe("elpmaxe.a/x");
    expect(drawn("\u2067b.example/\u200fa.example\u2069").textContent).toBe("b.example/a.example");
    expect(drawn("\u070fb.example/\u0600a.example").textContent).toBe("b.example/a.example");
    expect(drawn("\u202dאב.example").textContent).toBe("אב.example");
  });

  it("lässt arabischen und hebräischen Text, wie er ist", () => {
    for (const text of [
      ...["\u2068אבי\u2069 שיתף קובץ", "حسناً\u200f.", "می\u200cخواهم", "חשבונית\u200f.pdf"],
      "קישור: \u200ehttps://b.example/x",
      // LRO und PDF um eine Telefonnummer halten ihre Teile in der Reihenfolge.
      "חייגו \u202d030 123456\u202c",
    ]) {
      expect(drawn(text).textContent).toBe(text);
      expect(drawn(text).style.unicodeBidi).toBe("plaintext");
    }
  });
});
