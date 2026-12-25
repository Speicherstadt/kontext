/**
 * Lädt in der installierten App, was ohne Netz da sein soll, auch wenn es heute niemand öffnet
 * (#421): Termine, Kontakte und den eigenen Posteingang. Was davon auf das Gerät kommt, entscheidet
 * lib/offline-copy.ts.
 */
import { useContacts } from "@/contacts-core/queries";
import { useKeepDeviceEvents } from "@/features/calendar/device-events";
import { useCalendarRefs } from "@/features/calendar/queries";
import { useEmailList, useInboxes } from "@/features/mail/queries";
import { useMailSort } from "@/features/mail/sort-setting";
import { useThreadView } from "@/mail-core/thread-view";
import { isInstalled } from "@/pwa/install";

const Loads = () => {
  useContacts();
  useKeepDeviceEvents(useCalendarRefs().calendars.filter(({ visible }) => visible));
  const own = useInboxes().find(({ account }) => account.isPersonal);
  // Dieselbe Abfrage wie die Liste (mail/message-list.tsx), also ohne eigene Anfrage neben ihr.
  useEmailList(
    own?.account.id ?? "",
    { mailboxId: own?.mailbox.id ?? "", unreadOnly: undefined, assignment: undefined },
    { collapse: useThreadView(), sort: useMailSort() },
  );
  return null;
};

export const KeepFresh = () => (isInstalled() ? <Loads /> : null);
