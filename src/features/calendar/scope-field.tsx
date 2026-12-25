/** Bei einem Termin aus einer Serie: Gilt die Änderung nur ihm, auch den folgenden oder der Serie? */
import { m } from "@/paraglide/messages";

export type Scope = "this" | "following" | "series";

export const ScopeField = ({
  scope,
  onChange,
}: {
  scope: Scope;
  onChange: (scope: Scope) => void;
}) => (
  <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
    <legend className="mb-1.5 p-0 text-[13px] text-muted">{m.calendar_scope()}</legend>
    {(
      [
        ["this", m.calendar_scope_this()],
        ["following", m.calendar_scope_following()],
        ["series", m.calendar_scope_series()],
      ] as const
    ).map(([value, label]) => (
      <label key={value} className="flex pointer-coarse:min-h-11 items-center gap-2 text-[14px]">
        <input
          type="radio"
          name="scope"
          value={value}
          checked={scope === value}
          onChange={() => onChange(value)}
          className="size-4 accent-[var(--accent)]"
        />
        {label}
      </label>
    ))}
  </fieldset>
);
