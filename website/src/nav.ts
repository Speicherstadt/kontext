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
      {
        label: ["Encryption", "Verschlüsselung"],
        items: [
          ["encryption", "What is encrypted", "Was verschlüsselt ist"],
          ["encryption-keys", "Your key", "Dein Schlüssel"],
          ["encryption-mail", "PGP in mail", "PGP in Mails"],
          ["encryption-send", "Send confidentially", "Vertraulich senden"],
          ["encryption-chat", "Confidential chat", "Vertraulicher Chat"],
        ],
      },
      ["agents", "AI agents (MCP)", "KI-Agenten (MCP)"],
    ],
  },
  {
    label: ["Company admin", "Firmenverwaltung"],
    items: [
      ["company", "Overview", "Überblick"],
      {
        label: ["People and sign-in", "Personen und Anmeldung"],
        items: [
          ["company-employees", "Employees", "Mitarbeiter"],
          ["company-second-step", "Second step", "Zweite Stufe"],
          ["company-sign-in", "SSO and sign-out", "SSO und Abmelden"],
        ],
      },
      {
        label: ["Company settings", "Einstellungen der Firma"],
        items: [
          ["company-mailboxes", "Shared mailboxes and rooms", "Postfächer und Räume"],
          ["company-texts", "Signature, footer, app name", "Signatur, Pflichtangaben, App-Name"],
          ["company-email-security", "Email security", "E-Mail-Sicherheit"],
          ["company-server", "Server, backup, log", "Server, Sicherung, Protokoll"],
        ],
      },
      ["company-migration", "Migration", "Umzug"],
    ],
  },
  {
    label: ["App and account", "App und Konto"],
    items: [
      ["app", "App and phone", "App und Handy"],
      ["app-start", "Start page and search", "Startseite und Suche"],
      ["app-notifications", "Notifications", "Benachrichtigungen"],
      ["app-account", "Your account", "Dein Konto"],
      ["accessibility", "Accessibility", "Barrierefreiheit"],
      ["accessibility-keyboard", "Keyboard", "Tastatur"],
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
          {
            label: ["Mail", "Mail"],
            collapsed: true,
            items: [
              ["architecture-mail", "Reading mail", "Mails lesen"],
              ["architecture-mail-checks", "Sender and link checks", "Absender und Links prüfen"],
              ["architecture-mail-attachments", "Attachments", "Anhänge"],
              ["architecture-mail-send", "Sending", "Senden"],
              ["architecture-mail-followup", "Snooze and receipts", "Wiedervorlage und Quittungen"],
            ],
          },
          {
            label: ["Mailboxes", "Postfächer"],
            collapsed: true,
            items: [
              ["architecture-mailboxes", "Shared mailboxes", "Gemeinsame Postfächer"],
              ["architecture-team-mail", "Working as a team", "Als Team arbeiten"],
              ["architecture-other-mailboxes", "Other mailboxes", "Weitere Postfächer"],
              ["architecture-rules-search", "Rules and search", "Regeln und Suche"],
            ],
          },
          {
            label: ["Calendar and contacts", "Kalender und Kontakte"],
            collapsed: true,
            items: [
              ["architecture-calendar", "Calendar", "Kalender"],
              ["architecture-calendar-invitations", "Invitations", "Einladungen"],
              ["architecture-calendar-sharing", "Sharing", "Teilen"],
              ["architecture-contacts", "Contacts", "Kontakte"],
            ],
          },
          {
            label: ["Chat and telephony", "Chat und Telefonie"],
            collapsed: true,
            items: [
              ["architecture-chat", "Team chat", "Team-Chat"],
              ["architecture-chat-content", "Chat files and cards", "Dateien und Karten im Chat"],
              ["architecture-calls", "Calls and live connection", "Anrufe und Live-Verbindung"],
              ["architecture-telephony", "Telephony", "Telefonie"],
            ],
          },
          {
            label: ["Tasks, documents, agents", "Aufgaben, Dokumente, Agenten"],
            collapsed: true,
            items: [
              ["architecture-modules", "Tasks", "Aufgaben"],
              ["architecture-documents", "Documents", "Dokumente"],
              ["architecture-agents", "Agents (MCP)", "Agenten (MCP)"],
            ],
          },
          {
            label: ["Company admin", "Firmenverwaltung"],
            collapsed: true,
            items: [
              ["architecture-company", "Company admin", "Firmenverwaltung"],
              ["architecture-company-texts", "Signatures and texts", "Signaturen und Texte"],
              [
                "architecture-company-operation",
                "Server, backup, log",
                "Server, Backup, Protokoll",
              ],
              ["architecture-migration", "Migration", "Umzug"],
            ],
          },
          {
            label: ["App and sign-in", "App und Anmeldung"],
            collapsed: true,
            items: [
              ["architecture-app", "App and devices", "App und Geräte"],
              [
                "architecture-notifications",
                "Notifications and start page",
                "Benachrichtigungen und Start",
              ],
              ["architecture-sign-in", "Sign-in", "Anmeldung"],
              ["architecture-sessions", "Sessions and access", "Sitzungen und Zugänge"],
            ],
          },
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
