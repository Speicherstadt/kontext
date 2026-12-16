/** Per device: the conversation in the reading pane as cards or as one mail, and the cards' order. */
import { useId } from "react";
import { SettingsCard } from "@/components/settings-card";
import { Select } from "@/components/ui/select";
import {
  type ConversationLayout,
  type ConversationOrder,
  setConversationLayout,
  setConversationOrder,
  useConversationLayout,
  useConversationOrder,
} from "@/mail-core/conversation-settings";
import { m } from "@/paraglide/messages";

export const ConversationCard = () => {
  const layout = useConversationLayout();
  const order = useConversationOrder();
  const id = useId();
  return (
    <SettingsCard title={m.settings_conversation()} description={m.settings_conversation_hint()}>
      <div className="flex items-center justify-between gap-3 text-[14px]">
        <label htmlFor={`${id}-layout`}>{m.settings_conversation_layout()}</label>
        <Select<ConversationLayout>
          id={`${id}-layout`}
          value={layout}
          onValueChange={setConversationLayout}
          options={[
            { value: "cards", label: m.settings_conversation_cards() },
            { value: "single", label: m.settings_conversation_single() },
          ]}
          className="w-auto"
        />
      </div>
      {layout === "cards" ? (
        <div className="flex items-center justify-between gap-3 text-[14px]">
          <label htmlFor={`${id}-order`}>{m.settings_conversation_order()}</label>
          <Select<ConversationOrder>
            id={`${id}-order`}
            value={order}
            onValueChange={setConversationOrder}
            options={[
              { value: "newest", label: m.settings_conversation_newest() },
              { value: "oldest", label: m.settings_conversation_oldest() },
            ]}
            className="w-auto"
          />
        </div>
      ) : null}
    </SettingsCard>
  );
};
