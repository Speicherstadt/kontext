/**
 * Woher die Treffer kommen: reicht sie an das Feld in search-panel.tsx weiter und zeigt selbst nichts.
 * Mit `memo`, damit das Weiterreichen nicht neu suchen lässt.
 */
import { memo, useEffect } from "react";
import type { Found } from "./hit";
import { useHits } from "./hits";

type Props = { text: string; onFound: (found: Found) => void };

export const HitSource = memo(({ text, onFound }: Props) => {
  const found = useHits(text);
  useEffect(() => onFound(found), [found, onFound]);
  return null;
});
