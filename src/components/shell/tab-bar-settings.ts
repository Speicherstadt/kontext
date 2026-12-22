/**
 * The apps chosen for the phone's tab bar, per device (like the colour scheme): a list of paths,
 * or null for the default. Storage may be missing or hold something stale; `tabBarModules`
 * (lib/tab-bar.ts) keeps only what is there.
 */
import { storedValue } from "@/lib/stored-value";

const parse = (raw: string | null): string[] | null => {
  const value = JSON.parse(raw ?? "null");
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : null;
};

const choice = storedValue("kontext.tabbar", {
  parse,
  format: (tabs) => (tabs === null ? null : JSON.stringify(tabs)),
});

/** Keeps the choice; null goes back to the default. */
export const setTabChoice = (tabs: readonly string[] | null) =>
  choice.set(tabs === null ? null : [...tabs]);

export const useTabChoice = choice.use;
