/**
 * The live connection to Kontext's server (/api/live, Server-Sent Events): chat messages, typing,
 * read marks, presence, changed tasks, calls and shared data (categories, snippets, Wiedervorlagen,
 * photos, logos) and who reads or answers a shared mail reach the open views at once. The browser reconnects by itself; after a reconnect everything
 * live is fetched again, in case something was missed, and calls, tasks and shared data also after the first
 * connect, as the page may have fetched them before the server listened.
 */
import { type QueryClient, type QueryFilters, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "@/auth/session";
import {
  addMessage,
  CHANNELS_KEY,
  CHAT_KEY,
  type ChannelsData,
  DISCUSSED_KEY,
  setRead,
} from "@/chat-core/queries";
import { heardDeclined } from "@/features/calls/call-store";
import { CALLS_KEY, setCall } from "@/features/calls/queries";
import { startTyping, stopTyping } from "@/features/chat/typing";
import { PHONE_KEY, setPhoneCall, setPhonePeople } from "@/features/phone/queries";
import type { Message } from "@/lib/chat";
import { catchUpReaders, heardReaders } from "@/mail-core/mail-readers";
import type { LiveEvent } from "../../../server/live/hub";

const TASKS_KEY = ["tasks"];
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
 * A change for a list that is being fetched: the fetch may have been answered before the change
 * (a call answered while the page opened) and would overwrite it, so it is fetched anew.
 */
const changeLoaded = (queryClient: QueryClient, key: readonly unknown[], change: () => void) => {
  const loading = queryClient.getQueryData(key) === undefined;
  if (!loading) change();
  if (loading || queryClient.isFetching({ queryKey: key }) > 0) {
    fetchAnew(queryClient, { queryKey: key });
  }
};

export const applyLiveEvent = (queryClient: QueryClient, me: string, event: LiveEvent) => {
  switch (event.type) {
    case "message": {
      const { message } = event;
      addMessage(queryClient, message);
      stopTyping(message.channelId, message.authorId);
      void queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
      // A mail shows where it was discussed and how many answers came since.
      void queryClient.invalidateQueries({ queryKey: DISCUSSED_KEY });
      return;
    }
    case "changed":
      // Edited or deleted: in place, without a notification.
      addMessage(queryClient, event.message);
      void queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
      return;
    case "typing":
      if (event.memberId !== me) startTyping(event.channelId, event.memberId);
      return;
    case "read":
      setRead(queryClient, event.channelId, event.memberId, event.at);
      // Read on another device: the counts here go down too.
      if (event.memberId === me) void queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
      return;
    case "channels":
      void queryClient.invalidateQueries({ queryKey: CHANNELS_KEY });
      return;
    case "presence":
      queryClient.setQueryData<ChannelsData>(CHANNELS_KEY, (data) =>
        data ? { ...data, online: event.online } : data,
      );
      return;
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
      return;
    case "call-declined":
      heardDeclined(event.channelId, event.memberId);
      return;
    case "phone":
      changeLoaded(queryClient, PHONE_KEY, () => setPhoneCall(queryClient, event.call));
      return;
    case "phone-people":
      changeLoaded(queryClient, PHONE_KEY, () => setPhonePeople(queryClient, event));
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
  "phone-people",
];

/** `onMessage` hears every new chat message (for notifications). */
export const useLive = (me: string, onMessage?: (message: Message) => void) => {
  const queryClient = useQueryClient();
  const heard = useRef(onMessage);
  heard.current = onMessage;
  const { data: session } = useSession();
  // The server asks once per connection which mailboxes the person sees (server/live/routes.ts).
  const accounts = Object.keys(session?.accounts ?? {})
    .sort()
    .join();
  const connected = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: other accounts connect anew
  useEffect(() => {
    if (!me || typeof EventSource === "undefined") return;
    // let: Zustand der Verbindung über ihre Ereignisse hinweg bis zum Aufräumen; die offene Quelle.
    let source: EventSource | null = null;
    // let: lebt über die Ereignisse hinweg; der geplante neue Versuch, den das Aufräumen löscht.
    let retry: ReturnType<typeof setTimeout> | undefined;
    // let: lebt über die Ereignisse hinweg; ob die Verbindung zwischendurch weg war.
    let lost = connected.current;
    const connect = () => {
      source = new EventSource("/api/live", { withCredentials: true });
      source.onopen = () => {
        // What happened before the server listened for this page is not in its events: calls,
        // tasks and shared data are fetched once more now that it does.
        fetchAnew(queryClient, { queryKey: CALLS_KEY });
        fetchAnew(queryClient, { queryKey: PHONE_KEY });
        fetchAnew(queryClient, SHARED_DATA);
        fetchAnew(queryClient, { queryKey: TASKS_KEY });
        void catchUpReaders();
        connected.current = true;
        if (!lost) return;
        lost = false;
        void queryClient.invalidateQueries({ queryKey: CHAT_KEY });
      };
      source.onerror = () => {
        lost = true;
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
