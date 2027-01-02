/** Die Zeile unter dem Datum: was heute ansteht, in Zahlen, oder dass alles erledigt ist. */
import { CircleCheck } from "lucide-react";
import type { StartTile } from "@/lib/start-tiles";
import { m } from "@/paraglide/messages";
import { NextEvent } from "./event-tile";
import type { StartData } from "./use-start";

type Count = number | string;
type Fact = { tile: StartTile; text: string; late?: boolean };

export const amount = (
  count: Count,
  one: () => string,
  many: (input: { count: Count }) => string,
): string => (count === 1 ? one() : many({ count }));

/** Ein Eintrag der Zeile, oder keiner, wenn es davon nichts gibt. */
const fact = (tile: StartTile, count: Count, ...words: [() => string, typeof m.start_sum_mails]) =>
  count ? [{ tile, text: amount(count, ...words) }] : [];

/** Was immer genannt wird, das Wichtigere zuerst: Fehlt der Platz, fällt das Letzte weg. */
const mainFacts = (data: StartData): Fact[] => [
  ...fact("events", data.events.length, m.start_sum_events_one, m.start_sum_events),
  ...fact("mails", data.mailCount, m.start_sum_mails_one, m.start_sum_mails),
  ...fact("tasks", data.overdue, m.start_sum_overdue_one, m.start_sum_overdue).map((one) => ({
    ...one,
    late: true,
  })),
  ...fact("chat", data.channels.length, m.start_sum_chats_one, m.start_sum_chats),
];

/** Was sonst offen ist; genannt nur, wenn die Zeile ohne das leer wäre. */
const otherFacts = (data: StartData): Fact[] => [
  ...fact("events", data.invitations.length, m.start_invitations_one, m.start_invitations),
  ...fact("assigned", data.assigned.total, m.start_sum_assigned_one, m.start_sum_assigned),
  ...fact("calls", data.calls.length, m.start_sum_calls_one, m.start_sum_calls),
  ...fact("tasks", data.tasks.length, m.start_sum_tasks_one, m.start_sum_tasks),
];

/** Nur aus Kacheln, die zu sehen sind. */
const factsOf = (data: StartData): Fact[] => {
  const visible = (facts: Fact[]) => facts.filter(({ tile }) => data.shown.includes(tile));
  const main = visible(mainFacts(data));
  // Solange etwas lädt, ist offen, ob die Zeile leer bleibt: Sonst wechselte ihr Text gleich wieder.
  const loading = data.shown.some((id) => {
    const { isPending, noAnswer } = data.stateOf(id);
    return isPending && !noAnswer;
  });
  return main.length || loading ? main : visible(otherFacts(data));
};

/** „✓ Alles erledigt · Nächster Termin: …“; der Termin ist gekürzt, wenn er nicht in die Zeile passt. */
const AllDone = ({ data: { next, shown, today } }: { data: StartData }) => (
  <span className="flex min-w-0 items-center gap-1.5">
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

/** „3 Termine, 7 neue Mails, 1 überfällige Aufgabe, 2 ungelesene Chats“ */
export const DayLine = ({ data }: { data: StartData }) =>
  data.done ? (
    <AllDone data={data} />
  ) : (
    // Was nicht mehr in die Zeile passt, bricht als Ganzes um und ist damit nicht zu sehen.
    <span className="flex h-5 flex-wrap overflow-hidden">
      {factsOf(data).map(({ text, late }, index) => (
        <span key={text} className="whitespace-pre">
          {index ? ", " : ""}
          <span className={late ? "font-semibold text-danger" : undefined}>{text}</span>
        </span>
      ))}
    </span>
  );
