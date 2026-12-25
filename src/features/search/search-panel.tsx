/** Der Inhalt der Suche über alles; kommt als eigenes Paket erst beim Öffnen (global-search.tsx). */
import { useState } from "react";
import type { Hit } from "./hit";
import { useHits } from "./hits";
import { SearchList } from "./search-list";

export const SearchPanel = (actions: { onPick: (hit: Hit) => void; onClose: () => void }) => {
  const [text, setText] = useState("");
  return <SearchList text={text} onText={setText} {...useHits(text)} {...actions} />;
};
