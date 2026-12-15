/**
 * WCAG contrast of the design tokens in src/styles.css, for the tests that keep text readable
 * (4.5:1) on the surfaces and tints it sits on.
 */
type Rgb = [number, number, number];

const tokensOf = (css: string, selector: string) => {
  const block = css.split(`${selector} {`)[1]?.split("}")[0] ?? "";
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((match) => [match[1]!, match[2]!]),
  );
};

/** The colour tokens of both themes; dark falls back to light where it sets none. */
export const themeTokens = (styles: string) => {
  const css = styles.replace(/\/\*[\s\S]*?\*\//g, "");
  const light = tokensOf(css, ":root");
  return { light, dark: { ...light, ...tokensOf(css, ":root.dark") } };
};

export const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** `top` with `alpha` over `below`, like Tailwind's `bg-x/10`. */
export const over = (top: Rgb, below: Rgb, alpha: number): Rgb =>
  top.map((value, i) => value * alpha + below[i]! * (1 - alpha)) as Rgb;

const luminance = (color: Rgb) => {
  const [r, g, b] = color.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

export const contrast = (a: Rgb, b: Rgb) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
};
