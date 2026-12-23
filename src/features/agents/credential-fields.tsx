/**
 * Password and (with two-factor sign-in) code, asked again before an agent gets access: its
 * connection signs in at Stalwart on its own (server/mcp/routes.ts, server/mcp/oauth.ts).
 */

import { CheckboxField } from "@/components/ui/field";
import { Input, Label } from "@/components/ui/input";
import { m } from "@/paraglide/messages";

export type Credentials = { password: string; code: string };

export const CredentialFields = ({
  value,
  onChange,
  withCode,
}: {
  value: Credentials;
  onChange: (value: Credentials) => void;
  withCode: boolean;
}) => (
  <>
    <Label>
      {m.agents_password()}
      <Input
        type="password"
        value={value.password}
        onChange={(e) => onChange({ ...value, password: e.target.value })}
        autoComplete="current-password"
        required
      />
    </Label>
    {withCode ? (
      <Label>
        {m.login_code()}
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          value={value.code}
          onChange={(e) => onChange({ ...value, code: e.target.value.replace(/\D/g, "") })}
          required
        />
      </Label>
    ) : null}
  </>
);

/** The write right, as a checkbox with what it allows and what it never does. */
export const WriteChoice = ({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <CheckboxField
    checked={checked}
    onChange={(event) => onChange(event.target.checked)}
    label={m.agents_write()}
    hint={m.agents_write_hint()}
  />
);
