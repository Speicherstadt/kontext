/**
 * The app's own texts (messages/*.json) for selectors, so a test names a button as the app does
 * instead of repeating it: the pictures show the English or the German app, the other tests the
 * German one.
 */
import deTexts from "../messages/de.json" with { type: "json" };
import enTexts from "../messages/en.json" with { type: "json" };
import { escapeRegExp } from "../src/lib/escape-reg-exp";

type Key = Exclude<keyof typeof enTexts, "$schema">;
type Params = Record<string, string | number>;

/** The template's literal parts escaped, its placeholders filled (escaped) or left as any text. */
const pattern = (template: string, params: Params) =>
  template
    .split(/(\{\w+\})/)
    .map((part) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1];
      if (name === undefined) return escapeRegExp(part);
      return name in params ? escapeRegExp(String(params[name])) : ".+";
    })
    .join("");

const fill = (template: string, params: Params) =>
  template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in params ? String(params[name]) : placeholder,
  );

/** The language of this run's pictures: `bun run screenshots` takes them in one, then the other. */
export const PICTURE_LANGUAGE = process.env.SCREENSHOT_LANG === "de" ? "de" : "en";
/** As the app formats dates in it (src/lib/locale.ts). */
export const PICTURE_LOCALE = { de: "de-DE", en: "en-GB" }[PICTURE_LANGUAGE];
const pictureTexts = { de: deTexts, en: enTexts }[PICTURE_LANGUAGE];

/** A message as the pictured app shows it, its `{name}` placeholders filled from `params`. */
export const ui = (key: Key, params: Params = {}) => fill(pictureTexts[key], params);

/**
 * The pictured app's text anywhere in a name or text, where /Antworten an Petra/ stood:
 * placeholders not given in `params` stand for any text.
 */
export const uiMatch = (key: Key, params: Params = {}) =>
  new RegExp(pattern(pictureTexts[key], params));

/** Exactly the German or the English text, for helpers shared by the German tests and the pictures. */
export const either = (key: Key, params: Params = {}) =>
  new RegExp(`^(${pattern(deTexts[key], params)}|${pattern(enTexts[key], params)})$`);
