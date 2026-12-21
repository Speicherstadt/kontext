import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { useClient } from "@/auth/auth";
import { useChannels } from "@/chat-core/queries";
import { useMe } from "@/directory/queries";
import { CallHost } from "@/features/calls/call-host";
import { useChatAnnouncer } from "@/features/chat/use-chat-announcer";
import { DocumentsHost } from "@/features/documents/documents-host";
import { useLive } from "@/features/live/use-live";
import { keepPushSubscription } from "@/features/notifications/device-settings";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { useKeptUnlocked } from "@/features/pgp/kept-unlocked";
import { useUnlockAfterSignIn } from "@/features/pgp/passkey-unlock";
import { PhoneHost } from "@/features/phone/phone-host";
import { SecureCodesDialog } from "@/features/secure/codes-dialog";
import { subscribeToChanges } from "@/jmap/push";
import { totalUnread } from "@/lib/chat";
import { useInboxes } from "@/mail-core/accounts";
import { useAppBadge } from "@/pwa/badge";
import { AppShell, railButton } from "@/shell/app-shell";
import { IdleGuard } from "@/shell/idle-guard";
import { StartScreen } from "@/shell/start-screen";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context, location }) => {
    if (!context.client) throw redirect({ to: "/login", search: { redirect: location.href } });
  },
  component: AppLayout,
  // While the first page's route works (the JMAP session behind /mail): the page's shape, as
  // main.tsx shows it during the session check, instead of a blank.
  pendingComponent: StartScreen,
});

/** Server changes (new mail, another device, a colleague in a shared mailbox) refresh the views. */
const usePush = () => {
  const client = useClient();
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeToChanges(
        client,
        (changed) => {
          for (const accountId of Object.keys(changed)) {
            void queryClient.invalidateQueries({ queryKey: [accountId] });
          }
        },
        // What arrived before the stream was up: the lists and the folders' counts again.
        () => {
          void queryClient.invalidateQueries({
            predicate: (query) =>
              query.queryKey[1] === "emails" || query.queryKey[1] === "mailboxes",
          });
        },
      ),
    [client, queryClient],
  );
};

function AppLayout() {
  usePush();
  // Notifications with Kontext closed: this browser's subscription belongs to this sign-in.
  useEffect(() => void keepPushSubscription(), []);
  useLive(useMe(), useChatAnnouncer());
  // Der eigene Schlüssel, auf diesem Gerät entsperrt behalten, wenn man es wählt (Einstellungen →
  // Verschlüsselung), oder geöffnet mit dem Passkey, mit dem man sich gerade angemeldet hat.
  useKeptUnlocked();
  useUnlockAfterSignIn();
  // Unread mail of all inboxes and unread chat messages on the app's icon.
  const unreadMail = useInboxes().reduce((sum, inbox) => sum + inbox.mailbox.unreadEmails, 0);
  useAppBadge(unreadMail + totalUnread(useChannels().channels));
  return (
    <AppShell bell={<NotificationBell className={railButton(false)} />}>
      <Outlet />
      <DocumentsHost />
      <CallHost />
      <SecureCodesDialog />
      <PhoneHost />
      <IdleGuard />
    </AppShell>
  );
}
