/**
 * Die Farbpunkte von Kategorien und Terminen und in der Farbauswahl der Kalender, dazu der Ring um
 * die gewählte Farbe. Mit erzwungenen Farben (Kontrastdesigns von Windows) entfallen Hintergründe
 * und Schatten.
 * Der Punkt behält dort seine Farbe, auch neben einem Namen, sonst bliebe eine Lücke; statt des
 * Rings zeigt der Rahmen für alles Gewählte (`aria-pressed`, styles.css), welche gilt.
 */
export const COLOR_DOT = "rounded-full forced-color-adjust-none";

export const CHOSEN_COLOR = "ring-2 ring-muted";
