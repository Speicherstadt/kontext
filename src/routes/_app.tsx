import { createFileRoute, Outlet, redirect, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { useChannels } from "@/chat-core/queries";
import { useMe } from "@/directory/queries";
import { CallHost } from "@/features/calls/call-host";
import { useChatAnnouncer } from "@/features/chat/use-chat-announcer";
import { DocumentsHost } from "@/features/documents/documents-host";
import { useLive } from "@/features/live/use-live";
import { usePush } from "@/features/live/use-push";
import { useSharedAccounts } from "@/features/live/use-shared-accounts";
import { keepPushSubscription } from "@/features/notifications/device-settings";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { KeepFresh } from "@/features/offline/keep-fresh";
import { useKeptUnlocked } from "@/features/pgp/kept-unlocked";
import { useUnlockAfterSignIn } from "@/features/pgp/passkey-unlock";
import { PhoneHost } from "@/features/phone/phone-host";
import { SecondStepNotice } from "@/features/second-step/notice";
import { SecureCodesDialog } from "@/features/secure/codes-dialog";
import { totalUnread } from "@/lib/chat";
import { useInboxes } from "@/mail-core/accounts";
import { useAppBadge } from "@/pwa/badge";
import { AppShell, railButton } from "@/shell/app-shell";
import { IdleGuard } from "@/shell/idle-guard";
import { opensStart, StartScreen } from "@/shell/start-screen";

export const Route = createFileRoute("/_app")({
  beforeLoad: ({ context, location }) => {
    if (!context.client) throw redirect({ to: "/login", search: { redirect: location.href } });
  },
  component: AppLayout,
  // While the first page's route works (the JMAP session behind /mail): the page's shape, as
  // main.tsx shows it during the session check, instead of a blank.
  pendingComponent: PendingScreen,
});

function PendingScreen() {
  return <StartScreen tiles={opensStart(useLocation().pathname)} />;
}

function AppLayout() {
  usePush();
  useSharedAccounts();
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
    <AppShell
      bell={<NotificationBell className={railButton(false)} />}
      notice={<SecondStepNotice />}
    >
      <Outlet />
      <DocumentsHost />
      <CallHost />
      <SecureCodesDialog />
      <PhoneHost />
      <IdleGuard />
      <KeepFresh />
    </AppShell>
  );
}
