/**
 * Der Inhalt der Suche über alles. Das Feld steht gleich da und behält, was man tippt; nur woher die
 * Treffer kommen (hit-source.ts), lädt der erste Aufruf nach. Es bleibt dabei dasselbe Feld: Ein
 * neues verlöre den Fokus, und iOS öffnet die Tastatur nur für einen Fokus gleich beim Antippen.
 */
import { lazy, Suspense, useState } from "react";
import type { Found, Hit } from "./hit";
import { SearchList } from "./search-list";

const HitSource = lazy(() =>
  import("./hit-source").then((module) => ({ default: module.HitSource })),
);

const LOADING: Found = { groups: [], searching: true, unanswered: [] };

export const SearchPanel = (actions: { onPick: (hit: Hit) => void; onClose: () => void }) => {
  const [text, setText] = useState("");
  const [found, setFound] = useState(LOADING);
  return (
    <>
      <SearchList text={text} onText={setText} {...found} {...actions} />
      <Suspense fallback={null}>
        <HitSource text={text} onFound={setFound} />
      </Suspense>
    </>
  );
};
