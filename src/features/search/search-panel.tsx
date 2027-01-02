/**
 * Der Inhalt der Suche über alles. Das Feld steht gleich da und behält, was man tippt; nur woher die
 * Treffer kommen (hit-source.ts), lädt der erste Aufruf nach. Es bleibt dabei dasselbe Feld: Ein
 * neues verlöre den Fokus, und iOS öffnet die Tastatur nur für einen Fokus gleich beim Antippen.
 */
import { lazy, Suspense, useState } from "react";
import { useAreas } from "./areas";
import type { Found, Hit } from "./hit";
import { SearchList } from "./search-list";

const HitSource = lazy(() =>
  import("./hit-source").then((module) => ({ default: module.HitSource })),
);

/** Bis die Treffer da sind: die Bereiche, damit die Liste nicht erst leer aufgeht. */
const useLoading = (text: string): Found => {
  const areas = useAreas(text.trim());
  return { groups: areas.hits.length ? [areas] : [], searching: true, unanswered: [] };
};

export const SearchPanel = (actions: { onPick: (hit: Hit) => void; onClose: () => void }) => {
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found>();
  const loading = useLoading(text);
  return (
    <>
      <SearchList text={text} onText={setText} {...(found ?? loading)} {...actions} />
      <Suspense fallback={null}>
        <HitSource text={text} onFound={setFound} />
      </Suspense>
    </>
  );
};
