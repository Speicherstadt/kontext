/**
 * App-Name und Symbol in der Firmenverwaltung: wie diese Instanz als installierte App, im Browser-Tab und auf der
 * Anmeldeseite heißt und aussieht, damit man mehrere auf einem Gerät auseinanderhält.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { askAppIdentity } from "@/app-identity/ask";
import { APP_IDENTITY_KEY } from "@/app-identity/queries";
import { AppIcon } from "@/components/app-mark";
import { Button } from "@/components/ui/button";
import { CHOSEN_COLOR } from "@/components/ui/color-choice";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { APP_COLORS, APP_NAME_MAX, type AppColor, type AppIdentity } from "@/lib/app-identity";
import { cn } from "@/lib/cn";
import { m } from "@/paraglide/messages";
import { APP_COLOR_NAMES, saveAppIdentity } from "./app-identity";

export const AppIdentitySection = () => {
  const { data } = useQuery({ queryKey: APP_IDENTITY_KEY, queryFn: askAppIdentity });
  return data ? <AppIdentityForm saved={data} /> : null;
};

/** Wie auf dem Startbildschirm: das Symbol, darunter der Name, abgeschnitten, wo er zu lang ist. */
const Preview = ({ name, color }: AppIdentity) => (
  <div
    aria-hidden="true"
    className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-subtle p-4"
  >
    <AppIcon color={color} className="size-16" />
    <span className="h-4 w-20 truncate text-center text-[12px]">{name}</span>
  </div>
);

const ColorChoice = ({
  chosen,
  onChange,
}: {
  chosen: AppColor;
  onChange: (color: AppColor) => void;
}) => (
  <fieldset className="m-0 border-0 p-0">
    <legend className="mb-1.5 p-0 text-[13px] text-muted">{m.company_app_color()}</legend>
    <div className="flex flex-wrap gap-2">
      {APP_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={APP_COLOR_NAMES[color]()}
          aria-pressed={color === chosen}
          onClick={() => onChange(color)}
          className={cn(
            "flex size-11 items-center justify-center rounded-xl hover:bg-hover",
            color === chosen && CHOSEN_COLOR,
          )}
        >
          <AppIcon color={color} className="size-8" />
        </button>
      ))}
    </div>
  </fieldset>
);

const AppIdentityForm = ({ saved }: { saved: AppIdentity }) => {
  const toast = useToast();
  const queryClient = useQueryClient();
  // Nur was sich hier ändert: Den Rest kann inzwischen jemand anderes gespeichert haben.
  const [changed, setChanged] = useState<Partial<AppIdentity>>({});
  const { name, color } = { ...saved, ...changed };
  const save = useMutation({
    mutationFn: saveAppIdentity,
    onSuccess: (identity) => {
      queryClient.setQueryData(APP_IDENTITY_KEY, identity);
      toast.show(m.company_saved());
    },
    onError: (error) => toast.show(m.common_error({ message: error.message }), "error"),
  });
  const typed = name.trim();
  const isSaved = typed === saved.name && color === saved.color;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (typed && !isSaved && !save.isPending)
      save.mutate(
        { name: typed, color },
        // Was jemand ändert, während es noch speichert, bleibt stehen.
        { onSuccess: () => setChanged((now) => (now === changed ? {} : now)) },
      );
  };

  return (
    <form onSubmit={submit} className="flex max-w-[520px] flex-col gap-4">
      <p className="m-0 text-[13px] text-muted">{m.company_app_hint()}</p>
      <Preview name={typed} color={color} />
      <Field label={m.company_app_name()} hint={m.company_app_name_hint()}>
        <Input
          value={name}
          maxLength={APP_NAME_MAX}
          autoComplete="off"
          onChange={(event) => setChanged({ ...changed, name: event.target.value })}
        />
      </Field>
      <ColorChoice chosen={color} onChange={(next) => setChanged({ ...changed, color: next })} />
      <p className="m-0 text-[13px] text-muted">{m.company_app_installed()}</p>
      <div>
        <Button type="submit" variant="primary" disabled={save.isPending || !typed || isSaved}>
          {m.company_save()}
        </Button>
      </div>
    </form>
  );
};
