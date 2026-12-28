import { type CardIcons, type Nav, titles as titlesOf } from "@speicherstadt/docs";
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

import { LANGUAGES } from "./site.ts";

/** Datei, englischer Name (auch der Titel der Seite) und deutscher Name in der Seitenleiste */
export const nav: Nav = [
  ["index", "Start", "Start"],
  ["ueberblick", "Overview", "Überblick"],
  {
    label: ["Mail", "Mail"],
    items: [
      ["mail", "Overview", "Überblick"],
      {
        label: ["Every day", "Alltag"],
        items: [
          ["mail-reading", "Read", "Lesen"],
          ["mail-organize", "Sort, search, delete", "Ordnen, suchen, löschen"],
          ["mail-folders", "Folders", "Ordner"],
          ["mail-writing", "Write", "Schreiben"],
          ["mail-sending", "Send", "Senden"],
        ],
      },
      {
        label: ["Team and settings", "Team und Einstellungen"],
        items: [
          ["mail-team", "Shared mailboxes", "Gemeinsame Postfächer"],
          ["mail-rules", "Rules and out of office", "Regeln und Abwesenheit"],
          ["mail-signatures", "Signatures and snippets", "Signaturen und Textbausteine"],
          ["mail-addresses", "Other addresses", "Weitere Adressen"],
          ["mail-security", "Security", "Sicherheit"],
        ],
      },
    ],
  },
  {
    label: ["Calendar and contacts", "Kalender und Kontakte"],
    items: [
      ["calendar-contacts", "Calendar and contacts", "Kalender und Kontakte"],
      ["calendar", "Calendar", "Kalender"],
      ["calendar-events", "Events", "Termine"],
      ["calendar-invitations", "Invitations", "Einladungen"],
      ["calendar-sharing", "Share, subscribe, import", "Teilen, abonnieren, importieren"],
      ["contacts", "Contacts", "Kontakte"],
    ],
  },
  {
    label: ["Features", "Funktionen"],
    items: [
      ["tasks", "Tasks", "Aufgaben"],
      ["chat", "Team chat and video calls", "Team-Chat und Videoanrufe"],
      {
        label: ["Telephony", "Telefonie"],
        items: [
          ["telephony", "Telephony (CTI)", "Telefonie (CTI)"],
          ["telephony-setup", "Set up and FAQ", "Einrichten und Fragen"],
        ],
      },
      ["documents", "Documents", "Dokumente"],
      ["encryption", "Encryption", "Verschlüsselung"],
      ["agents", "AI agents (MCP)", "KI-Agenten (MCP)"],
      ["company", "Company admin and migration", "Firmenverwaltung und Umzug"],
      ["app", "App, phone and account", "App, Handy und Konto"],
      ["accessibility", "Accessibility", "Barrierefreiheit"],
    ],
  },
  {
    label: ["Operations", "Betrieb"],
    items: [
      ["hosted", "Hosted or with a partner", "Gehostet oder mit Partner"],
      {
        label: ["Installation", "Installation"],
        collapsed: true,
        items: [
          ["installation", "Main path", "Hauptweg"],
          ["installation-stalwart", "Stalwart settings", "Stalwart-Einstellungen"],
          ["installation-setup-command", "The setup command", "Der Einrichtungsbefehl"],
          {
            label: ["Features", "Funktionen"],
            collapsed: true,
            items: [
              [
                "installation-company-admin",
                "Company admin on the server",
                "Firmenverwaltung auf dem Server",
              ],
              ["installation-modules", "Optional features", "Zusatzfunktionen"],
              ["installation-telephony", "Telephony", "Telefonie"],
              ["installation-enterprise", "Stalwart Enterprise", "Stalwart Enterprise"],
              ["installation-sso", "Entra ID sign-in", "Anmeldung mit Entra ID"],
            ],
          },
          {
            label: ["Operation", "Betrieb"],
            collapsed: true,
            items: [
              ["installation-backups", "Backups", "Sicherungen"],
              ["installation-restore", "Restore", "Wiederherstellen"],
              ["installation-updates", "Updates", "Updates"],
              [
                "installation-stalwart-versions",
                "Older Stalwart versions",
                "Ältere Stalwart-Versionen",
              ],
              ["installation-stalwart-016", "Stalwart 0.16 to 1.0", "Stalwart 0.16 auf 1.0"],
              ["installation-troubleshooting", "Troubleshooting", "Fehlersuche"],
            ],
          },
          {
            label: ["Reference", "Nachschlagen"],
            collapsed: true,
            items: [
              ["installation-reference", "Settings", "Einstellungen"],
              ["installation-hardening", "Hardening and blocklists", "Härtung und Sperrlisten"],
              ["installation-reverse-proxy", "Reverse proxy", "Reverse Proxy"],
            ],
          },
        ],
      },
      {
        label: ["Setting up a VPS", "VPS einrichten"],
        collapsed: true,
        items: [
          ["vps", "Access and mail ports", "Zugang und Mail-Ports"],
          ["vps-kontext", "Podman and Kontext", "Podman und Kontext"],
          ["vps-stalwart", "Stalwart by command line", "Stalwart ohne Oberfläche"],
          ["vps-go-live", "Backup and go-live", "Backup und Umstellung"],
        ],
      },
    ],
  },
  {
    label: ["Technical", "Technik"],
    items: [
      {
        label: ["Architecture", "Architektur"],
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
      {
        label: ["Development", "Entwicklung"],
        collapsed: true,
        items: [
          ["development", "Local setup", "Lokal entwickeln"],
          ["development-stand-ins", "Stand-ins", "Attrappen"],
          ["development-data", "Stalwart and test data", "Stalwart und Testdaten"],
          ["development-tests", "Tests", "Tests"],
          ["development-e2e", "Robust E2E tests", "Robuste E2E-Tests"],
          ["development-ci", "CI and documentation", "CI und Doku"],
          ["development-release", "Screenshots, releases, demo", "Screenshots, Releases, Demo"],
        ],
      },
      ["demo-build", "Demo", "Demo"],
      ["mitwirken", "Contributing", "Mitwirken"],
    ],
  },
];

export const titles = titlesOf(nav, Object.keys(LANGUAGES));

/** Die Symbole der Karten im Überblick */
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
