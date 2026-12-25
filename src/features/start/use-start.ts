/**
 * Was die Startseite zeigt, aus den Abfragen, die Glocke, Abzeichen und Navigation ohnehin halten;
 * eigens gefragt wird nur nach den zugewiesenen Mails.
 */
import { useChannels } from "@/chat-core/queries";
import { useMe } from "@/directory/queries";
import { dateKey } from "@/lib/jscalendar";
import type { InboxMail } from "@/lib/notifications";
import {
  mailsBeside,
  mailsBesideAssigned,
  missedCalls,
  newSince,
  startTasks,
  todaysEvents,
  unreadChannels,
} from "@/lib/start-day";
import { START_TILES, type StartTile, shownTiles } from "@/lib/start-tiles";
import { useAllMailboxes, useMailAccountState, useMailboxesUnanswered } from "@/mail-core/accounts";
import { useNotificationFeed, useNow } from "../notifications/feed";
import { usePhone } from "../phone/queries";
import { useTasks } from "../tasks/queries";
import { useAssignedMails } from "./assigned";
import { tileChoice, useLastVisit } from "./settings";
import type { SourceState } from "./tile";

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

export const useStart = () => {
  const now = useNow();
  const me = useMe();
  const visit = useLastVisit(me);
  const choice = tileChoice.use();
  const feed = useNotificationFeed(now);
  const boxes = useMailboxState();
  const phone = usePhone();
  const { tasks, ...taskState } = useTasks();
  const chat = useChannels();
  const assigned = useAssignedMails(!choice.hidden.includes("assigned"));

  const available = START_TILES.filter(
    (id) =>
      (id !== "calls" || (phone.enabled && phone.allowed)) &&
      (id !== "assigned" || assigned.exists),
  );
  const shown = shownTiles(choice, available);
  // Ohne Antwort weiß niemand, ob es hier Telefonie gibt: keine Kachel, aber auch kein „erledigt“.
  const callsUnknown = !choice.hidden.includes("calls") && (phone.isPending || phone.noAnswer);
  const mails = mailsHere(feed.mails, shown.includes("assigned") ? assigned : null, me);
  const mine = startTasks(tasks, me, now);
  const events = todaysEvents(feed.coming, now);
  const calls = missedCalls(phone.calls, now);
  const channels = unreadChannels(chat.channels);

  const states: Record<StartTile, SourceState> = {
    events: feed.eventState,
    mails: either(boxes, feed.mailState),
    tasks: taskState,
    assigned: either(boxes, assigned),
    calls: { isPending: false, noAnswer: false },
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
  return {
    now,
    today: dateKey(now),
    me,
    available,
    shown,
    states,
    events,
    invitations: feed.invitations,
    next: [...feed.coming].sort((a, b) => a.start.getTime() - b.start.getTime())[0],
    mails,
    /** „20+“, wenn es mehr sind als geladen. */
    mailCount: feed.mailState.hasMore ? `${mails.length}+` : mails.length,
    newMails: newSince(mails, visit),
    tasks: mine.list,
    overdue: mine.overdue,
    assigned,
    calls,
    channels,
    online: chat.online,
    /** Alles geladen und nirgends etwas: statt sechs leerer Kacheln steht dann ein Satz da. */
    done:
      !callsUnknown &&
      shown.every((id) => {
        const { isPending, noAnswer } = states[id];
        return counts[id] === 0 && !isPending && !noAnswer;
      }),
  };
};
