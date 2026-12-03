<div align="center">

<h1>Kontext: deine eigene Alternative zu Google Workspace und Microsoft 365</h1>

<a href="https://kontext.email/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/mail-dark.png">
  <img src="docs/screenshots/mail.png" alt="Kontext im Browser: der Posteingang mit Kategorien, Ordnern pro Kunde und einer Mail mit PDF-Vorschau" width="900">
</picture></a>

**Mail, Kalender, Chat, Dokumente und Telefon für dein Team – auf deinem eigenen Server, Open Source**<br>
Ohne Kosten pro Benutzer. Made in Europe.

![Status: Beta](https://img.shields.io/badge/Status-Beta-orange)
[![CI](https://github.com/Speicherstadt/kontext/actions/workflows/ci.yml/badge.svg)](https://github.com/Speicherstadt/kontext/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Speicherstadt/kontext?logo=github&label=release)](https://github.com/Speicherstadt/kontext/releases/latest)
[![Lizenz: AGPL-3.0](https://img.shields.io/badge/Lizenz-AGPL--3.0-blue)](LICENSE)
[![Doku](https://img.shields.io/badge/Doku-kontext.email-4f46e5?logo=zensical&logoColor=white)](https://kontext.email/)
[![Docker Pulls](https://img.shields.io/docker/pulls/tristanteu/kontext?logo=docker&logoColor=white)](https://hub.docker.com/r/tristanteu/kontext)

[Warum?](#warum-kontext) •
[Funktionen](#funktionen) •
[Schnellstart](#schnellstart) •
[FAQ](#faq) •
[Dokumentation](https://kontext.email/) •
[Entwicklung](#entwicklung)

🖱️ **[Demo ausprobieren](https://kontext.email/demo/)**: mit Beispieldaten, im Browser, ohne Installation •
🖼️ **[Rundgang in Bildern](https://kontext.email/)**

<sub>English: a self-hosted, open-source alternative to Google Workspace and Microsoft 365 for small teams: mail, calendar, contacts, tasks, team chat with video calls, the company phone and documents in one app, on your own server and with no per-user fees. Built on the Stalwart mail server (JMAP) and standard protocols, so Outlook, Thunderbird, iPhone and Android keep working. The app is in German and English; the [documentation](https://kontext.email/) is in German.</sub>

</div>

> [!WARNING]
> **Beta:** Kontext wird noch stark weiterentwickelt. Vor jedem Update ein Backup machen
> ([Backups](https://kontext.email/installation.html#5-backups)).

## Warum Kontext?

**Fühlt sich vertraut an. Gehört dir.**

Google Workspace und Microsoft 365 sind bequem, aber jeder Benutzer kostet jeden Monat, und die
Daten liegen bei einem US-Konzern. Kontext fühlt sich im Browser und am Handy genauso an, läuft
aber auf **deinem** Server.

**Für wen?** Kleine Betriebe, die den Komfort von Google Workspace auf dem eigenen Server wollen:
Selbstständige, Handwerk, Kanzleien und Praxen, kleine und mittlere Betriebe. Dazu Selfhoster,
die eine Weboberfläche für den Mailserver [Stalwart](https://stalw.art) suchen: Kontext ist ein
JMAP-Client für Mail, Kalender und Kontakte auf Stalwart, siehe
[Architektur](https://kontext.email/architecture.html).

- **Deine Daten bleiben bei dir**: Mails, Termine, Kontakte, Chat und Anrufe liegen auf deinem
  Server, in Europa oder im eigenen Büro. Kein US-Anbieter dazwischen, keine Tracker.
- **Keine Kosten pro Kopf**: Zehn Mitarbeiter kosten dasselbe wie einer; bezahlt wird der Server.
- **Alles zum Kunden an einem Ort**: seine letzten Mails, nächsten Termine, offenen Aufgaben und
  Anrufe – ein kleines CRM ohne Extra-Tool.
- **Eine App statt fünf**: Mail, Kalender, Aufgaben, Team-Chat mit Videocalls, das Firmentelefon
  und Dokumente, mit einer Anmeldung.
- **Offen, kein Lock-in**: Open Source (AGPL) und Standardprotokolle, damit Outlook, Thunderbird,
  iPhone und Android weiter funktionieren und du jederzeit alles mitnehmen kannst.

## Funktionen

Kurz je Bereich; die Details stehen auf der verlinkten Seite der [Dokumentation](https://kontext.email/ueberblick.html).

| Bereich | Was Kontext kann |
|---|---|
| ✉️ [Mail](https://kontext.email/mail.html) | Gemeinsame Postfächer wie info@, Mails zuweisen, Vertretung, Regeln und Kategorien, Suche auch in Anhängen, maskierte Adressen |
| 📅 [Kalender](https://kontext.email/calendar-contacts.html) | Team-Kalender, Einladungen mit einem Klick beantworten, „Wer hat Zeit?“, Räume und Geräte buchen, Videobesprechung pro Termin |
| 👥 [Kontakte](https://kontext.email/calendar-contacts.html#kontakte) | Der Kunde auf einen Blick: letzte Mails, nächste Termine, offene Aufgaben und Anrufe |
| ✅ [Aufgaben](https://kontext.email/tasks.html) | Liste oder Kanban-Board pro Postfach, aus Mail, Chat, Termin oder verpasstem Anruf |
| 💬 [Team-Chat & Video](https://kontext.email/chat.html) | Kanäle und Direktnachrichten, Mails als Karten, Videocalls und Bildschirm teilen auf dem eigenen Server |
| 📞 [Telefonie (CTI)](https://kontext.email/telephony.html) | Bestehende Fritzbox oder SIP-Cloud-Telefonanlage, Anrufe klingeln mit dem Kontakt des Anrufers, Anrufen per Klick, Anrufnotizen und letzte Anrufe am Kontakt |
| 🔐 [Verschlüsselung](https://kontext.email/encryption.html) | OpenPGP und S/MIME, vertraulich senden an jeden, verschlüsselter Speicher und Backups |
| 📄 [Dokumente](https://kontext.email/documents.html) | Word, Excel, PowerPoint und PDF im Browser mit [Schreibzeug](https://github.com/Speicherstadt/schreibzeug) |
| 🤖 [KI-Agenten (MCP)](https://kontext.email/agents.html) | Claude und andere Agenten schlagen mit deinen Rechten nach und schreiben Entwürfe |
| 🏢 [Firmenverwaltung](https://kontext.email/company.html) | Mitarbeiter, Postfächer, Räume und Geräte sowie Rechte ohne IT-Kenntnisse, Firmen-Signatur, Umzug von Microsoft 365 und Gmail |
| 📱 [Auf jedem Gerät](https://kontext.email/app.html) | App ohne App Store, Push-Benachrichtigungen, Passkeys, hell und dunkel, Version unter „Über Kontext“ |

Außerdem: [Barrierefreiheit](https://kontext.email/accessibility.html), alles per Tastatur und bei jedem Push gegen WCAG 2.2 AA geprüft.

## Screenshots

<table>
  <tr>
    <td width="50%"><a href="docs/screenshots/shared-mailbox.png?raw=true"><img src="docs/screenshots/shared-mailbox.png" alt="Gemeinsames Postfach info@ in Kontext: eine Kundenanfrage zur Wärmepumpe mit der Kategorie In Bearbeitung"></a><br><sub><b>Gemeinsames Postfach</b>: info@ fürs ganze Team</sub></td>
    <td width="50%"><a href="docs/screenshots/contacts.png?raw=true"><img src="docs/screenshots/contacts.png" alt="Kontakt Markus Hoffmann mit nächsten Terminen und letzten Mails, wie ein kleines CRM"></a><br><sub><b>Kontakte</b>: der Kunde auf einen Blick</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/screenshots/calendar.png?raw=true"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/calendar-dark.png"><img src="docs/screenshots/calendar.png" alt="Teamkalender in der Wochenansicht mit Baubesprechung, Wartungstermin und Monatsübersicht"></picture></a><br><sub><b>Kalender</b>: Woche, Monat, Verfügbarkeit</sub></td>
    <td width="50%"><a href="docs/screenshots/tasks-board.png?raw=true"><img src="docs/screenshots/tasks-board.png" alt="Kanban-Board des gemeinsamen Postfachs info@ mit Offen, In Arbeit, Wartet und Erledigt"></a><br><sub><b>Aufgaben</b>: ein Kanban-Board pro Postfach</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="docs/screenshots/chat.png?raw=true"><img src="docs/screenshots/chat.png" alt="Team-Chat-Kanal mit Baustellenbericht, einer geteilten Kundenmail als Karte und einer Aufgabe aus einer Nachricht"></a><br><sub><b>Team-Chat</b>: Mails als Karten, Aufgaben aus Nachrichten</sub></td>
    <td width="50%"><a href="docs/screenshots/phone-call.png?raw=true"><img src="docs/screenshots/phone-call.png" alt="CTI in Kontext: ein Anruf über die Fritzbox klingelt im Browser mit Kontakt, Firma, Nummer und letzter Mail des Anrufers"></a><br><sub><b>Telefonie</b>: der Anrufer mit seiner letzten Mail</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="docs/screenshots/phone-mail.png?raw=true"><img src="docs/screenshots/phone-mail.png" alt="Kontext am Handy: Posteingang mit Tab-Leiste" width="200"></a>
      <a href="docs/screenshots/phone-read.png?raw=true"><img src="docs/screenshots/phone-read.png" alt="Eine Mail am Handy lesen" width="200"></a>
      <a href="docs/screenshots/phone-calendar.png?raw=true"><img src="docs/screenshots/phone-calendar.png" alt="Kalender-Tagesansicht am Handy" width="200"></a>
      <a href="docs/screenshots/phone-chat.png?raw=true"><img src="docs/screenshots/phone-chat.png" alt="Team-Chat am Handy mit Sprechblasen, einer Datei und einer Mail-Karte" width="200"></a>
      <br><sub><b>Am Handy</b>: Posteingang, Mail lesen, Kalender und Team-Chat</sub>
    </td>
  </tr>
</table>

## Kontext und die Alternativen

| | Was es ist | Was Kontext anders macht |
| --- | --- | --- |
| [Google Workspace](https://workspace.google.com), [Microsoft 365](https://www.microsoft.com/microsoft-365) | Mail, Kalender und Office im Abo pro Benutzer | eigener Server, keine Kosten pro Kopf, Chat und Telefon inklusive |
| [Nextcloud](https://nextcloud.com) | selbst gehostete Dateien, Mail und Kalender als Apps | um Mail und den Kunden herum gebaut, mit gemeinsamen Postfächern und Firmentelefon |
| [Roundcube](https://roundcube.net), [SOGo](https://www.sogo.nu) | bewährte Webmailer für IMAP | Kundenansicht, Aufgaben, Chat und Telefon in einer App |
| [Zimbra](https://www.zimbra.com), [Open-Xchange](https://www.open-xchange.com) | Groupware für Provider und größere Firmen | für einen eigenen Server pro Firma gebaut |
| [3CX](https://www.3cx.com), [Placetel](https://www.placetel.de) | Telefonanlagen mit CTI-Apps | nutzt deine Fritzbox und deine Nummern weiter |

## Schnellstart

Docker Compose lädt Kontext, den Mailserver Stalwart 1.2 und Caddy für HTTPS und startet sie.
Du brauchst einen Server (amd64 oder arm64) mit Docker oder Podman, eine eigene Domain und offene
Ports für Mail und Web (25, 80, 443, 465, 587, 993). Für zehn Benutzer reicht ein VPS mit 2 vCPU
und 4 GB RAM.

Keinen eigenen Server oder keine eigene IT? Kontext gibt es [gehostet](https://kontext.email/hosted.html)
oder über einen IT-Dienstleister aus dem [Partnerprogramm](https://speicherstadt.org/partner/).

- **Docker Compose:** das Repository nach `/opt/kontext` klonen, `deploy/.env.example` nach `deploy/.env`
  kopieren und ausfüllen (Domain, Version, Backup-Ziel, jedes `change-me` ersetzen), dann
  `docker compose -f deploy/compose.yaml up -d`. Die Befehle stehen unter
  [Starten](https://kontext.email/installation.html#2-starten).
- **Podman Quadlets:** Die Dateien liegen in `deploy/quadlet/`; die Schritte auf einem frischen Server
  stehen unter [VPS einrichten](https://kontext.email/vps.html).
- **Von einem Agenten:** Gib Claude Code oder einem anderen Coding-Agenten dieses Repository und
  SSH-Zugang zu deinem Server und sag: „Setz Kontext auf meinem Server auf, nach der
  [Installationsanleitung](https://kontext.email/installation.html).“

Danach Stalwart einrichten (Domain, DKIM, das Konto des Chefs) und Kontext mit einem Befehl dort
eintragen. Diese Schritte, DNS, Telefonie, Backups und Updates stehen in der
[Installationsanleitung](https://kontext.email/installation.html).

## FAQ

<details>
<summary><b>Was kostet das?</b></summary>

Die Software ist kostenlos (AGPL). Du brauchst einen Server, einen VPS ab etwa 5 € im Monat (z. B. bei IONOS oder
Hetzner) oder einen eigenen Rechner, und jemanden, der ihn einrichtet und aktuell hält.
</details>

<details>
<summary><b>Stalwart Community oder Enterprise?</b></summary>

Kontext läuft vollständig mit der kostenlosen Community-Ausgabe von Stalwart. Mit einer
Enterprise-Lizenz kommt einiges dazu, etwa gelöschte Mails wiederherstellen und die Anmeldung über
das Firmenkonto (SSO), siehe [Stalwart Enterprise](https://kontext.email/installation.html#stalwart-enterprise).
</details>

<details>
<summary><b>Funktioniert Kontext mit meiner Fritzbox (CTI)?</b></summary>

Ja. Eine Telefonbox im Büro meldet sich an der Fritzbox als IP-Telefon an; Anrufe klingeln dann in
Kontext mit Kontakt und letzter Mail des Anrufers. Siehe [Telefonie](https://kontext.email/telephony.html).
</details>

<details>
<summary><b>Läuft das auf meinem eigenen PC oder NAS?</b></summary>

Ja, überall, wo Docker oder Podman läuft. Um Mails aus dem Internet zu empfangen, braucht der
Rechner aber Port 25 von außen, eine feste IP-Adresse und einen Reverse-DNS-Eintrag; private
Internetanschlüsse sperren Port 25 meist. Ein kleiner VPS ist darum einfacher.
</details>

<details>
<summary><b>Hilft Kontext bei der DSGVO?</b></summary>

Ja, mit dem, was die Software beitragen kann: Die Daten bleiben auf deinem Server, ohne Tracker
und ohne Dritte. Die DSGVO selbst setzt aber deine Firma um, etwa mit dem
Auftragsverarbeitungsvertrag mit deinem Hoster und dem Verzeichnis der Verarbeitungstätigkeiten.
</details>

<details>
<summary><b>Funktionieren iPhone, Android, Outlook und Thunderbird weiter?</b></summary>

Ja. Stalwart spricht IMAP, SMTP, CalDAV und CardDAV; jedes Mailprogramm und Handy kann sich direkt
verbinden. Kontext ist die Oberfläche im Browser obendrauf.
</details>

<details>
<summary><b>Kann ich von Gmail, Microsoft 365 oder Outlook umziehen?</b></summary>

Ja: IMAP-Postfächer, Microsoft 365, Outlook als PST-Datei und Kontakte und Kalender aus dem
Google-Export. Eine bestehende Gmail-Adresse kannst du auch weiter nutzen. Siehe
[Firmenverwaltung und Umzug](https://kontext.email/company.html).
</details>

<details>
<summary><b>Kann ich Claude oder andere KI-Agenten mit meinen Mails nutzen?</b></summary>

Ja, über MCP: Claude und andere Agenten schlagen mit deinen Rechten nach, schreiben Entwürfe und
laden Kollegen zu Terminen ein; nach draußen schicken und löschen sie nie etwas. Siehe
[KI-Agenten](https://kontext.email/agents.html).
</details>

<details>
<summary><b>Welche Sprachen?</b></summary>

Deutsch und Englisch, je Gerät umstellbar. Weitere europäische Sprachen sind geplant.
</details>

<details>
<summary><b>Ist das sicher?</b></summary>

Wir prüfen automatisiert, und du kannst es auch: Der Code ist offen. Ein unabhängiges Audit gibt es bisher nicht.

- **Automatisiert geprüft:** mit Cloudflares [Security Audit Skill](https://github.com/cloudflare/security-audit-skill) und
  `/security-review` von Claude Code. Lass deinen Agenten gern selbst über dieses Repository laufen.
- **Abgesichert:** Der Browser hält nur ein httpOnly-Cookie, die Stalwart-Tokens liegen verschlüsselt
  auf dem Server; Stalwarts Speicher ist verschlüsselt, Backups gehen verschlüsselt und unveränderbar
  (Object Lock) auf S3-Speicher; Bilder aus dem Internet lädt eine Mail erst auf Wunsch; KI-Agenten
  schicken nie etwas nach draußen und löschen nichts.
- **Aktuell gehalten:** Renovate bringt Updates der Abhängigkeiten als Pull Request durch die CI; bekannte Lücken
  (Dependabot-Warnungen und OSV-Datenbank) behebt es außerhalb des Zeitplans, siehe
  [SECURITY.md](SECURITY.md#keeping-dependencies-up-to-date).
- **Offen für alle:** Jeder kann den Code lesen und Lücken melden, bitte vertraulich wie in [SECURITY.md](SECURITY.md)
  beschrieben.
</details>

<details>
<summary><b>Wird Kontext mit KI entwickelt?</b></summary>

Ja, zu einem großen Teil mit Coding-Agenten, aber nicht ungeprüft: Jede Änderung bringt Tests mit
(Unit-Tests und Playwright am Desktop und am Handy), und die CI prüft sie gegen einen echten
Stalwart. Wie gebaut und getestet wird, steht unter
[Entwicklung](https://kontext.email/development.html).
</details>

## Dokumentation

Alles im Detail, mit Suche: **[kontext.email](https://kontext.email/)**; die Startseite ist der Rundgang in
Bildern, gemacht zum Weiterschicken an Kunden. Zum Stand das [Changelog](CHANGELOG.md) (Englisch) und die
[Roadmap](ROADMAP.md).

## Entwicklung

[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](https://bun.sh)
[![Hono](https://img.shields.io/badge/Hono-e36002?logo=hono&logoColor=white)](https://hono.dev)
[![React](https://img.shields.io/badge/React-149eca?logo=react&logoColor=white)](https://react.dev)
[![TanStack](https://img.shields.io/badge/TanStack-Router%20%7C%20Query-ff4154?logo=reactquery&logoColor=white)](https://tanstack.com)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-06b6d4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle-003b57?logo=sqlite&logoColor=white)](https://orm.drizzle.team)
[![JMAP](https://img.shields.io/badge/JMAP-mail%20%7C%20calendar%20%7C%20contacts-0f766e)](https://jmap.io)

Benötigt [Bun](https://bun.sh) 1.4 und Linux oder macOS (Windows über WSL).

```bash
git clone https://github.com/Speicherstadt/kontext && cd kontext
bun install
bun run dev   # Stalwart mit Testdaten, Server und App: http://localhost:5173
```

Anmelden als `jonas@weber-haustechnik.test` / `kaffee-werkbank-kontext` (der Chef, sieht auch die
Firmenverwaltung); `anna@`, `sandra@` und `max@` haben dasselbe Passwort. Aufbau, Tests und
Releases: [Entwicklung](https://kontext.email/development.html).

## Mitwirken

Fehler und Ideen gern als Issue, mit dem [Formular für Fehlerberichte](https://github.com/Speicherstadt/kontext/issues/new?template=bug_report.yml).
Sicherheitslücken bitte vertraulich melden, siehe [SECURITY.md](SECURITY.md). Was vor einem Pull
Request laufen muss, steht in [CONTRIBUTING.md](CONTRIBUTING.md).

---

<div align="center">

⭐ **Gefällt dir Kontext?** Ein [Stern auf GitHub](https://github.com/Speicherstadt/kontext) hilft anderen, es zu finden.

[Fehler melden](https://github.com/Speicherstadt/kontext/issues/new?template=bug_report.yml) &nbsp;·&nbsp; [Idee vorschlagen](https://github.com/Speicherstadt/kontext/issues/new?template=feature_request.yml)

Weitere Open-Source-Apps für deinen eigenen Server, etwa für Buchhaltung, Office-Dokumente und ein Dokumentenarchiv: **[speicherstadt.org](https://speicherstadt.org)**

<sub>Lizenz: <a href="LICENSE">AGPL-3.0</a> · © Tristan Teufel und Mitwirkende · Spiegel: <a href="https://git.speicherstadt.org/speicherstadt/kontext">git.speicherstadt.org</a><br>
Wer eine veränderte Version weitergibt oder für andere betreibt, muss ihren Quellcode unter der AGPL anbieten.<br>
Für IT-Dienstleister und Hoster: <a href="https://speicherstadt.org/partner/">Partnerprogramm</a>.<br>
Kontext ist keine Rechtsberatung: Datenschutz und Aufbewahrungspflichten setzt die Firma um, die Software unterstützt dabei.<br>
Kontext steht in keiner Verbindung zu Stalwart Labs, AVM (FRITZ!Box), Snom, Google, Microsoft, Anthropic oder den Anbietern der übrigen hier genannten Produkte; die Namen sind Marken ihrer Inhaber.</sub>

</div>
