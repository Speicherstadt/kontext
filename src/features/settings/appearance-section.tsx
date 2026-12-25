/**
 * Per device: light or dark, the language, the page Kontext opens with, the apps in the phone's tab bar, the mail list as single mails or
 * conversations, the conversation in the reading pane as cards or one mail, what swiping a mail does, the working hours in the calendar, Kontext as an app, notifications; and the keyboard shortcuts for reference.
 */
import { Monitor, Moon, Sun } from "lucide-react";
import { useId } from "react";
import { SettingsCard } from "@/components/settings-card";
import { ShortcutList } from "@/components/shortcuts-dialog";
import { setThemeChoice, useTheme } from "@/components/theme/use-theme";
import { useHint } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import { UNDO_CHOICES, type UndoSeconds } from "@/lib/schedule";
import type { ThemeChoice } from "@/lib/theme";
import {
  setAskEmpty,
  setUndoSeconds,
  useAskEmpty,
  useUndoSeconds,
} from "@/mail-core/send-settings";
import { setThreadView, useThreadView } from "@/mail-core/thread-view";
import { m } from "@/paraglide/messages";
import { DeviceSwitch } from "../notifications/device-switch";
import { AppSection } from "./app-section";
import { ConversationCard } from "./conversation-card";
import { LanguageCard } from "./language-card";
import { OpenWithCard } from "./open-with-card";
import { SwipeCard } from "./swipe-card";
import { TabBarSection } from "./tab-bar-section";
import { WorkHoursCard } from "./work-hours-card";

const CHOICES: [ThemeChoice, () => string, typeof Sun][] = [
  ["system", m.settings_theme_system, Monitor],
  ["light", m.settings_theme_light, Sun],
  ["dark", m.settings_theme_dark, Moon],
];

/** Die Liste als Unterhaltungen, „Rückgängig“ und die Rückfrage ohne Betreff oder Text. */
export const MailCard = () => {
  const threads = useThreadView();
  const undo = useUndoSeconds();
  const askEmpty = useAskEmpty();
  const undoId = useId();
  const threadsHint = useHint(m.settings_threads_hint());
  const undoHint = useHint(m.settings_undo_hint(), "mt-1");
  const askEmptyHint = useHint(m.settings_ask_empty_hint());
  return (
    <SettingsCard title={m.settings_mail_list()}>
      <div className="flex flex-col gap-1">
        <Switch
          checked={threads}
          onChange={setThreadView}
          aria-describedby={threadsHint.describedBy}
        >
          {m.settings_threads()}
        </Switch>
        {threadsHint.hint}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-[14px]">
        <label htmlFor={undoId}>{m.settings_undo()}</label>
        <Select
          id={undoId}
          aria-describedby={undoHint.describedBy}
          value={String(undo)}
          onValueChange={(value) => setUndoSeconds(Number(value) as UndoSeconds)}
          options={UNDO_CHOICES.map((seconds) => ({
            value: String(seconds),
            label: seconds ? m.settings_undo_seconds({ seconds }) : m.settings_undo_off(),
          }))}
          className="w-auto"
        />
      </div>
      {undoHint.hint}
      <div className="mt-3 flex flex-col gap-1">
        <Switch
          checked={askEmpty}
          onChange={setAskEmpty}
          aria-describedby={askEmptyHint.describedBy}
        >
          {m.settings_ask_empty()}
        </Switch>
        {askEmptyHint.hint}
      </div>
    </SettingsCard>
  );
};

export const AppearanceSection = () => {
  const { choice } = useTheme();
  return (
    <>
      <SettingsCard title={m.settings_theme()} description={m.settings_theme_hint()}>
        <fieldset className="m-0 grid grid-cols-3 gap-2 border-0 p-0">
          <legend className="sr-only">{m.settings_theme()}</legend>
          {CHOICES.map(([value, label, Icon]) => (
            <label
              key={value}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-[14px]",
                choice === value ? "border-fg bg-subtle font-medium" : "border-border",
              )}
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={choice === value}
                onChange={() => setThemeChoice(value)}
                className="sr-only"
              />
              <Icon size={20} />
              {label()}
            </label>
          ))}
        </fieldset>
      </SettingsCard>
      <LanguageCard />
      <OpenWithCard />
      <TabBarSection />
      <AppSection />
      <MailCard />
      <ConversationCard />
      <SwipeCard />
      <WorkHoursCard />
      <SettingsCard title={m.notifications_title()}>
        <DeviceSwitch />
      </SettingsCard>
      <SettingsCard title={m.shortcuts_title()} description={m.shortcuts_hint()}>
        <ShortcutList />
      </SettingsCard>
    </>
  );
};
