/**
 * The app's own texts (messages/*.json) for selectors, so a test names a button as the app does
 * instead of repeating it: the pictures show the English app, the other tests the German one.
 */
import deTexts from "../messages/de.json" with { type: "json" };
import enTexts from "../messages/en.json" with { type: "json" };

type Key = Exclude<keyof typeof enTexts, "$schema">;
type Params = Record<string, string | number>;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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

/** The English text of a message, its `{name}` placeholders filled from `params`. */
export const en = (key: Key, params: Params = {}) => fill(enTexts[key], params);

/**
 * The English text anywhere in a name or text, where /Antworten an Petra/ stood: placeholders not
 * given in `params` stand for any text.
 */
export const enMatch = (key: Key, params: Params = {}) => new RegExp(pattern(enTexts[key], params));

/** Exactly the German or the English text, for helpers shared by the German tests and the pictures. */
export const either = (key: Key, params: Params = {}) =>
  new RegExp(`^(${pattern(deTexts[key], params)}|${pattern(enTexts[key], params)})$`);
