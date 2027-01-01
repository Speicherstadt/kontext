/**
 * HTML von außen (Mails, Einladungen) zu Text, ohne DOM. Ein Regex, der von jeder öffnenden Klammer
 * aus das Ende sucht, durchläuft bei fehlendem Ende jedes Mal den ganzen Rest: Eine einzige
 * präparierte Mail hielte den Server minutenlang an. Hier wird erst nachgesehen, ob es ein Ende gibt.
 */

/** Ersetzt Tags, die `tag` beschreibt; hinter dem letzten „>“ endet keins mehr. */
export const replaceTags = (html: string, tag: RegExp, by: string): string => {
  const end = html.lastIndexOf(">") + 1;
  return html.slice(0, end).replace(tag, by) + html.slice(end);
};

const endOfBlock = (html: string, tag: string, from: number): number => {
  const close = new RegExp(`</${tag}>`, "gi");
  close.lastIndex = from;
  close.exec(html);
  return close.lastIndex;
};

/** Ohne `head`, `style` und `script` samt Inhalt; ein Block ohne Ende bleibt stehen. */
export const withoutHidden = (html: string): string => {
  const lastClose = new Map<string, number>();
  for (const close of html.matchAll(/<\/(head|style|script)>/gi))
    lastClose.set(close[1]!.toLowerCase(), close.index);
  const hidden: { start: number; end: number }[] = [];
  for (const { 1: name = "", index: start } of html.matchAll(/<(head|style|script)/gi)) {
    const tag = name.toLowerCase();
    const inside = start < (hidden.at(-1)?.end ?? 0);
    if (!inside && start < (lastClose.get(tag) ?? 0))
      hidden.push({ start, end: endOfBlock(html, tag, start) });
  }
  const visible = hidden.map(({ start }, i) => html.slice(hidden[i - 1]?.end ?? 0, start));
  return visible.join("") + html.slice(hidden.at(-1)?.end ?? 0);
};
