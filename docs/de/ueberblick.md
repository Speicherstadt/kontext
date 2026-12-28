---
title: "Mail, Kalender, Chat und Telefonie in einer App: alle Funktionen"
description: >-
  Alle Funktionen von Kontext: Postfächer fürs Team, Kalender, Kontakte, Aufgaben, Chat,
  Telefonie und Dokumente. Selbst betrieben, Open Source.
---

# Kontext – Mail, Kalender, Chat und Telefonie auf Ihrem eigenen Server { #kontext-mail-calendar-chat-and-telephony-on-your-own-server }

Kontext ist **Mail, Kalender und Kontakte, die Ihnen gehören** – wie Google Workspace oder
Microsoft 365, nur auf Ihrem eigenen Server: gemeinsame Postfächer wie info@, ein Kalender für das
Team, Kontakte, die zu jedem Kunden die Mails, Termine und Aufgaben zeigen, dazu Team-Chat mit
Videoanrufen und das Firmentelefon, an Ihrer Cloud-Telefonanlage oder an der Fritzbox im Büro. Für
Selbstständige, Handwerksbetriebe, Kanzleien, Arztpraxen und mittelständische Firmen.

Jede Installation hat ihren eigenen Mailserver, [Stalwart](https://stalw.art). Kontext ist die
Oberfläche im Browser und auf dem Handy (als App installierbar) und spricht mit Stalwart über JMAP.
Die Daten bleiben auf Ihrem eigenen Server – DSGVO, nichts geht verloren, wenn jemand die Firma
verlässt, keine Gebühren pro Person. Thunderbird, Outlook, iPhone und Android verbinden sich weiter
über IMAP, SMTP, CalDAV und CardDAV.

Einen Rundgang in Bildern, gemacht zum Weiterleiten an Kunden und Kollegen, finden Sie auf der
[Startseite](index.md).

![Kontext im Browser: Posteingang mit den gemeinsamen Postfächern info@ und rechnung@, Kategorien und einer geöffneten Mail](../screenshots/de/mail.png)

## Was drin ist { #was-drin-ist }

Die verlinkten Seiten zu den einzelnen Funktionen gibt es zurzeit nur auf Englisch.

| | |
| --- | --- |
| [**Mail**](../mail.md) | gemeinsame Postfächer, alle Posteingänge in einer Liste, Kategorien und Regeln für das Team, Suche wie in Gmail, Wiedervorlage, später senden, Textbausteine, Gmail und GMX abrufen und unter dieser Adresse senden, Warnung vor gefälschten Absendern |
| [**Kalender und Kontakte**](../calendar-contacts.md) | Tag, Woche, Monat, Serientermine, Einladungen, Verfügbarkeit der Kollegen wie in Outlook, Videobesprechung am Termin; Kundenansicht mit den neuesten Mails und Terminen, Gruppen, vCard, gemeinsame Adressbücher |
| [**Aufgaben**](../tasks.md) | Liste und Kanban-Board je Postfach und Projekt, aus Mails, Chat und Regeln, wiederkehrend, Erinnerungen als Push-Benachrichtigung, CalDAV für Thunderbird und Handy |
| [**Team-Chat und Videoanrufe**](../chat.md) | Kanäle je gemeinsamem Postfach, Direktnachrichten, Threads, Mails als Karten, Anrufe, Videoanrufe und Bildschirm teilen über LiveKit |
| [**Telefonie (CTI)**](../telephony.md) | Anrufe aus Ihrer Telefonanlage (Cloud-Telefonanlage per SIP oder Fritzbox) klingeln in Kontext mit Kontakt, neuester Mail und nächstem Termin; Softphone im Browser, Anrufbeantworter als Mail, Öffnungszeiten, Anrufe weiterleiten, Snom-Tischtelefone, Fax als PDF |
| [**Dokumente**](../documents.md) | Word, Excel, PowerPoint und PDF im Browser (Schreibzeug), ein Ordner je gemeinsamem Postfach, Anhänge dort ablegen und von dort anhängen |
| [**Verschlüsselung**](../encryption.md) | OpenPGP und S/MIME im Browser, „Vertraulich senden“ an beliebige Empfänger, Ende-zu-Ende-verschlüsselter Chat |
| [**KI-Agenten (MCP)**](../agents.md) | Claude & Co. suchen Kunden, Mails, Termine und Aufgaben heraus, legen Entwürfe an und laden Kollegen zu Terminen ein – sie senden nie nach außen und löschen nie |
| [**Firmenverwaltung und Umzug**](../company.md) | Mitarbeiter, gemeinsame Postfächer mit Berechtigungen, Abwesenheitsnotiz mit Vertretung, ausscheidende Mitarbeiter, Umzug von Microsoft 365, Gmail, Outlook (PST) |
| [**App, Handy und Konto**](../app.md) | [Startseite der App](../app.md#startseite), installierbar auf PC, Android und iPhone, Benachrichtigungen auch bei geschlossener App, Handy-Ansichten mit einer Tab-Leiste nach Wahl, hell und dunkel, Anmeldung mit Code |
| [**Barrierefreiheit**](../accessibility.md) | Ziel WCAG 2.2 AA (EN 301 549, BITV 2.0): Screenreader, Tastatur, Kontrast, reduzierte Bewegung; jede Seite wird automatisch mit axe geprüft |

## Mail nach Aufgabe { #mail }

| Ich will … | Seite (Englisch) |
| --- | --- |
| Mails und Anhänge lesen, drucken | [Lesen](../mail-reading.md) |
| suchen, sortieren, zurückstellen, löschen | [Ordnen, suchen, löschen](../mail-organize.md) |
| Ordner anlegen, Mail-Dateien importieren | [Ordner](../mail-folders.md) |
| eine Mail schreiben | [Schreiben](../mail-writing.md) |
| später senden, Bestätigungen anfordern | [Senden](../mail-sending.md) |
| info@ im Team bearbeiten | [Gemeinsame Postfächer](../mail-team.md) |
| Regeln, Abwesenheit, Vertretung einrichten | [Regeln und Abwesenheit](../mail-rules.md) |
| Signaturen und Textbausteine einrichten | [Signaturen und Textbausteine](../mail-signatures.md) |
| Aliase, Gmail, GMX, maskierte Adressen nutzen | [Weitere Adressen](../mail-addresses.md) |
| eine Warnung verstehen | [Sicherheit](../mail-security.md) |

## Betrieb { #betrieb }

Ein Server je Firma: ein kleiner VPS (zum Beispiel bei IONOS oder Hetzner, ab etwa 5 € im Monat)
oder ein Rechner im eigenen Haus, mit Docker oder Podman. Kontext, Stalwart und Caddy starten mit
einer einzigen Docker-Compose-Datei; Anrufe (LiveKit), Telefonie und Dokumente kommen dazu, wenn Sie
sie brauchen. Sicherungen gehen verschlüsselt mit Restic nach S3 mit Object Lock.
→ [Installation (Englisch)](../installation.md)

## Wie es weitergeht { #wie-es-weitergeht }

Was als Nächstes kommt und welche Punkte noch offen sind, steht in der
[Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md) (Englisch); was sich in jeder
Version geändert hat, im [Änderungsprotokoll](https://github.com/Speicherstadt/kontext/blob/main/CHANGELOG.md).
