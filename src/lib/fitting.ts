/** Wie viele gleich breite Knöpfe in eine Zeile passen, die nicht umbrechen darf (selection-bar.tsx). */

type Row = {
  /** Breite der Zeile, eines Knopfs und der Lücke dazwischen, in derselben Einheit. */
  width: number;
  item: number;
  gap: number;
  count: number;
  /** „…“ steht ohnehin da, weil es noch anderes enthält. */
  menu: boolean;
};

/** Die Zahl der sichtbaren Knöpfe; der Rest gehört in „…“, für das dann ein Platz frei bleibt. */
export const fitting = ({ width, item, gap, count, menu }: Row): number => {
  const places = Math.floor((width + gap) / (item + gap));
  return !menu && count <= places ? count : Math.min(count, Math.max(0, places - 1));
};
