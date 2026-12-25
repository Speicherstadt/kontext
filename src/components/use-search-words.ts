/**
 * Der Suchtext eines Bereichs (Kalender, Kontakte, Aufgaben). „Alle Treffer in …“ aus der Suche über
 * alles gibt ihn als `?q=` mit; danach gehört er dem Feld und verschwindet aus der Adresse, sonst
 * käme er beim Zurückgehen wieder, und derselbe Text ließe sich kein zweites Mal übergeben.
 */
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const useSearchWords = (q: string | undefined) => {
  const navigate = useNavigate();
  const [words, setWords] = useState(q ?? "");
  useEffect(() => {
    if (q === undefined) return;
    setWords(q);
    void navigate({ to: ".", search: (prev) => ({ ...prev, q: undefined }), replace: true });
  }, [q, navigate]);
  return [words, setWords] as const;
};
