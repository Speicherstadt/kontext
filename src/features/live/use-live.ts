/**
 * The live connection to Kontext's server (/api/live, Server-Sent Events): chat messages, typing,
 * read marks, presence, changed tasks, calls and shared data (categories, snippets, Wiedervorlagen,
 * photos, logos) and who reads or answers a shared mail reach the open views at once. The browser reconnects by itself. After every connect, also
 * the first, everything live is fetched again: something may have happened while there was no connection, or
 * after the page fetched it and before the server listened. After a drop, the app also looks for a new version:
 * the server may have restarted for an update.
 */
import { type QueryClient, type QueryFilters, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "@/auth/session";
import {
  addMessage,
  CHANNELS_KEY,
  CHAT_KEY,
  DISCUSSED_KEY,
  messagesKey,
  setRead,
  threadKey,
} from "@/chat-core/queries";
import { heardDeclined } from "@/features/calls/call-store";
import { CALLS_KEY, setCall } from "@/features/calls/queries";
import { startTyping, stopTyping } from "@/features/chat/typing";
import { PHONE_KEY, setPhoneCall } from "@/features/phone/queries";
import { PRESENCE_KEY, setPeople } from "@/features/presence/queries";
import type { Message } from "@/lib/chat";
import { catchUpReaders, heardReaders } from "@/mail-core/mail-readers";
import { liveReconnected } from "@/pwa/watch-for-updates";
import type { LiveEvent } from "../../../server/live/hub";

const TASKS_KEY = ["tasks"];
/** The members' keys of confidential channels (features/chat/confidential.tsx). */
const MEMBER_KEYS = [...CHAT_KEY, "keys"];
/** Everything else of the chat. */
const CHAT: QueryFilters = {
  queryKey: CHAT_KEY,
  predicate: ({ queryKey }) => queryKey[1] !== MEMBER_KEYS[1],
};
/** Shared data asked for as a whole, by the event that tells of it; Wiedervorlagen go by account. */
const WHOLE = {
  categories: ["categories"],
  snippets: ["snippets"],
  photos: ["photos"],
  logos: ["logos"],
};
/** Everything the shared-data events tell of (server/live/shared-data.ts). */
const SHARED_DATA: QueryFilters = {
  predicate: ({ queryKey }) => String(queryKey[0]) in WHOLE || queryKey[1] === "snoozes",
};
/** When the server refused the connection (signed out, restarting): try again after this. */
const RETRY_MS = 10_000;

/**
 * Fetched anew, from now on. A running fetch is cancelled first: without data yet, TanStack
 * Query would join it, and its answer may be older than what is known now. Data being saved (a
 * mutation under the same key) shows what was entered and is fetched anew once saved, not before.
 */
const fetchAnew = (queryClient: QueryClient, queries: QueryFilters) => {
  const settled: QueryFilters = {
    ...queries,
    predicate: (query) =>
      (queries.predicate?.(query) ?? true) &&
      queryClient.isMutating({ mutationKey: query.queryKey }) === 0,
  };
  void queryClient.cancelQueries(settled).then(() => queryClient.invalidateQueries(settled));
};

/**
 * After a change to a list: a fetch under way may have been answered before the change (a call
 * answered while the page opened) and would overwrite it, so it is fetched anew.
 */
const keepChange = (queryClient: QueryClient, key: readonly unknown[]) => {
  const loading = queryClient.getQueryData(key) === undefined;
  if (loading || queryClient.isFetching({ queryKey: key }) > 0) {
    fetchAnew(queryClient, { queryKey: key });
  }
};

/** Into the views that show it: its channel, its thread. */
const heardMessage = (queryClient: QueryClient, message: Message) => {
  addMessage(queryClient, message);
  keepChange(queryClient, messagesKey(message.channelId));
  keepChange(queryClient, threadKey(message.parentId ?? message.id));
};

export const applyLiveEvent = (queryClient: QueryClient, me: string, event: LiveEvent) => {
  switch (event.type) {
    case "message": {
      const { message } = event;
      heardMessage(queryClient, message);
      stopTyping(message.channelId, message.authorId);
      fetchAnew(queryClient, { queryKey: CHANNELS_KEY });
      // A mail shows where it was discussed and how many answers came since.
      void queryClient.invalidateQueries({ queryKey: DISCUSSED_KEY });
      return;
    }
    case "changed":
      // Edited or deleted: in place, without a notification.
      heardMessage(queryClient, event.message);
      fetchAnew(queryClient, { queryKey: CHANNELS_KEY });
      return;
    case "typing":
      if (event.memberId !== me) startTyping(event.channelId, event.memberId);
      return;
    case "read":
      setRead(queryClient, event.channelId, event.memberId, event.at);
      // Read on another device: the counts here go down too.
      if (event.memberId === me) fetchAnew(queryClient, { queryKey: CHANNELS_KEY });
      return;
    case "channels":
      fetchAnew(queryClient, { queryKey: CHANNELS_KEY });
      return;
    case "presence":
      setPeople(queryClient, { online: event.online });
      keepChange(queryClient, PRESENCE_KEY);
      return;
    case "people": {
      const { type: _, ...people } = event;
      setPeople(queryClient, people);
      keepChange(queryClient, PRESENCE_KEY);
      return;
    }
    case "tasks":
      void queryClient.invalidateQueries({ queryKey: TASKS_KEY });
      return;
    case "categories":
    case "snippets":
    case "photos":
    case "logos":
      fetchAnew(queryClient, { queryKey: WHOLE[event.type] });
      return;
    case "snoozes":
      fetchAnew(queryClient, { queryKey: [event.accountId, "snoozes"] });
      return;
    case "mail-readers":
      heardReaders({ [event.accountId]: { seq: event.seq, readers: event.readers } });
      return;
    case "call":
      setCall(queryClient, event.channelId, event.call);
      keepChange(queryClient, CALLS_KEY);
      return;
    case "call-declined":
      heardDeclined(event.channelId, event.memberId);
      return;
    case "phone":
      setPhoneCall(queryClient, event.call);
      keepChange(queryClient, PHONE_KEY);
      return;
  }
};

const EVENT_TYPES: LiveEvent["type"][] = [
  "message",
  "changed",
  "typing",
  "read",
  "channels",
  "presence",
  "people",
  "tasks",
  "categories",
  "snippets",
  "snoozes",
  "photos",
  "logos",
  "mail-readers",
  "call",
  "call-declined",
  "phone",
];

/** `onMessage` hears every new chat message (for notifications). */
export const useLive = (me: string, onMessage?: (message: Message) => void) => {
  const queryClient = useQueryClient();
  const heard = useRef(onMessage);
  heard.current = onMessage;
  // Über den Wechsel der Konten hinweg: Der baut neu auf, ohne dass die Verbindung abgebrochen ist.
  const connection = useRef<"new" | "open" | "lost">("new");
  const { data: session } = useSession();
  // The server asks once per connection which mailboxes the person sees (server/live/routes.ts).
  const accounts = Object.keys(session?.accounts ?? {})
    .sort()
    .join();

  // biome-ignore lint/correctness/useExhaustiveDependencies: other accounts connect anew
  useEffect(() => {
    if (!me || typeof EventSource === "undefined") return;
    // let: Zustand der Verbindung über ihre Ereignisse hinweg bis zum Aufräumen; die offene Quelle.
    let source: EventSource | null = null;
    // let: lebt über die Ereignisse hinweg; der geplante neue Versuch, den das Aufräumen löscht.
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      source = new EventSource("/api/live", { withCredentials: true });
      source.onopen = () => {
        // What happened before the server listened for this page is not in its events: everything
        // they tell of is fetched once more now that it does.
        fetchAnew(queryClient, CHAT);
        // Not cancelled: a confidential message being sent may be waiting for them.
        void queryClient.invalidateQueries({ queryKey: MEMBER_KEYS });
        fetchAnew(queryClient, { queryKey: CALLS_KEY });
        fetchAnew(queryClient, { queryKey: PHONE_KEY });
        fetchAnew(queryClient, { queryKey: PRESENCE_KEY });
        fetchAnew(queryClient, SHARED_DATA);
        fetchAnew(queryClient, { queryKey: TASKS_KEY });
        void catchUpReaders();
        if (connection.current === "lost") liveReconnected();
        connection.current = "open";
      };
      source.onerror = () => {
        if (connection.current === "open") connection.current = "lost";
        // A refused connection is not retried by the browser; a dropped one is.
        if (source?.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
      };
      for (const type of EVENT_TYPES) {
        source.addEventListener(type, (raw) => {
          const event = JSON.parse((raw as MessageEvent<string>).data) as LiveEvent;
          applyLiveEvent(queryClient, me, event);
          if (event.type === "message") heard.current?.(event.message);
        });
      }
    };
    connect();
    return () => {
      clearTimeout(retry);
      source?.close();
    };
  }, [me, accounts, queryClient]);
};
