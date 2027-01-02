/**
 * Die Startseite: was heute ansteht, aus allen Bereichen, als Kacheln. Sie bleiben auch leer stehen;
 * steht nirgends etwas an, sagt es die Zeile unter der Begrüßung.
 */
import { useNavigate } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { openHelp } from "@/components/shell/open-help";
import { openSearch } from "@/components/shell/open-search";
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
import { amount, DayLine } from "./day-line";
import { EventTile } from "./event-tile";
import { MailRows } from "./mail-tile";
import { TaskTile } from "./task-tile";
import { Tile } from "./tile";
import { GreetingPlaceholder, START_PAGE } from "./tile-placeholder";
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

/** Die Begrüßung erst mit dem Namen: Er käme sonst einen Augenblick nach ihr. */
const Greeting = ({ data: { now, me, people, nameLoading } }: { data: StartData }) => {
  const name = firstName(people.find(({ id }) => id === me)?.name ?? "");
  return (
    <h1 className="m-0 text-[22px] leading-7 font-semibold">
      {nameLoading && !name ? (
        <>
          <span className="sr-only">{greeting(now, "")}</span>
          <GreetingPlaceholder />
        </>
      ) : (
        greeting(now, name)
      )}
    </h1>
  );
};

const Header = ({ data, onCustomize }: { data: StartData; onCustomize: () => void }) => {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Greeting data={data} />
          <p className="m-0 mt-1 text-[14px] leading-5 text-muted">{longDay.format(data.now)}</p>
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
      </div>
      {/* Auch leer da, schon beim Laden: Was später darin steht, verschiebt keine Kachel. */}
      {data.shown.length > 0 ? (
        <p className="m-0 h-5 text-[14px] leading-5 text-muted">
          <DayLine data={data} />
        </p>
      ) : null}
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
          next={data.next}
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

/** Was man tun kann, wenn nichts ansteht, mit der Taste dafür; ohne Tastatur bleibt es weg. */
const Shortcuts = ({ onCompose }: { onCompose: () => void }) => (
  <ul className="m-0 -mx-3 hidden list-none flex-wrap gap-x-2 p-0 pointer-fine:flex">
    {(
      [
        ["compose", m.mail_compose(), onCompose],
        ["searchAll", m.search_all_open(), openSearch],
        ["help", m.shortcuts_open(), openHelp],
      ] as const
    ).map(([action, label, onClick]) => (
      <li key={action}>
        <Button variant="ghost" size="sm" className="font-normal" onClick={onClick}>
          <ShortcutKeys action={action} /> {label}
        </Button>
      </li>
    ))}
  </ul>
);

export const StartPage = () => {
  const data = useStart();
  const navigate = useNavigate();
  const [customizing, setCustomizing] = useState(false);
  const customize = () => setCustomizing(true);
  const compose = () => void navigate({ to: "/mail", search: { compose: "new" } });
  useShortcuts({ c: compose });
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
          {data.done ? <Shortcuts onCompose={compose} /> : null}
        </div>
      </main>
      <TabBar />
      {customizing ? (
        <CustomizeDialog available={data.available} onClose={() => setCustomizing(false)} />
      ) : null}
    </div>
  );
};
