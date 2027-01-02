import "@testing-library/dom";
import { overwriteGetLocale } from "@/paraglide/runtime";

// The tests check German texts and formats; jsdom's browser language is English.
overwriteGetLocale(() => "de");

// jsdom misst nichts und hat keinen ResizeObserver (dialog.tsx). Ein Test, der die Maße braucht, setzt
// einen eigenen mit `vi.stubGlobal`.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
