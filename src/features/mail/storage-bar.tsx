/** Der belegte Speicher eines gemeinsamen Postfachs, unten in der linken Spalte (mail-sidebar.tsx). */
import { cn } from "@/lib/cn";
import { formatSize } from "@/lib/format";
import { storageLevel } from "@/lib/storage";
import { m } from "@/paraglide/messages";
import { useQuota } from "./queries";

export const StorageBar = ({
  accountId,
  mailboxLabel,
}: {
  accountId: string;
  mailboxLabel: string;
}) => {
  const { data: quota } = useQuota(accountId);
  if (!quota) return null;
  const level = storageLevel(quota.used, quota.limit);
  return (
    <div className="flex flex-col gap-2 px-2.5">
      {level ? (
        <div className="h-1 overflow-hidden rounded-full bg-subtle">
          <div
            className={cn(
              "h-full rounded-full",
              level.tone === "full" ? "bg-danger" : level.tone === "warn" ? "bg-warn" : "bg-muted",
            )}
            style={{ width: `${Math.max(level.percent, 1.5)}%` }}
          />
        </div>
      ) : null}
      <div className="text-[12px] text-muted">
        <div className="truncate" title={mailboxLabel}>
          {mailboxLabel}
        </div>
        {quota.limit
          ? m.mail_storage({ used: formatSize(quota.used), total: formatSize(quota.limit) })
          : formatSize(quota.used)}
      </div>
    </div>
  );
};
