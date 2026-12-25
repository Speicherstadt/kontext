import { useChatNames } from "@/chat-core/use-chat-names";
import { EmptyText } from "@/components/needs-network";
import type { Contact } from "@/contacts-core/queries";
import { useMe } from "@/directory/queries";
import { usePhone } from "@/features/phone/queries";
import { readingDate } from "@/lib/format";
import { callsForContact, outcomeText } from "@/lib/phone";
import { m } from "@/paraglide/messages";

export const ContactCalls = ({ card }: { card: Contact }) => {
  const { calls, enabled, allowed } = usePhone();
  const { nameOf } = useChatNames();
  const me = useMe();
  if (!enabled || !allowed || !Object.keys(card.phones ?? {}).length) return null;
  const history = callsForContact(calls, card).slice(0, 5);

  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 border-b border-border pb-2 text-[14px] font-medium">
        {m.contacts_recent_calls()}
      </h3>
      {history.length ? (
        <ul aria-label={m.contacts_recent_calls()} className="m-0 flex list-none flex-col p-0">
          {history.map((call) => (
            <li
              key={call.id}
              className="flex min-w-0 flex-col gap-1 border-b border-border py-3 last:border-0"
            >
              <div className="flex flex-wrap gap-x-2 text-[13px] text-muted">
                <span>
                  {call.direction === "in" ? m.phone_incoming_label() : m.phone_outgoing_label()}
                </span>
                <time dateTime={call.startedAt}>{readingDate(call.startedAt)}</time>
                <span>
                  {call.member && call.answeredAt
                    ? nameOf(call.member)
                    : outcomeText(call, nameOf, me)}
                </span>
              </div>
              {call.note ? (
                <p className="m-0 whitespace-pre-wrap break-words text-[14px]">{call.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[14px] text-muted">
          <EmptyText text={m.contacts_no_recent_calls()} />
        </p>
      )}
    </section>
  );
};
