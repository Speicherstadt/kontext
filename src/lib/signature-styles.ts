/**
 * Die Regeln aus `<style>` an die Elemente geschrieben, für die sie gelten. Outlook legt Schrift und
 * Abstände seiner Signaturen dort ab (`p.MsoNormal {margin:0cm; font-family:Calibri}`); in einer
 * Mail gälte ein `<style>` für alles, und viele Mailprogramme verwerfen es. Rein.
 */

type Rule = { selector: string; declarations: string };

/** Kommentare, auch Outlooks `<!--` um den Inhalt, und @-Regeln: `@page`, `@font-face`, `@media`. */
const withoutAtRules = (css: string) =>
  css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--|-->/g, "")
    .replace(/@[^{};]*;/g, "")
    .replace(/@[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");

const rulesOf = (css: string): Rule[] =>
  [...withoutAtRules(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) => {
    // Outlooks eigene Angaben (`mso-…`) sagen anderen nichts und kosten Platz.
    const declarations = body!
      .replace(/(^|;)\s*mso-[^;]*/gi, "$1")
      .replace(/\s+/g, " ")
      .replace(/^[; ]+|[; ]+$/g, "");
    return declarations
      ? selectors!.split(",").map((selector) => ({ selector: selector.trim(), declarations }))
      : [];
  });

const count = (selector: string, pattern: RegExp) => selector.match(pattern)?.length ?? 0;

/** Wie genau ein Selektor ist (Selectors 4, 17): IDs vor Klassen und Attributen vor Elementen. */
const specificity = (selector: string): number =>
  count(selector, /#[\w-]+/g) * 10_000 +
  count(selector, /\.[\w-]+|\[[^\]]*\]|:[\w-]+/g) * 100 +
  count(selector, /(?:^|[\s>+~])[a-z][\w-]*/gi);

const matching = (doc: Document, selector: string): Element[] => {
  try {
    return [...doc.querySelectorAll(selector)];
  } catch {
    // Kein gültiger Selektor: Die Regel gälte auch im Browser nicht.
    return [];
  }
};

/** Schreibt die Regeln aus den `<style>` des Dokuments in seine `style`-Attribute. */
export const inlineStyles = (doc: Document): void => {
  const rules = [...doc.querySelectorAll("style")]
    .flatMap((style) => rulesOf(style.textContent ?? ""))
    .sort((one, other) => specificity(one.selector) - specificity(other.selector));
  const styles = new Map<Element, string[]>();
  for (const { selector, declarations } of rules) {
    for (const element of matching(doc, selector))
      styles.set(element, [...(styles.get(element) ?? []), declarations]);
  }
  // Das eigene style steht zuletzt und gilt damit vor den Regeln, wie im Browser.
  for (const [element, declarations] of styles)
    element.setAttribute(
      "style",
      [...declarations, element.getAttribute("style") ?? ""].filter(Boolean).join(";"),
    );
};
