/**
 * Die Farbauswahl von Kategorien und Kalendern: ein Punkt je Farbe, ein Ring um die gewählte.
 * Mit erzwungenen Farben (Kontrastdesigns von Windows) entfallen Hintergründe und Schatten. Der
 * Punkt behält dort seine Farbe, denn um sie geht es bei der Wahl; ein Rahmen ersetzt den Ring,
 * in Textfarbe, damit er sich vom Tastaturfokus abhebt.
 */
export const COLOR_DOT = "rounded-full forced-color-adjust-none";

export const CHOSEN_COLOR =
  "ring-2 ring-muted forced-colors:border-2 forced-colors:border-[CanvasText]";
