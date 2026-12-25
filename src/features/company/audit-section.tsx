/**
 * Firma → Protokoll: wer in der Firmenverwaltung wann was an wem geändert hat (server/company/audit.ts),
 * mit Filter nach Person und Art, Export als CSV und der Aufbewahrung.
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getAuditSetup, listAudit, unlessDenied } from "@/company-core/api";
import { useCompany } from "@/company-core/queries";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { downloadText } from "@/lib/download";
import { readingDate } from "@/lib/format";
import { LOCALE } from "@/lib/locale";
import { m } from "@/paraglide/messages";
import {
  AUDIT_AREAS,
  AUDIT_PAGE_MAX,
  type AuditArea,
  type AuditEntry,
  type AuditFilter,
  type AuditParty,
} from "../../../server/company/audit-actions";
import type { AuditSetup } from "../../../server/company/audit-routes";
import { AuditRetention } from "./audit-retention";
import { AREA_TEXT, actionText, auditCsv, detailText, partyText } from "./audit-text";
import { LoadedGate, together } from "./gate";

export const AuditSection = () => {
  const company = useCompany();
  const setup = useQuery({
    queryKey: ["company", "audit", "setup"],
    queryFn: getAuditSetup,
    staleTime: 0,
    retry: false,
  });
  return (
    <LoadedGate query={together(company, setup)}>
      {([, loaded]) => <Audit setup={loaded} />}
    </LoadedGate>
  );
};

const Audit = ({ setup }: { setup: AuditSetup }) => {
  const [filter, setFilter] = useState<AuditFilter>({});
  return (
    <div className="flex max-w-[720px] flex-col gap-6">
      <p className="m-0 text-[13px] text-muted">{m.audit_hint()}</p>
      <div className="flex flex-col gap-4">
        <Filters filter={filter} parties={setup.parties} onChange={setFilter} />
        <EntryList filter={filter} />
      </div>
      <AuditRetention days={setup.days} />
    </div>
  );
};

const Filters = ({
  filter,
  parties,
  onChange,
}: {
  filter: AuditFilter;
  parties: AuditParty[];
  onChange: (filter: AuditFilter) => void;
}) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
    <Label className="min-w-0 sm:flex-1">
      {m.audit_person()}
      <Select
        value={filter.person ?? ""}
        onValueChange={(person) => onChange({ ...filter, person: person || undefined })}
        options={[
          { value: "", label: m.audit_person_all() },
          ...parties
            .toSorted((a, b) => partyText(a).localeCompare(partyText(b), LOCALE))
            .map((party) => ({
              value: party.id,
              label: partyText(party),
              hint: party.name ? party.email : undefined,
            })),
        ]}
      />
    </Label>
    <Label className="min-w-0 sm:flex-1">
      {m.audit_area()}
      <Select<AuditArea | "">
        value={filter.area ?? ""}
        onValueChange={(area) => onChange({ ...filter, area: area || undefined })}
        options={[
          { value: "", label: m.audit_area_all() },
          ...AUDIT_AREAS.map((area) => ({ value: area, label: AREA_TEXT[area]() })),
        ]}
      />
    </Label>
    <ExportButton filter={filter} />
  </div>
);

/** Alle Einträge der Auswahl, nicht nur die gezeigten: Seite für Seite geholt. */
const everyEntry = async (
  filter: AuditFilter,
  before: number | null = null,
): Promise<AuditEntry[]> => {
  const { entries, next } = await listAudit(filter, before, AUDIT_PAGE_MAX);
  return next ? [...entries, ...(await everyEntry(filter, next))] : entries;
};

const ExportButton = ({ filter }: { filter: AuditFilter }) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const entries = await everyEntry(filter);
      const day = new Date().toISOString().slice(0, 10);
      downloadText(
        auditCsv(entries),
        `${m.audit_export_file()}-${day}.csv`,
        "text/csv;charset=utf-8",
      );
      toast.show(m.audit_exported({ count: entries.length }));
    } catch (error) {
      toast.show(m.common_error({ message: (error as Error).message }), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button className="shrink-0" disabled={busy} onClick={() => void run()}>
      <Download size={16} />
      {m.audit_export()}
    </Button>
  );
};

/** Wie viele Einträge dastehen; ein Screenreader hört es nach jedem Filter. */
const shownText = (count: number, more: boolean): string => {
  if (more) return m.audit_shown_more({ count });
  return count === 1 ? m.audit_shown_one() : m.audit_shown({ count });
};

const EntryList = ({ filter }: { filter: AuditFilter }) => {
  const { data, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ["company", "audit", "entries", filter],
    queryFn: ({ pageParam }) => unlessDenied(listAudit(filter, pageParam)),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last?.next,
    // Jeder andere Abschnitt schreibt hier hinein: Beim Öffnen gilt nie die Liste von eben.
    staleTime: 0,
  });
  const entries = data?.pages.flatMap((page) => page?.entries ?? []) ?? [];
  // „Weitere anzeigen“ rückt nach unten oder verschwindet: Der Fokus geht auf den ersten neuen Eintrag.
  // Gemerkt mit dem Filter: Nach einem Wechsel gehört der Fokus der Auswahl, auch wenn die Seite noch kommt.
  const list = useRef<HTMLUListElement>(null);
  const [firstNew, setFirstNew] = useState<{ filter: AuditFilter; index: number } | null>(null);
  useEffect(() => {
    if (firstNew?.filter !== filter || entries.length <= firstNew.index) return;
    list.current?.querySelectorAll("li")[firstNew.index]?.focus();
    setFirstNew(null);
  }, [entries.length, filter, firstNew]);

  if (data?.pages.includes(null))
    return <p className="m-0 text-[14px] text-muted">{m.company_forbidden()}</p>;
  const problem = error ? (
    <p role="alert" className="m-0 text-[13px] text-danger">
      {m.common_error({ message: error.message })}
    </p>
  ) : null;
  // Kommt nur die nächste Seite nicht, bleibt stehen, was schon da ist.
  if (problem && !data) return problem;
  const filtered = Boolean(filter.person || filter.area);
  const empty = filtered ? m.audit_none() : m.audit_empty();
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="m-0 text-[13px] text-muted">
        {data
          ? entries.length
            ? shownText(entries.length, hasNextPage)
            : empty
          : m.common_loading()}
      </p>
      {entries.length ? (
        <ul
          ref={list}
          aria-label={m.company_audit()}
          className="m-0 flex list-none flex-col divide-y divide-border rounded-xl border border-border p-0"
        >
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : null}
      {problem}
      {hasNextPage ? (
        <div>
          <Button
            disabled={isFetchingNextPage}
            onClick={() => {
              setFirstNew({ filter, index: entries.length });
              void fetchNextPage();
            }}
          >
            {m.audit_more()}
          </Button>
        </div>
      ) : null}
    </div>
  );
};

const Entry = ({ entry }: { entry: AuditEntry }) => {
  const { at, actor, action, targets, details } = entry;
  // Eine Einstellung für mehrere („Wer klingelt“) hat kein eigenes Konto, nur „Für: …“.
  const target = details.some(({ field }) => field === "people") ? undefined : targets[0];
  return (
    <li
      tabIndex={-1}
      className="flex flex-col gap-1 px-4 py-3 text-[13px] outline-none focus-visible:bg-hover"
    >
      <span className="flex flex-col gap-x-4 sm:flex-row sm:items-baseline sm:justify-between">
        <span className="text-[14px] font-medium">{actionText(action)}</span>
        <time dateTime={at} className="shrink-0 text-[12px] text-muted tabular-nums">
          {readingDate(at)}
        </time>
      </span>
      {target ? <Target party={target} /> : null}
      {details.length ? (
        <span className="break-words text-muted">{details.map(detailText).join(" · ")}</span>
      ) : null}
      <span className="break-words text-muted">{m.audit_by({ name: partyText(actor) })}</span>
    </li>
  );
};

/** Das geänderte Konto; wen es sonst betrifft, nennen die Einzelheiten. */
const Target = ({ party }: { party: AuditParty }) => (
  <span className="break-words">
    {partyText(party)}
    {party.name ? <span className="text-muted"> {party.email}</span> : null}
  </span>
);
