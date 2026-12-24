/** The switch for system notifications on this device, in the bell and in the settings. */
import { useHint } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { m } from "@/paraglide/messages";
import {
  notificationsSupported,
  setDeviceNotifications,
  useDeviceNotifications,
} from "./device-settings";
import { PushMailboxes } from "./push-mailboxes";

export const DeviceSwitch = () => {
  const on = useDeviceNotifications();
  const toast = useToast();
  const hint = useHint(m.notifications_device_hint());
  if (!notificationsSupported()) {
    return <p className="m-0 text-[13px] text-muted">{m.notifications_unsupported()}</p>;
  }
  const toggle = async (next: boolean) => {
    if (!(await setDeviceNotifications(next))) toast.show(m.notifications_device_denied(), "error");
  };
  return (
    <div className="flex flex-col gap-1">
      <Switch
        checked={on}
        onChange={(next) => void toggle(next)}
        aria-describedby={hint.describedBy}
      >
        {m.notifications_device()}
      </Switch>
      {hint.hint}
      {on ? (
        <div className="mt-2">
          <PushMailboxes />
        </div>
      ) : null}
    </div>
  );
};
