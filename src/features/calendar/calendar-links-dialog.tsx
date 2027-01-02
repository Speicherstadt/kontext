/**
 * „Link für Externe“ an einem Kalender (Kalender verwalten und sein Menü, calendar-actions.tsx):
 * Adressen, über die jemand ohne Konto ihn in Google, Outlook oder Apple abonniert. Anlegen,
 * kopieren, neue Adresse, löschen; was ein Link zeigt, entscheidet Stalwart
 * (src/jmap/calendar-links.ts).
 */
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { type ComponentProps, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { useErrorToast } from "@/components/use-error-toast";
import { type CalendarLink, type LinkDetail, lastDayOf } from "@/jmap/calendar-links";
import { isJmapError } from "@/jmap/client";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/date-field";
import { dateKey } from "@/lib/jscalendar";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import { useCalendarLinks } from "./calendar-links-queries";
import type { CalendarRef } from "./queries";

const DETAIL: Record<LinkDetail, { label: () => string; hint: () => string }> = {
  busy: { label: m.calendar_link_busy, hint: m.calendar_link_busy_hint },
  full: { label: m.calendar_link_full, hint: m.calendar_link_full_hint },
};

const DETAILS: LinkDetail[] = ["busy", "full"];

/** Was er zeigt, bis wann er gilt und wann ihn zuletzt jemand abgerufen hat. */
const linkState = ({ detail, expiresAt, lastUsedAt }: CalendarLink): string => {
  const today = dateKey(new Date());
  const lastDay = expiresAt ? lastDayOf(expiresAt) : null;
  const expiry = lastDay && lastDay < today ? m.calendar_link_expired : m.calendar_link_expires;
  return [
    DETAIL[detail].label(),
    lastDay ? expiry({ date: formatDate(lastDay, LOCALE) }) : "",
    lastUsedAt
      ? m.calendar_link_used({
          date: formatDate(dateKey(new Date(lastUsedAt)), LOCALE),
        })
      : m.calendar_link_unused(),
  ]
    .filter(Boolean)
    .join(" · ");
};

/** Ein Knopf an einem Link; vorgelesen wird dazu, an welchem. */
const RowButton = ({
  label,
  name,
  ...button
}: Pick<ComponentProps<typeof Button>, "ref" | "onClick" | "children"> & {
  label: string;
  name: string;
}) => (
  <Button
    variant="ghost"
    size="iconSm"
    aria-label={`${label}: ${name}`}
    title={label}
    {...button}
  />
);

const LinkRow = ({
  link,
  isNew,
  busy,
  onRenew,
  onRemove,
}: {
  link: CalendarLink;
  /** Gerade angelegt: Der Fokus geht auf „Adresse kopieren“, den nächsten Schritt. */
  isNew: boolean;
  /** Wird gerade erneuert oder gelöscht. */
  busy: boolean;
  onRenew: () => void;
  onRemove: () => void;
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const copyButton = useRef<HTMLButtonElement>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  useEffect(() => {
    if (isNew) copyButton.current?.focus();
  }, [isNew]);
  const name = link.label || DETAIL[link.detail].label();
  const copy = () =>
    // Ohne sicheren Kontext gibt es keine Zwischenablage; dann steht die Adresse zum Markieren da.
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(link.url))
      .then(() => toast.show(m.calendar_link_copied()))
      .catch(() => setCopyFailed(true));
  const askRenew = async () => {
    const yes = await confirm({
      title: m.calendar_link_renew_confirm({ name }),
      text: m.calendar_link_renew_text(),
      action: m.calendar_link_renew(),
    });
    if (yes) onRenew();
  };
  const askRemove = async () => {
    const yes = await confirm({
      title: m.calendar_link_delete_confirm({ name }),
      text: m.calendar_link_delete_text(),
      action: m.calendar_link_delete(),
      destructive: true,
    });
    if (yes) onRemove();
  };
  return (
    <li
      aria-busy={busy}
      className={cn(
        "flex items-center gap-2.5 border-b border-border py-2 first:pt-0",
        busy && "opacity-60",
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium break-words">{name}</span>
        <span className="text-[12px] text-muted">{linkState(link)}</span>
        {copyFailed ? (
          <>
            <span role="alert" className="text-[12px] text-danger">
              {m.calendar_link_copy_failed()}
            </span>
            <span className="font-mono text-[12px] break-all select-all">{link.url}</span>
          </>
        ) : null}
      </span>
      <RowButton
        ref={copyButton}
        label={m.calendar_link_copy()}
        name={name}
        onClick={() => void copy()}
      >
        <Copy size={16} />
      </RowButton>
      <RowButton label={m.calendar_link_renew()} name={name} onClick={() => void askRenew()}>
        <RefreshCw size={16} />
      </RowButton>
      <RowButton label={m.calendar_link_delete()} name={name} onClick={() => void askRemove()}>
        <Trash2 size={16} />
      </RowButton>
    </li>
  );
};

/** Stalwart erlaubt ab Werk 50 Links je Konto (`maxCalendarLinks`) und nennt sonst nur den Typ. */
const problemOf = (error: Error): string => {
  const type = isJmapError(error) ? error.type : "";
  if (type === "overQuota") return m.calendar_link_limit();
  // Seit dem Öffnen abgeschaltet, etwa in der Verwaltung.
  if (type === "forbidden") return m.calendar_link_forbidden();
  return m.common_error({ message: error.message });
};

const EMPTY = { label: "", detail: "busy" as LinkDetail, lastDay: "" };

const NewLink = ({
  create,
  onCreated,
  onClose,
}: {
  create: ReturnType<typeof useCalendarLinks>["create"];
  onCreated: (id: string | undefined) => void;
  onClose: () => void;
}) => {
  const toast = useToast();
  const [input, setInput] = useState(EMPTY);
  // „31.06.“ verwirft das Feld; ohne Meldung entstünde ein Link ohne Ablauf.
  const [dayRead, setDayRead] = useState(true);
  const dayField = useId();
  const change = (part: Partial<typeof EMPTY>) => setInput((current) => ({ ...current, ...part }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Gesperrt wird der Knopf nie, sonst verlöre er den Fokus.
    if (!input.label.trim() || create.isPending) return;
    if (!dayRead) return document.getElementById(dayField)?.focus();
    create.mutate(input, {
      onSuccess: (id) => {
        setInput(EMPTY);
        onCreated(id);
        toast.show(m.calendar_link_created());
      },
    });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Label>
        {m.calendar_link_label()}
        <Input
          value={input.label}
          onChange={(e) => change({ label: e.target.value })}
          placeholder={m.calendar_link_label_placeholder()}
          maxLength={100}
          autoComplete="off"
          required
        />
      </Label>
      <Field label={m.calendar_link_detail()} hint={DETAIL[input.detail].hint()}>
        <Select
          value={input.detail}
          onValueChange={(detail) => change({ detail })}
          options={DETAILS.map((value) => ({ value, label: DETAIL[value].label() }))}
        />
      </Field>
      <Field
        label={m.calendar_link_last_day()}
        error={dayRead ? undefined : m.calendar_link_no_day()}
      >
        <DateInput
          id={dayField}
          onSettled={setDayRead}
          value={input.lastDay}
          onChange={(lastDay) => change({ lastDay })}
          min={dateKey(new Date())}
        />
      </Field>
      {create.error ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {problemOf(create.error)}
        </p>
      ) : null}
      <DialogActions>
        <Button variant="ghost" onClick={onClose}>
          {m.common_close()}
        </Button>
        <Button type="submit" variant="primary">
          {m.calendar_link_create()}
        </Button>
      </DialogActions>
    </form>
  );
};

export const CalendarLinksDialog = ({
  calendar,
  onClose,
}: {
  calendar: CalendarRef;
  onClose: () => void;
}) => {
  const { links, create, renew, remove } = useCalendarLinks(calendar);
  const [created, setCreated] = useState<string>();
  const toast = useToast();
  const fail = useErrorToast();
  return (
    <Dialog
      open
      onOpenChange={(next) => (next ? null : onClose())}
      title={m.calendar_link_title({ name: calendar.name })}
      description={m.calendar_link_hint()}
    >
      {links.isPending ? <p className="m-0 text-[14px] text-muted">{m.common_loading()}</p> : null}
      {links.error ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {m.common_error({ message: links.error.message })}
        </p>
      ) : null}
      {links.data?.length ? (
        <ul aria-label={m.calendar_links()} className="m-0 flex list-none flex-col p-0">
          {links.data.map((link) => (
            <LinkRow
              key={link.id}
              link={link}
              busy={[renew, remove].some((step) => step.isPending && step.variables === link.id)}
              isNew={link.id === created}
              onRenew={() =>
                renew.mutate(link.id, {
                  onSuccess: () => toast.show(m.calendar_link_renewed()),
                  onError: fail,
                })
              }
              onRemove={() =>
                remove.mutate(link.id, {
                  onSuccess: () => toast.show(m.calendar_link_deleted()),
                  onError: fail,
                })
              }
            />
          ))}
        </ul>
      ) : null}
      <NewLink create={create} onCreated={setCreated} onClose={onClose} />
    </Dialog>
  );
};
