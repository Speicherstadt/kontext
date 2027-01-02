/**
 * The look keeps to a few scales (docs, "Gestaltung"): font sizes, icon sizes, one icon stroke
 * (styles.css), sizes on the 4px grid, sentence case, no italic, motion only on transform, colour
 * and opacity. A value off the scale creeps in one class at a time; this test names the line.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/components/ui/button";

const FONT_SIZES = new Set([11, 12, 13, 14, 16, 18, 22, 30]);
/** 10 only for a glyph inside a dot or a checkbox, 24 and 32 for empty states and large tiles. */
const ICON_SIZES = new Set([10, 12, 14, 16, 20, 24, 32]);

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file}`)
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"));

type Line = { where: string; text: string };

const lines = (file: string): Line[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .map((text, index) => ({ where: `${file}:${index + 1}`, text }));

const all = files.flatMap(lines);

/** Auch .ts: Dort stehen Klassen in Tabellen, etwa die der Kategorien. */
const allCode = () =>
  readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|^paraglide/.test(file))
    .flatMap((file) => lines(`src/${file}`));

/** The lines where `pattern` finds something `bad`. */
const offenders = (pattern: RegExp, bad: (match: RegExpExecArray) => boolean = () => true) =>
  all.flatMap(({ where, text }) =>
    [...text.matchAll(new RegExp(pattern, "g"))].some(bad) ? [`${where}: ${text.trim()}`] : [],
  );

/** The names a file imports from lucide-react, plus `Icon`, the usual name of one passed in. */
const lucideNames = (code: string): Set<string> => {
  const names = new Set(["Icon"]);
  for (const [, list] of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*"lucide-react"/g)) {
    for (const entry of list!.split(",")) {
      const name = entry.trim().split(" as ").pop()!.trim();
      if (name && !name.startsWith("type ")) names.add(name);
    }
  }
  return names;
};

/** Every lucide element with its attributes, as `where` and the opening tag. */
const lucideTags = (): Line[] =>
  files.flatMap((file) => {
    const code = readFileSync(file, "utf8");
    if (!code.includes('"lucide-react"')) return [];
    const names = lucideNames(code);
    return [...code.matchAll(/<([A-Z]\w*)\b([^<>]*?)\/?>/gs)]
      .filter((match) => names.has(match[1]!))
      .map((match) => ({
        where: `${file}:${code.slice(0, match.index).split("\n").length}`,
        text: match[0].replace(/\s+/g, " "),
      }));
  });

describe("design rules", () => {
  it("keep font sizes on the scale", () => {
    expect(
      offenders(/(?<![\w[-])text-\[(\d+)px\]/, (match) => !FONT_SIZES.has(Number(match[1]))),
    ).toEqual([]);
  });

  it("keep icon sizes on the scale and leave the stroke to styles.css", () => {
    const tags = lucideTags();
    const sizes = tags.filter(({ text }) =>
      [...(text.match(/size=\{([^}]*)\}/)?.[1] ?? "").matchAll(/\b\d+\b/g)].some(
        ([value]) => !ICON_SIZES.has(Number(value)),
      ),
    );
    const strokes = tags.filter(({ text }) => text.includes("strokeWidth="));
    expect([...sizes, ...strokes].map(({ where, text }) => `${where}: ${text}`)).toEqual([]);
  });

  it("put sizes and radii on the 4px grid (2px steps only below 20px)", () => {
    const offGrid = (value: number) => value % 2 !== 0 || (value > 20 && value % 4 !== 0);
    expect(
      offenders(/(?<![\w-])(?:h|size|min-h|max-h|p|px|py|rounded)-\[(\d+)px\]/, (match) =>
        offGrid(Number(match[1])),
      ),
    ).toEqual([]);
  });

  it("write labels in sentence case without tight tracking or italic", () => {
    expect(offenders(/tracking-tight/)).toEqual([]);
    // Upper case only for codes typed in mono, like a recovery code.
    expect(
      all
        .filter(({ text }) => /(?<![\w-])uppercase\b/.test(text) && !text.includes("font-mono"))
        .map(({ where, text }) => `${where}: ${text.trim()}`),
    ).toEqual([]);
    expect(offenders(/(?<![(\w])["'`]italic["'`\s]|\sitalic(?=["'`\s])/)).toEqual([]);
  });

  it("nehmen Farben aus den Tokens in styles.css, nicht aus Tailwinds Palette", () => {
    // Aus dem installierten Tailwind gelesen, damit auch neue Farben (mauve, taupe …) zählen.
    const palette = readFileSync("node_modules/tailwindcss/theme.css", "utf8");
    const names = [...palette.matchAll(/--color-([a-z]+)-500:/g)].map(([, name]) => name);
    expect(names).toContain("red");
    const raw = new RegExp(
      `(?<![\\w-])(?:--color|[a-z]+(?:-[a-z]+)*)-(?:${names.join("|")})-\\d{2,3}(?!\\w)`,
    );
    for (const text of ["text-red-600", "bg-(--color-red-500)", "bg-[var(--color-taupe-500)]"]) {
      expect(text).toMatch(raw);
    }
    expect(
      allCode()
        .filter(({ text }) => raw.test(text))
        .map(({ where, text }) => `${where}: ${text.trim()}`),
    ).toEqual([]);
  });

  it("nennen nur Farben, die es gibt, und nicht mehr --ok", () => {
    // Für eine unbekannte Klasse erzeugt Tailwind nichts: Die Farbe fehlte, ohne dass etwas rot wird.
    const css = readFileSync("src/styles.css", "utf8");
    // Jeder Name, der wie ein Token beginnt (`accent-…`, `hue-…`), muss selbst eines sein.
    const stems = new Set([...css.matchAll(/--color-([a-z]+)/g)].map(([, stem]) => stem));
    const classes = new RegExp(
      `(?<![\\w-])(?:text|bg|border|ring|outline|fill|stroke)-((?:${[...stems].join("|")}|ok)(?:-[a-z]+)*)(?![\\w-])`,
      "g",
    );
    const used = allCode().flatMap(({ where, text }) =>
      [...text.matchAll(classes)].map(([name, token]) => ({ where: `${where}: ${name}`, token })),
    );
    expect(used.length).toBeGreaterThan(20);
    expect(
      used.filter(({ token }) => !css.includes(`--color-${token}:`)).map(({ where }) => where),
    ).toEqual([]);
  });

  it("animate no layout and don't grow on hover", () => {
    expect(offenders(/transition-all|hover:scale/)).toEqual([]);
  });

  describe("Eintritte (DESIGN.md, „Bewegung“)", () => {
    const css = readFileSync("src/styles.css", "utf8");
    const keyframes = [...css.matchAll(/@keyframes ([\w-]+) \{([\s\S]*?)\n\}/g)];

    it("bewegen nur `transform` und `opacity` und enden ohne beides", () => {
      expect(keyframes.length).toBeGreaterThan(0);
      for (const [, name, body] of keyframes) {
        const changed = [...body!.matchAll(/^\s+([\w-]+):/gm)].map(([, property]) => property);
        expect(
          changed.filter((property) => property !== "transform" && property !== "opacity"),
          name,
        ).toEqual([]);
        // `slide-…` bewegt nur die Bilder zweier Ansichten, die mit der Animation verschwinden.
        if (!name!.startsWith("slide-")) expect(body, name).not.toMatch(/\bto\b|100%/);
      }
      // Ein stehen gebliebenes `transform` lenkte `fixed` und `sticky` darin um.
      expect(css.match(/animation[^;]*\b(?:both|forwards)\b/g)).toBeNull();
      const slides = [...css.matchAll(/^(.*)\{\n(?:[^{}]*\n)?\s*animation(?:-name)?: slide-/gm)];
      expect(slides.length).toBeGreaterThan(0);
      for (const [, selector] of slides) expect(selector).toContain("::view-transition-");
    });

    it("geben allem, was über den Ansichten schwebt, einen eigenen Namen", () => {
      // Ohne ihn läge es am Handy unter den Bildern der gleitenden Ansichten, solange sie gleiten.
      const floating = allCode().filter(({ text }) => /\benter-(?:notice|pop) fixed\b/.test(text));
      expect(floating.length).toBeGreaterThan(0);
      expect(
        floating
          .filter(({ text }) => !/\bover-screens-[a-z-]+/.test(text))
          .map(({ where }) => where),
      ).toEqual([]);
      const names = [...css.matchAll(/@utility (over-screens-[\w-]+)/g)].map(([, name]) => name);
      const used = allCode().flatMap(({ text }) =>
        [...text.matchAll(/(?<=["'`\s])over-screens-[a-z-]+/g)].map(([name]) => name),
      );
      // Ein Name, den zwei zugleich tragen, hebt die ganze Bewegung auf.
      expect(used.toSorted()).toEqual(names.toSorted());
    });

    it("kommen aus den Klassen `enter-…`, daneben gibt es nur Pulsieren und Drehen", () => {
      const defined = new Set(
        [...css.matchAll(/@utility (enter-[\w-]+)/g)].map(([, name]) => name),
      );
      const used = allCode().flatMap(({ where, text }) =>
        [...text.matchAll(/(?<=["'`\s:])(enter-[a-z-]+)(?=["'`\s])/g)].map(([, name]) => ({
          where: `${where}: ${name}`,
          name,
        })),
      );
      expect(new Set(used.map(({ name }) => name))).toEqual(defined);
      expect(
        allCode()
          .filter(({ text }) =>
            /(?<![\w-])animate-(?!(?:pulse|spin)\b)|@keyframes|\banimation(?:Name)?:|\.animate\(/.test(
              text,
            ),
          )
          .map(({ where, text }) => `${where}: ${text.trim()}`),
      ).toEqual([]);
    });
  });

  it("give a button and a field of the standard size one height and one font size", () => {
    // A form puts them side by side: a 36px button under 40px fields looked lighter than the rest.
    const standard = (file: string, pattern: RegExp) => {
      const match = readFileSync(`src/components/ui/${file}`, "utf8").match(pattern);
      // Without this a pattern that no longer matches would make every control "h-undefined".
      expect(match, file).not.toBeNull();
      return `${file}: h-${match?.[1]} text-[${match?.[2] ?? "14"}px]`;
    };
    const controls = [
      standard("button.tsx", /md: "h-(\d+) [^"]*text-\[(\d+)px\]/),
      standard("input.tsx", /<input[\s\S]*?"h-(\d+) [^"]*text-\[(\d+)px\]/),
      standard("select.tsx", /md: "h-(\d+) [^"]*text-\[(\d+)px\]/),
      // Date and time take the input's font from the field inside the box.
      standard("date-input.tsx", /"relative h-(\d+) w-full/),
      standard("time-input.tsx", /"relative h-(\d+) w-full/),
    ];
    expect(
      new Set(controls.map((control) => control.split(": ")[1])).size,
      controls.join("\n"),
    ).toBe(1);
  });

  it("bieten „Rückgängig“ nur über `undo` an, sonst fehlten Tasten und Ansage (ui/toast.tsx)", () => {
    const named = readdirSync("src", { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/^paraglide|\.test\./.test(file))
      .filter((file) => readFileSync(`src/${file}`, "utf8").includes("m.mail_undo("));
    expect(named).toEqual(["components/ui/toast.tsx"]);
  });

  it("label a control as tall as a md button in the button's 14px", () => {
    // 36px is the md size, and md is labelled in 14px: a file picker styled as a button stands
    // beside real buttons.
    expect(
      offenders(/(?<![\w:-])h-9\b[^"]*text-\[13px\]|text-\[13px\][^"]*(?<![\w:-])h-9\b/),
    ).toEqual([]);
  });

  it("make the boxed recipient field as tall as an Input", () => {
    // The attendees of an appointment stand under their label like the other fields of the form.
    const height = (file: string, pattern: RegExp) =>
      readFileSync(file, "utf8").match(pattern)?.[1];
    expect(
      height(
        "src/mail-core/recipient-field.tsx",
        /const Box = [\s\S]*?className="relative [^"]*\bmin-h-(\d+)/,
      ),
    ).toBe(height("src/components/ui/input.tsx", /<input[\s\S]*?"h-(\d+) /));
  });

  it("lassen in einem Umschalter keinen Rand und keine Lücke ohne Ziel (`segments` in styles.css)", () => {
    const bars = all.filter(({ text }) => /\bflex\b[^"]*\bbg-subtle p-1(?![\w.])/.test(text));
    expect(bars.length).toBeGreaterThan(5);
    expect(
      bars
        .filter(({ text }) => !/(?<![\w-])segments(?![\w-])/.test(text))
        .map(({ where }) => where),
    ).toEqual([]);
    // Ein <fieldset> legt seinen Inhalt in einen eigenen Kasten, der den Klick am Rand abfängt.
    const fieldsets = files.filter((file) =>
      /<fieldset[^>]*\bsegments\b/.test(readFileSync(file, "utf8")),
    );
    expect(fieldsets).toEqual([]);
    // So weit wie der Innenabstand der Leiste (p-1), auch bei größerer Schrift im Browser.
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(
      /\.segments > :is\(a, button\)::before \{[^}]*inset: calc\(var\(--spacing\) \* -1\);/,
    );
  });

  /** Bei Touch: DESIGN.md, „Tippziele“. Der Desktop mit Maus bleibt, wie er ist. */
  describe("Tippziele von 44 px bei Touch", () => {
    const source = (file: string) => readFileSync(`src/components/ui/${file}`, "utf8");

    it("legen um kleine Bedienelemente eine unsichtbare Fläche (`tap-area` in styles.css)", () => {
      const css = readFileSync("src/styles.css", "utf8");
      const rule = css.match(/@media \(pointer: coarse\) \{\s*\.tap-area \{[\s\S]*?\n {2}\}/)?.[0];
      expect(rule).toMatch(/\.tap-area::after/);
      // Die halbe Höhe minus 22 px: Was kleiner als 44 px ist, ragt um die Hälfte des Rests hinaus.
      expect(rule).toMatch(/inset: min\(0px, calc\(50% - 22px\)\)/);
    });

    it("gelten für jede Größe von Button", () => {
      const sizes = ["sm", "md", "lg", "icon", "iconSm", "iconLg"] as const;
      for (const size of sizes)
        expect(buttonVariants({ size }), size).toMatch(/(?<![\w:-])tap-area\b/);
      // Was neben einem Feld steht, wird wirklich so hoch wie das Feld.
      expect(buttonVariants({ size: "md" })).toContain("pointer-coarse:h-11");
      expect(buttonVariants({ size: "icon" })).toContain("pointer-coarse:size-11");
    });

    it("gelten für Felder, Auswahl, Menüs und das Schließen-X", () => {
      expect(source("input.tsx")).toMatch(/<input[\s\S]*?"h-9 pointer-coarse:h-11 /);
      expect(source("select.tsx")).toMatch(/md: "h-9 pointer-coarse:h-11 /);
      expect(source("select.tsx")).toMatch(/sm: "tap-area h-8 /);
      expect(source("select.tsx")).toMatch(/min-h-9 pointer-coarse:min-h-11 /);
      expect(source("menu.tsx")).toMatch(/"flex h-9 pointer-coarse:h-11 /);
      expect(source("dialog.tsx")).toMatch(
        /aria-label=\{m\.common_close\(\)\}\s*className="tap-area /,
      );
      expect(source("switch.tsx")).toMatch(/"tap-area /);
      // Zeilen mit Checkbox oder Schalter wirklich, damit der Hinweis darunter frei bleibt.
      expect(source("switch.tsx")).toMatch(/children \? "w-full pointer-coarse:min-h-11"/);
      expect(source("field.tsx")).toMatch(/<label\s+className=\{cn\("[^"]*pointer-coarse:py-3"/);
    });

    it("kommen aus der Regel, nicht aus eigenen Höhen fürs Handy", () => {
      expect(
        offenders(
          /(?<![\w:-])((?:min-)?h|size)-1[01]\b[^"]*\bmd:\1-(?:8|9|10)\b|max-md:(?:min-h|h|size)-1[01]\b/,
        ),
      ).toEqual([]);
    });

    it("hat jeder eigene kleine Knopf", () => {
      // Gezeichnet unter 44 px, ohne `Button`: braucht die Fläche oder bei Touch die echte Größe.
      const small = /(?<![\w:-])(?:h|size)-(?:[4-9]|10)\b/;
      const found = files.flatMap((file) => {
        const code = readFileSync(file, "utf8");
        return [
          ...code.matchAll(
            /<button\b(?:(?!<\/?[a-zA-Z])[\s\S])*?className=(?:"([^"]*)"|\{cn\(\s*"([^"]*)")/g,
          ),
        ]
          .filter((match) => {
            const classes = match[1] ?? match[2] ?? "";
            return (
              small.test(classes) &&
              !/\btap-area\b|pointer-coarse:(?:min-h|h|size)-11\b/.test(classes)
            );
          })
          .map((match) => `${file}:${code.slice(0, match.index).split("\n").length}`);
      });
      expect(found).toEqual([]);
    });
  });
});
