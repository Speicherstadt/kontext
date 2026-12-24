/**
 * CSS from a foreign mail (`style` and other attributes, `<style>`): the addresses it would fetch.
 * While remote content is blocked they go and are counted; inline images (`data:`, `cid:`) stay.
 * Read as the browser reads it (css-tokens.ts), so comments and escapes hide nothing. Pure.
 */
import { type CssToken, tokenizeCss } from "./css-tokens";
import { lookup } from "./lookup";

/**
 * A URL as the URL parser reads it (WHATWG URL, basic URL parser): tabs and newlines go wherever
 * they are, C0 controls and spaces at both ends.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the URL parser strips exactly these.
const C0_AT_ENDS = /^[\u0000- ]+|[\u0000- ]+$/g;
const parsedUrl = (url: string) => url.replace(/[\t\n\r]/g, "").replace(C0_AT_ENDS, "");

const isRemote = (url: string) => /^(https?:|[\\/]{2})/i.test(url);
/** Inside the mail: images and fonts in `data:` (a `data:` stylesheet comes only by `@import`). */
const isInline = (url: string) => /^(data:|blob:|#)/i.test(url) || url === "";
/** Fetched if loaded: a remote address, or a relative one (it resolves against the app). */
const isFetched = (url: string) => isRemote(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url);

/**
 * `rules`: a stylesheet (`<style>`), where `@import` can stand; an attribute holds only values.
 */
type Options = {
  allowRemote: boolean;
  cidUrls: Record<string, string>;
  rules?: boolean;
  /** Remote addresses that stay all the same (`knownUrls` of `sanitizeMailHtml`). */
  knownUrls?: ReadonlySet<string>;
};

/** The functions that fetch a bare string as an image (CSS Images 4, CSS Values 5 `src()`). */
const FETCHING_FUNCTIONS = new Set([
  "image-set",
  "-webkit-image-set",
  "image",
  "src",
  "cross-fade",
  "-webkit-cross-fade",
]);

const OPENING = new Set(["(", "[", "{"]);
const CLOSING = new Set([")", "]", "}"]);
const opens = ({ type, text }: CssToken) => type === "function" || OPENING.has(text);

/**
 * Was von einem Token an übersprungen wird: eine Funktion bis zu ihrem `)`, eine @-Regel
 * (§5.4.2) bis zu ihrem `;` oder dem Ende ihres `{}`-Blocks, oder bis vor die `}` um sie herum.
 * Das Ende der Eingabe beendet beide. `depth` zählt die offenen Klammern darin, `address` ist
 * die erste nicht leere Zeichenkette.
 */
type Region = { rule: boolean; start: number; depth: number; address: string };

/** Der Bereich nach einem weiteren Token; "last" endet mit ihm, "before" endete vor ihm. */
const extended = (region: Region, token: CssToken): Region | "last" | "before" => {
  const address = region.address || (token.type === "string" ? token.value : "");
  if (opens(token)) return { ...region, address, depth: region.depth + 1 };
  if (CLOSING.has(token.text)) {
    if (region.depth === 0) return "before";
    const depth = region.depth - 1;
    if (depth === 0 && (!region.rule || token.text === "}")) return "last";
    return { ...region, address, depth };
  }
  if (region.rule && region.depth === 0 && token.text === ";") return "last";
  return { ...region, address };
};

const isImport = (tokens: CssToken[], index: number) => {
  const next = tokens[index + 1];
  return (
    tokens[index]?.text === "@" && next?.type === "ident" && next.name.toLowerCase() === "import"
  );
};

/** Whether the ident at `index` names a custom property (`--u: …`), which `var()` can carry anywhere. */
const isCustomProperty = (tokens: CssToken[], index: number) => {
  const token = tokens[index];
  if (token?.type !== "ident" || !token.name.startsWith("--")) return false;
  const next = tokens
    .slice(index + 1, index + 8)
    .find(({ type }) => type !== "whitespace" && type !== "comment");
  return next?.text === ":";
};

const joined = (tokens: CssToken[], start: number, end: number) =>
  tokens
    .slice(start, end + 1)
    .map(({ text }) => text)
    .join("");

/**
 * Die offenen Funktionen und Klammern um das aktuelle Token als verkettete Liste, die innerste
 * zuerst: so kostet jedes Token gleich viel, wie tief die Klammern auch reichen. `fetching`,
 * wenn eine davon eine bloße Zeichenkette lädt.
 */
type Open = { size: number; fetching: boolean; below: Open } | null;
const sizeOf = (open: Open) => open?.size ?? 0;
const opened = (open: Open, name: string): Open => ({
  size: sizeOf(open) + 1,
  fetching: (open?.fetching ?? false) || FETCHING_FUNCTIONS.has(name),
  below: open,
});

const isUrlFunction = (token: CssToken) =>
  token.type === "function" && token.name.toLowerCase() === "url";

/** `url(` gilt sofort wieder als geschlossen: ihr Inhalt wird als Bereich übersprungen. */
const openAfter = (open: Open, token: CssToken): Open => {
  if (token.type === "function") {
    return isUrlFunction(token) ? open : opened(open, token.name.toLowerCase());
  }
  if (token.text === "(") return opened(open, "(");
  return token.text === ")" ? (open?.below ?? null) : open;
};

/**
 * Der Stand zwischen zwei Tokens. `out` wächst nur und gehört dem einen Durchlauf; `custom`
 * sagt, wie tief der Wert einer Custom Property begann, oder -1 außerhalb davon.
 */
type State = { out: string[]; blocked: number; open: Open; custom: number; region: Region | null };
type Input = { tokens: CssToken[]; options: Required<Options> };

/** Was für `url(address)` steht: sie selbst, die lokale URL eines Inline-Bilds oder `none`. */
const image = (
  address: string,
  whole: string,
  { allowRemote, cidUrls, knownUrls }: Required<Options>,
) => {
  const url = parsedUrl(address);
  if (url.startsWith("cid:")) {
    const local = lookup(cidUrls, url.slice(4).replace(/^<|>$/g, ""));
    return { text: local ? `url("${local}")` : "none", blocked: 0 };
  }
  if (isInline(url) || knownUrls.has(url) || (allowRemote && /^https?:/i.test(url)))
    return { text: whole, blocked: 0 };
  return { text: "none", blocked: !allowRemote && isFetched(url) ? 1 : 0 };
};

const emitted = (state: State, { text, blocked }: { text: string; blocked: number }): State => {
  state.out.push(text);
  return { ...state, blocked: state.blocked + blocked };
};

/** Eine übersprungene `url("…")`-Funktion wird an ihrem Ende ersetzt, ein `@import` fällt weg. */
const closed = (state: State, region: Region, end: number, { tokens, options }: Input): State =>
  region.rule
    ? { ...state, region: null }
    : emitted(
        { ...state, region: null },
        image(region.address, joined(tokens, region.start, end), options),
      );

/** Ein Token außerhalb eines übersprungenen Bereichs. */
const read = (state: State, token: CssToken, index: number, input: Input): State => {
  const { tokens, options } = input;
  const open = openAfter(state.open, token);
  const endsValue = (token.text === ";" || token.text === "}") && sizeOf(open) <= state.custom;
  const startsValue = state.custom < 0 && isCustomProperty(tokens, index);
  const custom = startsValue ? sizeOf(open) : endsValue ? -1 : state.custom;
  const next = { ...state, open, custom };
  if (options.rules && !options.allowRemote && isImport(tokens, index)) {
    const region = { rule: true, start: index, depth: 0, address: "" };
    return { ...next, region, blocked: state.blocked + 1 };
  }
  if (token.type === "url") {
    return emitted(
      next,
      token.bad ? { text: "none", blocked: 0 } : image(token.value, token.text, options),
    );
  }
  if (isUrlFunction(token)) {
    return { ...next, region: { rule: false, start: index, depth: 1, address: "" } };
  }
  const fetched =
    token.type === "string" &&
    !options.allowRemote &&
    (custom >= 0 || (open?.fetching ?? false)) &&
    isRemote(parsedUrl(token.value));
  return emitted(next, fetched ? { text: '""', blocked: 1 } : { text: token.text, blocked: 0 });
};

const step = (state: State, token: CssToken, index: number, input: Input): State => {
  if (!state.region) return read(state, token, index, input);
  const region = extended(state.region, token);
  if (region === "last") return closed(state, state.region, index, input);
  // Die schließende Klammer um eine @-Regel gehört nicht mehr zu ihr und wird selbst gelesen.
  if (region === "before") {
    return read(closed(state, state.region, index - 1, input), token, index, input);
  }
  return { ...state, region };
};

/**
 * `url()` keeps what is inside the mail, and http(s) only when remote content is allowed. While
 * blocked, a remote address as a string in a fetching function (`image-set("https://…")`) or
 * in a custom property (`--u: "https://…"`, used as `image-set(var(--u))`) is emptied and
 * `@import` dropped; other strings (`content: "https://…"`) are text and stay.
 */
export const cleanCss = (
  css: string,
  { allowRemote, cidUrls, rules = false, knownUrls = new Set() }: Options,
): { css: string; blocked: number } => {
  const tokens = tokenizeCss(css);
  const input: Input = { tokens, options: { allowRemote, cidUrls, rules, knownUrls } };
  const start: State = { out: [], blocked: 0, open: null, custom: -1, region: null };
  const last = tokens.reduce((state, token, index) => step(state, token, index, input), start);
  // Das Ende der Eingabe schließt, was noch offen ist.
  const end = last.region ? closed(last, last.region, tokens.length - 1, input) : last;
  return { css: end.out.join(""), blocked: end.blocked };
};
