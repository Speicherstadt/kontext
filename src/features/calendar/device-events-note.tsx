/** Ohne Netz: für welche Tage Termine auf dem Gerät liegen, wenn die Ansicht mehr zeigt. */
import { useQueryClient } from "@tanstack/react-query";
import { dayDate } from "@/lib/format";
import { readingOffline } from "@/lib/reading-offline";
import { m } from "@/paraglide/messages";
import { deviceWindow } from "./device-events";
import type { CalendarRef } from "./queries";

type Props = { calendars: CalendarRef[]; from: string; to: string };

const text = (days: { from: string; to: string } | undefined, { from, to }: Props) => {
  if (!days) return m.offline_events_missing();
  return days.from > from || days.to < to
    ? m.offline_events_range({ from: dayDate(days.from), to: dayDate(days.to) })
    : null;
};

export const DeviceEventsNote = (props: Props) => {
  const queryClient = useQueryClient();
  if (!readingOffline.use()) return null;
  const windows = props.calendars
    .filter(({ visible }) => visible)
    .map((calendar) => deviceWindow(queryClient, calendar));
  const note = text(
    windows.find((days) => days !== undefined),
    props,
  );
  return note ? <p className="m-0 px-5 py-3 text-[13px] text-muted">{note}</p> : null;
};
