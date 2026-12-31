/**
 * Die Startseite: was heute ansteht, aus allen Bereichen, als Kacheln. Steht nirgends etwas an,
 * ein Satz statt leerer Kacheln.
 */
import { useNavigate } from "@tanstack/react-router";
import { CircleCheck, SlidersHorizontal } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
import { ShortcutKeys } from "@/components/ui/kbd";
import { useShortcuts } from "@/components/use-shortcuts";
import { firstName } from "@/lib/chat";
import { LOCALE } from "@/lib/locale";
import { dayPart } from "@/lib/start-day";
import { type StartTile, TILE_ROWS } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { CallTile } from "./call-tile";
import { ChatTile } from "./chat-tile";
import { CustomizeDialog } from "./customize-dialog";
import { EventTile, NextEvent } from "./event-tile";
import { MailRows } from "./mail-tile";
import { TaskTile } from "./task-tile";
import { Tile } from "./tile";
import { START_PAGE } from "./tile-placeholder";
import { type StartData, useStart } from "./use-start";

const longDay = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "Europe/Berlin",
  weekday: "long",
  day: "numeric",
  month: "long",
});

const GREETINGS = {
  morning: [m.start_morning, m.start_morning_name],
  day: [m.start_day, m.start_day_name],
  evening: [m.start_evening, m.start_evening_name],
} as const;

const greeting = (now: Date, name: string): string => {
  const [plain, named] = GREETINGS[dayPart(now)];
  return name ? named({ name }) : plain();
};

const amount = (
  count: number | string,
  one: () => string,
  many: (input: { count: number | string }) => string,
) => (count === 1 ? one() : many({ count }));

/** Diese Kacheln zählt die Zeile unter der Begrüßung zusammen. */
const SUMMED: readonly StartTile[] = ["events", "mails", "tasks"];

/** „3 Termine, 7 neue Mails, 1 überfällige Aufgabe“, nur aus Kacheln, die zu sehen sind. */
const Summary = ({ data }: { data: StartData }) => {
  const { shown, events, mails, mailCount, overdue } = data;
  const facts = [
    shown.includes("events") && events.length
      ? amount(events.length, m.start_sum_events_one, m.start_sum_events)
      : "",
    shown.includes("mails") && mails.length
      ? amount(mailCount, m.start_sum_mails_one, m.start_sum_mails)
      : "",
  ].filter(Boolean);
  const late = shown.includes("tasks") && overdue > 0;
  if (!facts.length && !late)
    // Am Handy eine eigene Zeile: Sie ist schon da, ehe feststeht, was darin steht.
    return SUMMED.some((id) => shown.includes(id) && data.stateOf(id).isPending) ? (
      <span aria-hidden="true" className="block md:hidden">
        {"\u00a0"}
      </span>
    ) : null;
  return (
    <>
      <span aria-hidden="true" className="hidden md:inline">
        {" · "}
      </span>
      <span className="block md:inline">
        {facts.join(", ")}
        {facts.length && late ? ", " : ""}
        {late ? (
          <span className="font-semibold text-danger">
            {amount(overdue, m.start_sum_overdue_one, m.start_sum_overdue)}
          </span>
        ) : null}
      </span>
    </>
  );
};

const Header = ({ data, onCustomize }: { data: StartData; onCustomize: () => void }) => {
  return (
    <header className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 text-[22px] leading-tight font-semibold">
          {greeting(data.now, firstName(data.people.find(({ id }) => id === data.me)?.name ?? ""))}
        </h1>
        <p className="m-0 mt-1 text-[14px] text-muted">
          {longDay.format(data.now)}
          <Summary data={data} />
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        title={m.start_customize()}
        aria-label={m.start_customize()}
        onClick={onCustomize}
      >
        <SlidersHorizontal size={20} />
      </Button>
    </header>
  );
};

const StartTileView = ({ id, data }: { id: StartTile; data: StartData }) => {
  const { now, today, me, stateOf, mails, assigned, newMails } = data;
  const state = stateOf(id);
  switch (id) {
    case "events":
      return (
        <EventTile
          today={today}
          me={me}
          people={data.people}
          events={data.events}
          invitations={data.invitations}
          state={state}
        />
      );
    case "mails":
      return (
        <Tile
          id={id}
          title={m.notifications_mails()}
          count={data.mailCount}
          note={newMails ? amount(newMails, m.start_since_one, m.start_since) : null}
          all={{
            to: "/mail/$accountId/$mailboxId",
            params: { accountId: "all", mailboxId: "inbox" },
            search: { unread: true },
          }}
          state={state}
          empty={m.start_mails_empty()}
        >
          {mails.length ? (
            <MailRows
              mails={mails.slice(0, TILE_ROWS).map((mail) => ({ ...mail, folder: "inbox" }))}
            />
          ) : null}
        </Tile>
      );
    case "tasks":
      return <TaskTile tasks={data.tasks} today={today} me={me} state={state} />;
    case "assigned":
      return (
        <Tile
          id={id}
          title={m.start_assigned()}
          count={assigned.total}
          all={{
            to: "/mail/$accountId/$mailboxId",
            params: { accountId: "all", mailboxId: "assigned" },
          }}
          state={state}
          empty={m.start_assigned_empty()}
        >
          {assigned.mails.length ? <MailRows mails={assigned.mails} /> : null}
        </Tile>
      );
    case "calls":
      return <CallTile calls={data.calls} now={now} state={state} />;
    case "chat":
      return <ChatTile channels={data.channels} online={data.online} state={state} />;
  }
};

/** Die Überschrift, die nach dem letzten Haken statt der Kacheln dasteht. */
const DONE_ID = "start-done";

/**
 * Gehen die Kacheln mit dem letzten Haken, nimmt ihre Nachfolgerin den Fokus, der in ihnen stand;
 * sonst fiele er auf die Seite. Beim Wechsel in einen anderen Bereich gibt es sie nicht.
 */
const useFocusToDone = () => {
  const tiles = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = tiles.current;
    return () => {
      if (!box?.contains(document.activeElement)) return;
      setTimeout(() => document.getElementById(DONE_ID)?.focus({ preventScroll: true }));
    };
  }, []);
  return tiles;
};

const Tiles = ({ data }: { data: StartData }) => {
  const box = useFocusToDone();
  return (
    <div ref={box} className="flex flex-col gap-4">
      {data.shown.map((id) => (
        <StartTileView key={id} id={id} data={data} />
      ))}
    </div>
  );
};

/** Nichts steht an: das, der nächste Termin und was man von hier aus tippen kann. */
const AllDone = ({ data }: { data: StartData }) => (
  <div className="flex items-start gap-3 border-t border-border pt-8">
    <CircleCheck size={24} aria-hidden="true" className="shrink-0 text-success" />
    <div className="flex min-w-0 flex-col gap-1">
      <h2 id={DONE_ID} tabIndex={-1} className="m-0 text-[16px] leading-6 font-semibold">
        {m.start_done()}
      </h2>
      <p className="m-0 text-[14px] text-muted">{m.start_done_text()}</p>
      {data.next && data.shown.includes("events") ? (
        <NextEvent item={data.next} today={data.today} />
      ) : null}
      <ul className="m-0 mt-4 hidden list-none flex-wrap gap-x-6 gap-y-2 p-0 text-[13px] text-muted pointer-fine:flex">
        {(
          [
            ["compose", m.mail_compose()],
            ["searchAll", m.search_all_open()],
            ["help", m.shortcuts_open()],
          ] as const
        ).map(([action, label]) => (
          <li key={action} className="flex items-center gap-2">
            <ShortcutKeys action={action} /> {label}
          </li>
        ))}
      </ul>
    </div>
  </div>
);

export const StartPage = () => {
  const data = useStart();
  const navigate = useNavigate();
  const [customizing, setCustomizing] = useState(false);
  const customize = () => setCustomizing(true);
  useShortcuts({ c: () => void navigate({ to: "/mail", search: { compose: "new" } }) });
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className={START_PAGE}>
          <Header data={data} onCustomize={customize} />
          {data.shown.length === 0 ? (
            <div className="flex flex-col items-start gap-3 border-t border-border pt-8">
              <p className="m-0 text-[14px] text-muted">{m.start_none()}</p>
              <Button onClick={customize}>{m.start_customize()}</Button>
            </div>
          ) : data.done ? (
            <AllDone data={data} />
          ) : (
            <Tiles data={data} />
          )}
        </div>
      </main>
      <TabBar />
      {customizing ? (
        <CustomizeDialog available={data.available} onClose={() => setCustomizing(false)} />
      ) : null}
    </div>
  );
};
