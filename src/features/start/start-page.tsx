/**
 * Die Startseite: was heute ansteht, aus allen Bereichen, als Kacheln. Sie bleiben auch leer stehen;
 * steht nirgends etwas an, sagt es die Zeile unter der Begrüßung.
 */
import { useNavigate } from "@tanstack/react-router";
import { CircleCheck, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { TabBar } from "@/components/shell/tab-bar-slot";
import { Button } from "@/components/ui/button";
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

/** „✓ Alles erledigt · Nächster Termin: …“, immer einzeilig: Darunter soll nichts verrutschen. */
const AllDone = ({ data: { next, shown, today } }: { data: StartData }) => (
  // Am Handy bis an den Rand: Der Knopf zum Anpassen steht darüber.
  <span className="-mr-12 flex min-w-0 items-center gap-1.5 md:mr-0 md:ml-0.5">
    <CircleCheck size={16} aria-hidden="true" className="shrink-0 text-success" />
    <span className="shrink-0 font-medium text-fg">{m.start_done()}</span>
    {next && shown.includes("events") ? (
      <>
        <span aria-hidden="true">·</span>
        <NextEvent item={next} today={today} />
      </>
    ) : null}
  </span>
);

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
  const empty = !facts.length && !late;
  if (empty && !data.done)
    // Am Handy eine eigene Zeile: Sie ist schon da, ehe feststeht, was darin steht.
    return shown.some((id) => data.stateOf(id).isPending) ? (
      <span aria-hidden="true" className="block md:hidden">
        {"\u00a0"}
      </span>
    ) : null;
  return (
    <>
      <span aria-hidden="true" className="hidden whitespace-pre md:inline">
        {" · "}
      </span>
      {empty ? (
        <AllDone data={data} />
      ) : (
        <span className="block">
          {facts.join(", ")}
          {facts.length && late ? ", " : ""}
          {late ? (
            <span className="font-semibold text-danger">
              {amount(overdue, m.start_sum_overdue_one, m.start_sum_overdue)}
            </span>
          ) : null}
        </span>
      )}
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
        <p className="m-0 mt-1 text-[14px] text-muted md:flex">
          <span className="shrink-0">{longDay.format(data.now)}</span>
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
          ) : (
            <div className="flex flex-col gap-4">
              {data.shown.map((id) => (
                <StartTileView key={id} id={id} data={data} />
              ))}
            </div>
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
