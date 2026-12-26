/**
 * Die zuletzt offene Unterhaltung: „Chat“ in der Navigation führt dorthin zurück. Wer am Handy zur
 * Liste zurückgeht, verlässt sie; dann führt „Chat“ zur Liste. Nur im Arbeitsspeicher: Neu laden
 * und Abmelden (das neu lädt) vergessen sie.
 */
import { useEffect } from "react";
import { useChannels } from "@/chat-core/queries";
import { ASSISTANT_ID } from "@/features/assistant/assistant";
import { createStore } from "@/lib/store";

const lastChat = createStore<string | undefined>(undefined);

/** Auf der Chat-Seite: merkt sich, was offen ist, auch dass nichts offen ist. */
export const useRememberChat = (channelId: string | undefined) => {
  useEffect(() => lastChat.set(channelId), [channelId]);
};

/**
 * Was die Navigation einer App mitgibt: beim Chat die zuletzt offene Unterhaltung, solange es sie
 * noch gibt (jemand kann den Kanal inzwischen gelöscht haben).
 */
export const useAppSearch = (): ((to: string) => { channel?: string }) => {
  const last = lastChat.use();
  const { channels } = useChannels();
  const known = last === ASSISTANT_ID || channels.some(({ id }) => id === last);
  return (to) => (to === "/chat" && last && known ? { channel: last } : {});
};
