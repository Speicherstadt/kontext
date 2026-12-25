/**
 * The entries of the bell: new mail in all inboxes (own and shared), invitations waiting for an
 * answer, the rest of today's appointments, tasks given to me lately and those due today or
 * before. Besides, the coming appointments whose reminders the device shows. All from the server's state, refreshed by push like every other view, so reading a
 * mail on the phone clears it here too.
 */

import { useQueries } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useClient } from "@/auth/auth";
import { useMe } from "@/directory/queries";
import { queryEmails } from "@/jmap/mail";
import {
  addDays,
  type CalendarEvent,
  dateKey,
  eventKey,
  eventTimes,
  isInstance,
} from "@/lib/jscalendar";
import { type InboxMail, isRecent, newMails, restOfToday } from "@/lib/notifications";
import { gaveNoAnswer } from "@/lib/query-answer";
import { assignedToMe, dueTasks } from "@/lib/task-context";
import { useInboxes } from "@/mail-core/accounts";
import { isInvitation, useEvents, useMyAddresses } from "../calendar/queries";
import { useTasks } from "../tasks/queries";

export type FeedEvent = {
  key: string;
  title: string;
  start: Date;
  end: Date;
  event: CalendarEvent;
};

const asFeedEvent = (event: CalendarEvent): FeedEvent => {
  const { start, end } = eventTimes(event);
  return { key: eventKey(event), title: event.title ?? "", start, end, event };
};

/** Was noch läuft oder kommt, das nächste zuerst. */
const running = (events: CalendarEvent[], now: Date): FeedEvent[] =>
  events
    .map(asFeedEvent)
    .filter((event) => event.end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

/**
 * Eine Serie ist eine Einladung, gezeigt an ihrem nächsten offenen Termin; ihr Schlüssel bleibt
 * derselbe, wenn der vorbei ist. Sonst füllte sie die Liste mit gleichen Zeilen.
 */
const oncePerSeries = (invitations: FeedEvent[]): FeedEvent[] => {
  const keyed = invitations.map((item) =>
    isInstance(item.event)
      ? { ...item, key: `${item.event.accountId ?? ""}/${item.event.baseEventId}` }
      : item,
  );
  return keyed.filter(({ key }, index) => keyed.findIndex((item) => item.key === key) === index);
};

/** A minute is fine enough for "today" and for reminders. */
export const useNow = (): Date => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
};

/** So viele neue Mails je Posteingang; darüber ist „20+“ alles, was man wissen muss. */
const NEW_MAIL_LIMIT = 20;

export const useNotificationFeed = (now: Date) => {
  const client = useClient();
  const inboxes = useInboxes();
  const unread = useQueries({
    queries: inboxes.map(({ account, mailbox }) => ({
      // Under the account's "emails" key, so moving or reading a mail refreshes it.
      queryKey: [account.id, "emails", "unread-inbox", mailbox.id],
      queryFn: () =>
        queryEmails(
          client,
          account.id,
          { mailboxId: mailbox.id, unreadOnly: true },
          0,
          NEW_MAIL_LIMIT,
        ),
    })),
  });
  const mails: InboxMail[] = newMails(
    inboxes.flatMap(({ account }, index) =>
      (unread[index]?.data?.emails ?? []).map((email) => ({
        accountId: account.id,
        label: account.isPersonal ? "" : account.name,
        email,
      })),
    ),
    now,
  );

  const today = dateKey(now);
  const eventsResult = useEvents(today, addDays(today, 60));
  const { data: events, calendars } = eventsResult;
  const mine = useMyAddresses();
  const open = running(
    events.filter((event) => isInvitation(calendars, event, mine)),
    now,
  );
  const invitations = oncePerSeries(open);
  const invited = new Set(open.map((event) => event.key));
  // Ein abgesagter Termin findet nicht statt: Er steht nicht unter heute, und nichts erinnert an ihn.
  const coming = events
    .filter((event) => event.status !== "cancelled" && !invited.has(eventKey(event)))
    .map(asFeedEvent)
    .filter((event) => event.end > now);
  const appointments = restOfToday(coming, now, today);

  const me = useMe();
  const { tasks } = useTasks();
  const assigned = assignedToMe(tasks, me, now);
  const given = new Set(assigned.map((task) => task.id));
  const due = dueTasks(tasks, me, today).filter((task) => !given.has(task.id));
  return {
    mails,
    invitations,
    appointments,
    coming,
    assigned,
    due,
    /** Für die Startseite: ob Mails und Termine noch laden, fehlen oder mehr sind als geladen. */
    mailState: {
      isPending: unread.some((result) => result.isPending),
      noAnswer: unread.some(gaveNoAnswer),
      // Die neuesten zuerst: Ist die letzte geladene schon alt, folgt keine neue mehr.
      hasMore: unread.some(({ data }) => {
        const last = data?.emails[NEW_MAIL_LIMIT - 1];
        return last !== undefined && isRecent(last, now);
      }),
    },
    eventState: { isPending: eventsResult.isPending, noAnswer: eventsResult.noAnswer },
  };
};
