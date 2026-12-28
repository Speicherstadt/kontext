/**
 * Die eigenen Emojis zuerst, für jede Stelle, an der man eins wählt: die Schnellreihe und die
 * häufigsten für die Auswahl aller (server/chat/emoji-ranking.ts). Der Server leitet sie aus den
 * eigenen Reaktionen ab, darum gilt auf jedem Gerät dieselbe Reihe.
 */
import { type QueryClient, queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { type EmojiRanking, QUICK_REACTIONS } from "@/lib/emoji-ranking";
import { send } from "./queries";

const UNUSED: EmojiRanking = { quick: QUICK_REACTIONS, frequent: [] };

const rankingQuery = queryOptions({
  queryKey: ["chat", "emojis"],
  // Ein älterer Server kennt die Route nicht und antwortet mit der Seite der App: Dann fehlt alles.
  queryFn: async () => ({
    ...UNUSED,
    ...(await send<Partial<EmojiRanking>>("GET", "/emojis")),
  }),
});

/** Lädt die Reihe schon mit der Seite, damit sie beim ersten Öffnen dasteht. */
export const usePreloadEmojiRanking = () => {
  useQuery(rankingQuery);
};

/**
 * Bleibt, wie sie beim Einhängen war: Unter dem Zeiger springt nichts um. Deshalb in einem Bauteil
 * aufrufen, das mit dem Menü oder der Auswahl kommt und geht.
 */
export const useEmojiRanking = (): EmojiRanking => {
  const { data = UNUSED } = useQuery(rankingQuery);
  const [ranking] = useState(data);
  return ranking;
};

/** Nach einer Reaktion: Beim nächsten Öffnen zählt sie mit. */
export const refreshEmojiRanking = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: rankingQuery.queryKey });
