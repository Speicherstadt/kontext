import {
  Accessibility,
  Bot,
  Building2,
  CalendarDays,
  FileText,
  ListTodo,
  LockKeyhole,
  Mail,
  MessagesSquare,
  Phone,
  Smartphone,
} from "lucide-static";
import type { CardIcons } from "../theme/cards.ts";

/**
 * Die Seitenleiste; der Name hier ist auch der Titel der Seite (Browser-Tab, Vorschau eines Links,
 * „vorige/nächste Seite“). Die Überschrift auf der Seite steht im Markdown selbst. Der dritte Name
 * steht in der deutschen Seitenleiste. Wo eine Seite im Front Matter `title:` hat, ist der der Titel.
 */
type Page = readonly [slug: string, label: string, german: string];
type Group = {
  label: string;
  german: string;
  collapsed?: boolean;
  items: readonly (Page | Group)[];
};

export const nav: readonly (Page | Group)[] = [
  ["index", "Start", "Start"],
  ["ueberblick", "Overview", "Überblick"],
  {
    label: "Features",
    german: "Funktionen",
    items: [
      ["mail", "Mail", "Mail"],
      ["calendar-contacts", "Calendar and contacts", "Kalender und Kontakte"],
      ["tasks", "Tasks", "Aufgaben"],
      ["chat", "Team chat and video calls", "Team-Chat und Videoanrufe"],
      ["telephony", "Telephony (CTI)", "Telefonie (CTI)"],
      ["documents", "Documents", "Dokumente"],
      ["encryption", "Encryption", "Verschlüsselung"],
      ["agents", "AI agents (MCP)", "KI-Agenten (MCP)"],
      ["company", "Company admin and migration", "Firmenverwaltung und Umzug"],
      ["app", "App, phone and account", "App, Handy und Konto"],
      ["accessibility", "Accessibility", "Barrierefreiheit"],
    ],
  },
  {
    label: "Operations",
    german: "Betrieb",
    items: [
      ["hosted", "Hosted or with a partner", "Gehostet oder mit Partner"],
      {
        label: "Installation",
        german: "Installation",
        collapsed: true,
        items: [
          ["installation", "Main path", "Hauptweg"],
          ["installation-modules", "Optional features", "Zusatzfunktionen"],
          [
            "installation-company-admin",
            "Company admin on the server",
            "Firmenverwaltung auf dem Server",
          ],
          ["installation-enterprise", "Stalwart Enterprise", "Stalwart Enterprise"],
          ["installation-backups", "Backups", "Sicherungen"],
          ["installation-updates", "Updates", "Updates"],
          ["installation-reference", "Reference", "Nachschlagen"],
        ],
      },
      ["vps", "Setting up a VPS", "VPS einrichten"],
    ],
  },
  {
    label: "Technical",
    german: "Technik",
    items: [
      {
        label: "Architecture",
        german: "Architektur",
        collapsed: true,
        items: [
          ["architecture", "Overview", "Überblick"],
          ["architecture-mailboxes", "Mailboxes, rules and search", "Postfächer, Regeln und Suche"],
          ["architecture-mail", "Reading and sending mail", "Mails lesen und senden"],
          ["architecture-calendar", "Calendar and contacts", "Kalender und Kontakte"],
          [
            "architecture-chat",
            "Team chat, calls and live connection",
            "Team-Chat, Anrufe und Live-Verbindung",
          ],
          ["architecture-telephony", "Telephony", "Telefonie"],
          [
            "architecture-modules",
            "Tasks, documents and agents",
            "Aufgaben, Dokumente und Agenten",
          ],
          ["architecture-company", "Company admin and migration", "Firmenverwaltung und Umzug"],
          ["architecture-app", "App and notifications", "App und Benachrichtigungen"],
          ["architecture-sign-in", "Sign-in", "Anmeldung"],
          ["architecture-encryption", "Encryption", "Verschlüsselung"],
        ],
      },
      ["development", "Development", "Entwicklung"],
      ["demo-build", "Demo", "Demo"],
      ["mitwirken", "Contributing", "Mitwirken"],
    ],
  },
];

const isPage = (entry: Page | Group): entry is Page => Array.isArray(entry);

const pages = (entries: readonly (Page | Group)[]): Page[] =>
  entries.flatMap((entry) => (isPage(entry) ? [entry] : pages(entry.items)));

export const labels: ReadonlyMap<string, string> = new Map(
  pages(nav).map(([slug, label]) => [slug, label]),
);

type Named = { label: string; translations: { de: string } };
type SidebarItem = Named & ({ slug: string } | { collapsed: boolean; items: SidebarItem[] });

export const sidebar = (entries: readonly (Page | Group)[] = nav): SidebarItem[] =>
  entries.map((entry) =>
    isPage(entry)
      ? { slug: entry[0], label: entry[1], translations: { de: entry[2] } }
      : {
          label: entry.label,
          translations: { de: entry.german },
          collapsed: entry.collapsed ?? false,
          items: sidebar(entry.items),
        },
  );

/** Die Symbole der Karten im Überblick (theme/cards.ts) */
export const icons: CardIcons = {
  mail: Mail,
  "calendar-contacts": CalendarDays,
  tasks: ListTodo,
  chat: MessagesSquare,
  telephony: Phone,
  documents: FileText,
  encryption: LockKeyhole,
  agents: Bot,
  company: Building2,
  app: Smartphone,
  accessibility: Accessibility,
};
