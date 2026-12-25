/** Ob ein Text jedes der Wörter enthält, in beliebiger Reihenfolge und Schreibung. */
export const containsWords = (text: string, words: string): boolean => {
  const lower = text.toLocaleLowerCase("de");
  return words
    .trim()
    .toLocaleLowerCase("de")
    .split(/\s+/)
    .every((word) => lower.includes(word));
};
