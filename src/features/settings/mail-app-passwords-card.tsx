/**
 * Einstellungen → Passwort und Sicherheit → Mailprogramme und Handys: ein App-Passwort je Programm, das
 * sich direkt beim Mailserver anmeldet (src/jmap/app-passwords.ts).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useSave } from "@/account/queries";
import { useClient } from "@/auth/auth";
import { SettingsCard } from "@/components/settings-card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useErrorToast } from "@/components/use-error-toast";
import { ConfirmButton } from "@/features/company/fields";
import {
  createMailAppPassword,
  listMailAppPasswords,
  type MailAppPassword,
  revokeMailAppPassword,
} from "@/jmap/app-passwords";
import { readingDate } from "@/lib/format";
import { m } from "@/paraglide/messages";
import { CreatedAppPassword } from "./app-passwords-card";

const KEY = ["settings", "mailAppPasswords"];

export const useMailAppPasswords = () => {
  const client = useClient();
  return useQuery({ queryKey: KEY, queryFn: () => listMailAppPasswords(client), retry: false });
};

export const MailAppPasswordRow = ({ entry }: { entry: MailAppPassword }) => {
  const client = useClient();
  const revoke = useSave((id: string) => revokeMailAppPassword(client, id), [KEY]);
  const failed = useErrorToast();
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 last:border-0 last:pb-0">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <span className="text-[14px] font-medium">{entry.description}</span>
        <span className="text-[12px] text-muted">
          {m.agents_created({ date: readingDate(entry.createdAt) })}
        </span>
      </div>
      <ConfirmButton
        danger
        label={m.app_passwords_revoke()}
        question={m.app_passwords_revoke_question({ name: entry.description })}
        disabled={revoke.isPending}
        onConfirm={() => revoke.mutate(entry.id, { onError: failed })}
      />
    </li>
  );
};

const NewForm = ({ onCreated }: { onCreated: (name: string, password: string) => void }) => {
  const client = useClient();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (description: string) => createMailAppPassword(client, description),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const [name, setName] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const description = name.trim();
    if (!description) return;
    create.mutate(description, { onSuccess: (password) => onCreated(description, password) });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 border-t border-border pt-4">
      <Label>
        {m.app_passwords_name()}
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={m.mail_app_passwords_name_placeholder()}
          maxLength={60}
          required
        />
      </Label>
      {create.isError ? (
        <p role="alert" className="m-0 text-[13px] text-danger">
          {create.error.message}
        </p>
      ) : null}
      <Button type="submit" className="self-start" disabled={create.isPending}>
        {m.app_passwords_create()}
      </Button>
    </form>
  );
};

export const MailAppPasswordsCard = () => {
  const { data: list, isError } = useMailAppPasswords();
  const [created, setCreated] = useState<{ name: string; password: string } | null>(null);
  // Der Rolle am Mailserver kann das Recht dazu fehlen.
  if (isError) return null;
  return (
    <SettingsCard title={m.mail_app_passwords_title()} description={m.mail_app_passwords_hint()}>
      {list?.length ? (
        <ul
          aria-label={m.mail_app_passwords_list()}
          className="m-0 flex list-none flex-col gap-3 p-0"
        >
          {list.map((entry) => (
            <MailAppPasswordRow key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[13px] text-muted">{m.app_passwords_none()}</p>
      )}
      {created ? (
        <CreatedAppPassword {...created} onDone={() => setCreated(null)} />
      ) : (
        <NewForm onCreated={(name, password) => setCreated({ name, password })} />
      )}
    </SettingsCard>
  );
};
