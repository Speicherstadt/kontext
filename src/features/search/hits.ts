/**
 * Die Treffer der Suche über alles, nach Bereich. Jeder Bereich sucht wie in seiner eigenen Ansicht,
 * mit denselben Abfragen und Rechten; hier kommen nur wenige je Bereich an.
 */
import { useNavigate } from "@tanstack/react-router";
import {
  CalendarDays,
  ListChecks,
  Mail,
  Search,
  Settings,
  ShieldUser,
  User,
  Users,
} from "lucide-react";
import { useAdminNav, usePhoneApps } from "@/components/shell/nav-items";
import { useSettled } from "@/components/use-settled";
import { useContacts, useContactsAccountId } from "@/contacts-core/queries";
import { usePeople } from "@/directory/queries";
import { eventSearch, useEventSearch } from "@/features/calendar/queries";
import { useMailHits } from "@/features/mail/search-hits";
import { useVisibleSections } from "@/features/settings/section-list";
import { sectionTarget } from "@/features/settings/sections";
import type { SettingsEntry } from "@/features/settings/settings-groups";
import { useStatusLabel, useTasks } from "@/features/tasks/queries";
import { containsWords } from "@/lib/contains-words";
import { displayName, listDate } from "@/lib/format";
import { isGroup } from "@/lib/groups";
import {
  dateKey,
  eventKey,
  eventTimes,
  eventTitle,
  locationName,
  toLocal,
  ZONE,
} from "@/lib/jscalendar";
import { company, fullName, matchesSearch, primaryEmail, sortKey } from "@/lib/jscontact";
import { LOCALE } from "@/lib/locale";
import { dueLabel, taskMatches } from "@/lib/tasks";
import { shownSubject } from "@/mail-core/opened-mails";
import { m } from "@/paraglide/messages";
import type { Found, Group, Hit } from "./hit";
import { settingHits } from "./setting-hits";

/** Treffer je Bereich; die übrigen zeigt er selbst. */
const LIMIT = 5;
/** Ab so vielen Buchstaben, wie in den Suchen der Bereiche. */
const MIN_LETTERS = 2;
/** So lange nach dem letzten Buchstaben fragt die Suche den Server. */
const TYPING_MS = 250;

type Source = { group: Group; searching: boolean; noAnswer: boolean };

const joined = (parts: (string | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Die ersten Treffer und, wenn es mehr gibt, der Weg zu allen. */
const limited = (hits: Hit[], total: number, area: string, openAll: Hit["open"]): Hit[] =>
  total > hits.length
    ? [
        ...hits,
        {
          id: `all-${area}`,
          title: m.search_all_more({ area }),
          icon: Search,
          open: openAll,
          more: true,
        },
      ]
    : hits;

const useContactHits = (words: string): Source => {
  const navigate = useNavigate();
  const ownAccount = useContactsAccountId();
  const { data, isPending, noAnswer } = useContacts();
  const found = words
    ? data
        .filter((card) => matchesSearch(card, words))
        .sort((a, b) => sortKey(a).localeCompare(sortKey(b), "de"))
    : [];
  const hits = found.slice(0, LIMIT).map(
    (card): Hit => ({
      id: `contact-${card.accountId}-${card.id}`,
      title: fullName(card),
      detail: joined([company(card), primaryEmail(card)]),
      icon: isGroup(card) ? Users : User,
      terms: [words],
      open: () =>
        navigate({
          to: "/contacts",
          search: {
            id: card.id,
            account: card.accountId === ownAccount ? undefined : card.accountId,
          },
        }),
    }),
  );
  const label = m.nav_contacts();
  const openAll = () => navigate({ to: "/contacts", search: { q: words } });
  return {
    group: { id: "contacts", label, hits: limited(hits, found.length, label, openAll) },
    searching: isPending,
    noAnswer,
  };
};

const useMailGroup = (words: string): Source => {
  const navigate = useNavigate();
  const { hits, terms, total, isFetching, noAnswer } = useMailHits(words, LIMIT);
  const now = new Date();
  const label = m.nav_mail();
  const shown = hits.map(
    ({ account, email, folder }): Hit => ({
      id: `mail-${account.id}-${email.id}`,
      title: shownSubject(email) || m.mail_no_subject(),
      detail: joined([
        displayName(email.from?.[0]),
        listDate(email.receivedAt, now),
        account.isPersonal ? undefined : account.name,
      ]),
      icon: Mail,
      terms,
      open: () =>
        navigate({
          to: "/mail/$accountId/$mailboxId",
          params: { accountId: account.id, mailboxId: folder?.id ?? "inbox" },
          search: { email: email.id },
        }),
    }),
  );
  const openAll = () =>
    navigate({
      to: "/mail/$accountId/$mailboxId",
      params: { accountId: "all", mailboxId: "search" },
      search: { q: words },
    });
  return {
    group: { id: "mail", label, hits: limited(shown, total, label, openAll) },
    searching: isFetching,
    noAnswer,
  };
};

const eventDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: ZONE,
});

const useEventHits = (words: string): Source => {
  const navigate = useNavigate();
  const { hits, isFetching, noAnswer } = useEventSearch(words);
  const label = m.nav_calendar();
  const shown = hits.slice(0, LIMIT).map((event): Hit => {
    const { start, allDay } = eventTimes(event);
    const time = allDay ? "" : ` ${toLocal(start).slice(11, 16)}`;
    return {
      id: `event-${eventKey(event)}`,
      title: eventTitle(event, m.calendar_event_private()),
      detail: joined([`${eventDay.format(start)}${time}`, locationName(event)]),
      icon: CalendarDays,
      terms: [words],
      open: () =>
        navigate({
          to: "/calendar",
          search: { ...eventSearch(event), date: dateKey(start) },
        }),
    };
  });
  const openAll = () => navigate({ to: "/calendar", search: { q: words } });
  return {
    group: { id: "calendar", label, hits: limited(shown, hits.length, label, openAll) },
    searching: isFetching,
    noAnswer,
  };
};

const useTaskHits = (words: string): Source => {
  const navigate = useNavigate();
  const { tasks, isPending, noAnswer } = useTasks();
  const people = usePeople();
  const statusLabel = useStatusLabel();
  const today = dateKey(new Date());
  const nameOf = (id: string | null) => people.find((person) => person.id === id)?.name ?? null;
  // Offene zuerst.
  const found = words
    ? tasks
        .filter((task) => taskMatches(task, words, nameOf(task.assigneeId)))
        .toSorted((a, b) => Number(a.status === "done") - Number(b.status === "done"))
    : [];
  const label = m.nav_tasks();
  const hits = found.slice(0, LIMIT).map(
    (task): Hit => ({
      id: `task-${task.id}`,
      title: task.title,
      detail: joined([statusLabel(task), dueLabel(task.dueDate, task.dueTime, today)]),
      icon: ListChecks,
      terms: words.split(/\s+/),
      open: () => navigate({ to: "/tasks", search: { task: task.id } }),
    }),
  );
  const openAll = () => navigate({ to: "/tasks", search: { q: words } });
  return {
    group: { id: "tasks", label, hits: limited(hits, found.length, label, openAll) },
    searching: isPending,
    noAnswer,
  };
};

const useSettingsGroups = (text: string): Group[] => {
  const navigate = useNavigate();
  const { own, company: ofCompany } = useVisibleSections();
  const groupOf = (id: string, label: string, entries: SettingsEntry[]): Group => ({
    id,
    label,
    hits: (text ? settingHits(entries, text) : []).map(({ entry, card }) => ({
      id: `setting-${entry.id}`,
      title: card ?? entry.label(),
      detail: card ? entry.label() : undefined,
      icon: entry.icon,
      terms: text.split(/\s+/),
      open: () => navigate(sectionTarget(entry.id)),
    })),
  });
  return [groupOf("settings", m.nav_settings(), own), groupOf("admin", m.nav_admin(), ofCompany)];
};

/** Die Bereiche als Sprungziele; ohne Suchtext alle. */
const useAreas = (text: string): Group => {
  const navigate = useNavigate();
  const apps = usePhoneApps().map(({ to, label, icon }) => ({ to, label: label(), icon }));
  const admin = useAdminNav();
  const areas = [
    ...apps,
    ...(admin ? [{ to: "/admin" as const, label: m.nav_admin(), icon: ShieldUser }] : []),
    { to: "/settings" as const, label: m.nav_settings(), icon: Settings },
  ];
  return {
    id: "areas",
    label: m.search_all_areas(),
    hits: areas
      .filter(({ label }) => !text || containsWords(label, text))
      .map(({ to, label, icon }) => ({
        id: `area-${to}`,
        title: label,
        icon,
        terms: text.split(/\s+/),
        open: () => navigate({ to }),
      })),
  };
};

export const useHits = (typed: string): Found => {
  const text = typed.trim();
  const words = text.length >= MIN_LETTERS ? text : "";
  const settled = useSettled(words, TYPING_MS);
  // Treffer zu einem früheren Text zeigt die Suche nicht: Enter öffnete sonst einen davon.
  const asked = settled === words ? words : "";
  const waiting = asked !== words;
  const contacts = useContactHits(words);
  const mail = useMailGroup(asked);
  const events = useEventHits(asked);
  const tasks = useTaskHits(words);
  const settings = useSettingsGroups(text);
  const areas = useAreas(text);
  const sources = [contacts, mail, events, tasks];
  return {
    groups: [...sources.map(({ group }) => group), ...settings, areas].filter(
      ({ hits }) => hits.length > 0,
    ),
    searching:
      words !== "" &&
      (waiting || sources.some(({ searching, noAnswer }) => searching && !noAnswer)),
    unanswered: words
      ? sources.filter(({ noAnswer }) => noAnswer).map(({ group }) => group.label)
      : [],
  };
};
