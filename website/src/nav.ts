/**
 * Die Seitenleiste; der Name hier ist auch der Titel der Seite (Browser-Tab, Vorschau eines Links,
 * „vorige/nächste Seite“). Die Überschrift auf der Seite steht im Markdown selbst.
 */
type Page = readonly [slug: string, label: string];
type Group = { label: string; collapsed?: boolean; items: readonly (Page | Group)[] };

export const nav: readonly (Page | Group)[] = [
  ["index", "Start"],
  ["ueberblick", "Overview"],
  {
    label: "Features",
    items: [
      ["mail", "Mail"],
      ["calendar-contacts", "Calendar and contacts"],
      ["tasks", "Tasks"],
      ["chat", "Team chat and video calls"],
      ["telephony", "Telephony (CTI)"],
      ["documents", "Documents"],
      ["encryption", "Encryption"],
      ["agents", "AI agents (MCP)"],
      ["company", "Company admin and migration"],
      ["app", "App, phone and account"],
      ["accessibility", "Accessibility"],
    ],
  },
  {
    label: "Operations",
    items: [
      ["hosted", "Hosted or with a partner"],
      {
        label: "Installation",
        collapsed: true,
        items: [
          ["installation", "Main path"],
          ["installation-modules", "Optional features"],
          ["installation-company-admin", "Company admin on the server"],
          ["installation-enterprise", "Stalwart Enterprise"],
          ["installation-backups", "Backups"],
          ["installation-updates", "Updates"],
          ["installation-reference", "Reference"],
        ],
      },
      ["vps", "Setting up a VPS"],
    ],
  },
  {
    label: "Technical",
    items: [
      {
        label: "Architecture",
        collapsed: true,
        items: [
          ["architecture", "Overview"],
          ["architecture-mailboxes", "Mailboxes, rules and search"],
          ["architecture-mail", "Reading and sending mail"],
          ["architecture-calendar", "Calendar and contacts"],
          ["architecture-chat", "Team chat, calls and live connection"],
          ["architecture-telephony", "Telephony"],
          ["architecture-modules", "Tasks, documents and agents"],
          ["architecture-company", "Company admin and migration"],
          ["architecture-app", "App and notifications"],
          ["architecture-sign-in", "Sign-in"],
          ["architecture-encryption", "Encryption"],
        ],
      },
      ["development", "Development"],
      ["demo-build", "Demo"],
      ["mitwirken", "Contributing"],
    ],
  },
];

const isPage = (entry: Page | Group): entry is Page => Array.isArray(entry);

const pages = (entries: readonly (Page | Group)[]): Page[] =>
  entries.flatMap((entry) => (isPage(entry) ? [entry] : pages(entry.items)));

export const labels: ReadonlyMap<string, string> = new Map(pages(nav));

type SidebarItem =
  | { label: string; slug: string }
  | { label: string; collapsed: boolean; items: SidebarItem[] };

export const sidebar = (entries: readonly (Page | Group)[] = nav): SidebarItem[] =>
  entries.map((entry) =>
    isPage(entry)
      ? { slug: entry[0], label: entry[1] }
      : {
          label: entry.label,
          collapsed: entry.collapsed ?? false,
          items: sidebar(entry.items),
        },
  );
