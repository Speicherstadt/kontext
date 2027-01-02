/**
 * Ob die Übersicht der Tastaturkürzel offen ist (components/shortcuts-dialog.tsx). Hier, damit ein
 * Bereich sie öffnen kann; gezeigt wird sie von der Shell.
 */
import { createStore } from "@/lib/store";

const help = createStore(false);

export const useHelpOpen = help.use;
export const openHelp = () => help.set(true);
export const closeHelp = () => help.set(false);
