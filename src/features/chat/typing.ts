/**
 * Who is writing in which channel, as the live connection reports it. A report holds for a few
 * seconds (the writer repeats it every three); a message of theirs ends it at once.
 */
import { useSyncExternalStore } from "react";
import { createStore } from "@/lib/store";

const HOLD_MS = 6000;

// Je Kanal, bis wann (ms) wer als schreibend gilt.
const typing = createStore<Record<string, Record<string, number>>>({});

const set = (channelId: string, members: Record<string, number>) =>
  typing.set({ ...typing.get(), [channelId]: members });

export const startTyping = (channelId: string, memberId: string, now = Date.now()) => {
  set(channelId, { ...typing.get()[channelId], [memberId]: now + HOLD_MS });
  setTimeout(() => {
    const until = typing.get()[channelId]?.[memberId];
    if (until !== undefined && until <= Date.now()) stopTyping(channelId, memberId);
  }, HOLD_MS + 50);
};

export const stopTyping = (channelId: string, memberId: string) => {
  const members = typing.get()[channelId];
  if (!members?.[memberId]) return;
  const { [memberId]: _gone, ...rest } = members;
  set(channelId, rest);
};

const NOBODY: Record<string, number> = {};

/** The people writing in the channel right now. */
export const useTyping = (channelId: string): string[] =>
  Object.keys(useSyncExternalStore(typing.subscribe, () => typing.get()[channelId] ?? NOBODY));
