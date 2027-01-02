/**
 * Was die Startseite zeigt, aus den Abfragen, die Glocke, Abzeichen und Navigation ohnehin halten;
 * eigens gefragt wird nur nach den zugewiesenen Mails.
 */
import { useState } from "react";
import { useChannels } from "@/chat-core/queries";
import { useMe, usePeople, usePrincipals } from "@/directory/queries";
import { dateKey } from "@/lib/jscalendar";
import type { InboxMail } from "@/lib/notifications";
import {
  mailsBeside,
  mailsBesideAssigned,
  missedCalls,
  newSince,
  nextEvent,
  startTasks,
  todaysEvents,
  unreadChannels,
} from "@/lib/start-day";
import {
  expectedRows,
  START_TILES,
  type StartTile,
  shownTiles,
  TILE_ROWS,
  type TileRows,
} from "@/lib/start-tiles";
import { useAllMailboxes, useMailAccountState, useMailboxesUnanswered } from "@/mail-core/accounts";
import { useNotificationFeed, useNow } from "../notifications/feed";
import { usePhone } from "../phone/queries";
import { useTasks } from "../tasks/queries";
import { useAssignedMails } from "./assigned";
import { tileChoice, tileRows, useKeepRows, useLastVisit } from "./settings";
import type { SourceState, TileState } from "./tile";

export type StartData = ReturnType<typeof useStart>;

/** Ob die Postfächer und ihre Ordner da sind; vorher ist „keine neuen Mails“ keine Aussage. */
const useMailboxState = (): SourceState => {
  const { ready } = useMailAccountState();
  const mailboxes = useAllMailboxes();
  const loaded = ready && Object.values(mailboxes).every((list) => list !== undefined);
  return { isPending: !loaded, noAnswer: useMailboxesUnanswered() };
};

const either = (a: SourceState, b: SourceState): SourceState => ({
  isPending: a.isPending || b.isPending,
  noAnswer: a.noAnswer || b.noAnswer,
});

/**
 * Ohne Sitzung gibt es noch keine Kalender, die antworten könnten, und niemand weiß, welche Aufgaben
 * die eigenen sind: Das ist kein leerer Tag.
 */
const afterSession = (me: string, state: SourceState): SourceState =>
  either({ isPending: !me, noAnswer: false }, state);

/**
 * „Neue Mails“ ohne die unter „Mir zugewiesen“. Fehlt diese Kachel (null) oder die Antwort eines
 * Postfachs darin, bleibt eine Mail hier, die dort nicht steht: Sonst stünde sie nirgends.
 */
const mailsHere = (
  mails: InboxMail[],
  assigned: Pick<ReturnType<typeof useAssignedMails>, "mails" | "noAnswer"> | null,
  me: string,
): InboxMail[] => {
  if (!assigned) return mails;
  return assigned.noAnswer ? mailsBeside(mails, assigned.mails) : mailsBesideAssigned(mails, me);
};

/** Wie viele Zeilen jede Kachel hat; solange eine Quelle nicht geantwortet hat, das von zuletzt. */
const rowsNow = (
  before: TileRows,
  available: readonly StartTile[],
  sources: Record<StartTile, SourceState>,
  counts: Record<StartTile, number>,
): TileRows =>
  Object.fromEntries(
    START_TILES.flatMap((id) => {
      const answered = !sources[id].isPending && !sources[id].noAnswer;
      if (answered) return available.includes(id) ? [[id, Math.min(counts[id], TILE_ROWS)]] : [];
      return before[id] === undefined ? [] : [[id, before[id]]];
    }),
  );

export const useStart = () => {
  const now = useNow();
  const me = useMe();
  const people = usePeople();
  const { isLoading: peopleLoading } = usePrincipals();
  const visit = useLastVisit(me);
  const choice = tileChoice.use();
  const feed = useNotificationFeed(now);
  const boxes = useMailboxState();
  const phone = usePhone();
  const { tasks, ...taskState } = useTasks();
  const chat = useChannels();
  const assigned = useAssignedMails(!choice.hidden.includes("assigned"));

  const { ready } = useMailAccountState();
  // Einmal je Besuch gelesen: Der Platzhalter ändert sich nicht, während die Seite sich füllt.
  const [before] = useState(tileRows.get);
  // Ob es diese beiden hier gibt, sagt erst die Antwort. Gab es sie zuletzt, halten sie so lange
  // ihren Platz, statt die Kacheln unter sich nachträglich zu verschieben.
  const here: Partial<Record<StartTile, boolean>> = {
    calls:
      phone.isPending && !phone.noAnswer
        ? before.calls !== undefined
        : phone.enabled && phone.allowed,
    assigned: assigned.exists || (!ready && before.assigned !== undefined),
  };
  const available = START_TILES.filter((id) => here[id] !== false);
  const shown = shownTiles(choice, available);
  // Ohne Antwort weiß niemand, ob es hier Telefonie gibt: keine Kachel, aber auch kein „erledigt“.
  const callsUnknown = !choice.hidden.includes("calls") && (phone.isPending || phone.noAnswer);
  const mails = mailsHere(feed.mails, shown.includes("assigned") ? assigned : null, me);
  const mine = startTasks(tasks, me, now);
  const events = todaysEvents(feed.coming, now);
  const next = nextEvent(feed.coming, now);
  const calls = missedCalls(phone.calls, now);
  const channels = unreadChannels(chat.channels);

  const sources: Record<StartTile, SourceState> = {
    events: afterSession(me, feed.eventState),
    mails: either(boxes, feed.mailState),
    tasks: afterSession(me, taskState),
    assigned: either(boxes, assigned),
    calls: { isPending: phone.isPending, noAnswer: phone.noAnswer },
    chat: chat,
  };
  const counts: Record<StartTile, number> = {
    events: events.length + feed.invitations.length,
    mails: mails.length,
    tasks: mine.list.length,
    assigned: assigned.total,
    calls: calls.length,
    chat: channels.length,
  };
  useKeepRows(
    // Der nächste Termin nimmt eine Zeile ein, ist aber nichts, was heute ansteht.
    rowsNow(before, available, sources, { ...counts, events: counts.events + (next ? 1 : 0) }),
    !shown.some((id) => sources[id].isPending),
  );
  const stateOf = (id: StartTile): TileState => ({
    ...sources[id],
    expected: expectedRows(before, id),
  });
  return {
    now,
    today: dateKey(now),
    me,
    people,
    /** Ob noch offen ist, wie die Person heißt. */
    nameLoading: !me || peopleLoading,
    available,
    shown,
    stateOf,
    events,
    invitations: feed.invitations,
    next,
    mails,
    /** „20+“, wenn es mehr sind als geladen; „0+“ hieße nichts. */
    mailCount: mails.length && feed.mailState.hasMore ? `${mails.length}+` : mails.length,
    newMails: newSince(mails, visit),
    tasks: mine.list,
    overdue: mine.overdue,
    assigned,
    calls,
    channels,
    online: chat.online,
    /** Ob noch etwas aussteht, das mitzählt; was nicht antwortet, steht nicht mehr aus. */
    loading:
      shown.some((id) => sources[id].isPending && !sources[id].noAnswer) ||
      (!choice.hidden.includes("calls") && phone.isPending && !phone.noAnswer),
    /** Alles geladen und in keiner gezeigten Kachel etwas. */
    done:
      shown.length > 0 &&
      !callsUnknown &&
      shown.every((id) => {
        const { isPending, noAnswer } = sources[id];
        return counts[id] === 0 && !isPending && !noAnswer;
      }),
  };
};
