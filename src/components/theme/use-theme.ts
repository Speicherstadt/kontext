/** The theme for the whole app: the stored choice, the device setting, and the class on <html>. */
import { useEffect, useSyncExternalStore } from "react";
import { storedValue } from "@/lib/stored-value";
import { parseTheme, resolveTheme, THEME_KEY, type ThemeChoice } from "@/lib/theme";

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

const choice = storedValue<ThemeChoice>(THEME_KEY, {
  parse: parseTheme,
  format: (value) => (value === "system" ? null : value),
});

export const setThemeChoice = choice.set;

const subscribe = (listener: () => void) => {
  const unsubscribe = choice.subscribe(listener);
  const query = media();
  query.addEventListener("change", listener);
  return () => {
    unsubscribe();
    query.removeEventListener("change", listener);
  };
};

/** The user's choice and what is shown now. */
export const useTheme = () => {
  const current = useSyncExternalStore(subscribe, choice.get);
  const systemDark = useSyncExternalStore(subscribe, () => media().matches);
  return { choice: current, theme: resolveTheme(current, systemDark) };
};

/** Keeps the class on <html> in step; mounted once at the root. */
export const useApplyTheme = (): void => {
  const { theme } = useTheme();
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme === "light");
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
      meta.content = theme === "dark" ? "#09090b" : "#ffffff";
  }, [theme]);
};
