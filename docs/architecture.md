---
description: >-
  Wie Kontext aufgebaut ist: die React-App, der Kontext-Server (Bun, Hono, Better Auth, SQLite),
  Stalwart über JMAP, Caddy, LiveKit, die Telefonbox und Schreibzeug – und wie jede Funktion
  darauf gebaut ist.
---

# Architektur

```mermaid
flowchart LR
  Browser["Browser / Handy<br>Kontext (React-SPA)"] -->|HTTPS| Caddy
  Caddy -->|"App, /api, /jmap, /mcp, WKD"| Server["Kontext-Server<br>(Bun, Hono, Better Auth)"]
  Agenten["KI-Agenten (MCP)"] -->|"/mcp, OAuth"| Caddy
  Server -->|"JMAP mit Token"| Stalwart
  Server --> SQLite[("Sitzungen, Aufgaben, Chat, Telefonie")]
  Caddy -->|"/rtc"| LiveKit["LiveKit<br>(Anrufe)"]
  Browser -.->|"Ton und Bild<br>UDP 7882, TCP 7881"| LiveKit
  LiveKit -->|Webhooks| Server
  Box["Telefonbox im Büro<br>(Asterisk + Agent)"] -->|"WebSocket"| Server
  Box -->|"SIP, RTP"| SIP["LiveKit SIP"] --> LiveKit
  Caddy -->|"dokumente.firma.de"| Schreibzeug["Schreibzeug<br>(Dokumente)"]
  Schreibzeug -->|"OpenID Connect"| Server
  Caddy -->|"/dav, /.well-known (außer OAuth und WKD)"| Stalwart
  Clients["Mailprogramme, Handys"] -->|"IMAP, SMTP, CalDAV, CardDAV"| Stalwart
  Internet["andere Mailserver"] -->|SMTP 25| Stalwart
  Stalwart --> Daten[("RocksDB-Volume")]
  Daten -->|Restic, nachts| S3[("S3 mit Object Lock")]
```

## Die Teile

- **Stalwart** (Community Edition, AGPL, Version 1.2; Enterprise mit Lizenz geht genauso, siehe
  [Firmenverwaltung](#firmenverwaltung)) ist Mail-, Kalender- und Kontaktserver in
  einem. Seit 0.16 liegt die ganze Konfiguration in seiner Datenbank; auf der Platte steht nur
  `config.json` mit dem Speicherort.
- **Kontext** ist eine Single-Page-App. Sie spricht [JMAP](https://jmap.io): Mail (RFC 8621),
  Kalender (JSCalendar) und Kontakte (JSContact) über dieselbe Schnittstelle, Push über den
  Event-Stream.
- **Der Kontext-Server** (Bun, Hono, Better Auth, SQLite) liefert die App aus, kümmert sich um
  die Anmeldung und reicht JMAP an Stalwart durch. Dabei setzt er den Stalwart-Token der Sitzung
  ein; der Browser kennt weder Passwort noch Token. Weil alle Anmeldungen von seiner einen
  Adresse kommen, bremst er das Raten selbst (10 Fehlversuche je Anmeldename in 15 Minuten, auch
  für CalDAV; „jonas“ und „jonas@firma.de“ zählen zusammen, und dasselbe falsche Passwort noch
  einmal zählt nicht neu – ein Handy mit altem Passwort sperrt so kein ganzes Büro) und steht in Stalwart unter den erlaubten IPs, sonst würde Stalwart ihn sperren.
  Eine Sitzung endet nur, wenn Stalwart den Refresh-Token ablehnt, nicht wenn es gerade nicht
  antwortet. Was mit dem Sitzungs-Cookie etwas ändert (POST, PUT, PATCH, DELETE), muss von
  Kontexts eigenen Seiten kommen (`Sec-Fetch-Site`, sonst `Origin`; `server/csrf.ts`) – sonst
  könnte eine Seite unter derselben Domain, etwa Schreibzeug, mit dem Cookie Anfragen schicken.
  Kein fremder Rahmen darf Kontext zeigen (`frame-ancestors 'self'`). `server/app.ts` setzt den
  Server zusammen; die Teile (Anmeldung, Firmenverwaltung, Anrufe, Aufgaben, Agenten …) verdrahtet
  je eine Datei in `server/wiring/`.
- **Caddy** holt das Zertifikat und leitet alles an den Server weiter, CalDAV/CardDAV für
  Mailprogramme direkt an Stalwart (`/dav/cal`, `/dav/card` …, `/.well-known/caldav` und
  `carddav`); der Rest von `/dav` sind Kontexts Aufgabenlisten. Unter `mta-sts.<domain>` liefert
  er Stalwarts MTA-STS-Richtlinie aus, unter `openpgpkey.<domain>` Kontexts WKD.
- **LiveKit** (Apache 2.0, optional) trägt die [Anrufe](#anrufe) im Chat: ein SFU, der Ton, Bild
  und geteilte Bildschirme zwischen den Browsern verteilt.
- **Die Telefonbox** (optional, `box/`) steht im Büro des Kunden: Asterisk und ein kleiner Agent,
  die sich als IP-Telefon an der Fritzbox anmelden und Anrufe über **LiveKit SIP** in Kontext
  bringen (siehe [Telefonie](#telefonie)).
- **Schreibzeug** (optional) ist das Modul [Dokumente](#dokumente), ein eigener Dienst unter einer
  eigenen Adresse; Kontext ist sein Anmeldeanbieter.

## Gemeinsame Postfächer

Ein gemeinsames Postfach ist in Stalwart eine **Gruppe** mit eigener Adresse. Jedes Mitglied sieht
die Gruppe als zusätzliches Konto in seiner JMAP-Session (`isPersonal: false`) – mit Ordnern,
Mails und einer Absenderadresse. Kontext zeigt diese Konten unter „Postfächer“; wer dort
antwortet, schreibt automatisch als info@. Als Absendername steht dann die Person und das
Postfach, etwa „Jonas Weber (Weber Haustechnik)“ – so sieht der Kunde und im gemeinsamen
Gesendet-Ordner jeder Kollege, wer geantwortet hat.

Die Rechte am gemeinsamen Postfach:

| Stufe                | In Stalwart                                                    | In Kontext                                                   |
| -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| **Verwalten**        | Mitglied der Gruppe                                            | alles, Senden als info@                                       |
| **Lesen und senden** | Mitglied der Gruppe (Stalwart trennt das nicht weiter)         | wie Verwalten                                                 |
| **Nur lesen**        | Ordner per `shareWith` geteilt (`mayReadItems`, `maySetSeen`) | lesen; Archivieren, Löschen, Verschieben fehlen; Antworten vom eigenen Konto |

Kontext richtet die Werkzeugleiste nach den `myRights` des Ordners. Wer keine Absenderadresse
im Postfach hat (Stalwart gibt Identitäten nur Mitgliedern), antwortet vom eigenen Konto; die
Antwort liegt dann im eigenen Gesendet-Ordner. Beide Stufen setzt die Firmenverwaltung; „Nur
lesen“ teilt dabei alle vorhandenen Ordner des Postfachs (später angelegte Ordner nicht).

Stalwart führt die Adressen der Gruppen, in denen man Mitglied ist, auch als Identitäten des
eigenen Kontos. Eine Mail, die im eigenen Postfach als info@ geschrieben wird, schickt Kontext
trotzdem über das Konto der Gruppe (`src/lib/send-route.ts`): `EmailSubmission/set` liest
Identität und Mail aus dem Konto der Anfrage, und `onSuccessUpdateEmail` wird zu einem
`Email/set` im selben Konto (`crates/jmap/src/submission/set.rs`) – Entwürfe und Gesendet von
info@ erreicht nur eine Einreichung in info@, mit dessen Identität. Mitglieder dürfen das
(`assert_is_member` in `crates/jmap/src/api/request.rs`). Hochgeladene Dateien gehen mit, denn
Stalwart prüft den Zugriff auf einen Blob am Anmeldenden, nicht am Konto
(`crates/jmap/src/blob/download.rs`). Ein Entwurf kann nicht zwischen Konten wandern: Wechselt der
Absender, schreibt die nächste Speicherung ihn im neuen Konto und löscht danach den alten
(`src/features/mail/draft-place.ts`). Liefert das Konto der Gruppe keine Identitäten oder fehlen
ihm Entwürfe oder Gesendet, bleibt die Mail im eigenen Konto.

„Gesendete Mails ablegen“ (`src/lib/sent-copy.ts`) hält der Kontext-Server je Gruppe in
`company_setting` (Schlüssel `sentCopies`, nur abweichend vom Standard `group`); jeder
Angemeldete liest es über `GET /api/company/sent-copies`, die Firmenverwaltung setzt es mit
`PATCH /api/company/mailboxes/:id` (`sentCopy`). Bei `sender` geht eine Mail aus dem eigenen
Postfach über das eigene Konto und dessen Identität – der Absendername ist dann der der
Identität, denn „Person (Postfach)“ gehört zu Mails, die im Gesendet des Postfachs liegen. Im
gemeinsamen Postfach selbst bleibt es beim Konto der Gruppe: wer dort schreibt, arbeitet bewusst
im Postfach. Bei `both` kopiert die App die Mail gleich nach der Einreichung mit `Email/copy`
(RFC 8621 §4.7, `crates/jmap/src/email/copy.rs`) in den eigenen Gesendet-Ordner, gelesen und
mit einem verborgenen Schlüsselwort, das auf die Mail im Postfach zeigt
(`src/jmap/sent-copy.ts`). Sofort statt erst beim tatsächlichen Versand, weil eine
zurückgehaltene Mail („Rückgängig“, „Später senden“) schon im Gesendet des Postfachs liegt und
die App nach Stunden nicht mehr offen sein muss; nimmt man sie zurück, löscht `take-back.ts` die
Kopie über dieses Schlüsselwort, das Stalwart sofort aus seinem Cache beantwortet (eine Suche
nach der Message-ID wartet auf den Suchindex). Scheitert die Kopie, ist die Mail trotzdem
gesendet; die App sagt es nur.

Der Server (Aufgaben, Kategorien, Textbausteine, Chat, DAV) liest die Stufe nicht aus `isReadOnly`
der Session: Stalwart (0.16 wie 1.0) schickt jedes weitere Konto mit `isReadOnly: false` und `isPersonal:
false`, auch das einer Kollegin, die nur ein Adressbuch teilt. Mitglied einer Gruppe ist, bei
wessen Konto Stalwart `mayCreateCalendar` (bzw. `mayCreateAddressBook`) setzt; für alle anderen
fragt `server/account-rights.ts` per `Mailbox/get` die Ordner ab: ohne Ordner kein Postfach,
schreiben darf, wem der Posteingang `mayAddItems` gibt.

### Eigene Adressen

Stalwart legt je Adresse eines Kontos, Hauptadresse und Aliase, eine Identität an
(`crates/jmap/src/identity/get.rs`) und führt dabei auch alle Adressen der Gruppen, in denen man
Mitglied ist (`build_account_info` in `crates/common/src/cache/principals.rs`). Die eigenen Adressen
eines Postfachs sind darum seine Identitäten ohne die der gemeinsamen Postfächer
(`src/lib/own-addresses.ts`, `src/mail-core/own-addresses.ts`). Hat das eigene Postfach mehr als
eine, heißt es nach der Person (Name der Identität der Hauptadresse, in Stalwart die
Kontobeschreibung).

An welche eigene Adresse eine Mail ging, liest Kontext aus An und Cc; steht dort keine, aus
`Delivered-To`, das Stalwart bei der Zustellung setzt (`crates/email/src/message/ingest.rs`,
`addDeliveredToHeader`, standardmäßig an). Ein Alias bleibt dort stehen, eine Plus-Adresse löst
Stalwart vorher zur Adresse davor auf (`rcpt_resolve` in `crates/common/src/network/mta.rs`); in An
und Cc schneidet Kontext den Zusatz selbst ab (RFC 5233). Die Liste lädt dafür `cc` und
`header:Delivered-To:asText:all` (alle, oberste zuerst, RFC 8621 §4.1.3) mit
(`SUMMARY_PROPERTIES` in `src/jmap/mail.ts`). Antworten und Weiterleiten starten mit der
Identität dieser Adresse (`startingIdentity` in `src/features/mail/composer-fill.ts`).

### Mails zuweisen

In einem gemeinsamen Postfach gibt „Zuweisen“ eine Mail einer Person und hakt sie als erledigt
ab. Gespeichert wird das an der Mail selbst, als gemeinsame **JMAP Object Metadata**
(draft-ietf-jmap-metadata, neu in Stalwart 1.0): unter Kontexts Namensraum
`kontext.firsttris.github.io` stehen `assignee` (die Principal-Id der Person, in Stalwart zugleich
ihre Konto-Id) und `state: "done"`. Ein Herstellername in Domain-Form braucht Stalwart für eigene
Namensräume (`crates/types/src/metadata/registry.rs`); in einen Namensraum hinein patcht es erst,
wenn er besteht, darum schreibt Kontext immer den ganzen (`src/lib/assignment.ts`).

Alle Mitglieder sehen den Wert (Email/get mit `metadata/kontext.firsttris.github.io`), und
`Email/changes` meldet ihn wie jede Änderung, also kommt er per Push in die anderen Fenster. Die
Filter fragt Stalwart selbst ab (`crates/jmap/src/email/query.rs`): „Mir zugewiesen“ ist
`metadataTextEquals` auf `assignee` mit der eigenen Id und nicht erledigt, „Offen“ alles nicht
Erledigte. Die Zuweisung liegt bei der Mail, also auch im Backup und beim Umzug des Postfachs;
Kontext braucht keine eigene Tabelle dafür. Im eigenen Postfach gibt es weder Menü noch Filter.
Wieder vorgelegte Mails stehen in diesen beiden Filtern nicht oben angeheftet, sie gehören ja
irgendwem. Schreiben darf die Zuweisung nur, wem der Ordner `maySetMetadata` gibt; „Nur lesen“
gibt das nicht, darum fehlt dort das Menü.

Das Menü bietet nur die Mitglieder des Postfachs an, dazu wer die Mail gerade hat. JMAP nennt
die Mitglieder einer Gruppe nicht (der Principal hat keine, `crates/jmap-proto/src/object/principal.rs`),
darum liest der Kontext-Server sie mit seinem Stalwart-Schlüssel: `GET /api/company/mailbox-members`
gibt jedem Angemeldeten die Mitglieder der Postfächer, in denen er selbst Mitglied ist, ohne
gesperrte Konten (`server/company/mailbox-members.ts`). Fehlt die Antwort, etwa ohne Firmenverwaltung, bietet das
Menü alle Personen der Firma an.

### Verschieben zwischen Postfächern

„Verschieben nach …“ zeigt die Ordner aller Postfächer, nach Postfach gruppiert, das der Mail
zuerst (`src/lib/move-targets.ts`); Ordner ohne `mayAddItems` fehlen. Innerhalb eines Kontos
ändert die App `mailboxIds` (`Email/set`). In ein anderes Konto – etwa von info@ in den eigenen
Ordner „Steuerberater“ – geht es mit `Email/copy` und `onSuccessDestroyOriginal` (RFC 8620 §5.4,
RFC 8621 §4.7): Stalwart legt die Mail dort an und löscht sie hier im selben Request. Die Kopie
übernimmt Stichwörter und Datum nur, wenn man sie mitschickt; die App schickt `keywords` und
`receivedAt` mit, damit gelesen und markiert erhalten bleiben.

Mit der Maus geht dasselbe: eine Zeile der Liste auf einen Ordner oder ein Postfach in der
Seitenleiste ziehen (`src/features/mail/mail-drag.ts`, HTML-Drag-and-Drop). Ziehen lassen sich
nur Mails aus Ordnern mit `mayRemoveItems`; auf dem Handy bleibt das Menü.

Damit man sieht, wo eine Mail liegt, steht über dem Betreff „Gemeinsames Postfach info@…“ (bei
übergebenen und per [Vertretung](#vertretung) freigegebenen Postfächern „Postfach von …“), das Etikett in „Alle Posteingänge“ trägt das
Gruppen-Symbol, und die Seitenleiste nennt die Ordner eines gemeinsamen Postfachs „Ordner von
info@“.

## Bilder aus dem Internet

Bilder aus dem Internet verraten dem Absender, dass die Mail geöffnet wurde. Die Mail zeigt sie
erst auf Wunsch („Laden“); „Immer von …“ merkt sich den Absender auf dem Kontext-Server
(`image_senders`, `/api/image-senders`, je Person auf allen Geräten). Erlaubt werden Adressen,
ganze Domains (`@firma.de`) und auf Wunsch alle Absender aus den eigenen Kontakten
(`@contacts`), in den Einstellungen unter „Passwort und Sicherheit“. Sofort geladen wird nur, wenn
die Mail wirklich vom Absender kommt (`src/lib/remote-images.ts`): Eine Mail von außen muss für
dessen Domain bestätigt sein (DMARC, oder SPF/DKIM passend); eine ohne jede Prüfung
(importiert, von Kolleginnen) zählt mit, eine durchgefallene nie – ein gefälschter Absender
schaltet keine Bilder frei.

Blockiert heißt: `sanitizeMailHtml` (`src/lib/html.ts`, CSS in `src/lib/mail-css.ts`) entfernt
jede Adresse, die der Browser abrufen würde – `src`, `background`, `poster`, `href` von
SVG-Bildern, auch `//host/…`, und in CSS `url(…)` und Adressen in `image-set(…)` oder in eigenen
Eigenschaften (`--u: "…"`) in `style`-Attributen, in allen anderen Attributen, die CSS sein
können (SVG: `fill`, `mask` …), und in `<style>`; `@import` fällt ganz weg – und zählt sie für
„Laden“. Das CSS wird dafür so zerlegt, wie der Browser es liest (CSS Syntax 3,
`src/lib/css-tokens.ts`: Kommentare, Escapes, offene `url(` am Ende), die Adressen so, wie der
URL-Parser sie liest (Tabs und Steuerzeichen fallen weg). Was nichts abruft, bleibt Zeichen für
Zeichen, wie es war: eingebettete Bilder und Schriften (`cid:`, `data:`), Text wie
`content: "https://…"`; sind die Bilder erlaubt, auch alle Attribute außer `style`. Dahinter
verbietet eine Content-Security-Policy im Dokument des Rahmens (`mailDocument`) das Laden von
außen, bis die Bilder erlaubt sind; die Druckseite (`src/lib/print.ts`) verbietet es immer.

## Zustellbestätigung

Ein Zustellbericht (DSN) kommt vom Mailserver, nicht vom Empfänger (`src/lib/envelope.ts`,
`src/lib/dsn.ts`, `src/jmap/delivery-reports.ts`, `src/features/mail/delivery-reports.tsx`):

- **Anfordern:** Mit dem Schalter in „Neue Mail“ bekommt die `EmailSubmission` einen eigenen
  `envelope` (RFC 8621 §7): jeder Empfänger aus An, Cc und Bcc mit `NOTIFY=SUCCESS,FAILURE`,
  `mailFrom` mit `RET=HDRS` (der Bericht bringt nur die Kopfzeilen zurück) und `ENVID` (RFC 3461).
  Die Mail bekommt ihre `Message-ID` von Kontext; deren lokaler Teil ist die `ENVID`. Zusammen mit
  „Rückgängig“ oder „Später senden“ steht `HOLDFOR`/`HOLDUNTIL` daneben.
- **Stalwart 0.16:** nimmt die Parameter an und gibt sie an seine SMTP-Sitzung weiter
  (`crates/jmap/src/submission/set.rs`); die Warteschlange schreibt den Bericht
  (`crates/smtp/src/queue/dsn.rs`) – auch bei Zustellung im eigenen Server, mit
  `Original-Envelope-Id` und den Kopfzeilen der Mail als `message/rfc822`. `dsnBlobIds` der
  `EmailSubmission` bleibt leer; Kontext sucht die Berichte deshalb unter den Mails.
- **Sehen:** Ob eine gesendete Mail einen Bericht angefordert hat, steht in ihrer
  `EmailSubmission` (`EmailSubmission/query` mit `emailIds`). Gesucht wird nach Mails ab dem
  Senden mit ihrem Betreff (Stalwart indiziert die zurückgegebenen Kopfzeilen, nicht den
  Statusteil), seitenweise zu 50 bis zu 1000 Mails – ein Fehlerbericht kann Tage später kommen,
  nach vielen Mails mit denselben Wörtern; behalten wird, was ein `multipart/report; report-type=delivery-status` ist und
  dessen `Original-Envelope-Id` passt. Ein Bericht selbst zeigt oben seinen
  `message/delivery-status`-Teil (RFC 3464) lesbar: je Empfänger zugestellt, nicht zugestellt,
  verzögert oder ohne Bestätigung weitergereicht, die Zeit und den `Diagnostic-Code`; der Teil
  steht nicht mehr unter den Anhängen.
- **Grenzen:** Ob ein fremder Server einen Bericht schickt, entscheidet er; kann er kein DSN,
  meldet der letzte Server, der es kann, „weitergereicht ohne Bestätigung“ (`relayed`).
  Verschlüsselte und signierte Mails (die Kontext selbst baut und per `Email/import` verschickt)
  fordern keinen Bericht an. Eine Mail ohne Betreff sucht ihren Bericht unter den ersten 50 Mails
  nach dem Senden.

## Exchange und ActiveSync (Beta)

Stalwart 1.2 bietet neben JMAP auch EWS, MAPI über HTTP, ActiveSync und Autodiscover auf
denselben Postfächern, Kalendern und Kontakten (`x:Exchange` in
`crates/registry/src/schema/structs.rs`, Routing in `crates/common/src/config/exchange.rs` und
`crates/http/src/request.rs`). Die Firmenverwaltung schaltet `x:Exchange.enable` um und lädt die
Einstellungen mit `ReloadSettings` neu (`server/company/exchange.ts`); ist der Schalter aus, lehnt
Stalwart EWS, MAPI, OAB und ActiveSync ab, während `/autodiscover` weiter klassisches
IMAP/SMTP-Autodiscover beantwortet (`crates/http/src/request.rs`). Caddy reicht `/autodiscover`,
`/EWS`, `/mapi`, `/oab` und `/Microsoft-Server-ActiveSync` ohne Pufferung (`flush_interval -1`) an
Stalwart durch.

Regeln, die Outlook über Exchange anlegt, speichert Stalwart als `x:MailRule` im Skript `managed`;
Kontexts eigenes Regel-Skript bindet `managed` ein (`server/rules/filters.ts`), sodass beide
Regelsätze nebeneinander laufen können (mit echten Clients zu prüfen).

## Lesebestätigung

Kontext nutzt JMAP MDN nach RFC 9007 (Stalwart 1.2: `MDN/send` und `MDN/parse`, Capability
`urn:ietf:params:jmap:mdn`; `src/lib/mdn.ts`, `src/jmap/receipts.ts`,
`src/features/mail/receipts.tsx`):

- **Anfordern:** Der Schalter mit dem Häkchen-Brief im Fenster „Neue Mail“ setzt
  `Disposition-Notification-To` auf die eigene Adresse.
- **Beantworten:** Eine Mail mit der Bitte zeigt „… bittet um eine Lesebestätigung“ mit
  „Senden“ und „Nicht senden“ – nie von selbst. Beim Senden ruft Kontext `MDN/send` mit der
  passenden Absender-Identität (`identityId`) und `onSuccessUpdateEmail` für `$mdnsent` auf;
  Stalwart baut das `multipart/report`-Format und verschickt die Bestätigung ohne Kopie in
  „Gesendet“ (`crates/jmap/src/mdn/send.rs`). Beim Ablehnen setzt Kontext `$MDNSent` direkt.
  Stalwart gibt Schlagworte klein zurück, verglichen wird ohne Groß und Klein.
- **Sehen:** Eine gesendete Mail mit der Bitte zeigt „Gelesen von … · Zeit“. Eine Bestätigung
  nennt die Mail in `In-Reply-To`/`References` – oder, bei manchen Programmen, nur im Feld
  `Original-Message-ID` ihres Berichtsteils (RFC 8098 §3.2.5), oft unter anderem Betreff
  („Read: …“, „Gelesen: …“, „Zur Kenntnis genommen“). Stalwart indiziert weder diese Header noch
  den Berichtsteil (`crates/email/src/message/index/search.rs`: `Headers` nur, wenn eigens
  eingeschaltet). Gesucht wird darum ab der Sendezeit nach Mails **von einem der Empfänger oder
  mit dem Betreff** (bis 20 Empfänger, seitenweise bis 500 Treffer, wie die Zustellberichte über
  `src/jmap/search-pages.ts`); behalten wird, was eine Bestätigung ist (`Content-Type`) und diese
  Mail nennt. Nennen die Header sie noch nicht, liest Kontext die Berichte gesammelt über
  `MDN/parse`.
- **Still ablegen:** Eingehende Bestätigungen für eigene gesendete Mails gehören an die gesendete
  Mail, nicht in den Posteingang. Für jedes Postfach, aus dem man Mails nehmen darf (das eigene
  und gemeinsame), schaut die App bei jeder Änderung nach ungelesenen Bestätigungen der letzten
  14 Tage im Posteingang (`QuietReceipts`, `receiptsToFile`; die neuesten 100 zuerst, damit
  ungelesene andere Mails neue Bestätigungen nicht verdecken), liest ihren Berichtsteil und
  vergleicht mit den neuesten 200 gesendeten Mails an ihre Absender. Nur eine Bestätigung, die
  eine Mail in „Gesendet“ nennt, die selbst um eine Bestätigung gebeten hat, wandert gelesen ins
  Archiv (angelegt wie beim Archivieren, falls noch keins da ist). Alles andere – eine Mail, die
  nur aussieht wie eine Bestätigung, eine für eine unbekannte Mail – bleibt, wo es ist. Das
  geschieht in der offenen App, nicht auf dem Server: Sieve könnte nur nach dem Aussehen gehen
  und keine gesendete Mail prüfen.

## Newsletter abbestellen

Hat eine Mail `List-Unsubscribe` (RFC 2369), steht neben „Details anzeigen“ „Abbestellen“
(`src/features/mail/unsubscribe.tsx`, Weg: `server/unsubscribe/unsubscribe.ts`):

- **Mit einem Klick** (RFC 8058: eine https-Adresse und `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click`): Der Kontext-Server schickt das POST, weil der Browser nicht an
  fremde Seiten posten darf (`/api/unsubscribe`). Die Adresse liest er selbst aus der Mail, mit
  dem Zugang der angemeldeten Person – niemand kann ihn so auf andere Adressen ansetzen. Nur
  https, nur Adressen im Internet (keine aus internen Netzen, `private-address.ts`), ein Versuch,
  keine Weiterleitungen, zehn Sekunden.
- **Per Mail** (`mailto:`): Die App schickt die Abmelde-Mail von der Adresse, an die der
  Newsletter ging (info@ für den Newsletter an info@), mit Betreff und Text aus dem Link.
- **Auf der Webseite:** Sie öffnet sich in einem neuen Tab.

Danach trägt die Mail das Schlagwort `kontext.unsubscribed` („Abbestellt“) und kann auf Wunsch
gleich in den Papierkorb.

## Prüfung des Absenders

Kommt eine Mail aus dem Internet an (Port 25), prüft Stalwart den Absender und schreibt das
Ergebnis als `Authentication-Results` (RFC 8601) oben in die Mail, dazu `X-Spam-Score`
(`crates/smtp/src/inbound/data.rs`, `crates/spam-filter/src/analysis/score.rs`). Die App holt diese
Header mit `header:…:asText:all` und nimmt jeweils den **obersten**: Ohne `:all` gäbe JMAP den
untersten zurück (RFC 8621 §4.1.3), und alles unter Stalwarts Header kam mit der Mail und kann
vom Absender gefälscht sein. Mails ohne diesen Header kamen nicht von außen (von Kollegen über
den eigenen Server, oder aus einem Umzug); sie werden nicht bewertet.

Mit Stalwart Enterprise und eingeschaltetem [KI-Spamfilter](installation.md#ki-spamfilter) steht
dort auch `X-Spam-AI` mit dem Urteil des Sprachmodells (`phishing; p=0.93; confidence=0.88; …`,
`crates/spam-filter/src/analysis/ai/verdict.rs`). Stalwart entfernt keinen gleichnamigen Header,
den der Absender mitschickt, und fragt das Modell nur bei Mails im Grenzbereich – „der oberste“
genügt hier also nicht. Bei der Zustellung setzt Stalwart einen Block über die Mail
(`crates/smtp/src/inbound/data.rs`, `crates/smtp/src/queue/spool.rs`): sein `Received`,
`Authentication-Results`, `Received-SPF`, dann `X-Spam-Result`, `X-Spam-AI`, `X-Spam-Score`
(`crates/spam-filter/src/analysis/score.rs`). Die App holt darum alle Header in ihrer Reihenfolge
(`headers`) und nimmt `X-Spam-AI` nur, wenn es zwischen `X-Spam-Result` und dem ersten
`X-Spam-Score` steht, unter einem `Received` mit nur diesen Headern dazwischen
(`src/lib/spam-ai.ts`); eine Kopie des Absenders steht immer unter Stalwarts `X-Spam-Score` und
zählt nicht, auch nicht in den Details. Neben dem Absender zeigt die App nur Phishing,
Schadsoftware, Spam, Werbung und „unsicher“ an.

Die Regeln stehen in `src/lib/sender-check.ts`:

| Warnung                                           | Wann                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| „gibt sich als Absender aus weber-haustechnik.de aus“ | Absender aus der eigenen Firma (Domain eines eigenen Postfachs), aber von außen und nicht bestätigt |
| „Absender nicht bestätigt“                        | DMARC fehlgeschlagen, oder SPF hart fehlgeschlagen ohne gültige DKIM-Signatur                          |
| „Antworten gehen an …“                            | `Reply-To` zeigt auf eine andere Domain als der Absender – ein Muster bei Rechnungsbetrug              |

Bestätigt ist ein Absender, wenn DMARC bestanden hat oder SPF bzw. DKIM für seine Domain (auch
Subdomain, RFC 7489 §3.1). Ein SPF-„softfail“ allein warnt nicht, weil weitergeleitete Mails das
oft haben; „nicht eingerichtet“ ist bei kleinen Firmen häufig und steht nur in den Details.

„Als Spam markieren“ (`!`) verschiebt die Mail in den Spam-Ordner und setzt `$junk`, „Kein Spam“
holt sie in den Posteingang und setzt `$notjunk` (IANA-Stichwörter, RFC 8621 §2). Stalwart lernt
aus beidem, aus dem Verschieben und aus dem Stichwort (`crates/jmap/src/email/set.rs`).

Archivieren, in den Papierkorb legen, Spam/Kein Spam und Verschieben innerhalb eines Postfachs
sind ein `Email/set`, das einen Ordner aus `mailboxIds` nimmt und einen dazugibt. „Rückgängig“ in
der Meldung danach (und `z`, Strg+Z außerhalb von Textfeldern) macht dasselbe umgekehrt
(`reverseMove` in `src/lib/undo-move.ts`): Die Mails gehen in ihren Ordner zurück, gesetzte
Stichwörter werden entfernt und entfernte gesetzt – nach Spam also `$notjunk` wie bei „Kein Spam“.
Andere Ordner einer Mail bleiben unberührt, und eine Mail, die seitdem woandershin verschoben
oder endgültig gelöscht wurde, bleibt, wo sie ist (`stillMoved`, vorher ein `Email/get` ihrer
`mailboxIds`). Endgültiges Löschen (in Papierkorb und Spam) und das Verschieben in ein anderes
Postfach (eine Kopie mit neuen ids) gehen nicht zurück.

„Als Phishing melden“ legt eine Mail an die Adresse aus der Firmenverwaltung (`company_setting`
`phishingReport`, `GET /api/company/phishing-report`) in den Entwürfen an, mit der gemeldeten Mail
als `message/rfc822`-Anhang über ihren Blob, und sendet sie mit `onSuccessDestroyEmail` (RFC 8621
§7.5): nach dem Senden ist sie gelöscht, unter „Gesendet“ bleibt nichts. Danach geht die Mail wie
bei „Als Spam markieren“ in den Spam (`src/jmap/phishing-report.ts`).

„Details anzeigen“ unter dem Absender klappt Absender, Empfänger, Antwort an, Datum, Größe,
Anhänge und Nachrichten-ID auf, daneben die einzelnen Prüfungen (SPF, DKIM, DMARC, Reverse DNS)
und die Spam-Bewertung (`src/features/mail/message-details.tsx`).

## Firmenverwaltung

Unter *Einstellungen → Firma* verwaltet der Chef Mitarbeiter und gemeinsame Postfächer. Das läuft
nicht über JMAP mit dem Token der Sitzung, sondern über den Kontext-Server (`/api/company`,
`server/company/`): Er spricht Stalwarts Verwaltungsobjekte (`x:Account`, `x:Role`, `x:Domain`)
mit einem eigenen API-Schlüssel an und erlaubt nur, was die Firmenverwaltung braucht.

- **Wer darf:** Konten mit der Stalwart-Rolle `Firmenverwaltung (Kontext)` zusätzlich zur Rolle
  *User*. Die Rolle hat keine Rechte in Stalwart, sie ist nur die Markierung; Kontext legt sie
  beim ersten Aufruf an. Das eigene Konto kann sich das Recht nicht selbst nehmen und sich nicht
  sperren.
- **Wen es zeigt:** Benutzer mit der Rolle *User* (mit oder ohne Markierung) und Gruppen mit der
  Standardrolle. Stalwarts Admins und Konten mit anderen Rollen bleiben beim Betreiber.
- **Anlegen:** Kontext erzeugt ein Startpasswort (vier Vierergruppen ohne verwechselbare
  Zeichen, 80 Bit) und zeigt es einmal an. Neue Konten bekommen Deutsch und Europe/Berlin.
- **Sperren** nimmt dem Konto das Recht `authenticate`: keine Anmeldung mehr in Kontext, IMAP,
  SMTP oder DAV, Mails an die Adresse kommen aber weiter an. Kontext beendet dazu alle Sitzungen
  der Person, ebenso nach einem neuen Passwort.
- **Weitere Adressen** sind Stalwarts Aliase (`aliases`), nur in den Domains des Servers.
- **Stalwart-Ausgabe:** Community und Enterprise sind dasselbe Programm, ein Lizenzschlüssel in
  Stalwart schaltet Enterprise frei. Welche läuft, sagt Stalwart in `GET /api/account` (`edition`:
  `enterprise` mit gültiger Lizenz, sonst `community`; `crates/http/src/auth/permissions.rs`).
  Der Server fragt mit seinem Schlüssel und merkt sich die Antwort zehn Minuten, nach einem Fehler
  eine (`server/company/edition.ts`); jeder Angemeldete liest sie unter
  `GET /api/company/edition`, die Firmenverwaltung zeigt sie unter *Mitarbeiter*. Kontext braucht
  Enterprise für nichts; was nur Stalwart Enterprise kann, bietet die App erst an, wenn die
  Lizenz aktiv ist (`useStalwartEdition`, `src/company-core/edition.ts`).
- **Maskierte Adressen** sind Stalwarts `x:MaskedEmail`
  (`crates/registry/src/schema/structs.rs`). Die App fragt Stalwart direkt mit dem Token der
  Sitzung, nicht mit dem Schlüssel des Servers: die Rolle *User* hat `sysMaskedEmail*`
  (`crates/common/src/auth/permissions.rs`), und Kontexts Scope `full` enthält sie
  (`SETTINGS` in `crates/common/src/auth/oauth/scope.rs`); Stalwart sieht so nur die Adressen des
  eigenen Kontos. Die Adresse macht Stalwart: Anfang (zufällig oder `emailPrefix`), Punkt, eine
  geprüfte Kennung, `@` und die Domain des Kontos
  (`crates/jmap/src/registry/mapping/masked_email.rs`, `crates/common/src/network/masked.rs`).
  Zugestellt wird, solange `enable` an und `expiresAt` nicht vorbei ist, sonst lehnt Stalwart den
  Empfänger ab (`crates/common/src/network/mta.rs`). `expiresAt` steht ab dem Anlegen fest. Seit
  Stalwart 1.1.1 gehören sie zu jeder Edition; davor waren sie Enterprise, und ohne Lizenz
  antwortet Stalwart `forbidden` (`crates/jmap/src/registry/mod.rs`). Die App zeigt den Punkt
  immer und sagt auf der Seite, was fehlt, wenn Stalwart so antwortet
  (`src/features/settings/masked-email-section.tsx`).
- **Lizenz:** Mit Enterprise zeigt die Firmenverwaltung die Nutzung der Lizenz
  (`GET /api/company/license`, nur für die Firmenverwaltung, ohne Lizenz `{ license: null }`;
  `server/company/license.ts`). Eine Route mit den Lizenzdaten hat Stalwart nicht. Belegt zählt
  der Server wie Stalwarts `can_create_account` (`crates/common/src/enterprise/mod.rs`): jedes
  Konto, also Mitarbeiter, gemeinsame Postfächer (Gruppen) und das Konto des Kontext-Servers, per
  `x:Account/query` mit `calculateTotal`. Grenze, Ende und Domain stehen nur im Schlüssel selbst
  (`LicenseKey`, `crates/common/src/enterprise/license.rs`); `x:Enterprise/get` gibt ihn nur mit
  `sysEnterpriseGet` und eingeschaltetem `includeSecrets` heraus, sonst als „****“. Dann zeigt die
  Firmenverwaltung nur die belegten Postfächer.
- **Serverzustand** (Enterprise): `GET /api/company/server-health?period=day|week`
  (`server/company/server-health-routes.ts`) antwortet 403, solange die Ausgabe nicht Enterprise
  ist; Stalwart lehnt `x:Metric` und `x:Trace` ohne Lizenz ohnehin ab
  (`crates/jmap/src/registry/mod.rs`). Sonst liest der Server mit seinem Schlüssel die Kennzahlen
  seit Beginn des Zeitraums (`x:Metric/query` nach `timestamp` und Namen, dann `x:Metric/get` in
  Teilen zu 500). Stalwart schreibt sie in jedem Sammelintervall (stündlich): Zähler als Zuwachs
  seit dem letzten Mal, Messwerte wie `queue.count` als Stand
  (`crates/common/src/telemetry/metrics/store.rs`). `server/company/server-health.ts` summiert
  `message-ingest.ham`, `message-ingest.spam`, `queue.authenticated-message-queued` und
  `queue.dsn-queued` je Stunde (24) oder Berliner Tag (7), dazu `auth.failed` und
  `security.authentication-ban`. Die Zustellprobleme kommen aus den Spuren der letzten 200
  Zustellversuche (`x:Trace` mit `event` `delivery.attempt-start`): `delivery-problems.ts` nimmt
  daraus je Empfänger das letzte Wort – `delivery.failed`, `delivery.dsn-perm-fail`,
  `delivery.rcpt-to-rejected` (ab Code 500 endgültig) und Verwandte – mit `details` oder `reason`
  und `hostname`. Ob Stalwart überhaupt aufzeichnet, sagen `x:MetricsStore` und `x:TracingStore`
  (`Disabled` ist Stalwarts Vorgabe). Rechte: `sysMetricGet`, `sysMetricQuery`, `sysTraceGet`,
  `sysTraceQuery`, `sysMetricsStoreGet`, `sysTracingStoreGet`. Der Speicher ist die Summe von
  `usedDiskQuota` der Mitarbeiter und gemeinsamen Postfächer. Benachrichtigungen per Mail
  (Stalwarts `x:Alert`) richtet Kontext nicht ein: Stalwart prüft sie alle fünf Minuten und
  schickt bei erfüllter Bedingung jedes Mal eine Mail (`crates/common/src/enterprise/alerts.rs`).
- **Gelöschte Elemente** (nur Enterprise): Stalwart hebt endgültig Gelöschtes als
  `x:ArchivedItem` auf (Varianten Email, FileNode, CalendarEvent, ContactCard, SieveScript;
  `crates/registry/src/schema/structs.rs`), so lange wie `archiveDeletedItemsFor` des Singletons
  `x:DataRetention` sagt (Millisekunden, ohne Wert nichts; `crates/common/src/enterprise/config.rs`).
  In 1.1 legt Stalwart nur Mails ab (`crates/services/src/index_queue/index.rs`) und stellt nur
  Mails wieder her, in den Posteingang (`crates/services/src/task_manager/tasks/restore_item.rs`).
  Wiederherstellen ist `x:ArchivedItem/set` mit `status: "requestRestore"`: Stalwart nimmt den
  Eintrag heraus und plant den Task; `destroy` löscht endgültig
  (`crates/jmap/src/registry/mapping/archived_item.rs`). Die OAuth-Scopes der Benutzer enthalten
  `sysArchivedItem…` nicht, darum fragt der Server mit seinem Schlüssel
  (`server/company/archive.ts`; Filter `accountId` mit `impersonate`) und entscheidet selbst, wessen
  Elemente jemand sieht (`server/company/archive-routes.ts`): das eigene Konto und die gemeinsamen
  Postfächer, in denen man Mitglied ist; die Firmenverwaltung jedes Mitarbeiters und Postfachs.
  Vor dem Wiederherstellen oder Löschen liest er die Elemente und prüft, dass alle zum Konto im
  Pfad gehören. `GET /api/company/archive` (Konten, Aufbewahrung), `GET|POST
  /api/company/archive/accounts/:id[/restore|/destroy]`, `PUT /api/company/archive/retention`
  (nur Firmenverwaltung; danach `ReloadSettings`). In Community antworten die Routen 404, und die
  App fragt sie nicht an (`src/features/deleted-items/`).
- **Löschen und gelöschte Konten** (`server/company/deleted-accounts.ts`): „Konto löschen“ gibt es
  nur mit Stalwart Enterprise (sonst antwortet `DELETE /api/company/employees/:id` mit 403, und die
  App zeigt den Knopf nicht); in Community bleibt der Austritt. Es ist `x:Account/set` destroy
  (Recht `sysAccountDestroy`). Stalwart entfernt das Konto sofort, nimmt
  seine Freigaben zurück und plant eine Aufgabe `DestroyAccount`, die die Daten löscht
  (`schedule_account_destruction`, `crates/jmap/src/registry/mapping/principal.rs`). Ohne Lizenz,
  oder ohne `archiveDeletedAccountsFor` in `x:DataRetention`, ist sie sofort fällig; mit Lizenz
  so viel später (`deleted_accounts_retention`, `crates/common/src/enterprise/config.rs`). Die
  noch ausstehenden sind die Liste der gelöschten Konten: `x:Task/query` mit
  `{"@type": "DestroyAccount"}` und `x:Task/get` per Rückverweis, das `due` ergänzt (task_query,
  task_get in `crates/jmap/src/registry/mapping/task.rs`). Wiederherstellen heißt, die Aufgabe zu
  zerstören (`x:Task/set` destroy, Rechte `sysTaskDestroy` und `taskDestroyAccount`): Stalwart legt
  das Konto unter der alten Id nur mit Name und Domain neu an und baut die Freigaben neu auf
  (Zweig `Task::DestroyAccount` in `task.rs`; ohne Lizenz „Account recovery is not supported in
  this deployment“). Kontext setzt danach ein neues Passwort und die gemeinsamen Postfächer aus
  der Aufgabe (`memberGroupIds`). Die Aufbewahrung ändert die Firmenverwaltung mit
  `x:DataRetention/set` und `ReloadSettings`. Die Routen unter `/api/company/deleted-accounts`
  antworten ohne Enterprise mit 403, ohne Stalwart zu fragen; die App fragt sie nur mit
  Enterprise.
- **Gemeinsame Postfächer** sind Gruppen; Mitglied ist, wer die Gruppe in `memberGroupIds` hat.
  „Nur lesen“ bekommt, wem alle Ordner des Postfachs per `shareWith` geteilt sind
  (`mayReadItems`, `maySetSeen`); die App liest das am Posteingang ab.
- **Abwesenheit** eines Mitarbeiters (etwa bei Krankheit) ist dessen `VacationResponse`; die
  Vertretung steht als eigene Zeile in der Nachricht. Hat er Regeln, läuft sie in deren Skript
  (siehe [Regeln](#regeln)); der Server nimmt dafür denselben Code wie die App.
- **Abwesenheitsvorlagen:** eine Liste aus Titel und Text als JSON in `company_setting`
  (Schlüssel `vacationTemplates`), gelesen von jedem Angemeldeten
  (`GET /api/company/vacation-templates`), als Ganzes geändert nur von der Firmenverwaltung
  (`PUT`). Gefüllt wird in der App beim Auswählen (`src/lib/vacation-template.ts`); gespeichert
  wird wie immer nur der fertige Text der `VacationResponse`.

- **Firmen-Signatur:** eine Vorlage mit `[Name]` und `[E-Mail]`, gespeichert in der
  SQLite-Datenbank von Kontext (`company_setting`). „Für alle übernehmen“ schreibt sie in jede Absenderadresse
  (`Identity`) aller aktiven Mitarbeiter, ausgefüllt mit Name und Adresse der Identität; neue
  Mitarbeiter bekommen sie beim Anlegen. `[Telefon]`, `[Mobil]`, `[Position]` und `[Abteilung]`
  trägt jede Person selbst ein (*Einstellungen → Profil*, `/api/signature-details`, Tabelle
  `signature_detail`; Stalwarts `x:Account` hat dafür keine Felder). Speichern schreibt die
  Firmen-Signatur sofort neu in die eigenen Absenderadressen. Eine Zeile mit einem Platzhalter
  ohne Wert fällt weg (`server/company/signature.ts`): im Text die Zeile, im HTML ihr Text samt
  `<br>` und was sie leer zurücklässt (Fett, ein ganzer Absatz), in einer Tabelle die ganze Zeile
  samt Beschriftung (und die Tabelle, wenn keine Zeile bleibt); absichtliche Leerzeilen der
  Vorlage bleiben.
- **Hinweis „Extern“:** Der Schalter steht in `company_setting`, die Partner-Domains in der
  Tabelle `partner_domain` (`server/company/external-hint.ts`). `GET /api/company/external-hint`
  darf jeder Angemeldete lesen – die App braucht dafür die eigenen Domains (`x:Domain`, mit
  Kontexts Stalwart-Schlüssel gelesen) –, ändern (`PUT`) nur die Firmenverwaltung. Ob eine Adresse
  außerhalb liegt, entscheidet die App selbst (`src/lib/external-hint.ts`: Domain samt
  Subdomains); die Rückfrage vor dem Senden folgt auf „Anhang vergessen?“, bei Terminen nur für
  Teilnehmer, die vorher nicht eingeladen waren.
- **Pflichtangaben:** reiner Text in `company_setting` (Schlüssel `legalFooter`), gelesen von
  jedem Angemeldeten (`GET /api/company/legal-footer`), geändert nur von der Firmenverwaltung
  (`PUT`). Die App hängt ihn erst beim Senden an (`src/lib/legal-footer.ts`: HTML maskiert,
  Textteil mit Leerzeile) – an die normale, die verschlüsselte und signierte Mail und an die Mail
  mit dem Link von „Vertraulich senden“; das Autosave und „Als Entwurf speichern“ nehmen den Text
  ohne ihn, so steht er nach dem erneuten Öffnen eines Entwurfs nicht doppelt da. Eine mit
  „Rückgängig“ zurückgeholte Mail wurde mit ihm gesendet; beim Öffnen als Entwurf nimmt der
  Composer ihn heraus (`withoutLegalFooter`, am Block `data-legal-footer`). Angehängt wird
  er von der App, nicht vom Mailserver; darum gilt er nur für Mails aus Kontext.
- **Abmelden nach Inaktivität:** die Zeit in Minuten in `company_setting` (Schlüssel
  `idleLogout`, 0 = aus; erlaubt sind 15, 30, 60, 240 und 480), gelesen von jedem Angemeldeten
  (`GET /api/company/idle-logout`), geändert nur von der Firmenverwaltung (`PUT`,
  `server/company/idle-logout.ts`). Die App zählt selbst: `src/lib/idle-logout.ts` ist der Zustand
  aktiv → Warnung → abgelaufen über dem Zeitpunkt der letzten Eingabe, `src/shell/idle-guard.tsx`
  füttert ihn mit `pointerdown`, `pointermove`, `keydown`, `wheel`, `touchstart` und dem
  Sichtbarwerden des Tabs (der holt erst einen im Hintergrund verspäteten Timer nach, zählt dann);
  ein laufender Anruf zählt alle 20 Sekunden als Eingabe. Während der Frage zählen Eingaben nicht,
  nur „Angemeldet bleiben“. Ist die Zeit um, speichert jeder offene Composer, was seit dem
  letzten Autosave geändert wurde (`src/features/mail/draft-flush.ts`, höchstens 10 Sekunden
  lang, damit eine hängende Anfrage die Abmeldung nicht aufhält), dann meldet die App über den
  gewohnten Weg ab (`logout` in `src/auth/auth.tsx`). Auch während die Funktion aus ist, schreibt
  die App den Zeitpunkt der letzten Eingabe: Schaltet die Firmenverwaltung sie ein, zählt die Zeit
  ab dort und nicht ab der Anmeldung, die Stunden zurückliegen kann.

  *Mehrere Tabs:* Der Zeitpunkt der letzten Eingabe steht in `localStorage`
  (`kontext.lastActive`, höchstens einmal je Sekunde geschrieben); das `storage`-Ereignis sagt den
  anderen Tabs Bescheid. So hält Tippen in einem Tab alle angemeldet, alle Tabs fragen zur selben
  Zeit, und ein Tab, der nach Ablauf wieder geöffnet wird (Browser geschlossen statt abgemeldet),
  meldet sofort ab. Eine Anmeldung setzt den Zeitpunkt neu. `BroadcastChannel` wäre die
  Alternative gewesen, kennt aber nur offene Tabs – den geschlossenen Browser nicht. Wo der Browser
  `localStorage` verweigert, zählt jeder Tab für sich.

  *Nur im Browser, nicht auf dem Server:* Der Server sieht keine Eingaben, nur Anfragen – und die
  App fragt auch ohne Menschen davor (Live-Verbindung, Push, Aktualisierungen). Ein Ablauf der
  Better-Auth-Sitzung nach Untätigkeit bräuchte also eine Meldung „hier wurde getippt“ vom
  Browser, also dasselbe Vertrauen in den Browser wie die Abmeldung dort, dazu eine eigene
  Zählung je Sitzung, und die Sitzungen für IMAP, CalDAV und Agenten müssten davon ausgenommen
  sein. Die Funktion schützt vor dem Nächsten am selben Rechner, nicht vor einem gestohlenen
  Cookie; dafür reicht der Browser. Die Sitzung selbst bleibt bei 90 Tagen.
- **Austritt:** Zugang sperren, das Postfach einer Kollegin übergeben (alle Ordner per
  `shareWith` mit allen Rechten außer Teilen), neue Mails weiterleiten und einmal am Tag
  automatisch antworten. Weiterleitung und Antwort sind ein Sieve-Skript
  (`kontext-austritt`, `redirect` und `vacation`), weil Stalwart nur ein aktives Skript pro
  Konto ausführt; es ersetzt dabei Abwesenheitsnotiz und Regeln, bis der Zugang wieder
  freigegeben wird (siehe [Regeln](#regeln)). Gelöscht wird nichts.
- **Verfügbarkeit im Kalender:** wie in Outlook sieht jeder, wann Kollegen belegt sind (siehe
  [Verfügbarkeit](#verfugbarkeit)). Neue Mitarbeiter teilen beim Anlegen ihre Kalender mit allen
  Kollegen nur für die Verfügbarkeit, und wer seine Kalender noch allen zeigt, zeigt sie auch dem
  Neuen; wer es für einen Kalender abgeschaltet hat, bleibt dabei. „Für alle einschalten“ teilt
  jeden Kalender jedes Mitarbeiters so mit allen (`server/company/availability.ts`,
  `calendars.ts`, je Anfrage höchstens 16 Konten). Scheitert die Freigabe beim Anlegen, bleibt
  das Konto bestehen und das Startpasswort wird trotzdem gezeigt.
- In der Mail zeigt Kontext übergebene Postfächer unter „Postfächer“ wie gemeinsame: als
  Postfach zählt ein fremdes Konto, wenn es eine Gruppe ist oder Ordner zeigt (wer nur einen
  Kalender teilt, zeigt keine).

- **Datensicherung:** Kontext sichert nicht selbst und kommt weder an den Host noch an Restic
  oder die Zugangsdaten. Es spricht mit dem Host nur über Dateien im eigenen Volume, unter
  `/data/backup-control/` (`server/company/backup.ts`): Kontext schreibt `settings.json`
  (`{"enabled":true,"time":"03:00"}`, atomar über eine Datei daneben) und für „Jetzt sichern“
  die Marke `run-now`; der Host schreibt `status.json` (Zustand, letzter Lauf, Größe,
  Warngrenze, nächster Lauf, Ziel als Anzeigename ohne Schlüssel) und `log.txt` (die letzten
  200 Zeilen von `backup.sh`). Auf dem Host beobachtet `kontext-backup-control.path` beide
  Dateien und startet `deploy/backup-control.sh apply`: Es nimmt aus `settings.json` nur `true`/`false`
  und eine Uhrzeit, die genau `HH:MM` ist, schreibt sie als Drop-in in den Timer
  (`kontext-backup.timer.d/time.conf`, Zeitzone Europe/Berlin) und startet für `run-now` die
  Sicherung. `kontext-backup.service` ruft `backup.sh` auf (das nimmt selbst eine Sperre per `flock`, auch von
  Hand oder per Cron laufen nie zwei Sicherungen gleichzeitig) und schreibt den Status
  am Anfang und am Ende, auch nach einem Abbruch (`ExecStopPost`). Das Skript betritt das Verzeichnis
  im Volume einmal, prüft, dass es wirklich dort liegt, und arbeitet danach nur mit Namen darin;
  geschrieben wird über eine Datei daneben und `mv -T`. So kann Kontext es nicht per Link auf
  andere Pfade umlenken, auch nicht durch Austauschen des Verzeichnisses während eines Laufs. Fehlt
  `status.json` oder holt der Host einen Wunsch nicht innerhalb von drei Minuten ab (oder ist ein
  Lauf mehr als sechs Stunden überfällig), zeigt die App „Steuerung auf dem Server nicht
  eingerichtet“ bzw. „Der Server reagiert nicht“. Nicht `/data/backup/`: Dort legt `backup.sh`
  die Kopie der Datenbank ab, und das Verzeichnis wird mitgesichert.

Für Ordner, Abwesenheit, Signaturen und Sieve arbeitet der Server per JMAP *im Konto* des Mitarbeiters bzw. der
Gruppe. Das erlaubt Stalwart mit dem Recht `impersonate`: dann gilt der Schlüssel als Mitglied
jedes Kontos (`AccessToken::is_member`). `server/company/management.ts` spricht die
Verwaltungsobjekte an, `server/company/mailstore.ts` die Konten.

Stalwart lässt den Schlüssel keine Rollen oder Rechte vergeben, die er nicht selbst hat. Die
Rolle des Server-Kontos erbt deshalb *User* (sonst könnte es niemandem die Rolle *User* geben)
und hat dazu nur die Rechte für Konten, Rollen und Domains (siehe [Installation](installation.md)).

## Umzug

Unter *Einstellungen → Firma → Umzug* holt der Chef die Daten eines Mitarbeiters aus dem alten
System, auf zwei Wegen. Beide schreiben mit dem Server-Schlüssel in das neue Postfach
(`server/migration/importer.ts`) und überspringen Doppeltes: Mails mit bekannter Message-ID,
Kontakte mit gleichem Namen und gleicher erster Adresse, Termine mit bekannter UID. Ein Umzug
lässt sich deshalb gefahrlos wiederholen.

**Kategorien** kommen mit (`server/migration/categories.ts`): aus Microsoft 365 die Outlook-
Kategorien der Mails, mit der Farbe aus `masterCategories` (dafür braucht die App zusätzlich
`MailboxSettings.Read`; ohne bekommen sie eigene Farben); per IMAP die Schlagworte, Thunderbirds
`$label1`–`$label5` unter ihren deutschen Namen („Wichtig“, „Arbeit“, …). Fehlt eine Kategorie im
neuen Postfach, wird sie angelegt. Aus Outlook-Dateien (PST) nicht: `readpst` schreibt Kategorien
nur für Kontakte und Termine aus, nicht für Mails.

### Postfach verbinden per IMAP (Gmail, GMX, WEB.DE, Telekom, IONOS, STRATO, eigener Server)

Kontext liest das alte Postfach per IMAP (`imapflow`), nur lesend, und gleicht es in eine Richtung
ab: der erste Lauf holt alles, danach alle 15 Minuten das Neue, bis der Chef den Umzug abschließt.
So läuft das alte Postfach parallel weiter, solange Absender noch die alte Adresse nutzen. Mails
über 50 MB übernimmt Kontext nicht (sie zählen als fehlgeschlagen); geholt wird jede höchstens bis
zu dieser Größe, egal was der Server über sie sagt.

- **Anmeldung**: Adresse und Passwort – bei Gmail ein App-Passwort (Bestätigung in zwei Schritten
  nötig). Kontext prüft die Anmeldung sofort und speichert das Passwort verschlüsselt (AES-GCM mit
  dem Server-Geheimnis, wie die Stalwart-Tokens). Lehnt der Anbieter es später ab, steht der Umzug
  auf „Anmeldung abgelehnt“, bis ein neues Passwort eingetragen ist. Beim Abschließen wird es
  gelöscht.
- **Ordner** nach ihrer besonderen Verwendung (RFC 6154), also in jeder Sprache: Posteingang,
  Gesendet, Entwürfe, Archiv auf die Standardordner. Gmails Labels werden Ordner; eine Mail mit
  mehreren Labels kommt **einmal** ins Postfach und liegt in allen passenden Ordnern (JMAP erlaubt
  mehrere `mailboxIds`). „Alle Nachrichten“, „Wichtig“, „Markiert“, Spam und Papierkorb bleiben weg;
  markierte Mails sind über `$flagged` markiert.
- **Stand**: pro Ordner `UIDVALIDITY` und die letzte übernommene UID (RFC 9051) in SQLite
  (`mail_sync`); ein Lauf holt nur höhere UIDs. Ändert sich `UIDVALIDITY`, beginnt der Ordner von
  vorn – Doppeltes fällt durch die Message-ID heraus.
- **Grenzen**: Gmail gibt per IMAP etwa 2,5 GB am Tag heraus; ein großes Postfach braucht
  mehrere Tage, der Abgleich macht von selbst weiter. Bei „Anderer Server“ sind nur die IMAP-Ports
  993 (TLS) und 143 (STARTTLS) erlaubt.
- **Nicht dabei**: Senden als alte Adresse und ein Abgleich in beide Richtungen. Wer die alte
  Adresse dauerhaft behalten will, verbindet sie selbst als [weiteres Postfach](#weitere-postfacher).
  Kontakte und Kalender kommen bei Gmail über den Google-Export (siehe unten).

Den Abgleich eines Ordners teilen sich Umzug und weitere Postfächer
(`server/migration/folder-sync.ts`).

### Microsoft 365

Für Microsoft 365 gibt es kein IMAP mit Passwort mehr; Kontext liest über Microsoft Graph mit
einer App, die der Admin des Kunden einmal in seinem Mandanten registriert und freigibt
(Anwendungsberechtigungen `Mail.Read`, `Contacts.Read`, `Calendars.Read`, `User.Read.All`,
optional `MailboxSettings.Read` für die Farben der Kategorien,
Token per Client Credentials). Die Zugangsdaten liegen verschlüsselt in der SQLite-Datenbank von Kontext
(`company_setting`); danach ordnet der Chef pro Mitarbeiter ein Postfach aus dem Mandanten zu
(vorgeschlagen wird das mit gleichem Namen vor dem @). `server/migration/m365/`:

- **Mails** pro Ordner mit Graphs Delta-Abfrage (`messages/delta`); der Delta-Link steht im
  Stand des Umzugs, ein späterer Lauf holt nur das Neue. Jede neue Mail kommt als MIME
  (`messages/{id}/$value`) per `Email/import` in denselben Ordner, mit Gelesen und Markierung.
  Die Standardordner erkennt Kontext an Graphs festen Namen (`inbox`, `sentitems`, `drafts`,
  `archive` – in jeder Sprache); Gelöschte Elemente, Junk-E-Mail, Postausgang und ähnliche
  bleiben weg.
- **Kontakte** des Standardordners werden JSContact, **Termine** JSCalendar, Serien mit ihrer
  Regel (`recurrence` → `recurrenceRule`), in deutscher Zeit gelesen
  (`Prefer: outlook.timezone="W. Europe Standard Time"`). Einzeln geänderte Termine einer Serie
  kommen noch nicht mit, nur die Serie.
- Drosselt Graph (429), wartet Kontext die angegebene Zeit und versucht es erneut.

Für Entwicklung und Tests spielt `dev/fake-graph.ts` Microsofts Anmeldung und Graph
(`M365_LOGIN_URL`, `GRAPH_URL`).

### Datei hochladen (Outlook-PST, Kontakte als vCard, Kalender als iCalendar)

Die App schickt die Datei in Stücken zu 8 MB (`PUT /api/company/migrations/:id/file`); bricht
die Verbindung ab, sagt der Server, wie viel er hat. Danach arbeitet der Server die Umzüge
nacheinander ab (`server/migration/runner.ts`), auch nach einem Neustart:

1. **PST**: `readpst` (libpst) zerlegt die Datei in eine Datei pro Mail, Kontakt und Termin, mit
   einem Verzeichnis pro Outlook-Ordner (ohne parallele Worker: mit ihnen endet readpst manchmal,
   bevor alle Dateien geschrieben sind). Posteingang, Gesendete Elemente, Gelöschte Elemente,
   Entwürfe, Junk-E-Mail und Archiv (deutsch oder englisch) landen in den Standardordnern, alles
   andere unter demselben Pfad; Aufgaben und Notizen bleiben weg.
2. **Mails** gehen mit `Email/import` (RFC 8621) in den passenden Ordner, mit Originaldatum und
   Gelesen-Status; bis zu 25 Mails und 6 MB pro Request, die Blobs per `Blob/upload` im selben
   Request, größere Mails einzeln über den Upload.
3. **Kontakte** (`.vcf`, auch Googles Export mit vielen Karten) und **Termine** (`.ics`, eine
   Datei mit vielen Terminen) liest Stalwart selbst (`ContactCard/parse`, `CalendarEvent/parse`);
   sie kommen ins Standard-Adressbuch bzw. den Standardkalender, Termine vorbereitet wie beim
   [Übernehmen aus einer Datei](#termine-aus-einer-datei). readpst nummeriert Termine nur
   („0x1268“); dann bildet Kontext die UID aus dem Inhalt.

Der Fortschritt steht in SQLite (`migration_job`); die Datei liegt bis zum Ende neben der
Datenbank unter `migrations/` und wird nach einem erfolgreichen Umzug gelöscht.

## Weitere Postfächer

Unter *Einstellungen → Weitere Postfächer* verbindet jede Person ihre anderen Adressen (Gmail, GMX,
WEB.DE, Telekom, IONOS, STRATO, 1&1 oder ein eigener Server), um sie dauerhaft aus Kontext zu
nutzen – anders als der [Umzug](#umzug), den der Chef für einen Wechsel einrichtet.
`server/external/`, Tabelle `external_account`, Routen unter `/api/external-accounts` (nur die
eigenen Konten, erkannt am persönlichen Konto der JMAP-Session).

Stalwart ist ein Mailserver, kein Mailprogramm: Es holt keine fremden Postfächer ab, und eine Mail
„von @gmail.com“ darf nicht über den eigenen Server hinaus, sonst scheitert sie beim Empfänger an
SPF und DMARC. Beides macht deshalb der Kontext-Server:

- **Empfangen** (`fetcher.ts`): alle zwei Minuten (oder „Jetzt abrufen“) der Posteingang des
  Anbieters per IMAP, nur lesend, mit demselben Ordner-Abgleich wie der Umzug. Geholt wird nur, was
  nach dem Verbinden ankommt – auf Wunsch auch der jetzige Posteingang. Die Mails landen per
  `Email/import` (Server-Schlüssel) im Posteingang oder in einem eigenen Ordner mit der Adresse als
  Namen; Doppeltes fällt über die Message-ID heraus. Verglichen wird mit den Mails ab einem Tag
  vor der ältesten neuen, nicht mit dem ganzen Konto (`Email/query` mit `after`; eine Suche nach
  der Message-ID bräuchte Stalwarts Header-Index, der ab Werk aus ist). Beim ersten Lauf und wenn
  der Anbieter den Posteingang neu aufgebaut hat (neue `UIDVALIDITY`, alle Mails erscheinen
  wieder), vergleicht Kontext mit dem ganzen Konto. Mails und Push erscheinen wie jede
  andere Mail, auch auf dem Handy und im Mailprogramm.
- **Kontext führt**: Gelesen, Verschieben und Löschen bleiben in Kontext; beim Anbieter wird nichts
  geändert oder gelöscht. Damit entfällt ein Abgleich in beide Richtungen; wer zurück will, nimmt
  beim Anbieter alles mit.
- **Senden** (`send.ts`): Im Fenster „Neue Mail“ stehen die Adressen unter „Von“ (Kennung
  `external:<id>`, mit der Signatur der eigenen Adresse); beim Antworten wird die Adresse gewählt,
  an die die Mail ging. Die App legt die Mail wie sonst als Entwurf ab und ruft
  `POST /api/external-accounts/:id/send` auf. Der Server liest sie mit dem Token der Sitzung,
  prüft, dass „Von“ die Adresse des Kontos ist, nimmt den `Bcc`-Header heraus (RFC 5322 §3.6.3),
  liefert sie beim SMTP-Server des Anbieters ein (465 mit TLS oder 587 mit STARTTLS, nodemailer,
  `smtp.ts`) und legt sie danach unter Gesendet ab. Lehnt der Anbieter einzelne Empfänger ab und
  nimmt die anderen an, gilt die Mail als gesendet (sie ist bei den anderen angekommen, ein
  zweites Senden käme dort doppelt an); die App nennt die abgelehnten Adressen. Gmail legt selbst eine Kopie in seinen
  Gesendet-Ordner, die anderen nicht.
- **Anmeldung**: Adresse und (App-)Passwort; Kontext prüft beim Verbinden IMAP und SMTP und
  speichert das Passwort verschlüsselt (AES-GCM mit dem Server-Geheimnis). Bei „Anderer Server“
  nur IMAP 993/143 und SMTP 465/587, und nur Server im Internet (keine Adresse im eigenen Netz,
  `server/internet-host.ts`); das gilt auch für den Umzug von einem anderen Server und bei jedem
  Abholen und Senden. Kontext verbindet sich mit genau der geprüften Adresse (TLS prüft weiter den
  Namen), damit der Name nicht zwischen Prüfen und Verbinden nach innen zeigen kann. Falsche
  Passwörter zählen je Person (10 in 15 Minuten): Sonst ließe sich über das Formular am eigenen
  Stalwart, bei dem Kontext eine erlaubte Adresse ist, das Passwort eines Kollegen raten.
- **Grenzen**: Rückgängig, „Später senden“, Verschlüsseln und Unterschreiben gehen über ein weiteres Postfach noch
  nicht (der Server sendet sofort); Lesebestätigungen und Abmelde-Mails gehen weiter von der
  eigenen Adresse. Senden als diese Adresse geht nur in Kontext, nicht aus Thunderbird oder der
  Mail-App des Handys, die direkt an Stalwart hängen. Gmail per OAuth („Mit Google anmelden“)
  bräuchte Googles Prüfung der App; bis dahin ein App-Passwort. Regeln laufen in Stalwart beim
  Eingang per SMTP, abgeholte Mails durchlaufen sie nicht.

Ohne Stalwart-Schlüssel (`STALWART_ADMIN_KEY`) gibt es die Funktion nicht; der Eintrag in den
Einstellungen fehlt dann (die Route fehlt, der Server antwortet mit 404 oder, mit `STATIC_DIR`,
mit der `index.html` der App – beides heißt für die App „nicht angeboten“). Das Fenster „Neue
Mail“ wählt den Absender erst, wenn auch die weiteren Postfächer geladen sind.

## Regeln

Regeln sortieren neue Mails beim Eingang, auf dem Server: Kontext schreibt sie als **ein
Sieve-Skript** (`kontext-regeln`, RFC 5228) und lädt es per JMAP (`SieveScript/set`, RFC 9661)
ins eigene Konto. So wirken sie auch, wenn niemand angemeldet ist, und gleich auf jedem Gerät.

- **Bedingungen:** Absender (`address "from"`), Empfänger (`address ["to", "cc"]`), Betreff
  (`header`), Text (`body :text`), je mit „enthält“, „enthält nicht“ oder „ist genau“, bei Adressen
  auch „hat die Domain“ (`address :domain`: die Domain selbst oder eine darunter, also nicht
  `angebote.example.net`); alle oder eine davon.
- **Aktionen:** in einen Ordner (`fileinto :mailboxid`, mit dem Pfad als Ersatz, falls die Id
  fehlt), als gelesen markieren oder markieren (`addflag`), weiterleiten mit Kopie
  (`redirect :copy`; Stalwart leitet eine Mail höchstens einmal weiter), keine weiteren Regeln,
  **Aufgabe anlegen**: Das Skript setzt das Schlagwort `kontext.task`; der Kontext-Server sucht
  jede Minute in allen Postfächern, in die jemand Angemeldetes schreiben darf, nach so markierten
  Mails, nimmt die Markierung weg und legt die Aufgabe an – auf dem Board des Postfachs, verknüpft
  mit der Mail, im eigenen Postfach für die Inhaberin (`server/tasks/from-rules.ts`). Auf
  vorhandene Mails angewendet entsteht keine Aufgabe, wie auch nichts weitergeleitet wird.
- **Reihenfolge:** Alle passenden Regeln wirken von oben nach unten; der **erste Ordner
  gewinnt**, damit eine Mail nicht als Kopie in mehreren Ordnern landet. Das Skript merkt sich
  Ordner und „fertig“ in Variablen (RFC 5229) und legt am Ende einmal ab.
- **Spam** verlässt das Skript vorher (`spamtest :percent` ≥ 50, wie Stalwarts Grenze): Stalwart
  legt eine Mail nur in „Junk“, wenn das Skript sie nirgends abgelegt hat (`is_spam &&
  !did_file_into`, `crates/email/src/sieve/ingest.rs`).
- **Abwesenheit:** Stalwart führt nur ein aktives Skript pro Konto aus, und `VacationResponse`
  ist selbst eines, seit Stalwart 1.2 `managed` (`crates/email/src/sieve/rules/managed.rs`), das
  beim Einschalten das aktive Skript ablöst. Darum gilt (`server/rules/filters.ts`, von App und
  Server genutzt): ohne Regeln bleibt alles bei `VacationResponse`; mit Regeln bindet das
  Regel-Skript es mit `include :personal :optional "managed"` ein, und `VacationResponse` behält
  Text, Zeitraum und ob die Abwesenheit an ist (eine ausgeschaltete schreibt Stalwart als
  `if false`). Solange das aktive Skript `managed` einbindet, lässt Stalwart es aktiv. Vor 1.2
  hieß das Skript `vacation`; 1.2 übernimmt es nicht, es antwortet als gewöhnliches Skript weiter.
  Solange `VacationResponse` leer ist, liest Kontext Betreff, Zeitraum und Text aus dem alten
  Skript (`server/rules/legacy.ts`, MIME mit postal-mime), zeigt die Abwesenheit als an, solange
  es läuft, und schreibt sie beim nächsten Speichern nach `VacationResponse`; das alte Skript
  löscht dasselbe Speichern (vorher abgeschaltet, ein aktives lehnt Stalwart ab).
- **Gespeichert** werden die Regeln als JSON in einer Kommentarzeile des Skripts
  (`# kontext:{…}`); die App liest nur diese Zeile, nie Sieve. Nutzertexte werden für Sieve
  maskiert, auch `${`, das sonst als Variable gelesen würde.
- **Eigenes Postfach:** in den Einstellungen; „Regel erstellen …“ an einer Mail im eigenen
  Postfach füllt den Absender vor.
- **Gemeinsame Postfächer** (info@, rechnung@): Stalwart führt bei der Zustellung das aktive
  Skript des Empfängerkontos aus, also auch das der Gruppe (`crates/email/src/message/
  delivery.rs`). Der Chef pflegt die Regeln in der Firmenverwaltung („Regeln“ am Postfach); der
  Server schreibt sie mit seinem Schlüssel ins Gruppenkonto (`/api/company/mailboxes/:id/rules`),
  mit demselben Code wie die App.
- **Mitarbeiter:** genauso am Eintrag der Person (`/api/company/employees/:id/rules`, beide über
  `server/company/rules-routes.ts`): der Server schreibt das Skript ins persönliche Konto, also
  dasselbe, das die Person in ihren Einstellungen per JMAP liest und schreibt – es gibt keine
  „Regeln des Chefs“ getrennt von ihren eigenen, und ihre Abwesenheitsnotiz bleibt dabei, wie sie
  ist. Die Routen liegen hinter der Prüfung der Firmenverwaltung (nur Admins, sonst 403) und
  nehmen nur Konten, die als Mitarbeiter der Firma gelten (`userOf`), sonst 404.
- **Auf vorhandene Mails anwenden** (Häkchen im Dialog): Die gespeicherte Regel läuft einmal
  über die neuesten 1.000 Mails im Posteingang, mit derselben Logik wie das Skript
  (`server/rules/match.ts`: Teiltext ohne Groß/Klein, erster Ordner gewinnt, „keine weiteren
  Regeln“), und verschiebt und markiert per `Email/set`. Weitergeleitet wird dabei nichts.
  Unterschied: Sieve vergleicht Groß/Klein nur bei ASCII (`i;ascii-casemap`), die App auch bei
  Umlauten.
- **Austritt:** Er aktiviert `kontext-austritt`. Solange das läuft, aktiviert Kontext weder
  Regeln noch Abwesenheit; die Firmenverwaltung sagt bei „Abwesenheit eintragen“, dass die
  Person ausgetreten ist. Wird der Zugang wieder freigegeben, endet der Austritt: das Skript
  wird abgeschaltet, Regeln und Abwesenheit laufen wieder wie gespeichert.

## Kategorien

Farbige Markierungen an Mails, mehrere je Mail, neben dem einen Ordner, in dem sie liegt. Eine
Mail kann damit gleichzeitig „Angebot“ und „Wartet auf Antwort“ sein, ohne doppelt in zwei Ordnern
zu liegen wie bei Gmails Labels.

- **An der Mail** ist eine Kategorie ein JMAP-Keyword (RFC 8621 §4.1.1, in IMAP ein Flag), lesbar
  geschrieben wie `wartet-auf-antwort`. Thunderbird zeigt sie als Schlagwort; Handy-Apps
  übergehen eigene Keywords.
- **Name, Farbe und Reihenfolge** gehören zum Postfach und liegen in der SQLite-Datenbank von Kontext
  (`mail_categories`), weil Stalwart dafür keinen Platz hat. Ohne eigene Liste gelten „In
  Bearbeitung“, „Wartet auf Antwort“ und „Erledigt“. `/api/categories` liefert die Kategorien
  aller Postfächer der angemeldeten Person; wer welches Postfach öffnen darf, sagt Stalwarts
  JMAP-Session mit ihrem Token, ändern darf, wer nicht nur lesen darf.
- **Umbenennen** behält das Keyword, die Mails behalten also ihre Kategorie. Entfernen blendet
  sie nur aus; das Keyword bleibt an den Mails.
- **Gemeinsame Postfächer:** Kategorien an einer Mail in info@ sehen alle Mitglieder. So wird
  info@ zur kleinen Aufgabenliste („In Bearbeitung“ → „Erledigt“).
- **Setzen** im Menü „Kategorie“ der Mail (mehrere nacheinander, das Menü bleibt offen);
  **finden** über die Seitenleiste, die `in:info@ kategorie:"…"` sucht, oder per
  `kategorie:`/`label:` in der Suche; **automatisch** per Regel („Kategorie setzen“: Sieve
  `addflag "<keyword>"`).

## App (PWA)

Kontext lässt sich als App installieren (Chrome, Edge, Safari, Android, iPhone): eigenes Fenster,
Symbol, Kurzbefehle (Neue Mail, Kalender, Kontakte). Gebaut mit `vite-plugin-pwa` und Workbox;
das Manifest steht in `vite.config.ts`, der Service Worker in `src/sw/service-worker.ts`.

- **Updates kommen sicher an.** Der Server liefert `service-worker.js`, `index.html` und das
  Manifest immer mit `cache-control: no-cache`, die Bausteine unter `/assets/` mit Hash im Namen
  dauerhaft. Jeder Build ist ein neuer Worker mit einer neuen Liste der Dateien und ihrer Hashes;
  Workbox lädt nur Geändertes und räumt den alten Cache weg (`cleanupOutdatedCaches`). Die App
  fragt stündlich und jedes Mal, wenn sie wieder in den Vordergrund kommt, nach einer neuen
  Version (`src/pwa/pwa-status.tsx`).
- **Neu laden auf Wunsch.** Eine neue Version wartet und meldet sich mit „Eine neue Version von
  Kontext ist da – Neu laden“; sie übernimmt erst nach dem Klick, damit eine angefangene Mail
  nicht verloren geht. Vor dem Neuladen speichert der Klick jede offene Mail als Entwurf
  (`flushDrafts`, wie beim Abmelden nach Inaktivität); schlägt das fehl, lädt die Seite trotzdem.
  Andere offene Tabs, die der neue Worker ebenfalls neu lädt, speichern ihre offenen Mails vorher
  genauso (`onNeedReload`).
  Nach dem Klick lädt die Seite immer neu – auch ein Tab, der mit
  Strg+Umschalt+R am Service Worker vorbei geladen wurde, oder wenn schon ein anderer Tab die
  neue Version übernommen hat (`src/pwa/activate-update.ts`). Sind alle Fenster zu, startet beim nächsten Öffnen ohnehin die
  neue.
- **Welche Version läuft:** *Einstellungen → Darstellung → App auf diesem Gerät* zeigt die
  Version der geladenen App („Kontext 0.1.5“, aus `package.json` beim Build). Der Server nennt
  seine unter `/api/version` (ohne Anmeldung wie `/healthz`; die öffentlichen Dateien der App
  verraten sie ohnehin). Weichen beide ab – auf dem Server läuft schon eine neue, das Gerät hat
  noch die alte im Service Worker –, steht die des Servers darunter, und die App fragt sofort
  nach der neuen, damit „Neu laden“ gleich erscheint (`src/features/settings/version-row.tsx`).
- **Was gecacht wird:** nur die App selbst (HTML, Skripte, Styles, Schriften, Symbole). Mails,
  Kalender und Anmeldung (`/jmap`, `/api`) gehen nie über einen Cache. Ohne Netz startet die App
  und sagt „Keine Verbindung“; neue Daten kommen, sobald das Gerät wieder online ist.
- **Klein übers Mobilnetz.** Der erste Aufruf braucht rund 150 kB Skript (Brotli); jede Seite lädt
  ihren Teil erst, wenn sie gebraucht wird. Große Bibliotheken kommen nur mit ihrer Aufgabe:
  OpenPGP.js und node-forge mit einer verschlüsselten oder signierten Mail, tiptap mit dem
  Schreiben, LiveKit mit einem Anruf, pdf.js mit einer PDF-Vorschau. Darum importiert nichts davon
  statisch in Code, den die Listen brauchen (`src/lib/fingerprint.ts` statt `server/pgp/keys.ts`),
  und die Texte nur als `m.name` (`src/messages-usage.test.ts`): ein berechnetes `m[…]` hätte alle
  Texte in jede Seite gebracht. Vorab gecacht wird alles, was ohne Netz gebraucht wird; LiveKit,
  node-forge, pdf.js und die Schriftschnitte für Kyrillisch und Vietnamesisch nicht (sie liegen
  nach dem ersten Gebrauch im Browser-Cache).
- **Brotli.** `bun run build` legt neben jede Text-Datei eine `.br` und eine `.gz`
  (`dev/precompress.ts`); der Server gibt die, die der Browser nimmt (`precompressed` in
  `server/wiring/static.ts`), Caddy reicht sie unverändert weiter. Caddy selbst kann kein Brotli und
  Safari kein zstd; JMAP-Antworten komprimiert Caddy wie bisher mit zstd oder gzip.
- **Als Mailprogramm:** `mailto:`-Links öffnen eine neue Mail in Kontext – in der installierten
  App über das Manifest (`protocol_handlers`), im Browser über *Einstellungen → Darstellung →
  Als Mailprogramm verwenden* (`registerProtocolHandler`). `/compose?mailto=…` wertet Empfänger,
  Cc, Betreff und Text aus (`src/lib/mailto.ts`, RFC 6068).
- **Teilen in Kontext:** Auf dem Handy erscheint Kontext im Teilen-Menü anderer Apps (Web Share
  Target). Der Service Worker nimmt Fotos, Dateien, Texte und Links an, legt sie kurz in einem
  eigenen Cache ab und zeigt sie zuerst: Erst „In neue Mail übernehmen“ öffnet eine neue Mail
  damit, die Dateien sind dann schon Anhänge (`shared-offer.tsx`). Denn jede Seite kann ein
  Formular dorthin schicken; eines mit fremdem Referrer landet gleich im Posteingang, ohne
  Referrer hält es die Rückfrage auf.
- **Benachrichtigungen** gehen über den Service Worker (`showNotification`), weil installierte Apps
  auf Android nur so dürfen; ein Klick öffnet die Mail oder den Termin, auch bei geschlossenem
  Fenster. Bei ganz geschlossener App kommen sie als Web Push vom Kontext-Server, siehe
  [Benachrichtigungen](#benachrichtigungen).
- **Ungelesen-Zahl am App-Symbol** (Badging API) als Summe aller Posteingänge.
- **Sprachen:** Deutsch (`messages/de.json`, die Grundsprache) und Englisch (`messages/en.json`),
  über Paraglides `m.*`. Die Sprache steht einmal je Seitenaufruf fest: die in den Einstellungen
  gewählte (`kontext.language` in localStorage, eine eigene Paraglide-Strategie in
  `src/lib/locale.ts`, weil Paraglides localStorage-Strategie die erkannte Sprache sofort
  speichert und „Wie das Gerät“ so nicht mehr zu unterscheiden wäre), sonst die des Browsers,
  sonst Deutsch. Daten und Zahlen formatiert `LOCALE` (`de-DE` oder `en-GB`). Ein Test hält
  beide Dateien gleich (`dev/messages.test.ts`); die Unit-Tests laufen auf Deutsch.
- **App-Symbol:** ein gefalteter Papierflieger, einmal in `dev/icons.ts` gezeichnet und mit
  `bun run icons` in alle Größen in `public/` geschrieben (Favicon, Manifest, Apple, maskierbar).
  Im maskierbaren Symbol ist der Flieger kleiner: Android zeigt davon nur den inneren Kreis
  (72 von 108 dp), manche Startbildschirme legen noch einen Ring darüber, und die Spitze soll
  dort nicht an den Rand stoßen.
  Das kleine Symbol der Benachrichtigungen (`badge-96.png`) ist ein weißer Flieger auf
  Transparenz: Android zeichnet es in Statusleiste und Benachrichtigung nur aus dem Alphakanal,
  ein deckendes Bild würde dort zum weißen Quadrat.
- **Tastatur am Handy:** Am iPhone verdeckt sie den unteren Teil, ohne die Seite kürzer zu
  machen, und Safari schiebt dann die ganze Seite nach oben. Deshalb ist die App so hoch wie der
  sichtbare Teil (`--app-height` aus `visualViewport`, `src/components/use-visible-height.ts`)
  und bleibt oben; Listen von Nachrichten bleiben dabei unten, wenn man unten war
  (`use-scroll-place.ts`). Unter Android (Chrome, Brave, Edge, Samsung Internet, Firefox) macht
  `interactive-widget=resizes-content` (in `index.html`) die Seite selbst um die Tastatur
  kürzer, und die App folgt allein per CSS (`100dvh`) im selben Bild, ohne eine Höhe aus dem
  Skript. Ein früherer Weg legte die Tastatur über die Seite (VirtualKeyboard API,
  `overlaysContent`) und kürzte die App per Skript um ihre Höhe. Chrome meldet aber die
  endgültige Höhe, bevor die Tastatur aufgeht, und verkleinert dabei kurz seine Ansicht
  (`CompositorViewHolder.java`): Das Eingabefeld sprang der Tastatur voraus nach oben und
  wieder zurück, wie auch immer die Höhen gehalten wurden. Was unter einer schrumpfenden Seite
  und hinter der Navigationsleiste zu sehen ist, ist im Browser der Hintergrund der App
  (`html`), in der installierten App `background_color` aus dem Manifest, das Dunkel der App
  (`#09090b`, `vite.config.ts`); kein weißer Streifen.
  Feste Elemente hängen an der Seite, nicht am sichtbaren Teil: Am iPhone läge ein
  Dialog unten (Bottom Sheet) unter der Tastatur. Er rückt deshalb um `--keyboard-height`
  nach oben und wird höchstens so hoch wie der sichtbare Teil (`src/components/ui/dialog.tsx`);
  ab `md` (Tablet) steht er in der Mitte von `--app-height`, nicht der ganzen Seite.
  Ebenso rücken Hinweise (`toast.tsx`), das Banner der App (`pwa-status.tsx`) und der Knopf
  „Neuer Termin“ im Kalender um `--keyboard-height` nach oben. Mit zwei Fingern vergrößert
  bleibt die Seite, wie sie ist.
- **Kurze Gespräche stehen unten:** Ist ein Verlauf kürzer als der Bildschirm, füllt ein leeres
  Element darüber die Höhe (`grow` in `conversation.tsx`), die Nachrichten stehen am Feld wie im
  Messenger, nicht oben mit einer Lücke darunter.
- **Gespräch öffnet unten:** Ein Chat geht bei der neuesten Nachricht auf und bleibt dort, auch
  wenn Bilder, Vorschauen oder entschlüsselte Texte danach noch wachsen. Bis man selbst scrollt
  (Finger, Mausrad, Tasten), zieht jede Scroll-Meldung die Liste wieder nach unten: Safari am
  iPhone setzt eine gerade gesetzte Position einer frisch aufgebauten Liste kurz danach auf
  ganz oben zurück (`use-scroll-place.ts`).
- **Kein Zoom ins Feld am iPhone:** Safari zoomt in jedes Feld mit Schrift unter 16 px und bleibt
  danach vergrößert; die Seite ragt dann rechts hinaus und rutscht oben unter Safaris Glasleiste.
  Felder, Auswahllisten und der Mail-Editor haben dort deshalb 16 px (`src/styles.css`, geprüft
  von `src/lib/ios-zoom.test.ts`).
- **Oberer Rand der installierten App am iPhone:** iOS 26 legt über die obersten etwa 40 pt unter
  der Statusleiste eine Unschärfe („Liquid Glass“), über der Seite, die sich weder per CSS noch
  per Meta-Tag abschalten lässt. In der installierten App im Hochformat beginnt der Inhalt deshalb
  um 2,5 rem tiefer (`--safe-top` in `src/styles.css`, geprüft von `src/lib/ios-edge-blur.test.ts`);
  Safari-Tabs, Querformat und andere Systeme bleiben beim Rand der Statusleiste.
- **Zurück am Handy:** Ein Bildschirm, der aus einem anderen geöffnet wurde (Gespräch aus der
  Liste, Thread aus dem Gespräch), trägt `fromParent` im Verlaufseintrag; sein „Zurück“ geht dann
  im Verlauf des Browsers zurück, sodass ein Wischen danach nicht wieder auf ihm landet. Ohne
  diese Marke (Link, Benachrichtigung, neu geladen) tritt der übergeordnete Bildschirm an seine
  Stelle (`src/components/use-back.ts`).

## Aufgaben

Aufgaben (`src/features/tasks/`, Server `server/tasks/`) liegen in Kontexts SQLite (`tasks`,
`task_links`): Stalwart kennt Aufgaben nur als CalDAV-VTODO, ohne Verknüpfung zu Mails, Spalten
oder Reihenfolge.

- **Wem sie gehören:** Jede Aufgabe gehört zu einem Konto – dem eigenen Postfach oder einem
  gemeinsamen wie info@. `/api/tasks` liefert alle Aufgaben der Konten in der JMAP-Session der
  angemeldeten Person; anlegen, ändern und löschen darf, wer das Postfach nicht nur lesen darf.
  Wer eine Aufgabe zugewiesen bekommt, sieht und ändert sie auch auf dem eigenen Board einer
  Kollegin; verschieben und löschen darf dort nur sie. Erledigtes bleibt 30 Tage in den Listen.
- **Ansichten:** „Meine Aufgaben“ sind mir zugewiesene und die im eigenen Postfach ohne
  Zuständigen; „Heute“ nimmt Überfälliges mit, heute Erledigtes bleibt durchgestrichen stehen. Ein
  Board pro Postfach (und Projekt) mit den Spalten Offen, In Arbeit, Wartet, Erledigt (`status`);
  die Reihenfolge ist `position`, beim Ziehen wird zwischen die Nachbarn gesetzt.
- **Boards für Projekte:** Ein Konto hat neben seinem Board weitere (`task_projects`, Id `p-…`,
  höchstens 50 je Konto); eine Aufgabe liegt auf einem davon (`project_id`) oder ohne auf dem
  Board des Kontos. Wer das Postfach sieht, sieht seine Projekte; anlegen, umbenennen und löschen
  darf, wer es schreiben darf (`/api/tasks/projects`). Ein Board heißt überall mit seinem
  Schlüssel (`boardKey`: Projekt-Id, sonst Konto-Id) – in der URL (`?board=`), bei den Spalten
  und unter `/dav/`. Ein Projekt gehört zu genau einem Konto: Auf ein anderes Konto verschoben,
  landet eine Aufgabe auf dessen Board, außer es ist ein Projekt dort genannt. Gelöscht gehen die
  Aufgaben eines Projekts auf das Board des Kontos, in dieselbe Spalte, wenn es sie dort gibt,
  sonst nach „Offen“.
- **Eigene Spalten:** „Spalten“ am Board benennt um, ergänzt (bis zehn), verschiebt und löscht
  (`task_boards` für das Board eines Kontos, `task_projects.columns` für ein Projekt; JSON). „Offen“ bleibt vorn, „Erledigt“ hinten, nur „Erledigt“ zählt als fertig;
  eigene Spalten heißen `c-…`. Aufgaben einer gelöschten Spalte und Aufgaben, die auf ein Board
  ohne ihre Spalte wandern, landen in „Offen“.
- **Wiederholen:** täglich, an Werktagen, wöchentlich, monatlich, jährlich (`repeat`). Erledigt,
  legt der Server sofort die nächste an – offen, Schritte nicht abgehakt, fällig am nächsten Tag
  nach der alten Fälligkeit, aber nie in der Vergangenheit (`nextDue`); die Erinnerung behält
  ihren Abstand in Ortszeit. Die erledigte wiederholt sich danach nicht mehr, so entsteht beim
  Wiederöffnen keine doppelte.
- **Aus einer Mail:** „Aufgabe“ in der Werkzeugleiste (Taste `t`): Titel aus dem Betreff ohne
  „AW:/Re:“, verknüpft mit der Mail und ihrer Unterhaltung (`threadId`), auf Wunsch wird die
  Mail danach archiviert (merkt sich der Browser). Die Mail zeigt ihre Aufgabe in Liste und
  Lesebereich.
- **Aus mehreren Mails:** „Aufgaben erstellen“ in der Leiste der Auswahl macht eine Aufgabe pro
  Mail, mit gemeinsamem Tag, Zuständigem und Board. Hat die andere Seite der Mail eine
  Kontaktkarte, wird sie mitverknüpft (auch bei einer einzelnen Mail).
- **Am Kontakt:** die Aufgaben, die mit der Karte verknüpft sind oder mit einer Mail, die die
  Person geschickt oder bekommen hat (Von, An, Cc, jede Adresse der Karte), egal wie alt und in
  welchem Postfach – dem eigenen oder einem gemeinsamen, das man öffnen kann
  (`src/lib/task-context.ts`). Statt die Mails mit der Person zu suchen, schaut die App umgekehrt
  bei den Mails nach, auf die Aufgaben zeigen: ein `Email/get` mit `from`, `to`, `cc` je Konto
  (`participants` in `src/jmap/correspondence.ts`), höchstens 500 je Konto, die der zuletzt
  geänderten Aufgaben zuerst; das Ergebnis teilen sich alle Kontakte. Eine Mail ist dabei an Konto
  und Id erkannt, nicht nur an der Unterhaltung. „Aufgabe“ legt eine verknüpfte an.
- **Am Termin:** „Aufgabe zum Termin“ im Termin (Desktop wie Handy) öffnet den Dialog mit dem
  Titel des Termins und verknüpft ihn (`kind: "event"`, `eventLink`); die Aufgabe zeigt den Termin
  mit Tag und Uhrzeit, ein Klick öffnet ihn im Kalender. Weil der Kalender nur findet, was er
  gerade zeigt, trägt die Verknüpfung den Tag des Termins in `threadId` (bei Mails die
  Unterhaltung); bei einer Serie ist es der eine Termin.
- **Im Kalender:** meine offenen Aufgaben am Tag ihrer Fälligkeit, Überfälliges auf heute, in Rot;
  in Woche und Tag zu ihrer Uhrzeit im Raster neben den Terminen, ohne Uhrzeit (und überfällig)
  bei den ganztägigen. Abhaken mit „Rückgängig“ (der Kreis ist klein, die Fläche zum Treffen um ihn
  größer, damit ein Klick daneben nicht die Aufgabe öffnet); unter „Meine Kalender“
  ausblendbar (merkt sich der Browser wie ausgeblendete Kalender).
- **In der Glocke:** „Neu für dich“ – was mir jemand anderes in den letzten 7 Tagen zugewiesen hat
  (`assigned_by`, `assigned_at`; ungesehene zählen zum Punkt an der Glocke) – und „Fällige
  Aufgaben“ von heute und davor.
- **Push:** Wer eine Aufgabe jemand anderem zuweist, schickt ihr eine Benachrichtigung. Eine
  Erinnerung (`remind_at`, „Erinnern“ in der Aufgabe und schon im Dialog „Neue Aufgabe“, der sie
  beim Anlegen mitschickt: zur Fälligkeit, 15 Minuten oder eine Stunde
  vorher, am Morgen, am Vortag, oder frei) verschickt der Server jede Minute
  (`server/tasks/notices.ts`, `REMINDER_TICK_MS`) an die zuständige Person, ohne Zuständige an
  die, die sie angelegt hat – auch bei geschlossener App, einmal (`reminded_at`). Wird der Tag
  verschoben, zieht die Erinnerung mit.
- **In anderen Apps (CalDAV):** Kontext stellt die Boards unter `/dav/` als Aufgabenlisten
  bereit (RFC 4791, nur VTODO; `server/dav/`), unter der Adresse aus den Einstellungen: eine Liste
  je Board, das man hat, „Meine Aufgaben (Kontext)“ und „Aufgaben info@“, ein Projekt als
  „Baustelle Hoffmann (Kontext)“ oder „… (info@)“. Angemeldet wird mit
  Mail-Adresse und Passwort; Kontext fragt Stalwarts JMAP-Session damit und merkt sich die
  Antwort eine Minute (ein gesperrtes Konto zählt also spätestens eine Minute später). Clients
  lesen per PROPFIND (mit `getctag` und `sync-token`) und REPORT
  `calendar-multiget`/`calendar-query`/`sync-collection`, schreiben mit PUT (`If-Match` auf den
  ETag) und löschen mit DELETE. Titel, Notiz, Fälligkeit (Zeiten in UTC hinaus; hinein in der
  Zone der `TZID`, ohne oder mit unbekannter Zone als Berliner Zeit), Erledigt, Wiederholung
  (`RRULE`, nur was Kontext kennt) und Erinnerung (`VALARM`) gehen hin und her; „in Arbeit“ ist
  im Client `IN-PROCESS` und in Kontext die erste Spalte nach „Offen“. Checkliste und
  Verknüpfungen bleiben in Kontext. Was ein Client anlegt, behält seinen Dateinamen und seine UID
  (`dav_name`, `dav_uid`).
- **`sync-collection`** (RFC 6578, `server/dav/sync.ts`): Der Sync-Token ist der ctag des Boards
  als URI (`urn:kontext:sync:<ctag>`; der ctag ist ein Hash über ID und Änderungszeit jeder
  gelisteten Aufgabe). Ein Änderungsprotokoll führt Kontext nicht; stattdessen merkt sich der
  Server im Speicher, welche Aufgaben mit welchem ETag ein Board zu den letzten 50 ausgegebenen
  Tokens hatte. Mit einem davon vergleicht er diesen Stand mit dem heutigen: neue und geänderte
  Aufgaben kommen mit ETag (und auf Wunsch mit Inhalt), verschwundene – gelöscht oder seit mehr als
  30 Tagen erledigt – als 404. Einen Token, den er nicht (mehr) kennt, etwa nach einem Neustart,
  lehnt er mit `DAV:valid-sync-token` ab; der Client gleicht dann einmal ganz neu ab (RFC 6578
  §3.2), wie er es ohne `sync-collection` immer täte.
- **App-Passwörter** (`server/dav/app-passwords.ts`, Tabelle `app_password`): Mit Bestätigung in
  zwei Schritten fragen Thunderbird und Handy keinen Code ab. Unter *Einstellungen → Aufgaben in
  anderen Apps* legt man deshalb je App ein Passwort an (`/api/app-passwords`): Kontext fragt
  dafür Passwort und Code erneut, meldet sich bei Stalwart damit an und hält die Tokens in einer
  eigenen Sitzung (wie ein [Zugangsschlüssel für Agenten](#agenten-mcp)); das Passwort wird nur
  einmal gezeigt und nur als SHA-256 gespeichert (zufällig, etwa 100 Bit – ein langsamer Hash
  brächte nichts). `/dav` erkennt es an seiner Form (fünf Vierergruppen) und seinem Hash, prüft
  die Mail-Adresse dazu und holt die Session mit dem Token dieser Sitzung; „zuletzt benutzt“
  steht höchstens minütlich neu. Für die Anmeldung in Kontext gilt es nicht – die geht zu
  Stalwart, das es nicht kennt. Widerrufen löscht die Sitzung samt Tokens; die Prüfung läuft bei
  jeder Anfrage, ein widerrufenes Passwort scheitert sofort. Ein falsches oder widerrufenes geht
  wie jedes andere Passwort an Stalwart und zählt bei den Fehlversuchen mit.
- **Schnelleingabe** (`src/lib/tasks.ts`): ein letztes Wort „heute“, „morgen“, „übermorgen“, ein
  Wochentag oder ein Datum wie „30.10.“ wird zur Fälligkeit. Ein Datum, das es nicht gibt („31.4.“,
  „29.2.“ außerhalb eines Schaltjahrs), bleibt Teil des Titels; der Server nimmt als Fälligkeit nur
  echte Kalendertage an.
- **Abgleich im Team:** Nach jeder Änderung meldet der Server über die
  [Live-Verbindung](#live-verbindung), welches Board sich geändert hat; alle, die dieses Postfach
  öffnen können, und die Zuständigen laden die Aufgaben neu. Eigene Änderungen zeigt die App sofort und korrigiert
  sie, wenn der Server etwas anderes sagt.

## Team-Chat

Der Chat (`src/features/chat/`, Server `server/chat/`) liegt in Kontexts SQLite
(`chat_channels`, `chat_members`, `chat_messages`, `chat_reads`, `chat_reactions`); Stalwart hat
keinen Chat.
Personen sind ihre persönliche Konto-ID aus der JMAP-Session (in Stalwart zugleich die
Principal-ID), die Namen holt die App wie bei den Aufgaben über die Principals.

- **Kanäle:** `#allgemein` für alle in der Firma; ein Kanal pro gemeinsamem Postfach (info@,
  rechnung@), den sieht, wer das Postfach in seiner JMAP-Session hat – wer aus info@ austritt,
  verliert auch den Kanal; eigene Kanäle mit ausgewählten Mitgliedern (Namen klein mit
  Bindestrich, „Baustelle Hoffmann“ wird `#baustelle-hoffmann`); Direktnachrichten an eine oder
  mehrere Personen – dieselben Personen landen immer in derselben Unterhaltung (`direct_key`).
  `#allgemein` und die Postfach-Kanäle legt der Server beim ersten Blick in den Chat an.
- **Wer was sieht:** `canSee` in `server/chat/chat.ts` – jede Anfrage und jedes Live-Ereignis
  geht nur an Personen, die den Kanal sehen dürfen.
- **Gelesen und Ungelesen:** pro Person und Kanal der Zeitpunkt, bis zu dem gelesen ist; was man
  selbst schreibt, ist gelesen. Ungelesen und Erwähnungen zählt der Server, die App zeigt sie am
  Chat in Leiste und Tab-Leiste und am App-Symbol. In Direktnachrichten steht „Gelesen“ unter der
  eigenen letzten Nachricht.
- **@Erwähnungen:** Beim Tippen schlägt die App Personen vor (in Kanälen und Direktnachrichten
  nur Mitglieder) und schickt deren IDs mit; markiert werden nur Namen, die wirklich erwähnt
  wurden. Eine Erwähnung oder Direktnachricht wird zur Benachrichtigung auf dem Gerät, wenn sie
  dort eingeschaltet ist und Kontext im Hintergrund liegt.
- **Verlauf:** 50 Nachrichten je Seite, ältere auf Knopfdruck; Nachrichten einer Person kurz
  hintereinander stehen unter einem Namen, eine Linie „Neu“ zeigt, wo das Ungelesene beginnt.
- **Blasen** (`message-run.tsx`): auf jeder Bildschirmgröße stehen die eigenen Nachrichten rechts
  in `--bubble-own` (ein heller Akzentton), die der anderen links in `--bubble` unter Name und
  (ab `md`) Foto; eine Blase wird höchstens 42rem bzw. 80 % breit. Beide Töne halten mit Text,
  Links (`accent-ink`) und „bearbeitet“ (`muted`) 4,5:1 in hell und dunkel.
- **Antworten im Thread:** „Antworten“ an einer Nachricht öffnet ihren Thread – auf breiten
  Bildschirmen neben dem Gespräch, am Handy statt seiner (dort ohne Tastatur, die kommt erst mit
  einem Tipp ins Feld). Antworten tragen `parent_id`, stehen
  nicht im Kanal und zählen dort nicht als ungelesen; unter der Nachricht steht „3 Antworten ·
  zuletzt 10:42“ mit den Köpfen, „Neu“, wenn seit dem letzten Lesen welche kamen. Wer im Thread
  geschrieben hat (auch die erste Nachricht), bekommt neue Antworten aufs Gerät
  (`notifyWho`). Antworten auf Antworten gibt es nicht.
- **Auch im Kanal zeigen:** Unter dem Feld im Thread steht ein Häkchen „Auch im Kanal zeigen“
  (wie Slacks „Also send to channel“), es gilt für eine Antwort. So eine Antwort trägt
  `also_in_channel` (Migration `0040_chat_also_in_channel`) und steht zusätzlich im Verlauf des
  Kanals, mit der Zeile „Antwort im Thread zu: …“ darüber, die in den Thread führt
  (`thread-note.tsx`); im Thread steht „Auch im Kanal gezeigt“ darunter. Sie zählt im Kanal als
  ungelesen, rückt ihn in der Liste nach oben und ist seine letzte Nachricht, die Benachrichtigung
  bleibt die einer Antwort. In vertraulichen Kanälen ist sie wie jede Nachricht verschlüsselt; das
  Kennzeichen selbst ist offen, und die Zeile entschlüsselt die erste Nachricht des Threads im
  Browser, um ihren Text zu zeigen.
- **Aktionen an einer Nachricht** (`src/features/chat/message-actions.tsx`): am PC schwebt beim
  Darüberfahren eine kleine Leiste über der äußeren oberen Ecke der Blase (rechts bei eigenen,
  links bei fremden) (Reagieren, Antworten, „…“ mit
  Aufgabe, Bearbeiten, Löschen); sie nimmt keinen Platz weg, nichts verschiebt sich. Am Handy
  steht neben den Blasen nichts: Langes Drücken (`use-long-press.ts`) öffnet ein Blatt von unten
  mit den Reaktionen in einer Reihe und darunter Im Thread antworten, Text kopieren, Aufgabe,
  Bearbeiten und Löschen, wie in Messengern. Text in Blasen lässt sich dort nicht markieren
  (das lange Drücken gehört der Nachricht), dafür gibt es „Text kopieren“. Ein Screenreader
  erreicht das Blatt über einen unsichtbaren Knopf „Aktionen zur Nachricht“.
- **Reaktionen:** 👍 ❤️ 😂 🎉 👀 ✅ 🙏 über den Smiley an jeder Nachricht (am Handy im Blatt), jedes
  Emoji einmal pro Person (`chat_reactions`); ein Klick auf eine Reaktion setzt oder nimmt die eigene, im Tooltip
  steht, wer. Kommt bei allen sofort an, ohne Benachrichtigung.
- **Jedes Emoji:** „+“ hinter den sieben (am Handy im Blatt) öffnet `emoji-picker.tsx`: eine Suche
  nach deutschen und englischen Wörtern („daumen“, „thumbs“, Umlaute auch als ae/oe/ue/ss), eine
  Reihe Kategorien und gut 430 Emojis in einem Raster. Die Liste ist Text in
  `src/lib/emoji-faces.ts` und `emoji-things.ts`, eine Zeile je Emoji mit seinen Wörtern, ohne
  Bibliothek: eine vollständige Unicode-Liste mit Namen in zwei Sprachen wäre ein Vielfaches
  größer, und was fehlt, gibt die Tastatur des Geräts. Der Server nimmt jedes einzelne Emoji
  (`isOneEmoji` in `server/chat/chat.ts`): genau ein Graphem-Cluster (`Intl.Segmenter`, UAX #29)
  aus Emoji-Zeichen, mit Hautfarbe, ZWJ-Verbindungen, Flaggen (zwei Regional Indicators oder die
  Tag-Folge Englands) und Tastenkappen („1️⃣“); Wörter, Ziffern und mehrere Emojis hintereinander
  nicht, höchstens 32 Zeichen.
- **Aufbewahrung:** Die Firmenverwaltung stellt unter „Team-Chat“ ein, wie lange Nachrichten
  bleiben (unbegrenzt, 30 Tage bis 5 Jahre; `company_setting` `chat_retention_days`). Der Server
  löscht Älteres beim Speichern, beim Start und stündlich (`server/chat/retention.ts`) mit
  Karten, Reaktionen, Fotos und Dateien; ein Thread geht erst, wenn auch seine letzte Antwort so
  alt ist. Am Anfang des Verlaufs steht, wie lange Nachrichten bleiben.
- **Fotos und Dateien:** bis 10 je Nachricht, 25 MB je Datei; über Büroklammer, Kamera (Handy),
  Ziehen auf die Unterhaltung oder Einfügen. Fotos verkleinert die App vorher (längere Seite
  2048 px, JPEG), damit sie auch unterwegs schnell ankommen, und schickt ein Vorschaubild mit
  (640 px, `<id>.thumb`), das der Verlauf statt des Fotos lädt; groß geöffnet kommt das Foto
  selbst. Der Server legt sie unter
  `chat-files/` neben der Datenbank ab (`chat_files`, `server/chat/files.ts`) und gibt sie nur
  an Personen, die den Kanal sehen; Fotos (JPEG, PNG, WebP, GIF) zeigt der Browser an, alles andere
  wird heruntergeladen (`Content-Security-Policy: sandbox`, nie HTML oder SVG aus derselben
  Herkunft). Hochgeladenes, das nie verschickt wurde, löscht der Server nach einem Tag.
  „Herunterladen“ eines Fotos öffnet am iPhone und iPad das Teilen-Menü („Bild sichern“,
  `use-shared-file.ts`): Safaris Download-Seite hätte in der installierten App keinen Weg zurück.
  Andere Dateien öffnen dort neben der App; Android und Desktop laden wie gewohnt herunter.
- **Sprachnachrichten:** Die App nimmt mit `MediaRecorder` auf (Opus in WebM, in Safari AAC in
  MP4; `src/lib/voice.ts`) und lädt die Aufnahme wie eine Datei hoch, mit `kind=voice`: Bun
  liest den Typ einer Datei im Formular aus ihrem Namen (`.webm` wäre `video/webm`), der Server
  setzt ihn darum nach der Endung (`voiceType` in `server/chat/chat.ts`). Audio (`AUDIO_TYPES`)
  liefert er wie Fotos mit seinem Typ aus, und mit Byte-Bereichen (`Range`,
  `server/chat/range.ts`), ohne die Safari nichts abspielt. Länge und Wellenform rechnet die App
  aus dem dekodierten Ton (`OfflineAudioContext`), weil eine WebM-Aufnahme des Browsers ihre
  Länge nicht angibt; bei einer eigenen Aufnahme schon aus der Datei vor Ort, während sie hochgeht
  (`use-attachments.ts`, im Cache unter der Datei-ID), damit die gesendete Nachricht gleich mit
  Wellenform erscheint. Bis dahin bleibt die Aufnahmeleiste stehen, die Datei erscheint nicht als
  Anhang über dem Feld. Den Pegel während der Aufnahme liest ein `AnalyserNode` am Mikrofon
  (`use-voice-recorder.ts`, `liveLevel` in `src/lib/voice.ts`); den Fortschritt beim Abspielen
  liest die App jedes Bild (`requestAnimationFrame`), weil `timeupdate` nur etwa viermal pro
  Sekunde kommt. Beim Abspielen stellt die App die Audio-Session auf „playback“
  (`src/lib/audio-session.ts`, Audio Session API): am iPhone macht das Dekodieren sie sonst
  „ambient“ (stumm mit dem Lautlos-Schalter), eine Aufnahme lässt sie bei „play-and-record“ (leise
  an der Hörmuschel), und die erste Wiedergabe bliebe still. Unter „playback“ beendet Safari
  aber das Mikrofon: solange eine Aufnahme oder ein Anruf es hält (`holdMicrophone`), bleibt die
  Session beim Browser, und eine neue Aufnahme hält die Wiedergabe vorher an. In einem
  vertraulichen Kanal geht die Aufnahme verschlüsselt wie jede Datei.
- **Karten:** Mails, Aufgaben und Kontakte hängen als Karte an einer Nachricht (`chat_cards`).
  Die Karte hält fest, worum es geht (Betreff, Absender, Zeit; Titel; Name, Firma) – öffnen kann
  sie nur, wer die Mail, die Aufgabe oder den Kontakt ohnehin sehen darf. Alle anderen sehen
  „Liegt bei … – nur dort zu öffnen“; kopiert wird nichts. Eine Aufgaben-Karte zeigt ihren
  aktuellen Stand.
- **Mail als Kopie:** Beim Besprechen einer geöffneten Mail lässt sie sich „Als Kopie teilen“:
  Die App lädt Absender, Empfänger, Datum und Text als Datei hoch (Typ
  `application/vnd.kontext.mail+json`, nicht unter den Dateien gezeigt), die Anhänge als
  Dateien der Nachricht; die Karte zeigt auf die Kopie (`copy_id`). Wer das Postfach nicht öffnen
  kann, liest sie über die Karte – den Text erneut bereinigt, Bilder aus dem Internet blockiert.
  Die Kopie bleibt, auch wenn die Mail später gelöscht wird.
- **Über eine Mail sprechen:** „Besprechen“ in der Werkzeugleiste der Mail (Taste `b`) schickt
  sie als Karte mit einer Nachricht in einen Kanal oder an eine Person, statt sie intern
  weiterzuleiten. Vorgeschlagen werden zuerst Kanäle, in denen dieselbe Unterhaltung
  (`threadId`) schon besprochen wurde, dann solche, in denen derselbe Absender vorkam, dann der
  Kanal des Postfachs. Die Mail zeigt danach „Besprochen in #… · n Antworten“ und führt an die
  Stelle im Chat.
- **Bearbeiten und löschen:** nur eigene Nachrichten; eine bearbeitete trägt „(bearbeitet)“,
  eine gelöschte behält ihren Platz („Nachricht gelöscht“), Text, Karten, Fotos und Dateien sind
  dann wirklich weg. Beides kommt bei den anderen sofort an.
- **Suche:** über alle Kanäle, die man sieht – im Text und in den Karten (Betreff, Titel, Name),
  ab zwei Buchstaben; ein Treffer führt an die Stelle im Verlauf, eine Antwort in ihren Thread.
  Groß und klein spielt keine Rolle, auch bei Umlauten: jede Nachricht trägt ihren Text und die
  Titel ihrer Karten klein geschrieben (`folded`, für ältere Nachrichten beim Start ergänzt), da
  SQLite nur bei ASCII ohne Unterschied vergleicht.
- **Stummschalten, verlassen, löschen:** Stummgeschaltetes zählt nicht zum Ungelesenen am Chat
  und am App-Symbol und meldet sich nicht. Einen eigenen Kanal verlassen kann jedes Mitglied (der
  letzte nimmt ihn mit, wie beim Löschen), löschen nur, wer ihn angelegt hat – mit allen
  Nachrichten und Dateien.
  `#allgemein`, Postfach-Kanäle und Direktnachrichten lassen sich nur stummschalten.
- **Neu dabei:** Wer in einen Kanal kommt, hat ihn bis dahin gelesen; in `#allgemein` und den
  Postfach-Kanälen zählen ohne Gelesen-Marke nur die letzten sieben Tage als ungelesen.
- **Aufgabe aus einer Nachricht:** im Menü jeder Nachricht; die Aufgabe ist mit der Nachricht
  verknüpft (`kind: "chat"`), die Nachricht zeigt die Aufgabe mit ihrem Stand, die Aufgabe führt
  zurück zur Nachricht. Aus dem Kanal eines gemeinsamen Postfachs landet sie auf dessen Board.

## Anrufe

Aus jeder Unterhaltung im Chat heraus: „Anrufen“ und „Videoanruf“ in Direktnachrichten,
„Besprechung starten“ in Kanälen (`src/features/calls/`, Server `server/calls/`). Ton und Bild
laufen über [LiveKit](https://github.com/livekit/livekit), das neben Stalwart auf demselben
Server läuft; Kontext baut nur die Oberfläche und entscheidet, wer hinein darf.

- **Ein Raum pro Kanal:** jede Unterhaltung hat ihren LiveKit-Raum (`kontext-<Kanal-ID>`). Wer
  den Kanal sehen darf (`canSee`), bekommt vom Server eine Eintrittskarte
  (`POST /api/calls/:kanal/join`): ein JWT, mit LiveKits API-Schlüssel signiert, zehn Minuten
  gültig, mit der persönlichen Konto-ID als Identität. Ein eigenes Rechtesystem gibt es nicht.
- **Was läuft, sagt LiveKit:** Der Server merkt sich die Gespräche nur im Speicher und erfährt
  über LiveKits Webhooks (`/api/calls/webhook`, mit dem Schlüssel signiert und mit SHA-256 des
  Inhalts), wer beitritt und geht. Daraus wird das Live-Ereignis `call` für alle, die den Kanal
  sehen; nach einem Neustart fragt der Server LiveKit, wer gerade in welchem Raum ist.
- **Klingeln:** Ein neues Gespräch in einer Direktnachricht klingelt bei den anderen – in der
  offenen App als Karte oben rechts (mit Ton), sonst als Benachrichtigung (Web Push, wie bei
  Nachrichten). „Ablehnen“ meldet der Server dem Anrufer (`call-declined`); haben alle
  abgelehnt oder geht nach 45 Sekunden niemand ran, legt die App des Anrufers auf. In Kanälen
  klingelt nichts: dort zeigt die Kopfzeile „Beitreten“, solange jemand im Gespräch ist.
- **Im Verlauf:** Endet ein Gespräch, schreibt der Server eine Zeile in die Unterhaltung
  (`chat_messages.call`, als Anrufer): „Anruf · 5 Min“, „Videoanruf · unter 1 Min“,
  „Besprechung · 3 dabei · 40 Min“. Ein Anruf, den niemand angenommen hat, steht beim Angerufenen
  als „Verpasster Anruf“ mit „Zurückrufen“ (und ersetzt die Benachrichtigung vom Klingeln), beim
  Anrufer als „Keine Antwort“ mit „Nochmal anrufen“. Die Dauer zählt bei Anrufen ab dem Annehmen,
  bei Besprechungen ab dem Start.
- **Das Gespräch:** ein Fenster unten rechts (vergrößerbar), am Handy der ganze Bildschirm; es
  bleibt offen, während man zwischen Mail, Chat und Kalender wechselt. Mikrofon, Kamera,
  Bildschirm teilen (am Rechner) und Auflegen; wer spricht, hat einen grünen Rand. LiveKits Code
  (`livekit-client`, `@livekit/components-react`) lädt erst beim ersten Gespräch.
- **Anordnung der Bilder** (`src/lib/call-layout.ts`): Zu zweit füllt das Gegenüber die Fläche,
  das eigene Bild steht klein in der Ecke (am Handy hochkant). Ab drei Personen ein Raster, das
  die Fläche ausfüllt; die Spaltenzahl richtet sich nach der gemessenen Größe, sodass die Bilder
  am größten werden – am hochkant gehaltenen Handy übereinander, am Rechner nebeneinander, bei
  sehr vielen scrollbar. Ein geteilter Bildschirm bekommt die Fläche, die Kameras einen Streifen
  darunter.
- **Verbindung:** Die Signalisierung geht über Caddy (`/rtc`, WebSocket auf Kontexts Adresse),
  Ton und Bild direkt zum Server: UDP 7882 für alle Gespräche, TCP 7881, wenn UDP gesperrt ist.
  Verschlüsselt ist beides (WebRTC, DTLS-SRTP); LiveKit selbst kann mitschneiden, Kontext tut es
  nicht.
- **Videobesprechung am Termin:** „Videobesprechung hinzufügen“ im Termin legt einen Link
  `https://kontext.firma.de/meet/<id>` an (`/api/meet`, 128 Zufallsbits, nichts gespeichert –
  der Link ist der Schlüssel). Er steht als `virtualLocations` im Termin (in iCalendar
  `CONFERENCE`) und zusätzlich als Zeile in den Notizen, weil nicht jedes Mailprogramm der Gäste
  Online-Orte zeigt. Am Termin führt „Beitreten“ hin.
- **Gäste:** Die Seite `/meet/<id>` geht ohne Anmeldung. Kollegen treten als sie selbst bei,
  jederzeit; Gäste geben ihren Namen an und kommen erst hinein, wenn jemand aus der Firma da ist
  (bis dahin fragt die Seite alle paar Sekunden). So öffnet ein weitergeleiteter Link nie einen
  leeren Raum für Fremde. Gäste stehen in den Kacheln als „Name · Gast“.
- **Ohne LiveKit** (keine `LIVEKIT_*`-Einstellungen) sind Anrufe aus: Die App fragt
  `/api/calls` und zeigt keine Knöpfe; der Termin bietet keine Videobesprechung an.

## Telefonie

Kontext telefoniert über eine **Telefonbox** im Büro des Kunden: ein Container mit Asterisk und
dem Box-Agent (`box/`), auf einem Thin Client, einem Pi, dem Firmenserver oder einem NAS. Die
Box meldet sich im Büronetz als IP-Telefon an der Fritzbox an; die Fritzbox bleibt am Anschluss,
die Nummern und Tischtelefone bleiben, wie sie sind. Kontext selbst (Server `server/phone/`,
App `src/features/phone/`) läuft weiter auf dem VPS.

```mermaid
flowchart LR
  Fritzbox -->|"SIP im LAN (Box als IP-Telefon)"| Box["Telefonbox<br>(Asterisk + Agent)"]
  Box -->|"WebSocket, von innen nach außen"| Server["Kontext-Server"]
  Box -->|"SIP/TCP 5060, RTP"| SIP["LiveKit SIP"]
  SIP --> LiveKit
  Browser -->|WebRTC| LiveKit
```

- **Keine offenen Ports beim Kunden:** Die Box baut eine WebSocket-Verbindung zu Kontext auf
  (`/api/phone/box`) und hält sie offen. Kontext schickt ihr den ganzen Sollzustand
  (Fritzbox-Anmeldung, Zugang zu LiveKit SIP) mit Version, die Box schreibt daraus Asterisks
  Konfiguration (`box/agent/asterisk-config.ts`) und meldet Anrufe zurück: klingelt,
  angenommen, beendet (mit Q.850-Ursache). Ereignisse tragen eine laufende Nummer; nach einem
  Abbruch schickt die Box nach, was Kontext nicht bestätigt hat. Ohne Kontext telefoniert sie mit
  der letzten Konfiguration weiter (`/data/config.json`).
- **Konfiguration anwenden:** Der Agent schreibt die Dateien nach `/etc/asterisk` und lädt
  Asterisk über die Manager-Schnittstelle (AMI, nur 127.0.0.1) mit `core reload` neu; dafür
  braucht sein Benutzer das Recht `command` (`box/entrypoint.sh`). Lehnt Asterisk ab, meldet die
  Box der Konfiguration einen Fehler, statt sie als übernommen zu melden (`refusalOf`). Den Namen
  der Fritzbox löst sie vorher nach IPv4 auf (`box/agent/registrar.ts`): `fritz.box` zeigt auch
  auf ihre IPv6-Adresse, die Transporte der Box sind aber IPv4 – Asterisk würde die Anmeldung
  sonst nie abschicken, und Anrufe von der IPv4-Adresse passten zu keinem Endpunkt.
- **Koppeln:** In der Firmenverwaltung unter Telefonie gibt es einen Code (30 Minuten gültig).
  Die Box tauscht ihn einmal gegen ein Token (`POST /api/phone/box/pair`); beides liegt nur als
  SHA-256 in der Datenbank. Nach 10 falschen Codes in 15 Minuten nimmt Kontext von derselben
  IP-Adresse eine Weile keinen mehr an. Den Code gibt man der Box beim ersten Start mit oder auf ihrer
  Statusseite (`http://<box>:8089`), die sonst nur anzeigt, ob sie verbunden und an der Fritzbox
  angemeldet ist (gekoppelt lädt sie sich alle 5 Sekunden neu). Die Firmenverwaltung fragt
  ebenso alle 3 Sekunden nach, solange eine Box wartet, offline oder nicht angemeldet ist.
- **Ein Anruf kommt rein:** Die Fritzbox klingelt bei der Box (und bei den Tischtelefonen). Die
  Box meldet „klingelt“; Kontext legt den Anruf an, schaut aber nicht ins Adressbuch – das macht
  die App mit den Rechten der angemeldeten Person (`contactOfNumber`, Nummern in E.164,
  `server/model/phone-numbers.ts`). Bei den Personen, die unter Telefonie ausgewählt sind, erscheint
  eine Karte: Kontakt, Firma, letzte Mail, nächster Termin, „Annehmen“ – auch als Web Push.
- **Annehmen in Kontext:** Kontext gibt dem Anruf einen Raum und sagt der Box „answer“. Erst dann
  wählt Asterisk LiveKit SIP an (`<uuid>@…`, die Dispatch-Regel macht daraus den Raum
  `kontext-phone-_<uuid>`) und verbindet den Anrufer – vorher klingeln die Tischtelefone weiter,
  wer zuerst abnimmt, hat ihn. Nimmt jemand am Tischtelefon ab, steht der Anruf als „Am Telefon
  angenommen“ in der Liste (Ursache 26), sonst als „Verpasst“.
- **Anrufen:** „Anrufen“ am Kontakt oder auf der Seite Telefon: Kontext legt Anruf und Raum an,
  die Person tritt dem Raum bei, die Box wählt erst LiveKit SIP an (diesen Raum) und dann über die
  Fritzbox die Nummer (national mit 0, Ausland mit 00). Ein Tastenfeld schickt Töne (DTMF) für
  Sprachmenüs.
- **Verpasste Anrufe als Aufgabe:** Ist in der Firmenverwaltung ein Board gewählt (das eigene
  einer Person oder das eines gemeinsamen Postfachs), legt ein verpasster Anruf dort „Zurückrufen:
  <Nummer>“ an, fällig heute und mit dem Anruf verknüpft (`callbackTask`). Spricht danach jemand
  mit der Nummer – Rückruf aus Kontext oder ihr nächster Anruf wird angenommen –, hakt der Server
  die Aufgabe ab (`answeredCallbacks`). Unterdrückte Nummern bekommen keine Aufgabe.
- **Ansagen:** In der Firmenverwaltung gesprochen (MediaRecorder) oder hochgeladen; der Browser
  macht daraus WAV mit 8 kHz, mono, 16 Bit (`src/lib/wav.ts`), der Server prüft nur
  (`server/model/phone-sounds.ts`) und legt sie unter ihrer Prüfsumme neben die Datenbank
  (`phone/sounds/`). Die Konfiguration nennt der Box die Ansagen, die sie braucht; sie lädt jede
  einmal (`/api/phone/box/files/sounds/<id>`, mit ihrem Token), bevor sie den Rest anwendet.
- **Mailbox:** Ist sie an, klingelt ein Anruf so lange wie eingestellt, dann nimmt die Box ab
  (`kontext-mailbox`): Ereignis „mailbox“ (die Karte in Kontext verschwindet), Ansage, Piepton,
  `Record()` bis zu zwei Minuten. Legt der Anrufer auf, lädt der Agent die Aufnahme hoch
  (`PUT /api/phone/box/files/voicemail/<anruf>`), erst danach meldet er das Ende. Kontext legt sie
  beim Anruf ab (`phone/voicemail/`, abspielbar in der Liste) und legt eine Mail mit der Aufnahme
  in das gewählte Postfach: mit `Email/import` über die Anmeldung von jemandem, der dort schreiben
  darf (`server/jmap-server.ts`), so wie die Aufgaben aus Regeln.
- **Öffnungszeiten:** prüft die Box selbst, damit sie auch ohne Kontext gelten: am Anfang jedes
  Anrufs geschlossene Tage, dann die offenen Zeiträume, beides mit `GotoIfTime` in Europe/Berlin
  (`box/agent/dialplan.ts`). Außerhalb meldet sie „closed“ statt „klingelt“ – Kontext legt den
  Anruf ohne Klingeln und ohne Web Push als „Außerhalb der Öffnungszeiten“ an –, spielt die Ansage
  und nimmt, wenn die Mailbox an ist, eine Nachricht auf. Asterisk kennt bei Tagen keine Jahre;
  Kontext schickt deshalb nur Tage von heute bis vor demselben Datum im nächsten Jahr (ein Tag
  weiter weg würde dasselbe Datum in diesem Jahr schließen) und die Konfiguration einmal täglich
  neu. Tage, die es nicht gibt („2026-02-30“), nimmt die Firmenverwaltung nicht an. Die
  Feiertage des gewählten Bundeslands kommen aus `src/lib/holidays.ts` (siehe [Feiertage](#feiertage)).
- **Durchwahlen:** Jede weitere Nummer ist ein weiteres IP-Telefon an derselben Fritzbox, das dort
  nur auf diese Nummer reagiert; die Box meldet sich mit jedem an (`fritzbox-<id>`). Anrufe
  kommen über den ersten Endpunkt herein (Zuordnung nach Adresse) und verraten ihre Leitung über
  die gewählte Nummer, den Benutzernamen (`contact_user`, im Dialplan `${EXTEN}` → `Line`).
  Kontext lässt dann nur die Leute dieser Durchwahl klingeln (alle zugleich). Wer auf einer
  Durchwahl ist, ruft mit ihr an: Der Agent setzt beim Originate `KONTEXT_OUT=fritzbox-<id>`.
- **Tischtelefone (Snom):** melden sich an der Box an, nicht an der Fritzbox (PJSIP-Endpunkt
  `desk-<id>`, die Box ist ihr Registrar). Ihre Einstellungen holen sie sich von der Box
  (`http://<box>:8089/snom/<mac>.xml`, `box/agent/snom.ts`): Konto, Sprache, Töne, Zeitzone. Das
  SIP-Passwort geht dabei nur einmal hinaus, beim ersten Abruf nach dem Anlegen
  (`box/agent/handed-out.ts`) – jeder im Büronetz könnte die Adresse sonst mit der MAC abrufen;
  später behält das Telefon sein Passwort. Sie
  klingeln zusammen mit Kontext (`Dial` statt `Wait`, je Leitung ihre Telefone: das einer Person
  bei deren Nummern, ein gemeinsames bei der ersten); wer abnimmt, meldet sich über
  `kontext-answered-here` mit seinem Endpunkt. Untereinander erreichen sie sich per Kurzwahl;
  Anrufe nach draußen gehen über die Fritzbox (mit der Durchwahl ihrer Person) und stehen in der
  Liste. Kontext erreicht sie über die Kurzwahl, auch beim Weitervermitteln.
- **Sprachmenü:** Nach den Öffnungszeiten nimmt die Box ab (`kontext-menu`), spielt die Ansage
  mit `Background()` und wartet auf eine Taste. Eine Taste setzt `KONTEXT_CHOICE` und klingelt
  (Kontext lässt die Leute dieser Taste klingeln, alle zugleich, und zeigt das Thema am Anruf) oder
  führt auf die Mailbox (über `kontext-in,mailbox`, das „mailbox“ mit Anrufer und Taste meldet,
  sodass Kontext den Anruf anlegt, zu dem die Nachricht gehört); ohne Taste klingelt es wie sonst. Weil der Anruf dann schon angenommen
  ist, spielt die Box den Klingelton selbst (`Playtones(ring)`).
- **Sperrliste:** prüft die Box ganz am Anfang, vor Öffnungszeiten und Klingeln: die gesperrten
  Nummern in jeder Form, in der die Fritzbox sie liefern kann (national, `+49`, `0049`, `49`,
  `numberForms`), und auf Wunsch unterdrückte. Sie meldet „blocked“ und weist ab (Ursache 21);
  Kontext legt den Anruf als „Gesperrt“ in die Liste, ohne Klingeln. Höchstens 1000 Nummern
  (`MAX_BLOCKED_NUMBERS`), damit die Konfiguration mit allen Formen in das Protokoll passt.
- **Auswertung:** `GET /api/phone/stats` rechnet aus den Anrufen, die man sehen darf
  (`server/phone/stats.ts`): Anrufe, angenommen und wie schnell, verpasst (nach Wochentag und
  Stunde in Europe/Berlin), außerhalb der Zeiten, Nachrichten, wer angenommen hat.
- **Türsprechstelle:** Die Türsprechanlage der Fritzbox ruft ihre Telefone über eine interne
  Nummer (meist `**11`). Kommt ein Anruf von ihr, klingelt es bei den dafür gewählten Leuten mit
  „Tür öffnen“: Kontext schickt der Box `door-open`, sie lenkt die Leitung nach
  `kontext-door-open` um, nimmt ab, sendet den Code als DTMF (`SendDTMF`) und legt auf. Mit
  „Sprechen“ nimmt man wie sonst an.
- **Fax:** Eine Leitung der Box ist die Faxnummer (am besten eine eigene Nummer, also ein weiteres
  IP-Telefon). Anrufe darauf nimmt die Box wie ein Faxgerät an (`kontext-fax`, `ReceiveFAX` mit
  res_fax_spandsp), meldet „fax“ und beim Ende den Pfad; der Agent macht mit `tiff2pdf` ein PDF
  und lädt es hoch (`PUT /api/phone/box/files/fax/<anruf>`). Kontext legt es beim Anruf ab
  (`phone/fax/`) und legt eine Mail mit dem PDF ins gewählte Postfach, wie bei der Mailbox.
- **Gespräche aufnehmen:** Erlaubt die Firmenverwaltung es, hat das Anruf-Fenster „Aufnehmen“.
  Kontext schickt `record`; die Box holt die Leitung draußen aus dem Raum
  (`kontext-record-call`), spielt die gewählte Ansage („Dieses Gespräch wird aufgezeichnet“, das
  Einverständnis nach § 201 StGB), startet `MixMonitor` (beide Richtungen, `a` hängt bei erneutem
  Start an) und wählt sie zurück in den Raum. „Aufnahme beenden“ schickt `record-stop`
  (`StopMixMonitor`). Am Ende des Anrufs meldet `kontext-ended` die Datei als `Talk`, der Agent
  lädt sie hoch (`PUT /api/phone/box/files/recording/<anruf>`), Kontext legt sie beim Anruf ab
  (`phone/recordings/`); in der Liste steht „Aufnahme m:ss“ mit dem Player der Sprachnachrichten
  aus dem Chat (`VoiceMessage`; der eingebaute des Browsers ordnet sich auf Android bei jedem
  Laden anders an). Gemailt wird sie nicht.
- **Präsenz:** Wer in einem Telefon-Raum ist oder am Tischtelefon spricht, „telefoniert“ – das
  geht als `phone-people` an alle (der Chat zeigt es an der Person). Bitte nicht stören und
  Abwesend (bis zu einer Zeit) liegen in `phone_status`; wer nicht erreichbar ist, fällt aus dem
  Klingelplan (`withoutUnavailable`, auch bei „der Reihe nach“), bekommt keinen Web Push, und sein
  Tischtelefon klingelt nicht (die Box bekommt eine neue Konfiguration, auch wenn „Abwesend bis“
  abläuft: mit jeder Konfiguration stellt der Dienst einen Wecker auf das nächste Ende, höchstens
  sechs Stunden, und nach einem Neustart schickt er sie beim Verbinden der Box ohnehin).
- **Wer klingelt wann:** Alle gleichzeitig oder der Reihe nach (jede Person eine Weile, dann
  alle, `ringingFor`). Die Reihenfolge rechnet die App selbst aus Beginn und Plan (die Karte
  erscheint, wenn man dran ist); Web Push geht jeweils an die, die gerade dran sind. Ein Handy
  ruft die Box nach der eingestellten Zeit über die Fritzbox mit an (`Dial` in `kontext-in`,
  zweite Leitung; liegt die Zeit hinter der Klingeldauer, klingelt es nicht); nimmt es ab, meldet die Box „angenommen“ mit `forwarded` und der Anruf steht
  als „Am Handy angenommen“ in der Liste. Solange es klingelt, kann man ihn in Kontext noch
  annehmen (Redirect beendet das `Dial`).
- **Weitervermitteln:** Ein Gespräch lebt in seinem LiveKit-Raum, Weitervermitteln heißt also, wer
  im Raum ist (`server/phone/transfer.ts`). An eine Kollegin: Der Anruf klingelt bei ihr
  (`offeredTo`), nimmt sie an, gehört er ihr und sie tritt dem Raum bei; sobald LiveKits Webhook
  sie im Raum meldet, verlässt der Übergebende ihn. An eine Nummer oder ein Telefon der Fritzbox
  (`**610`): Die Box wählt sie in denselben Raum (zweite Leitung über die Fritzbox, die braucht
  dafür zwei freie Leitungen); ist abgenommen, geht man, und beide sprechen über den Raum weiter.
  Kontext merkt sich, wer von Kontext in welchem Raum ist; bleibt nur eine Seite übrig (Personen
  im Raum plus verbundene Leitungen, `roomIsOver`), legt es die übrigen Leitungen auf – auch wenn
  der Anrufer auflegt und nur noch das Handy der Kollegin dran wäre.
- **Halten, Rückfrage, Dreierkonferenz:** „Halten“ schickt der Box `hold`: Sie lenkt die Leitung
  nach draußen nach `kontext-hold` um (Wartemusik), damit verlässt sie den Raum; „Fortsetzen“
  (`resume`) wählt den Raum wieder an (`kontext-resume`). Eine gehaltene Leitung zählt weiter als
  Seite, der Raum endet also nicht. „Dazuholen“ ist ein Angebot wie beim Übergeben, nur bleibt der
  Anruf beim Fragenden (`offeredJoin`); wer im Raum ist, darf halten und auflegen. Sind noch
  Kolleginnen im Gespräch, heißt der rote Knopf „Gespräch verlassen“ und legt nichts auf.
- **Ende eines Anrufs:** meldet die Leitung nach draußen selbst, wo immer sie gerade ist
  (klingelt, im Raum, gehalten, auf der Mailbox): ein Hangup-Handler (`kontext-ended`) statt der
  `h`-Extension je Kontext. Ein Anruf nach draußen, der nicht angenommen wird, meldet sein Ende
  über die Leitung in den Raum (`kontext-out-ended`, Grund aus `DIALSTATUS`). CI lässt Asterisk
  die Konfiguration mit allen Funktionen lesen (`box/sample-config.ts`).
- **Auflegen:** in Kontext (Box legt auf, mit allen dazugewählten Leitungen), beim Anrufer (Box
  meldet das Ende) oder wenn die Person den Raum verlässt, etwa weil der Tab zu ist (LiveKits
  Webhook) und niemand mehr da ist.
- **LiveKit SIP** braucht Redis (zur Absprache mit LiveKit). Kontext richtet beim Start einen
  Eingangs-Trunk mit Passwort (nur die Boxen) und die Dispatch-Regel ein
  (`server/phone/livekit-sip.ts`); ob das klappt, zeigt die Firmenverwaltung.
- **Notruf und Kurzwahlen:** 110, 112 und andere Kurzwahlen (115, 116117, 11880) wählt die Box
  so, wie sie sind, über die Fritzbox – derselbe Anschluss wie bei den Tischtelefonen
  (`dialTarget`). Fällt das Internet aus, bleiben die Telefone an der Fritzbox.

## Live-Verbindung

Jede offene App hält eine Verbindung `/api/live` (Server-Sent Events, `server/live/`). Der Server
merkt sich nur, wer verbunden ist (`hub.ts`), und schickt jedes Ereignis an die, die es sehen
dürfen: neue Nachrichten, „schreibt …“, Gelesen-Marken, geänderte Kanäle, wer online ist,
geänderte Aufgaben-Boards, Anrufe und Telefonate. Mails meldet Stalwart weiter selbst (JMAP Push).

- Alle 25 Sekunden ein Kommentar, damit Proxys die ruhige Verbindung nicht schließen; Caddy
  komprimiert die beiden Streams nicht (`deploy/Caddyfile`), sonst kämen Ereignisse verzögert an.
- Wer was sehen darf, fragt der Server Stalwart (JMAP-Session) und merkt es sich je Sitzung eine
  halbe Minute; eine geänderte Berechtigung gilt spätestens danach.
- Nach 15 Minuten beendet der Server die Verbindung, der Browser baut sie sofort neu auf – mit den
  aktuellen Rechten aus der JMAP-Session. Nach einer Unterbrechung lädt die App Chat und Aufgaben
  neu, damit nichts fehlt.

## Drucken

„Drucken“ im Menü „…“ der Mail, `p` oder Strg+P (Cmd+P) druckt die offene Mail, nicht die App
darum: `src/lib/print.ts` baut eine eigene Seite (Betreff, Von, An, Cc, Datum, bei gemeinsamen
Postfächern das Postfach, der Text, die Namen der Anhänge; hell, A4), `print-mail.ts` lädt sie in
ein unsichtbares Frame ohne Skripte und öffnet den Druckdialog des Browsers. Der Text ist derselbe
bereinigte wie im Lesebereich, eingebettete Bilder kommen mit. Bilder aus dem Internet kommen
genau dann mit, wenn der Lesebereich sie zeigt: der Absender ist vertrauenswürdig und bestätigt,
oder man hat bei dieser Mail auf „Laden“ geklickt. Diese Wahl merkt sich
`src/features/mail/remote-images.ts` je Mail für die Sitzung, Lesebereich und Drucken lesen sie
von dort. Auch dann bleibt das Frame ohne Skripte, und die Seite hat eine eigene
Content-Security-Policy (`printPolicy` in `print.ts`): von außen dürfen nur Bilder kommen, keine
Stylesheets, Schriften oder Medien. Ein langsames Bild hält den Druckdialog höchstens acht
Sekunden auf (`print-frame.ts`).

Der Kalender druckt genauso (`src/features/calendar/print-calendar.ts`): der Drucker im Kopf des
Kalenders, `p` oder Strg+P. Was auf das Blatt kommt, rechnet `src/lib/calendar-print.ts` aus –
je Tag die Termine der angezeigten Kalender, ganztägige zuerst, dann nach Beginn; ein Termin, der
vor dem Tag beginnt oder danach endet, steht als „22:00–“ oder „–10:00“ da, ein Tag, den er von
Mitternacht bis Mitternacht füllt, als ganztägig. Im Monat fallen Wochen ohne einen Tag des Monats weg, und jeder Tag
bekommt so viele Zeilen, wie bei vier bis sechs Wochen auf A4 quer passen (`monthLines`); der
Rest steht als „+2 weitere“ da. `src/lib/calendar-print-document.ts` baut daraus die Seite (A4
quer, Woche als sieben Spalten mit Ort, Monat als Raster nur mit Beginn und Titel). Titel und Orte
kommen von anderen (Einladungen, geteilte Kalender) und werden escaped; die Farben der Kalender
gehen nur als Hex-Code oder Farbname ins CSS (`safeColor`), und die Seite hat dieselbe
Content-Security-Policy wie die Mail. Die Woche druckt man aus Woche und Tag (beide haben die
Woche geladen), die Liste druckt ihre ersten sieben Tage, denn mehr hat sie nicht geladen – eine
Woche ab Montag bräuchte Termine vor ihrem ersten Tag. Das unsichtbare Frame teilen sich Mail und
Kalender (`src/components/print-frame.ts`), ebenso Strg+P (`src/components/use-print-key.ts`).

## Mehrere Mails auswählen

Am Desktop hat jede Zeile links eine eigene Spalte mit einem blassen Kästchen, das beim Überfahren
kräftig wird; ein Klick irgendwo in der Spalte wählt, ohne die Mail zu öffnen, denn die Spalte
liegt neben dem Link, nicht darüber. Strg/⌘-Klick auf die Zeile wählt sie, Shift-Klick nimmt den
Bereich bis zur zuletzt gewählten Mail dazu, `x` die offene Mail. Ein einfacher Klick öffnet die
Mail weiter, wie in Gmail: Liste und Lesebereich stehen nebeneinander, die Auswahl bleibt. Am
Handy beginnt die Auswahl mit „Auswählen“ oder langem Drücken auf eine Mail; solange sie läuft,
wählt ein Tipp auf die Zeile, statt die Mail zu öffnen (`rowClick` in `src/lib/selection.ts`,
`src/components/use-long-press.ts`). Solange etwas gewählt ist, ersetzt eine Leiste den Titel der Liste:
archivieren, löschen, Spam, gelesen/ungelesen, markieren, Kategorie, verschieben.

Gewählt wird nach Konto und Mail (`src/lib/selection.ts`), denn „Alle Posteingänge“ und die Suche
mischen Postfächer. Ausgeführt wird je Konto und Ordner, aus dem die Mails kommen; Kategorie und
Verschieben gibt es nur, wenn alle gewählten Mails in einem Postfach liegen, weil Kategorien und
Ordner zum Postfach gehören. Was nicht mehr in der Liste steht, fällt aus der Auswahl; ein anderer
Ordner oder eine neue Suche beginnt ohne Auswahl.

## Suche

Die Suche (`/mail/all/search?q=…`) läuft über alle Ordner und Postfächer, Papierkorb und Spam
nur mit `in:papierkorb` / `in:spam`. `src/lib/mail-search.ts` zerlegt den Text in Wörter und
Operatoren (deutsch und englisch: `von:`/`from:`, `an:`, `betreff:`, `hat:anhang`,
`ist:ungelesen`, `ist:markiert`, `in:`, `nach:`, `vor:`, `kategorie:`/`label:`) und baut daraus pro Konto einen
`Email/query`-Filter; die Listen der Konten werden wie bei „Alle Posteingänge“ gemischt.

Stalwart sucht mit Wortstämmen, findet ein Wort, das schon sein eigener Stamm ist („Angebot“),
aber nur genau so. Deshalb fragt die App für jedes Wort auch seine Grundform ab („Angebote“ →
„Angebot“, „Rechnungen“ → „Rechnung“). Zusammengesetzte Wörter („Wartungsvertrag“ für „Wartung“)
findet Stalwart nicht.

**Anhänge:** Seit Stalwart 1.0 durchsucht der `text`-Filter auch den Text in PDF-, Word-, Excel-,
PowerPoint-, OpenDocument-, EPUB- und RTF-Anhängen (`crates/jmap/src/email/query/text.rs`, Feld
`Attachment`), also auch in Mails, die Kontext aus weiteren Postfächern ablegt. Mit jeder
Suchseite fragt die App `SearchSnippet/get` ab (RFC 8621 §5, in derselben Anfrage per
Rückverweis auf die Ids). Stalwart markiert dort nur Betreff und Text; ein Treffer für ein freies
Wort ohne Markierung in einer Mail mit Anhang, dessen Wort auch in keiner Adresse steht (auch
nicht in Cc oder Bcc, die der Filter mit durchsucht), lag im Anhang und bekommt „im Anhang“
(`src/lib/attachment-hit.ts`). Eine Mail ohne Anhang bekommt es nie: Stalwart findet auch
Wortformen, die das Snippet nicht markiert („Haus“ in „Häuser“). Lehnt Stalwart
`SearchSnippet/get` ab, fragt die App die Seite ohne ab und zeigt die Treffer ohne den Hinweis.
Operatoren wie `von:` suchen nicht in Anhängen.

**Suchindex:** Nach dem Umstieg auf 1.0 baut Stalwart den Index neu auf (`stalwart-migrate`
kopiert ihn nicht); bis dahin findet die Suche nicht alles. Die Firmenverwaltung zeigt dann
„Die Suche wird noch aufgebaut“ mit der Zahl der wartenden Einträge, aus `x:IndexQueueStatus`
(`server/company/search-index.ts`, Recht `sysIndexQueueStatusGet` der Rolle `Kontext-Server`).

Vorschläge beim Tippen kommen aus den Kontakten (für `von:`/`an:`), den Ordnern (für `in:`), den
Operatoren und den letzten Suchen (pro Gerät im Browser).

### Termine und Aufgaben suchen

**Termine** sucht Stalwart: `CalendarEvent/query` mit dem Filter `text` je eingeblendetem
Kalender (`src/jmap/calendar.ts`, `searchEvents`), ohne `expandRecurrences`. So durchsucht
Stalwart alle Zeit statt eines Fensters und gibt eine Serie als einen Treffer zurück; `text`
deckt Titel, Beschreibung, Ort, Organisator und Teilnehmer ab, Namen wie Adressen, und `start`
ist als Sortierung erlaubt (`TEXT_FIELDS` und `EventSortKey::Start` in
`crates/jmap/src/calendar_event/query.rs`, die Teilnehmer samt `CN` aus
`crates/groupware/src/calendar/index.rs`). Je Kalender kommen höchstens 50 Termine, die
spätesten zuerst; `src/lib/event-search.ts` mischt sie: kommende nach Beginn, dann vergangene,
die letzten zuerst; eine Serie zählt mit ihrem ersten Termin. Wie in der Mail findet Stalwart
ganze Wörter und Wortstämme, keine Wortteile („Hoffmann“, nicht „Hoff“). Ein Treffer öffnet
`/calendar?event=…&account=…&date=…`; die Ansicht findet den Termin des Tages über
`baseEventId` (`findLinkedEvent`). Ausgeblendete Kalender bleiben außen vor, weil die Ansicht
ihre Termine nicht lädt.

**Aufgaben** lädt die App ohnehin alle (`/api/tasks`); `taskMatches` in `src/lib/tasks.ts`
filtert sie im Browser nach Titel, Notiz, Checkliste und dem Namen der zuständigen Person, jedes
Wort auch als Wortteil. Der Server bekommt keine eigene Suche.

## Unterhaltungen

Die Liste bleibt, wie die Mails hereinkommen; die Unterhaltung steht dort, wo sie hilft – beim
Lesen (`src/features/mail/conversation.tsx`, `src/lib/conversation.ts`). Grundlage sind die
Threads von JMAP (RFC 8621 §3): Stalwart hält jede Mail in einer Unterhaltung, über alle Ordner
eines Kontos – auch die Antworten im Gesendet-Ordner.

- **Beim Lesen:** über der Mail eingeklappt „3 frühere Nachrichten in dieser Unterhaltung“, darunter
  die Antworten, die seitdem kamen. Papierkorb, Spam und Entwürfe zählen nicht mit. Eine Zeile führt
  zu der Mail; Antworten aus dem Postfach selbst tragen „Gesendet“, in gemeinsamen Postfächern mit
  dem Namen der Kollegin statt „(Allgemeine Anfragen)“.
- **Zitate eingeklappt:** Das zitierte Original unter einer Antwort ist eingeklappt („Zitierten
  Text anzeigen“) – erkannt an Kontexts eigenem Zitat („Am … schrieb …:“ und `blockquote`), an
  Gmails `.gmail_quote`, Outlooks `#divRplyFwdMsg`, Thunderbirds `.moz-cite-prefix`, in Textmails
  an „> “-Zeilen. Besteht eine Mail nur aus dem Zitat (Weiterleitung), bleibt sie ganz.
- **Wer hat geantwortet:** Mails mit `$answered` zeigen in der Liste einen kleinen Pfeil, in
  gemeinsamen Postfächern mit Name und Zeit der Antwort aus dem Gesendet-Ordner („Jonas · 14:02“) –
  damit nicht zwei Leute derselben Kundin antworten. Die Threads dazu holt die Liste in einer
  Anfrage je Postfach.
- **Gruppiert, auf Wunsch:** „Mails als Unterhaltungen gruppieren“ (Einstellungen → Darstellung, je
  Gerät) zeigt eine Zeile je Unterhaltung (`collapseThreads`, RFC 8621 §4.4.3) mit den Beteiligten
  und der Zahl der Mails; Archivieren, Löschen, Verschieben und Spam gelten dann für alle Mails der
  Unterhaltung im Ordner, Markieren für die eine. Die Suche zeigt weiter einzelne Mails.
- **Sortieren:** eine Wahl je Gerät für alle Listen (`src/features/mail/sort-setting.ts`, wie die
  Gruppierung im `localStorage`). `src/lib/mail-sort.ts` macht daraus das `sort` von `Email/query`
  (RFC 8621 §4.4.2) mit „neueste zuerst“ als zweitem Kriterium; Stalwart (0.16.27 wie 1.0.1) kann
  `receivedAt`, `size`, `from`, `subject` und die Schlagwort-Kriterien (`crates/jmap/src/email/query.rs`).
  Ungelesen ist `hasKeyword $seen` aufsteigend (ohne zuerst), „mit Kategorie“ ein Kriterium je
  Kategorie des Kontos in ihrer Reihenfolge. Gruppiert gelten `someInThreadHaveKeyword` bzw.
  `allInThreadHaveKeyword`, damit das ganze Gespräch zählt. Der Server sortiert, also stimmt die
  Reihenfolge auch beim Nachladen; der Abfrageschlüssel enthält die Kriterien.

## Senden rückgängig und später senden

Beides macht Stalwart selbst: Es hält eine Mail in seiner Warteschlange (FUTURERELEASE, RFC 4865 –
`HOLDFOR` in Sekunden, `HOLDUNTIL` mit Zeitpunkt, bis 7 Tage im Voraus) und gibt sie frei, solange sie
dort liegt (`undoStatus: "canceled"`, RFC 8621 §7). Die Empfänger nimmt es dann aus den Kopfzeilen
(`src/jmap/mail.ts` `sendEmail`, `src/jmap/submissions.ts`).

- **Rückgängig:** Jede Mail wartet nach „Senden“ ein paar Sekunden (Einstellungen → Darstellung,
  je Gerät: aus, 5, 10, 20 oder 30 Sekunden; vorgegeben 10). So lange steht „Rückgängig“ an der
  Meldung; danach ist sie unterwegs („Zu spät – die Mail ist schon unterwegs“).
- **Später senden:** der Pfeil neben „Senden“ – heute 13 oder 17 Uhr (solange das noch kommt),
  morgen 8 Uhr, Montag 8 Uhr (montags vor 8 Uhr: heute 8 Uhr, nie mehr als die 7 Tage, die der
  Server hält), oder ein Zeitpunkt nach Wahl. Die Mail liegt bis dahin im
  Gesendet-Ordner unter „Geplant“, mit Zeitpunkt in der Liste und „Nicht senden“ in der Mail.
- **Zurückholen:** erst wird der Versand gestoppt, dann kommt die Mail zurück zu den Entwürfen und
  öffnet sich zum Ändern – nie liegt eine Mail bei den Entwürfen, die doch hinausging.
- **Abgelehnt:** Lehnt Stalwart jeden Empfänger schon bei `RCPT TO` ab (eine Adresse der eigenen
  Domain, die es nicht gibt, oder seine Sendebremse: von Haus aus 25 Mails pro Stunde von einer
  Absender-Domain an dieselbe Adresse), gelingt `EmailSubmission/set` trotzdem: Stalwart legt
  nichts in die Warteschlange und meldet sofort `undoStatus: "final"`. Kontext liest dann den
  `deliveryStatus`. Hat kein Empfänger mit 2xx geantwortet, kommt die Mail zurück zu den
  Entwürfen (verschlüsselt wird sie gelöscht, sie bleibt im Fenster), das Fenster bleibt offen,
  und die Meldung nennt Stalwarts Antwort je Empfänger („Nicht gesendet – …“,
  `src/jmap/refused.ts`). Ohne diese Prüfung stünde die Mail unter „Gesendet“ oder „Geplant“ und
  ginge nie hinaus.

## Textbausteine

Standardantworten liegen in Kontexts SQLite (`snippets`, `server/snippets/`), je Konto: die
eigenen nur für einen selbst, die eines gemeinsamen Postfachs für alle, die darin arbeiten –
anlegen und ändern darf, wer das Postfach nicht nur lesen darf. Verwaltet werden sie unter
Einstellungen → Textbausteine; im Schreibfenster bietet „Textbaustein einfügen“ (am Ende der
Formatierungsleiste) die eigenen und die des Absender-Postfachs an. Der Text kommt an die
Cursorstelle. Die Platzhalter füllt `src/lib/snippet-fill.ts` (rein, mit Tests): `{Vorname}` und
`{Name}` aus dem ersten Empfänger, `{Datum}` (heute, `dateStyle: "medium"` in `LOCALE`) und
`{Absender}` (der eigene Name, wie er im Von steht) – bei diesen vier ist die Schreibweise egal.
Jedes andere `{Wort}` (ein Buchstabe vorne, bis 40 Zeichen, auch mit Leerzeichen) ist ein eigenes
Feld: `snippetFields` listet sie, „Textbaustein ausfüllen“ fragt nach allen auf einmal. Gefüllt
wird erst das HTML des Bausteins (`textToHtml`), die Werte werden dabei escaped – so bleiben
Absätze und Links, und ein `<` in einer Antwort ist Text. Unbeantwortete Felder bleiben stehen.
Das Fenster öffnet sich erst, wenn das Menü geschlossen ist: dessen Fokusfalle holte den Fokus
sonst aus dem ersten Feld zurück.

## Wiedervorlage

Eine Mail „aus dem Weg bis …“: Knopf mit dem Wecker über der Mail oder `w` – heute 13 oder
17 Uhr, morgen oder Montag 8 Uhr, in einer Woche, oder ein Zeitpunkt nach Wahl (bis ein Jahr).

- **Ordner:** die Mail wandert in den Ordner mit der JMAP-Rolle `snoozed` („Wiedervorlage“, in
  IMAP `\Snoozed`, also auch in Thunderbird sichtbar); Kontext legt ihn beim ersten Mal an. Dort
  steht an jeder Mail „Kommt … wieder“, die nächste zuerst, und in der Mail „Jetzt zurückholen“.
- **Zeitpunkt:** JMAP kennt keine Wiedervorlage; die Zeiten liegen in Kontexts SQLite (`snoozes`,
  `server/snooze/`), je Konto – in info@ sieht das Team, wann eine Mail zurückkommt. Erst wird
  der Zeitpunkt gespeichert, dann die Mail verschoben; ein Zeitpunkt ohne Mail im Ordner verfällt.
- **Zurück:** jede Minute holt der Server Fälliges zurück (`waker.ts`), mit dem Token der
  neuesten Sitzung dessen, der die Mail zurückgelegt hat – ist er abgemeldet, mit dem einer
  Kollegin, die in das Postfach schreiben darf. Die Mail kommt ungelesen in den Posteingang, mit
  dem Schlagwort `kontext.resurfaced`, und der Zurücklegende bekommt eine Benachrichtigung – kam
  sie über die Sitzung einer Kollegin, ohne Absender und Betreff (er könnte das Postfach inzwischen
  verloren haben). Abgelaufene Sitzungen nimmt kein Hintergrundjob.
  Hat jemand die Mail inzwischen anderswohin verschoben, bleibt sie, wo sie ist.
- **Mehrere auf einmal:** die Leiste über ausgewählten Mails bietet den Wecker, wenn jede Mail in
  einem Ordner liegt, aus dem sie weg darf (nicht Entwürfe, Gesendet oder ein Ordner nur zum
  Lesen; `snoozeTargets` in `src/lib/selection.ts`) – sonst gar nicht, statt nur einen Teil
  zurückzulegen. Je Konto und Ordner ein Aufruf, jede Mail in den Wiedervorlage-Ordner ihres
  Kontos; ein „Rückgängig“ holt alle zurück. Scheitert ein Konto, kommen die Mails der anderen
  gleich zurück (alles oder nichts), und die Meldung nennt den Fehler. In „Alle Posteingänge“
  sind Mails nach Konto und ID verschieden: Stalwart zählt IDs je Konto.
- **Wieder vorgelegt:** der Posteingang zeigt solche Mails, solange sie ungelesen sind, oben in
  einer eigenen Gruppe – nach Datum lägen sie weit unten. Gelesen nimmt Kontext das Schlagwort
  wieder ab, und die Mail steht an ihrem Platz. „Alle Posteingänge“ fragt dafür jeden Posteingang
  einzeln (`resurfacedFilter`, `pinResurfaced` in `src/lib/inboxes.ts`) und zeigt die Mails aller
  Konten oben gemeinsam.

## Alle Posteingänge

`/mail/all/inbox` zeigt die Posteingänge des eigenen Kontos und der gemeinsamen Postfächer in
einer Liste. Jedes Konto lädt seine Seiten wie in der Ordneransicht (derselbe Cache, damit
Gelesen, Verschieben und Löschen überall gleich ankommen); die App mischt die schon sortierten
Listen in der gewählten Reihenfolge (`mergeFeeds`, `src/lib/inboxes.ts`), ohne die Reihenfolge
eines Kontos zu ändern. Solange ein Konto noch weitere Mails nachladen kann, endet die Liste dort,
wo dessen geladene Mails enden, damit die Reihenfolge stimmt. Eine geöffnete Mail trägt ihr Konto in der
URL (`account`); Antworten gehen deshalb aus dem richtigen Postfach.

## Leseansicht auf breiten Bildschirmen

Die Textspalte bleibt höchstens 780 px breit (etwa 80 Zeichen pro Zeile, gut zu lesen) und steht
in der Mitte des Lesebereichs; linksbündig ließ sie auf breiten Bildschirmen eine leere Hälfte
neben sich. Ab 1536 px (`2xl`) füllt eine Spalte rechts den Platz
(`src/features/mail/sender-panel.tsx`): die Person, mit der die Mail ist – der Absender, bei
eigenen Mails (auch aus info@) der erste andere Empfänger (`src/lib/correspondent.ts`) –, ihre
Kontaktkarte, falls es eine gibt, sonst „Als Kontakt speichern“ ins eigene Adressbuch; dazu Mail,
Termin und Anrufen, die nächsten Termine (`useEventsWith`) und die letzten Mails mit ihr aus dem
Postfach der geöffneten Mail.

Den Inhalt der Mail zeigt ein Rahmen mit eigenem Stil (`mailDocument` in `src/lib/html.ts`).
Diese Dinge gleicht er an fremde Mails an:

- **Breite Mails:** Newsletter sind meist 600 px breit gebaut und bringen im `<head>` Regeln für
  kleine Bildschirme mit (`@media (max-width: 600px)`). `sanitizeMailHtml` behält diese
  Stylesheets mit `headStyles` (bereinigt wie die im Body); das Zitat im Schreibfenster und der
  Ausdruck gehen ohne sie, ihre Regeln gälten dort für die ganze Seite (im Ausdruck auch für
  Betreff und Kopf über der Mail). Ist die Mail danach noch breiter als der
  Rahmen, verkleinert ihn `useFittedFrame` (`src/components/use-fitted-frame.ts`) mit `zoom` auf
  dessen Breite, wie Gmail und Apple Mail; sonst wäre sie am Handy rechts abgeschnitten. Der
  Rahmen ist so hoch wie die Mail und passt sich an, wenn Bilder laden oder er breiter wird.

- **Outlook-Zeilen:** Outlook schreibt jede Zeile als Absatz `MsoNormal` und nimmt dessen Abstand
  in einem `<style>` weg, das beim Weiterleiten (Gmail) verloren geht. Kontext setzt den Abstand
  dieser Absätze selbst auf 0; sonst stünde jede Zeile für sich.
- **Dunkles Design:** Feste Farben für weißes Papier (Outlook: `color:black;background:white`,
  sein Dunkelblau `#1F497D`) wären auf dunklem Grund unlesbar oder stünden als weißer Balken.
  `sanitizeMailHtml` dreht sie mit `dark` um (`src/lib/mail-colors.ts`), wie Gmail und Outlook im
  Web: Die Helligkeit kehrt sich um, Farbton und Sättigung bleiben. Heller Hintergrund wird so
  dunkel wie die Seite – auch satte Farben, deren Helligkeit in der Mitte liegt (Outlooks gelbe
  Markierung) –, dunkler Text hell, bis er sich auf beiden mit 4,5:1 abhebt. Dunklere Farben (ein
  blauer Knopf) bleiben; schwarzer Text, weiß geworden, ist auch auf ihnen lesbar. Das gilt für
  `style`, `<font color>`, `bgcolor` und die Farben im `<style>` der Mail. Antwortzitat und Druck
  behalten die Farben der Mail.

## Anhänge

Jeder Anhang ist eine Karte (`src/features/mail/attachments.tsx`): oben eine Vorschau, unten Typ,
Name, Größe und Herunterladen. Fotos (PNG, JPEG, GIF, WebP, AVIF, BMP, SVG; bis 15 MB) zeigt der
Browser selbst; von PDFs (bis 25 MB) zeichnet pdf.js die erste Seite als Bild. pdf.js wird erst
geladen, wenn ein PDF zu sehen ist, und rechnet in seinem Worker (gleiche Herkunft, die CSP
erlaubt `'self'`); als reine Build-Abhängigkeit kommt es nicht ins Server-Image. Alles andere
bekommt eine farbige Kachel nach Dateityp (`src/lib/attachment-kind.ts`).

Ein Klick auf die Vorschau öffnet PDFs und Fotos in einem neuen Tab – aus dem Blob, den die
Vorschau schon geladen hat, damit der Browser den Tab nicht blockiert. SVG, HTML und alles andere
wird nur heruntergeladen: als `blob:`-Seite liefe es mit den Rechten der App. Was sich öffnet,
entscheidet der Typ, den die Datei wirklich hat, nie ihr Name (eine „Rechnung.pdf“ kann HTML
sein). Jeder Blob aus einer Mail bekommt seinen Typ von Kontext (`src/lib/safe-blob.ts`):
Download-Links (PGP, „Vertraulich senden“, vertrauliche Chat-Dateien) sind
`application/octet-stream`, eingebettete Bilder (`cid:`) nur Rasterbilder als `blob:` (auch ohne
Bildtyp, an ihren ersten Bytes erkannt) oder SVG als
`data:`-Adresse, die kein Tab als Seite öffnet; andere Teile bekommen keine Adresse. Der Server
schickt Downloads über `/jmap/download/…` mit `Content-Security-Policy: sandbox` und `nosniff`,
und was kein Bild und kein PDF ist, als `application/octet-stream` – so lädt auch kein
`<script src>` einen Anhang als Skript (`server/headers.ts`). Die Content-Security-Policy der App
setzt der Server selbst; Caddy ergänzt sie nur, wo eine Antwort keine eigene hat. Sie erlaubt kein
`'unsafe-eval'`; deshalb läuft Zod ohne JIT (`z.config({ jitless: true })` in `src/lib/zod.ts`,
die App nimmt `z` nur von dort), sonst meldet der Browser bei Zods Probe mit `new Function` einen
Verstoß in der Konsole. Die Testdaten haben echte PDFs (`dev/pdf.ts`) und einen Grundriss als SVG.

## Darstellung und Tastaturkürzel

Hell oder dunkel ist eine Klasse an `<html>`: `public/theme.js` setzt sie vor dem ersten Bild aus
der Wahl in den Einstellungen (pro Gerät im Browser gespeichert) oder aus der Einstellung des
Geräts; als eigene Datei, damit die Content-Security-Policy keine Inline-Skripte erlauben muss.

Die Seitenleiste neben der App-Leiste ist in Mail, Kalender, Aufgaben, Chat und Einstellungen
gleich breit (`w-sidebar`, 236 px, in `src/styles.css`), damit beim Wechsel zwischen den Modulen
nichts springt. Kontakte hat keine Seitenleiste: die Spalte dort ist die Kontaktliste und so
breit wie die Mailliste (320 px).

Der Look hält sich an wenige Stufen, damit keine Ansicht mit eigenen Werten aus der Reihe fällt
(geprüft von `src/design-rules.test.ts`, die Richtschnur ist der Skill
[unslop](https://github.com/heydamir/unslop)):

- **Schriftgrößen** 11, 12, 13, 14, 16, 18, 22 und 30 px; 16 ist am Handy der Fließtext, 18 der
  Titel einer Spalte am PC, 22 der einer Mail, Aufgabe oder eines Kontakts, 30 der Seitentitel am
  Handy. Gewichte 400 und 500; 600 nur für Titel, das Logo und Ungelesenes.
- **Beschriftungen** in normaler Schreibweise, ohne Versalien und ohne gesperrte oder enge
  Laufweite, nichts kursiv. Großbuchstaben nur für Codes in Monospace und Dateiendungen.
- **Icons** (lucide) 12, 14, 16, 20 px, 24 und 32 für leere Zustände und große Kacheln, 10 nur in
  einem Punkt oder Kästchen. Die Strichstärke steht einmal in `styles.css`: 1,25 px auf dem
  Bildschirm, gleich bei jeder Größe (`vector-effect: non-scaling-stroke`), kein Icon setzt eine
  eigene. Icons nehmen die Farbe ihres Texts an; KI bekommt kein Funkeln.
- **Maße** auf dem 4-px-Raster, 2-px-Schritte nur unter 20 px. Radien verschachtelt: innen =
  außen − Abstand, etwa ein Umschalter mit 10 px außen, 4 px Abstand und 6 px innen.
- **Bewegung** nur auf Farbe, Deckkraft und `transform`, nie auf Breite, Höhe oder Lage; nichts
  wächst beim Darüberfahren. Pulsieren nur bei Dingen, die gerade live sind (Anruf, Aufnahme,
  Tippen, Laden).
- **Kurze Meldungen** (Toasts, leere Listen) enden ohne Punkt; ganze Sätze und Hinweise, die mit
  anderen zusammengesetzt werden, behalten ihn.

Am Handy zeigt die Tab-Leiste vier Apps neben „Mehr“, anfangs Mail, Kalender, Chat und Aufgaben.
Unter Einstellungen → Darstellung → „Tab-Leiste am Handy“ wählt man pro Platz eine App; wer eine
App wählt, die schon einen Platz hat, tauscht die beiden. Zur Wahl stehen nur Apps, die man hat
(Dokumente mit Schreibzeug, Telefon mit Telefonbox und Freigabe); alle übrigen stehen unter
„Mehr“. Die Wahl gilt pro Gerät (im Browser gespeichert, `kontext.tabbar`); eine App, die es
nicht mehr gibt, fällt heraus, und die Plätze füllen sich mit der Grundeinstellung
(`src/lib/tab-bar.ts`). „Zurücksetzen“ stellt sie wieder her.

Die Einführung beim ersten Start (`src/features/tour/`) ist ein eigener Dialog ohne Bibliothek:
Radix Dialog (schon im Projekt) hält den Fokus in der Karte und beendet sie mit Esc; ein
abgedunkelter Rahmen mit Aussparung hebt die Stelle hervor. Die Schritte je Bildschirm (Leiste am
PC, Tab-Leiste am Handy mit „Mehr“ als Ersatz, gemeinsame Postfächer nur für wen es sie gibt, „Neue Mail“ und gemeinsame Postfächer am PC nur
mit Seitenleiste ab `lg`), das
Blättern und wo die Karte neben ihrem Ziel steht, sind reine Funktionen in `src/lib/tour.ts`. Die
Ziele tragen `data-tour` (Leiste, Tab-Leiste, „Neue Mail“, das erste gemeinsame Postfach); ist
keins sichtbar oder passt die Karte nirgends daneben, steht sie in der Mitte. „Gesehen“ steht im
Browser (`kontext.tour.seen`, die Adressen derer, die sie gesehen haben), also pro Person und
Gerät: der Server hat keinen Speicher für persönliche Einstellungen, eine Tabelle samt Migration
für ein Flag lohnt nicht, und am Handy zeigt die Einführung auf andere Stellen als am PC. Die
e2e-Tests markieren sie in `login()` als gesehen (`e2e/helpers.ts`), außer mit `{ tour: true }`.

Tastaturkürzel sind einzelne Tasten wie in Gmail und stehen als Liste in `src/lib/shortcuts.ts`;
die Hilfe (`?` oder das Tastatur-Symbol unten in der Leiste) und die Einstellungen zeigen dieselbe
Liste. Solange ein Eingabefeld oder ein Dialog den Fokus hat, greift keine Taste.

## Benachrichtigungen

Die Glocke in der Leiste (`src/features/notifications/`) zeigt, was aus dem Stand des Servers
folgt: ungelesene Mails der letzten drei Tage in allen Posteingängen (eigene und gemeinsame),
Einladungen im eigenen Kalender, die noch auf Antwort warten (dieselbe Prüfung wie im Kalender,
`isInvitation`), und die restlichen Termine des Tages. Push hält das aktuell wie jede andere
Ansicht; wer eine Mail am Handy liest, sieht sie hier verschwinden. Auf dem Server wird nichts
gespeichert: Den Punkt an der Glocke gibt es für Mails, die nach dem letzten Öffnen kamen, und für
Einladungen, die damals noch nicht da waren – beides merkt sich der Browser.

Dazu kommt, was Stalwart selbst meldet, unter „Freigaben und Änderungen“
(`src/features/notifications/notices.ts`, Regeln in `src/lib/stalwart-notices.ts`):

- **Freigaben** (`ShareNotification`, RFC 9670): Gibt jemand einem einen Kalender oder ein
  Adressbuch frei oder nimmt die Freigabe zurück, legt Stalwart einen Eintrag im Konto der Person
  an (`crates/common/src/storage/index/build.rs`) und hält ihn 30 Tage
  (`expungeShareNotifyAfter`). Die Glocke zeigt nur, ob man den Inhalt jetzt lesen darf oder
  nicht mehr (`mayReadItems`, beim Adressbuch `mayRead`). Weg bleiben die Frei/Gebucht-Zeiten,
  die der Kontext-Server jedem Kollegen freigibt (`server/company/availability.ts`), andere
  geänderte Rechte und Mailordner – eine Vertretung bekäme einen Eintrag je Ordner.
- **Geänderte Termine** (`CalendarEventNotification`, draft-ietf-jmap-calendars): Ändert jemand
  anderes einen Termin in einem Kalender, den man sieht – etwa im Kalender von info@ –, oder
  kommt die Änderung eines Organisators, steht der Eintrag im Konto des Kalenders; sehen können
  ihn alle außer dem, der geändert hat (`can_view` in
  `crates/groupware/src/calendar/notification.rs`). Die Glocke zeigt Verschieben (Beginn, Dauer,
  Wiederholung), Absagen (gelöscht oder `status: cancelled`) und andere Änderungen; neue Termine
  stehen schon unter „Einladungen“, Antworten von Teilnehmern kommen als Mail. Von Kollegen
  freigegebene Kalender meldet Stalwart nur mit `isSubscribed`, das Kontext nicht setzt. Weg
  bleibt auch, was der Kontext-Server in abonnierte Kalender schreibt (`server/subscriptions/`):
  Mit seinem Schlüssel ändert das Konto `kontext-server@…`, in der Entwicklung der Admin ohne
  Adresse. Kontext holt je Konto die 50 neuesten Einträge ohne die neuen Termine
  (`CalendarEventNotification/query`): Die bleiben ungelesen 30 Tage liegen
  (`expungeSchedulingInboxAfter`), in einem vollen Kalender von info@ mehr, als ein `…/get` ohne
  ids beantwortet (500, `maxGetResults`).

Ein Klick öffnet Kalender oder Kontakte und löscht den Eintrag mit `…/set` `destroy`; Stalwart
blendet ihn damit nur für einen selbst aus, auf allen Geräten. Beide Arten liegen unter dem Schlüssel
ihres Kontos, Push hält sie also aktuell wie die Mails; neue zählen zum Punkt an der Glocke.

Am Handy gibt es keine Glocke; damit man nach einer Push-Benachrichtigung weiß, wo das Neue
liegt, tragen die Apps in der Tab-Leiste (und am PC in der Leiste) aus demselben Stand eine Zahl
(`app-badges.ts`, `appBadges` in `src/lib/notifications.ts`): Mail alle ungelesenen Mails der
Posteingänge (eigene und gemeinsame), dieselbe Zahl wie „Alle Posteingänge“ in der Seitenleiste
und am App-Symbol – so führt die Seitenleiste zu dem Postfach, in dem sie liegen; Kalender die
Einladungen ohne Antwort, deren Termin in den nächsten 14 Tagen liegt (weiter entfernte sammelten
sich sonst zu einer Zahl, die niemand mehr beachtet); Aufgaben die mir zugewiesenen, die ich
noch nicht gesehen habe, Chat die ungelesenen Nachrichten. Lesen, Antworten oder Öffnen der
Aufgaben lässt die Zahl verschwinden; Aufgaben gelten als gesehen, sobald man die App öffnet oder
die Glocke (`kontext.notifications.seen` im Browser). Steht eine App unter „Mehr“, zählt „Mehr“
ihre Zahlen zusammen.

„Auf diesem Gerät benachrichtigen“ (in der Glocke und unter Einstellungen → Darstellung) fragt den
Browser um Erlaubnis und meldet das Gerät für **Web Push** an. Ob die Erlaubnis noch besteht, fragt
die App über die Permissions-API ab; nimmt man sie im Browser zurück, schaltet sich der Schalter aus.

Damit niemand Schalter und Browsermenü suchen muss, steht oben in der Mailliste eine Karte
(`src/features/notifications/device-offer.tsx`, Regeln in `offer.ts`) – immer nur eine:

1. **Als App installieren**, auf dem Handy, solange Kontext nicht installiert ist. Unter Android
   (Chromium) öffnet „Installieren“ den Dialog des Browsers (`beforeinstallprompt`); wer dort
   ablehnt, hat „Später“ gewählt. Safari auf iPhone und iPad kennt keinen solchen Knopf, die Karte
   zeigt die Schritte über „Teilen“ → „Zum Home-Bildschirm“; neuere iOS-Versionen zeigen „Teilen“
   erst nach langem Tippen auf die Adresszeile oder unter „•••“. Am Rechner gibt es diese Karte nicht,
   dort steht das Installieren in den Einstellungen.
2. **Benachrichtigungen**, auf jedem Gerät, auf dem der Schalter noch nie gestellt wurde. Erst ihr
   Knopf „Einschalten“ fragt den Browser – Safari und Firefox fragen ohnehin nur nach einem Tipp,
   und wer im Dialog des Browsers ablehnt, kann von der Seite nicht noch einmal gefragt werden. Auf
   iPhone und iPad kommt sie erst in der installierten App, die ihren eigenen Speicher hat.

„Später“ blendet eine Karte aus (dann kommt die nächste); eine Woche danach kommt sie ein letztes
Mal („Nein, danke“). Gemerkt wird das im Browser, je Gerät.

- **Bei geschlossener App:** neue Mails in allen Posteingängen, Chat-Nachrichten an einen selbst
  (Direktnachrichten, @Erwähnungen, nicht aus stummgeschalteten Kanälen) und eingehende
  [Anrufe](#anrufe) kommen als Push, auch wenn Kontext ganz zu ist. Den Push sendet der Kontext-Server (`server/push/`): mit seinem
  VAPID-Schlüssel (RFC 8292, beim ersten Start erzeugt und versiegelt in der Datenbank) und
  Ende-zu-Ende verschlüsselt für das eine Gerät (RFC 8291) – der Push-Dienst von Google, Apple,
  Mozilla oder Microsoft sieht den Inhalt nicht. Für Mails hört der Server dafür Stalwarts
  JMAP-Event-Stream ab, je Person mit dem Token ihrer jüngsten Sitzung. (Stalwart könnte selbst
  Push senden, aber ein Browser hat nur einen Absender-Schlüssel, und der ist schon der des Chats.)
- **Sofort oder gar nicht:** Jeder Push geht mit `Urgency: high` (RFC 8030 §5.3). Mit „normal“
  hält Android ihn zurück, solange das Handy schläft, und stellt ihn Stunden später zu. Eine neue
  Mail ist beim Push-Dienst nur eine Stunde gültig (`TTL`), andere Pushes 24 Stunden. Erreicht er
  das Gerät bis dahin nicht, verfällt er, statt Stunden später an eine Mail zu erinnern, die man
  längst anderswo gelesen hat.
- **Welche Postfächer:** Unter dem Schalter lassen sich Postfächer abwählen (etwa info@ für wen,
  der dort nur aushilft); das gilt für alle Geräte der Person (`push_mailboxes_off`).
- **Wohin:** nur an die Push-Dienste der Browser (keine beliebige Adresse – der Server soll sich
  nicht nach innen schicken lassen). Die Anmeldung eines Geräts gehört zu seiner Sitzung: Wer sich
  abmeldet, bekommt dort keine Pushes mehr; beim nächsten Öffnen meldet sich das Gerät neu an.
- **Vorne:** Ist Kontext offen und vorn, zeigt der Service Worker nichts; die App zeigt es selbst.
  Mail und Chat tragen dasselbe `tag` wie die Meldungen der offenen App, so erscheint nichts doppelt.
- **Gelesen:** Beim Öffnen und immer, wenn sich die ungelesenen Mails ändern, fragt die App für die
  Benachrichtigungen einzelner Mails auf dem Gerät (`getNotifications`) bei Stalwart nach
  (`Email/get` mit `keywords`). Ist eine Mail gelesen oder nicht mehr da (`notFound`), schließt
  sie ihre Benachrichtigung (`src/features/notifications/read-mail-notices.ts`). Die
  Zusammenfassung „4 neue Mails“ bleibt stehen.
- **iPhone und iPad:** Web Push gibt es dort nur für die installierte App („Zum Home-Bildschirm“).
- **Erinnerungen an Termine** kommen bei geschlossener App ebenfalls als Push, wenn der Termin per
  Hinweis erinnert; siehe [Erinnerungen an Termine](#erinnerungen-an-termine).

## Speicherplatz

Der Ring um das eigene Bild (Leiste, am Handy die Tableiste) zeigt den Speicher des eigenen
Postfachs aus `Quota/get` (RFC 9425, `octets`): gelb ab 80 %, rot ab 95 % (`src/lib/storage.ts`);
Tooltip und Benutzermenü nennen die Zahlen. Gemeinsame Postfächer haben ihr eigenes Kontingent; es
steht als Balken unten in ihrer Ordnerliste. Die Testdaten geben jedem Benutzer 5 GB.

## Fotos

Ein Bild steht überall, wo eine Person steht (`src/components/ui/avatar.tsx`); ohne Foto zeigt es
die Initialen. Zwei Quellen:

- **Profilfotos der Kollegen.** Unter *Einstellungen → Profil* wählt jeder ein Foto; die App
  schneidet die Mitte quadratisch aus, dreht es nach EXIF richtig herum und verkleinert es auf
  256 px als JPEG (`src/features/photos/make-photo.ts`). Stalwart hat für Personen kein Bildfeld
  (weder `x:Account` noch JMAP `Principal`, RFC 9670), darum liegt es beim Kontext-Server:
  `photos/<Konto-ID>.jpg` neben der Datenbank (`server/photos/`), höchstens 200 KB, nur JPEG
  (geprüft an den ersten Bytes). `GET /api/photos` nennt allen Angemeldeten die Fotos mit ihrer
  Version (Änderungszeit der Datei); die App lädt `/api/photos/<id>?v=<Version>`, das der Browser
  dauerhaft behalten darf. Ändern und löschen kann jeder nur sein eigenes. Zu sehen ist es im
  Chat, bei Anrufen, an Aufgaben, in der Mitarbeiterliste, beim Teilen und neben Mails von
  Kollegen (gefunden über die Konto-ID oder die Mail-Adresse, `src/lib/photo.ts`).
- **Fotos in Kontakten.** JSContact hält sie in `media` mit `kind: "photo"` (RFC 9553 §2.6.4).
  Stalwart nimmt dort nur `uri`, kein `blobId` (`crates/jmap/src/contact/set.rs`), darum schreibt
  die App das Foto als `data:`-URI in die Karte; über CardDAV kommt es als `PHOTO` aufs Handy. Die
  App zeigt nur Fotos, die in der Karte stecken: ein Link auf ein Bild anderswo würde dessen
  Server verraten, wann man den Kontakt ansieht. Vom iPhone oder Mac (vCard 3.0,
  `PHOTO;ENCODING=b;TYPE=JPEG`) kommt das Foto von Stalwart ohne Bildtyp als `data:;base64,…`
  (calcard 0.3.14, `src/vcard/utils.rs`); die App erkennt dann JPEG, PNG, GIF und WebP an den
  ersten Bytes, SVG nie. Logos und Töne in `media` bleiben beim Speichern erhalten. Stalwart 1.0
  gibt ein gespeichertes Foto nur noch als `blobId` heraus; `listContacts` holt die Bytes mit
  `Blob/get` (RFC 9404, `data:asBase64`) und setzt sie wieder als `data:`-URI ein
  (`src/jmap/contacts.ts`). In einem Adressbuch, das ein Kollege teilt, lehnt Stalwart 1.0.1
  `Blob/get` ab (`accountNotSupportedByMethod`); die Kontakte erscheinen dann ohne diese Fotos.

Eine Mail selbst bringt kein Foto mit: Gmail zeigt Profilbilder aus Googles eigenen Konten, nicht
aus der Mail. Kontext zeigt neben einer Mail das Foto des Kollegen oder Kontakts mit der Adresse
des Absenders, aber nur, wenn die Mail als seine gelten darf (`fromSender`, siehe
[Prüfung des Absenders](#prufung-des-absenders)): ein gefälschter „chef@firma.de“ von außen bekommt
kein Gesicht. Die Mailliste zeigt dasselbe Bild an jeder Zeile (`src/lib/row-face.ts`): dafür
lädt sie `header:Authentication-Results:asText:all` mit jeder Mail (`SUMMARY_PROPERTIES`) und
prüft wie die Leseansicht. In „Gesendet“ und „Entwürfe“ ist es der erste Empfänger, bei einer
Unterhaltung als eine Zeile ihr letzter Absender. `usePhotoOf()` läuft einmal für die ganze Liste,
nicht je Zeile, weil es die Adressbücher lädt. Nichts davon fragt einen fremden Server: keine
Firmenlogos, Favicons oder BIMI, die verraten würden, wann man welche Mail ansieht.

## Kontaktformular

Das Formular (`src/lib/contact-form.ts`) zeigt Vorname, Nachname, Firma mit Abteilung
(`organizations` mit `units`, RFC 9553 §2.2.3), Position (`titles` der Art `title`, §2.2.5), alle
Mail-Adressen (`emails`, §2.3.1), alle Nummern (`phones`, §2.3.3) mit ihrer Art, die erste
Adresse mit Straße, PLZ, Ort und Land (`addresses`, Bestandteile `name`, `postcode`, `locality`,
`country`, §2.5.1), die Website (der erste Link, der kein Dokument und kein Kontaktlink der Art `contact` ist, §2.6.3), den Geburtstag
(`anniversaries` der Art `birth`, §2.8.1, den der [Geburtstagskalender](#geburtstage) liest) und
die Notiz. Die Art einer Nummer steht in JSContact in zwei Feldern: Mobil und Fax als `features`
(`mobile`, `fax`), Büro und Privat als `voice` mit dem Kontext `work` bzw. `private`.

Eine Karte vom iPhone, aus einer vCard oder vom Zusammenführen hält mehr, als das Formular zeigt.
Damit beim Speichern nichts verloren geht, schreibt `formToCard` nur die Eigenschaften, deren
Felder sich geändert haben (JMAP ersetzt eine Eigenschaft immer ganz), und behält darin, was das
Formular nicht kennt: Schlüssel der Einträge, eine zweite Adresse, Region, Rollen, weitere
Abteilungen, Titel und zweite Vornamen im Namen, Dokumente unter den Links, andere Jahrestage. Nur
was nach einer Änderung falsch wäre, fällt weg: `full` von Name und Adresse, `countryCode` bei
einem anderen Land. Ältere Kontakte mit „77815 Bühl“ in einem Feld zeigt das Formular als PLZ und
Ort getrennt. Ein Geburtstag ohne Jahr (vCard `BDAY:--0504`) passt in kein Datumsfeld; das Formular
lässt ihn leer und unverändert, die Ansicht des Kontakts zeigt ihn. Dieselbe Abbildung nutzen
„Als Kontakt speichern“ und die Werkzeuge `create_contact` und `update_contact` der
[KI-Agenten](agents.md), deren `email` und `phone` für die erste Adresse und Nummer stehen.

## Kontaktgruppen

Eine Gruppe ist eine JSContact-Karte mit `kind: "group"`; ihr `members` hält die `uid`s der
Mitglieder (RFC 9553). Stalwart speichert sie wie jeden Kontakt. Mitglieder kommen immer aus
demselben Konto, weil eine `uid` nur dort eindeutig ist.

## vCard-Import und -Export

Beim Import liest Stalwart die Datei (`ContactCard/parse`, Abbildung nach RFC 9555). Die App teilt
die Datei in einzelne Karten und legt sie mit `Blob/upload` (RFC 9404) im selben Request als Blobs
an, 10 pro Request (Stalwarts `parseLimitContact`), damit jedes Ergebnis zu seiner Karte gehört;
Stalwart 1.2 antwortet je Blob mit einer Liste, ältere Versionen mit der Karte selbst. Karten, die es im
Adressbuch schon gibt (gleiche `uid`, oder gleicher Name und gleiche Mail-Adresse), werden
übersprungen; vor dem Anlegen zeigt die App, wie viele neu sind. Der Export schreibt vCard 4.0
(RFC 6350) aus den Feldern, die die App bearbeitet, auch Gruppen mit `MEMBER`.

## Adressbücher und Kalender teilen

Adressbücher und Kalender werden über ihr `shareWith` geteilt (draft-ietf-jmap-contacts und
-calendars): pro Kollege (Principal-ID, in Stalwart zugleich die Konto-ID) die Rechte. Kontext
bietet zwei Stufen, für Kalender eine dritte:

| Stufe                  | Adressbuch                         | Kalender                                                                              |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| **Nur Verfügbarkeit**  | –                                  | `mayReadFreeBusy` (siehe [Verfügbarkeit](#verfugbarkeit))                             |
| **Lesen**              | `mayRead`                          | `mayReadFreeBusy`, `mayReadItems`                                                     |
| **Bearbeiten**         | `mayRead`, `mayWrite`, `mayDelete` | dazu `mayWriteAll`, `mayWriteOwn`, `mayUpdatePrivate`, `mayRSVP`                      |

Stalwart erlaubt bei Adressbüchern mit `mayWrite` nur Anlegen und Ändern; Löschen von Kontakten
braucht `mayDelete`. Bei Kalendern enthält `mayWriteAll` das Löschen schon. Weiterteilen
(`mayShare`) und Löschen des ganzen Kalenders bleiben beim Besitzer.

Wer etwas geteilt bekommt, sieht das Konto des Kollegen als weiteres Konto in seiner JMAP-Session.
Deshalb gelten in der Mail nur Konten von **Gruppen** als gemeinsame Postfächer (über
`Principal/get`). Kontakte und Termine werden immer pro Adressbuch bzw. Kalender abgefragt
(`inAddressBook`, `inCalendar`), auch die eigenen; so zeigt die App genau, was in den sichtbaren
Adressbüchern und Kalendern steht. Jeder Termin trägt das Konto, aus dem er kommt; Ändern,
Verschieben und Löschen gehen an dieses Konto.

Name und Farbe eines Kalenders gehören jedem selbst (draft-ietf-jmap-calendars, „per-user
properties“; Stalwart legt sie in die Einstellungen der Person, `crates/jmap/src/calendar/set.rs`),
ebenso der Name eines Adressbuchs (`crates/jmap/src/addressbook/set.rs`). Kontext bietet
Umbenennen und die Farbe trotzdem nur für eigene Kalender und Adressbücher an. Einen Kontakt in
ein anderes Adressbuch verschieben heißt, sein `addressBookIds` durch das neue zu ersetzen; das
geht nur innerhalb eines Kontos und nur, wo man in allen alten Adressbüchern und im neuen
schreiben darf (`mayWrite`: „move them to or from this AddressBook“). Kontext bietet nur solche
Ziele an (`src/lib/contact-selection.ts`, `moveTargets`); Stalwart prüft dasselbe
(`crates/jmap/src/contact/set.rs`).

Einen Termin in einem fremden Kalender darf man mit „Bearbeiten“ ändern, wenn man selbst oder der
Besitzer des Kalenders ihn organisiert. Zusagen und Absagen gibt es nur im eigenen Kalender.

### Vertretung

*Einstellungen → Vertretung* teilt alle Ordner des eigenen Postfachs, alle eigenen Kalender und
Adressbücher in einem Schritt mit einer Kollegin (`src/lib/deputy.ts` rechnet, `src/jmap/deputy.ts`
schickt je Art ein `…/set` in einem Request). Geschrieben wird nur der Pfad
`shareWith/<Principal-ID>`, so bleiben die Freigaben für andere unberührt; vor jedem Schreiben
lädt die App die Objekte neu, damit auch inzwischen angelegte Ordner dabei sind.

| Stufe          | Ordner (RFC 8621 §2)                                                          | Kalender, Adressbücher              |
| -------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| **Lesen**      | `mayReadItems`, `maySetSeen`, `maySetKeywords` (wie „Nur lesen“; ein ACL)      | „Lesen“ wie oben                    |
| **Bearbeiten** | dazu `mayAddItems`, `mayRemoveItems`                                          | „Bearbeiten“ wie oben               |

Ordner anlegen, umbenennen, löschen, weiterteilen und `maySubmit` bleiben aus: Stalwart gibt
Absenderadressen (`Identity/get`) ohnehin nur Besitzern des Kontos („You are not an owner of
account“), die Vertretung antwortet also vom eigenen Konto. Die Kollegin sieht danach das Konto
in ihrer Session (`isPersonal: false`), die Mail zeigt es unter „Postfächer“, weil es Ordner hat.
Wer nur Kalender bekommt, sieht kein Postfach; `AddressBook/get` lehnt Stalwart dann für das
Konto ganz ab (geprüft gegen 0.16.27).

„Freigeben“ setzt genau die gewählte Stufe; wer schon mehr hatte, bekommt die gewählte.
„Wer hat Zugriff“ listet jede Kollegin mit Lese- oder Schreibrecht auf einem der Objekte, auch aus
den Teilen-Dialogen, mit der höchsten Stufe je Art und „2 von 3“, wenn nicht alles geteilt ist.
„Alles entziehen“ nimmt ihr **alle** diese Rechte, nicht nur die aus der Vertretung: Eine Liste,
nach deren Leeren noch etwas offen bliebe, wäre irreführend, und Kontext merkt sich nirgends,
woher eine Freigabe kam. Ausnahme ist die Verfügbarkeit: Sehen alle anderen Kollegen die freien
und belegten Zeiten eines Kalenders (die Firmenvorgabe), behält sie die; sonst fällt der Eintrag
ganz weg. Freigaben für Gruppen (gemeinsame Postfächer) zeigt die Liste nicht und lässt sie
stehen.
Welche Kalender eingeblendet sind, steht in ihrem `isVisible` (draft-ietf-jmap-calendars), das
Stalwart pro Person speichert: ausgeblendet ist ein Kalender damit auf jedem Gerät, auch der einer
Kollegin, den man nur lesen darf (seit Stalwart 1.0; 0.16 ließ das nur mit Schreibrecht zu, darum
hielt die App die Wahl bis dahin pro Gerät im Browser). Was ein Gerät früher so ausgeblendet hatte,
setzt die App beim ersten Laden einmal auf dem Server und vergisst es im Browser
(`src/lib/calendar-visibility.ts`); was dabei scheitert, bleibt im Browser und kommt beim nächsten
Laden wieder dran. Geburtstage und Fällige Aufgaben sind keine Kalender und
bleiben pro Gerät. Bei den Kalendern gemeinsamer Postfächer übernimmt Stalwart 1.0.1 die
Einstellungen eines Mitglieds beim nächsten `Calendar/set` eines anderen
(`inherit_owner_preferences`): Ändert Anna Farbe, Freigabe oder Erinnerung von info@s Kalender,
den Jonas ausgeblendet hat, wäre er auch für sie aus. Darum schickt jede Änderung das eigene
`isVisible` mit (`withOwnVisibility`).

### Private Termine

„Privat“ im Editor setzt `privacy: "private"` (RFC 8984 §4.4.3), angeboten nur in den eigenen
Kalendern und denen der gemeinsamen Postfächer: Stalwart lässt nur den Besitzer etwas anderes als `public` setzen
(`assert_privacy_allowed` in `crates/jmap/src/calendar_event/privacy.rs`). Das Ausblenden macht
der Server, nicht die App: Wer den Termin über eine Freigabe sieht (Vertretung, Kollegen mit
Leserecht), bekommt von `CalendarEvent/get` nur Zeiten, Wiederholung und `privacy` – kein Titel,
Ort, keine Notizen, Teilnehmer oder Erinnerungen (`into_private_view` in
`crates/groupware/src/calendar/privacy.rs`, `crates/jmap/src/calendar_event/get.rs`). Die
Textsuche findet private Termine für ihn nicht (`crates/jmap/src/calendar_event/query.rs`),
ändern und löschen darf er sie nicht (`assert_privacy_access`); über CalDAV gilt dasselbe. Auch
wer die JMAP-API selbst fragt, liest also nichts weiter. Für Mitglieder eines gemeinsamen
Postfachs gilt dessen Kalender als eigener (`AccessToken::is_member`): Sie sehen alles, dürfen
private Termine darin ändern und als privat markieren (`isOwner` in
`src/features/calendar/queries.ts`). `secret` (Outlooks „vertraulich“)
blendet Stalwart für andere ganz aus; die App behält es beim Speichern bei.
„Privat“ gilt für die ganze Serie: Im Patch eines einzelnen Termins verwirft Stalwart
`privacy` (`is_forbidden_override_patch` in `crates/calcard/src/jscalendar/types.rs`), deshalb
schreibt die App ein bei „Nur dieser Termin“ geändertes „Privat“ in die Serie.

Die App zeigt einen Termin ohne Titel mit `privacy` als „Privat“ (`eventTitle` in
`src/lib/jscalendar.ts`), private Termine mit einem kleinen Schloss, und lässt „Bearbeiten“,
„Duplizieren“, „Aufgabe zum Termin“ und „Löschen“ bei fremden privaten Terminen weg
(`isOthersPrivate` in `src/features/calendar/queries.ts`). „Wer hat Zeit?“ zeigt ohnehin nie
Titel.

## Verfügbarkeit

Das Feld „Teilnehmer“ schlägt beim Tippen zuerst die Personen der Firma vor (`Principal/get`,
dieselbe Liste, in der die Verfügbarkeit ihre Kollegen findet), dann Kontaktgruppen und Kontakte
(`src/lib/suggestions.ts`); das Feld „An“ beim Schreiben einer Mail ebenso.

Lädt man zu einem Termin Kollegen ein, zeigt der Editor, ob sie zu der Zeit frei sind, und die
nächsten Zeiten, in denen alle frei sind (wie Outlooks Terminplanungs-Assistent). Grundlage ist
`Principal/getAvailability` (draft-ietf-jmap-calendars, Capability
`urn:ietf:params:jmap:principals:availability`): pro Kollege die belegten Zeiträume ohne Titel,
mit `busyStatus` (bestätigt, vorläufig, nicht verfügbar). Kontext fragt alle Teilnehmer in einer
Anfrage (bis 16 Aufrufe, Stalwarts `maxCallsInRequest`), für den gezeigten Tag und die zwei
Wochen, in denen die Vorschläge suchen (ab dem gezeigten Tag, bei einem vergangenen ab heute).
Stalwart fasst aneinandergrenzende und überlappende Zeiträume zu einem zusammen (die IDs der
Termine gibt es nur mit `showDetails` und Leserecht auf die Termine). Beim Ändern eines Termins
schneidet der Editor darum dessen alte Zeit aus dem Zeitraum heraus, der sie enthält, bei allen,
an die er ging; ein Termin direkt davor oder danach bleibt so belegt (`withoutEvent` in
`src/lib/availability.ts`).

Stalwart antwortet nur aus Kalendern, deren Verfügbarkeit man lesen darf (`mayReadFreeBusy` oder
`mayReadItems` im `shareWith`), und lässt Termine weg, die auf „Frei“ stehen
(`freeBusyStatus: "free"`, im Editor „Anzeigen als“), geheim oder abgesagt sind
(crates/jmap/src/principal/availability.rs). Kalender mit `includeInAvailability: "none"` zählen
nicht. Wer nichts teilt, sieht deshalb aus wie frei; das sagt der Editor dazu. Stalwart 1.2 zeigt
mit `shareFreeBusy` (in `x:Calendar`, Standard an) die Verfügbarkeit aller ohne Freigabe; das
hebt „Kein Zugriff“ auf, darum schaltet der Einrichtungsbefehl es ab (`server/stalwart-setup.ts`). Externe Teilnehmer
(keine Person der Firma unter `Principal/get`) zeigt er als „Keine Info“.

Eine Freigabe nur für die Verfügbarkeit hängt das Konto des Kollegen nicht an die JMAP-Session an
(anders als Lesen); seine Termine bleiben unsichtbar. Darum kann die Firma das für alle
einschalten, ohne dass Kalender unter „Geteilt mit mir“ auftauchen.

- **Teilen:** die Stufe „Nur Verfügbarkeit“ (`mayReadFreeBusy`) pro Kollege, dazu „Alle Kollegen“
  für alle auf einmal und „In Verfügbarkeit einbeziehen“ (`includeInAvailability`) pro Kalender.
- **Vorschläge** (`src/lib/availability.ts`): auf halbe Stunden, Mo–Fr 7–18 Uhr, in der Länge des
  Termins; vorläufige Termine zählen als belegt. Beim Ändern eines Termins bleibt seine alte Zeit
  bei denen außen vor, die ihn schon bekommen haben; wer gerade erst dazukommt, hat zu derselben
  Zeit einen echten anderen Termin.
- **Arbeitszeiten** (`src/jmap/calendar-settings.ts`, `src/lib/working-hours.ts`): jede Person
  pflegt ihre Arbeitszeiten in Stalwarts Singleton `x:CalendarSettings.workingHours` (Tage,
  mehrere Zeitblöcke pro Tag als `List`-Objekt, Uhrzeiten als `HH:MM`, Zeitzone). Stalwart
  meldet Zeiten außerhalb in `Principal/getAvailability` als `busyStatus: "unavailable"`. Kontext
  zeigt sie schraffiert als „Außerhalb der Arbeitszeit“, schlägt dort keine Termine vor und leitet
  den sichtbaren Stundenbereich von Tag und Woche daraus ab. Fehlen der Standardrolle die Rechte
  `sysCalendarSettingsGet` / `sysCalendarSettingsUpdate` (Server vor 1.2), zeigt die Karte einen
  Hinweis auf `STALWART_UPDATE_ROLE_PERMISSIONS=true`.
- **Räume und Geräte** (`server/company/resources.ts`, `src/features/calendar/resource-field.tsx`):
  Stalwart 1.2 führt sie als `x:Account` mit `@type: "Resource"` (`kind: "room" | "equipment"`,
  `booking: Automatic | Manual`, `Duration` in JMAP als Millisekunden). `Principal/get` liefert
  Räume als `type: "location"` und Geräte als `type: "resource"` (`crates/jmap/src/principal/get.rs`);
  `Principal/getAvailability` funktioniert direkt für sie (`principal/availability.rs`). Im Termin
  werden sie nach RFC 8984 §4.4.6 mit `kind: "location"` bzw. `"resource"` eingetragen; Stalwart
  beantwortet Einladungen per iTIP automatisch, und Verwalter (`delegateIds`) sehen den Kalender
  der Ressource in ihrer JMAP-Session.
- **Ansicht:** am Desktop eine Zeile pro Teilnehmer mit Balken über den Tag, die gewählte Zeit
  umrahmt; am Handy der Status pro Teilnehmer und ein Zeitplan mit der Zeit nach unten.

## Wiederkehrende Termine

Eine Serie ist in Stalwart **ein** Termin mit `recurrenceRule` (JSCalendar, RFC 8984; Stalwart
0.16 und 1.0 nehmen die Einzahl). Die Kalenderansichten fragen mit `expandRecurrences` ab und bekommen
jeden einzelnen Termin mit eigener ID, `baseEventId` und `recurrenceId`. Seit Stalwart 1.0 darf
eine solche Abfrage höchstens 365 Tage umfassen (`maxExpandedQueryDuration`); längere Zeiträume
(Feiertage zweier Jahre, eine lange Serie teilen, Agenten) fragt `queryEvents` in Abschnitten ab.
Die einzelnen Termine kommen mit `utcStart`/`utcEnd`, eine Serie mit `recurrenceOverrides`: beides
zusammen lehnt Stalwart 1.0 ab (`src/jmap/calendar.ts`).

- **Nur dieser Termin**: Ändern oder Löschen über die ID des einzelnen Termins; Stalwart trägt das
  in `recurrenceOverrides` der Serie ein (beim Löschen als `excluded`).
- **Ganze Serie**: Ändern oder Löschen über die `baseEventId`. Wird dabei die Uhrzeit geändert,
  verschiebt sich der Beginn der Serie um denselben Betrag.
- **Dieser und alle folgenden** (`src/lib/series-split.ts`, `src/features/calendar/split-series.ts`):
  Die Serie bekommt `until` eine Minute vor dem Termin (statt `count`), geänderte Termine ab dort
  fallen aus `recurrenceOverrides`. Beim Ändern legt Kontext ab dem Termin eine neue Serie mit den
  Angaben des Formulars an (neue `uid`); endete die alte nach einer Anzahl, bekommt die neue, was
  davon übrig ist, damit es insgesamt so viele bleiben (ausgelassene und verschobene Termine
  zählen mit, RFC 8984 §4.3.3). Die neue Serie wird zuerst angelegt, die alte erst danach beendet:
  schlägt das Anlegen fehl, bleibt die alte ganz. Beides geht über `saveEvent`: Teilnehmer
  bekommen die geänderte alte Serie und eine Einladung zur neuen, wie bei Outlook. Ist der Termin
  der erste der Serie, ist das dasselbe wie „Alle Termine der Serie“.
- Regeln, die das Formular nicht abbildet (etwa „letzter Freitag im Monat“ aus einem anderen
  Programm), bleiben beim Speichern unverändert.

Ziehen im Wochenraster ändert immer nur den einen Termin.

## Erinnerungen an Termine

Jeder Termin hat höchstens eine Erinnerung, gespeichert als JSCalendar-Alert (RFC 8984 §4.5.2,
in iCalendar ein `VALARM`): ein Abstand vor dem Beginn (`OffsetTrigger`, `relativeTo: "start"`)
und `action` „display“ (Hinweis) oder „email“ (Mail). Mehr als eine bietet das Formular nicht an,
weil Stalwart nur die erste Erinnerung eines Termins auslöst (`next_alarm` in
`crates/groupware/src/calendar/alarm.rs`). Zur Wahl stehen „Zu Beginn“ bis „1 Woche vorher“; bei
ganztägigen Terminen „Am Tag“ bis „1 Woche vorher“, jeweils um 9 Uhr (`src/lib/reminders.ts`).
Erinnerungen aus anderen Programmen, die das Formular nicht abbildet (mehrere, nach dem Ende, zu
einer festen Zeit), zeigt es als „Eigene“ und lässt sie beim Speichern unverändert. Neue Termine
mit Uhrzeit erinnern 15 Minuten vorher per Hinweis, wie es Kontext früher für jeden Termin tat;
Termine ohne Erinnerung erinnern nicht.

Beides löst Stalwart aus, auch wenn Kontext zu ist (`crates/services/src/task_manager/alarm.rs`):

- **Mail:** Stalwart schickt sie an die eigene Adresse, Absender „Stalwart Calendar“ (einstellbar
  unter `x:CalendarAlarm`, `fromName`), mit seinem eigenen, englischen Text. Dafür braucht das
  Konto die Berechtigung `calendarAlarmsSend`, die Benutzer in Stalwart von Haus aus haben.
- **Hinweis:** Stalwart legt ein `calendarAlert` in den JMAP-Event-Stream
  (`crates/jmap/src/api/event_source.rs`). Der Kontext-Server hört dort für jeden mit
  Push-Anmeldung ohnehin auf neue Mails mit (`server/push/mail-watch.ts`, Typen
  `Email,CalendarAlert`), holt den Termin und schickt den Push „Erinnerung: <Titel>“ mit Tag,
  Uhrzeit und Ort (`server/push/reminders.ts`). Die offene App zeigt dieselbe Erinnerung selbst
  (`src/features/notifications/announcements.ts`) unter demselben `tag`
  (`reminder-<Konto>/<Termin>[/<Datum der Serie>]`), so erscheint sie nur einmal. Ein Klick öffnet
  den Termin; weil die Ansichten einzelne Termine einer Serie mit eigener ID laden, sucht die
  Kalenderseite auch über die ID des gespeicherten Termins und den Tag (`findLinkedEvent`).

Ganztägige Termine haben keine Zeitzone; Stalwart rechnet ihre Erinnerung in UTC aus
(`next_alarm(now, Tz::Floating)`), Mail und Push kommen also um 10 Uhr (Sommerzeit 11 Uhr) statt
um 9 Uhr. Erinnerungen an Termine in Kalendern gemeinsamer Postfächer bekommen alle, die das
Postfach sehen.

## Feiertage

`src/lib/holidays.ts` rechnet die gesetzlichen Feiertage der 16 Bundesländer aus: die neun
bundesweiten und je Land die eigenen (Heilige Drei Könige, Frauentag, Oster- und Pfingstsonntag
in Brandenburg und Hessen, Fronleichnam, Mariä Himmelfahrt im Saarland, Weltkindertag,
Reformationstag, Allerheiligen, Buß- und Bettag in Sachsen); Ostern nach Gauß. Tage, die nur manche Gemeinden
feiern (Mariä Himmelfahrt in Bayern, Fronleichnam in Teilen Sachsens und Thüringens, das
Augsburger Friedensfest), fehlen.

Dieselbe Auswahl des Bundeslands steht in den Öffnungszeiten der Telefonie: Dort trägt der Knopf
die Feiertage ab heute für etwa ein Jahr als geschlossene Tage ein (`comingHolidays`).

„Feiertage eintragen“ (`src/features/calendar/holiday-queries.ts`) sucht im eigenen Konto den
Kalender „Feiertage <Bundesland>“ oder legt ihn an, liest seine Termine des laufenden und des
nächsten Jahres und legt die fehlenden (gleicher Tag, gleicher Name) mit einem
`CalendarEvent/set` an: ganztägig (`showWithoutTime`, ohne Zeitzone), `freeBusyStatus: "free"`
und ohne Einladungen (`sendSchedulingMessages: false`). Ein Abonnement, das sich selbst
aktualisiert, ist das nicht; dafür steht der Kalender wie jeder andere in Stalwart und über
CalDAV am Handy.

## Geburtstage

Der Kalender „Geburtstage“ entsteht im Browser, nicht in Stalwart: `src/lib/birthdays.ts` liest
aus den Kontakten aller Adressbücher, die man sieht (eigene, geteilte, die von info@ & Co.), den
Jahrestag der Art `birth` (JSContact `anniversaries`, RFC 9553 §2.8.1) und macht daraus für die
Tage der offenen Ansicht ganztägige, „freie“ Termine. Das Datum ist ein `PartialDate` mit oder
ohne Jahr (aus einer vCard mit `BDAY:--0504` kommt keins) oder ein `Timestamp`, dessen Datum in
UTC zählt. Ist das Jahr bekannt, steht das Alter, das die Person an dem Tag wird, hinter dem
Namen („Petra Keller (52)“), und vor dem Geburtsjahr erscheint nichts; ohne Jahr nur der Name.
Wer am 29. Februar Geburtstag hat, steht in Jahren ohne diesen Tag am 28. Februar. Steht dieselbe
Person in zwei Adressbüchern, erscheint sie einmal (gleicher Name am gleichen Tag, Groß- und
Kleinschreibung und Leerzeichen zählen nicht).

Warum kein Kalender auf dem Server: Ein angelegter Kalender müsste jedes Mal nachgezogen werden,
wenn sich ein Kontakt ändert, und wäre je Konto ein Stapel Termine mehr. Im Browser ist er immer
so aktuell wie die Kontakte, braucht keinen Speicher und kann nichts verfälschen; dafür steht er
nicht über CalDAV am Handy und zählt nicht für die Verfügbarkeit. Die Termine tragen den Kontakt
mit (`contact`), ein Klick öffnet ihn (`src/features/calendar/event-link.tsx`) statt eines
Termins. Ein- und ausblenden geht wie bei den Aufgaben über die ausgeblendeten Kalender im Browser
(Schlüssel `birthdays`, `src/features/calendar/hidden-calendars.ts`).

## Kalender abonnieren

Stalwart kennt keine abonnierten Kalender (JMAP Calendars hat keine), darum holt der
Kontext-Server die Datei (`server/subscriptions/`) und schreibt sie mit seinem Schlüssel
(`impersonate`) in einen eigenen Kalender im Konto der Person, mit `includeInAvailability: "none"`.
Das Abo selbst (Adresse, Kalender, Stand) steht in der Tabelle `calendar_subscription`.

- **Abrufen** (`fetch-calendar.ts`): `webcal://` gilt als `https://`; nur https im Internet
  (`internet-host.ts`), verbunden wird mit genau der geprüften Adresse (`pinned-get.ts`, kein
  DNS-Rebinding), Weiterleitungen von Hand und jede geprüft, höchstens 5 MB und 15 Sekunden,
  und die Antwort muss mit `BEGIN:VCALENDAR` beginnen. So lässt sich der Server nicht auf Stalwart,
  die Metadaten der Cloud oder andere Rechner im Netz lenken. Beim Anlegen holt der Server die
  Datei zuerst: Eine falsche Adresse meldet er sofort, und es entsteht nichts.
- **Lesen:** `CalendarEvent/parse` (wie beim Umzug). Geänderte Termine einer Serie sortiert
  Stalwart selbst in `recurrenceOverrides` der Serie ein. Als eigener Eintrag (das Datum nur unter
  `iCalendar.properties`, `recurrence-id`) kommt einer nur, wenn seine Serie nicht in der Datei
  steht; dann übernimmt Kontext ihn als einzelnen Termin (`sync-plan.ts`).
- **Abgleichen:** je `uid` ein Termin. Neu angelegt, was dazukam; gelöscht, was die Datei nicht
  mehr hat; geändert, was sich seit dem letzten Schreiben geändert hat. Verglichen wird mit dem
  Fingerabdruck dessen, was Kontext zuletzt geschrieben hat (`written` je Abo), nicht mit dem, was
  Stalwart zurückgibt – Stalwart ergänzt Standardwerte, sonst sähe jeder Termin bei jedem Lauf
  geändert aus. Eine Änderung setzt alles, was die Datei nicht mehr hat (Beschreibung, Ort, …),
  auf `null`, denn Stalwart behält, was ein Patch auslässt. Ohne Einladungen
  (`sendSchedulingMessages: false`).
- **Wann:** beim Anlegen, auf „Jetzt aktualisieren“ und alle sechs Stunden (geprüft alle
  15 Minuten, ein Abo nach dem anderen; je Abo läuft nur ein Lauf zur Zeit, sonst entstünden
  Termine doppelt). Fehler stehen am Abo, ein fehlerhaftes Abo hält die anderen nicht auf. Löscht jemand den Kalender wie
  jeden anderen, endet das Abo beim nächsten Lauf; „Abo beenden“ löscht den Kalender mit.
  Höchstens 20 Abos je Person; ohne `STALWART_ADMIN_KEY` gibt es keine.

## Termine aus einer Datei

„Aus Datei übernehmen“ (`src/features/calendar/ics-import.tsx`) läuft ganz im Browser mit dem
Token der Person, ohne Schlüssel des Servers:

- **Lesen:** Die Datei geht per Upload als Blob ins eigene Konto, `CalendarEvent/parse` macht
  daraus JSCalendar (`src/jmap/ics-import.ts`) – derselbe Parser wie beim Umzug und beim Abo,
  kein eigener. Geänderte Termine einer Serie stehen danach schon in ihren `recurrenceOverrides`;
  einer ohne seine Serie wird ein Termin für sich (`src/lib/ics-import.ts`). Ein Termin ohne UID
  bekommt eine aus seinem Inhalt, damit ein zweites Übernehmen ihn wiedererkennt.
- **Vergleichen:** Stalwart erlaubt eine UID nur einmal je Konto, nicht je Kalender
  (`crates/jmap/src/calendar_event/mod.rs`, `assert_is_unique_uid`). Darum zählt als „schon
  vorhanden“, was im Zielkonto irgendwo dieselbe UID hat; steht sie in einem Kalender, den die
  Person nicht sieht, lehnt Stalwart das Anlegen ab, und auch das zählt als vorhanden.
- **Schreiben:** `CalendarEvent/set` im Konto des Zielkalenders, je 100 Termine, mit
  `sendSchedulingMessages: false`. `method` (Googles Export trägt `METHOD:PUBLISH`) fällt weg:
  Stalwart lehnt es beim Anlegen als unveränderlich ab (`crates/jmap/src/calendar_event/set.rs`).
  Dieselbe Vorbereitung (`prepareEvent`) nutzt der Umzug.

## Orte im Termin

Das Feld „Ort“ (`src/features/calendar/place-field.tsx`) schlägt beim Tippen Orte vor, wie das
Feld „Teilnehmer“: Pfeiltasten, Enter, Escape schließt die Liste und nicht den Termin. Freier
Text bleibt, wie er ist; ein Vorschlag schreibt eine einzeilige Adresse ins Feld (JSCalendar
`locations`, RFC 8984 – nur der Name, wie bisher).

- **Woher:** Die App fragt nach einer kurzen Tipp-Pause (ab drei Buchstaben) den Kontext-Server,
  `GET /api/places?q=…` (`server/places/routes.ts`, nur angemeldet). Der fragt
  [Photon](https://github.com/komoot/photon), komoots Ortssuche auf OpenStreetMap
  (`https://photon.komoot.io/api/?q=…&limit=5&lang=de`), mit eigenem User-Agent, vier Sekunden
  Zeit und höchstens 120 Zeichen. Aus der GeoJSON-Antwort macht `server/places/places.ts` die
  Zeile „Name, Straße Hausnummer, PLZ Ort“ (ohne Doppeltes, das Land nur außerhalb Deutschlands).
  Antwortet Photon nicht oder Unsinn, gibt es keine Vorschläge – das Feld bleibt ein Textfeld.
- **Datenschutz:** Der Browser spricht nur mit Kontext (`connect-src 'self'` bleibt), die
  IP-Adresse der Leute geht nicht an komoot. Der getippte Ort aber geht vom Kontext-Server an
  Photon – mit der IP des Servers. Wer das nicht will, setzt `PLACES_URL=` (leer: keine
  Vorschläge) oder betreibt ein eigenes Photon und trägt dessen `/api/` ein
  ([Installation](installation.md#ortsvorschlage)).
- **In Karten öffnen** (`src/lib/maps.ts`): ein einfacher Link, keine Karte und keine
  Kartenbibliothek in der App. Auf iPhone, iPad und Mac `https://maps.apple.com/?q=…`, sonst
  `https://www.google.com/maps/search/?api=1&query=…`; am Handy öffnen beide die Karten-App.
  Für Besprechungslinks und andere Web-Adressen im Ort gibt es ihn nicht.

## Einladungen

Einladungen verschickt Kontext selbst, nicht Stalwart. Stalwarts eigene Mail (iMIP,
`crates/services/src/task_manager/imip.rs`) trägt sein Logo und Knöpfe auf
`https://<STALWART_HOSTNAME>/calendar/rsvp` (`crates/common/src/config/groupware.rs`); dort
antwortet Caddy und nicht Stalwart, und eigene Vorlagen und Logos kann nur die Enterprise-Edition
(`crates/common/src/enterprise/config.rs`). Deshalb bleibt in Stalwart unter
`x:CalendarScheduling` **`httpRsvpEnable` aus**, das Scheduling selbst (`enable`) aber an: Es
liest die Antworten (REPLY), die zurückkommen.

**Senden** (`src/jmap/invitations.ts`): Ein Termin mit Teilnehmern geht mit
`sendSchedulingMessages: false` an Stalwart. Danach vergleicht die App den gespeicherten Termin
vorher und nachher (`src/lib/invitation-plan.ts`) und schickt jedem Teilnehmer eine eigene Mail
vom Organisator – wie aus dem Fenster „Neue Mail“, mit `Email/import` und `EmailSubmission/set`,
die Kopie liegt in „Gesendet“:

| Was                                     | Wer bekommt was                               | iCalendar                       |
| --------------------------------------- | --------------------------------------------- | ------------------------------- |
| neuer Termin                            | alle: „… lädt dich ein“                       | `METHOD:REQUEST`                |
| Zeit, Ort, Titel, Notiz, Serie geändert | alle außer denen, die abgesagt haben: „… hat den Termin geändert“ | `REQUEST`, `SEQUENCE` + 1 |
| neuer Teilnehmer                        | er: die Einladung                             | `REQUEST`, `SEQUENCE` + 1       |
| Teilnehmer entfernt                     | er: „… hat dich ausgeladen“                   | `CANCEL` nur mit ihm, `SEQUENCE` + 1 |
| Termin gelöscht                         | alle: „… hat den Termin abgesagt“             | `CANCEL`, `STATUS:CANCELLED`    |

Antworten oder wer sonst kommt, zählen nicht als Änderung; vergangene Termine bekommen keine Mail
(wie Stalwarts `EventInPast`). Kontext sendet nur, wenn man als Organisator senden darf (eine
Identität mit dessen Adresse im Konto des Kalenders); ändert man einen Termin im geteilten Kalender
einer Kollegin, die ihn organisiert, schickt weiter Stalwart. Zusagen im eigenen Kalender gehen
wie bisher über Stalwart (REPLY an den Organisator), seit Stalwart 1.1.0 auch bei Terminen, die
Kontext aus einer Mail ohne Scheduling eingetragen hat (`itip_unscheduled_update` in
`crates/groupware/src/scheduling/event_create.rs`); vorher ging dort keine Antwort hinaus.

**Wer einlädt** (`organizerFor` in `src/lib/event-form.ts`): Ein Termin behält seinen
Organisator. Ein neuer im Kalender eines gemeinsamen Postfachs bekommt dessen Adresse, sonst die
des Benutzers. Stalwart plant einen Termin mit den Adressen des Kontos, in dem er liegt
(`account_info.addresses()` in `crates/jmap/src/calendar_event/set.rs`), und die Mitglieder
haben die Identität von info@; so geht die Einladung von info@ hinaus und die Antworten kommen
dorthin. JMAPs `ParticipantIdentity` hilft dafür nicht: Stalwart liefert und ändert dort nur die
eigenen Adressen des Benutzers (`crates/jmap/src/participant_identity/get.rs` liest
`access_token.account_id()`, `set.rs` lehnt ein fremdes Konto ab).

**Die Mail** (`src/lib/invitation-mail.ts`): HTML im Kontext-Look (Zinc-Farben, Tabellen und
Inline-Styles für Mailprogramme), dieselben Angaben als Text, und das iCalendar zweimal – als
`text/calendar; method=…` in `multipart/alternative`, damit Gmail, Outlook und Apple ihre eigenen
Knöpfe zeigen (RFC 6047), und als `invite.ics`. Das iCalendar baut `src/lib/itip.ts` aus dem
JSCalendar-Termin, den Stalwart liefert: JMAP kennt keinen Export (in
`crates/jmap-proto/src/request/method.rs` gibt es nur `CalendarEvent/parse`, die andere Richtung,
und ein Termin hat keine `blobId`). Es enthält `UID`, `SEQUENCE`, `ORGANIZER`, jeden Teilnehmer als
`ATTENDEE;PARTSTAT=…;RSVP=TRUE`, Serien mit `RRULE`, `EXDATE` und einem `VEVENT` je geänderten
Termin (`RECURRENCE-ID`), Ganztägiges als `VALUE=DATE` und für die Zeitzone ein `VTIMEZONE`
(`src/lib/ical-zone.ts`, aus den Zeitzonendaten des Browsers, mit jährlicher Regel, wo sie
passt; sonst – Israel, Ägypten, Chile, Marokko – jede Umstellung bis zum Ende der Serie, bei
einer Serie ohne Ende zehn Jahre), und die Regel einer Serie mit allem, was andere Programme schreiben (`BYSETPOS`,
`BYMONTH` …). Wer `SEQUENCE` hochzählt, ist Kontext: Bei einer Änderung und wenn Teilnehmer dazukommen
oder gehen, schreibt die App `sequence` + 1 in den Termin – wer ausgeladen wurde und wieder
eingeladen wird, bekäme sonst eine Einladung unter der Nummer seiner Absage, und Stalwart wie
andere Programme verwerfen sie (`OutOfSequence`). Dieselben `VEVENT`s ergeben den Export eines
ganzen Kalenders (`toCalendarFile`, ohne `METHOD`, jede Zeitzone einmal): `CalendarEvent/query`
mit `inCalendar` ohne `expandRecurrences` liefert jede Serie einmal. Ein Download über CalDAV
gäbe es nicht – Stalwart beantwortet `GET` auf eine Kalender-Sammlung mit 405
(`crates/dav/src/calendar/get.rs`).

**Kollegen auf demselben Server** bekommen dieselbe Mail. Stalwart liest den `text/calendar`-Teil
jeder Mail, die es zustellt, wenn der Absender angemeldet war (`crates/email/src/message/ingest.rs`,
`itip_ingest`), und trägt den Termin in ihren Kalender ein – genau so kamen auch Stalwarts eigene
Einladungen an. Sie sagen dann im Kalender zu wie bisher.

**Ja / Nein / Vielleicht** in der Mail führen auf `/rsvp?t=<token>&r=<antwort>` – eine Seite von
Kontext ohne Anmeldung (`src/features/calendar/rsvp-page.tsx`). Den Token signiert der Server
(`/api/invitations/links`, nur für den Organisator, der den Termin mit dem eigenen Token lesen
kann): HMAC-SHA-256 mit einem aus `BETTER_AUTH_SECRET` abgeleiteten Schlüssel, für ein Konto,
einen Termin, dessen UID und einen Teilnehmer, gültig bis 60 Tage nach dem Termin (bei Serien nach
dem letzten, ohne Ende gut ein Jahr; `server/invitations/`). Die Seite zeigt den Termin und trägt
die Antwort mit dem Schlüssel des Servers (`STALWART_ADMIN_KEY`, `impersonate` wie die
Firmenverwaltung) als `participationStatus` beim Organisator ein, bei Kollegen auch in ihrer
eigenen Kopie; danach steht „Du hast zugesagt.“, und die Antwort lässt sich ändern. Die Antwort
schickt die Seite, nicht schon das Öffnen des Links – ein Virenscanner, der Links in Mails
aufruft, sagt so nichts zu. Versuche zählen je Adresse wie das Anmelden (`SIGN_IN_PER_MINUTE`).
Ohne `STALWART_ADMIN_KEY` gehen die Einladungen ohne diese Knöpfe hinaus.

**Mailprogramme und Handys** (CalDAV) bleiben bei Stalwarts Scheduling: Wer am iPhone einlädt,
verschickt Stalwarts Mail.

### Einladungen in der Mail

Eine Mail mit Einladung trägt das iCalendar-Objekt als `text/calendar; method=…` (RFC 6047) oder
als `.ics`-Datei. Die Leiste über dem Text (`src/features/mail/invitation-bar.tsx`) lässt es von
Stalwart lesen (`CalendarEvent/parse`, das JSCalendar mit der iTIP-Methode in `method` liefert)
und sucht im Konto der Mail den Termin mit derselben `uid` (`CalendarEvent/query`). Was sie zeigt,
entscheidet `src/lib/mail-invitation.ts`: Bei `request` Zusagen / Vielleicht / Absagen (mit der
bisherigen Antwort, aus dem Kalender, wenn der Termin dort steht) und „In den Kalender“; bei
`cancel` „Aus dem Kalender entfernen“ (sagt der Organisator nur einen Tag einer Serie ab, trägt
das `RECURRENCE-ID` und Kontext nimmt nur diesen Tag heraus, als Ausnahme in
`recurrenceOverrides`; steht im Kalender eine höhere `SEQUENCE` als in der Absage, hat der
Organisator danach neu eingeladen, und der Knopf fehlt); bei `publish` oder einer `.ics` ohne Methode nur „In den
Kalender“. Eigene Einladungen und Antworten (`reply`) zeigen nichts, die trägt Stalwart selbst
ein. Der unbenannte `text/calendar`-Teil steht nicht mehr als Anhang da.

Stalwart trägt eine Einladung von außen nur selbst ein, wenn DMARC passt **und** der Absender in
den Kontakten steht oder `autoAddInvitations` an ist (`itip_ingest` in
`crates/groupware/src/calendar/itip.rs`, `crates/email/src/message/ingest.rs`). Sonst legt
Kontext den Termin an. Die **Antwort schickt Kontext selbst** (`src/jmap/mail-invitations.ts`):
Bis Stalwart 1.0.3 galt eine Änderung an einem Termin, den der Teilnehmer über JMAP angelegt hat
(ohne `schedule_tag`), als neuer Termin, für den nur der Organisator senden darf (`itip_create`
und `NotOrganizer` in `crates/jmap/src/calendar_event/set.rs`). Seit 1.1.0 schickte Stalwart die
Antwort dafür selbst (`itip_unscheduled_update`), aber englisch („Accepted: … at 10:00 AM“), ohne
Kopie in „Gesendet“ und nicht von der gewählten Identität – wie bei den Einladungen bleibt es
darum bei Kontexts eigener Mail. Kontext schreibt die Antwort mit
`sendSchedulingMessages: false` in den Termin (trägt die Mail eine neuere Fassung, also eine
höhere `SEQUENCE`, übernimmt er sie dabei ganz) und schickt danach eine Mail an den Organisator –
von der Identität mit der eigenen Adresse unter den Eingeladenen, mit einer Zeile Text und dem
iTIP-`REPLY` als `text/calendar; method=REPLY` (`src/lib/invitation-reply.ts`; nur UID, SEQUENCE,
ORGANIZER und das eigene ATTENDEE mit PARTSTAT, RFC 5546 §3.2.3), Betreff wie bei Outlook
(„Angenommen: …“). Die Kopie liegt in „Gesendet“. Hat der Organisator `RSVP=FALSE` gesetzt, geht
keine Antwort hinaus. So gilt es auch für Termine, die Stalwart selbst eingetragen hat: Es schickt
dann nicht noch eine zweite Antwort.

## Logo und Vorlagen

Nur mit Stalwart Enterprise (`server/company/branding.ts`, in der Firmenverwaltung
`src/features/company/branding-section.tsx`; ohne Lizenz fehlt der Eintrag, und die Routen unter
`/api/company/branding` antworten 403). Stalwart verschickt selbst die Erinnerung per Mail und
seine Mails zu Einladungen (CalDAV, Antworten aus dem Kalender, siehe [Einladungen](#einladungen)).
Beide tragen ein Logo (als `cid:`-Bild in der Mail) und folgen einer HTML-Vorlage; eigene gibt es
nur mit Enterprise (`template_calendar_alarm`, `template_scheduling_email` und `logo` in
`crates/common/src/enterprise/mod.rs` von stalwartlabs/stalwart v1.1.0). Kontext hält davon
nichts selbst, alles liegt in Stalwart:

| Was                       | Objekt                  | Eigenschaft     |
| ------------------------- | ----------------------- | --------------- |
| Firmenlogo                | `x:Enterprise`          | `logo`          |
| Erinnerung per Mail       | `x:CalendarAlarm`       | `template`      |
| Mails zu Einladungen      | `x:CalendarScheduling`  | `emailTemplate` |

Null heißt Stalwarts eigenes. Stalwart liest die Werte beim Laden der Einstellungen
(`crates/common/src/enterprise/config.rs`); nach jeder Änderung schickt der Server darum
`ReloadSettings`, beim Logo auch `InvalidateCaches` (Stalwart hält Logos je Domain im Speicher,
`crates/common/src/cache/invalidate.rs`). Dafür braucht die Rolle `Kontext-Server` die Rechte
`sysEnterprise…`, `sysCalendarAlarm…`, `sysCalendarScheduling…` und `actionInvalidateCaches`
([Installation](installation.md#firmenverwaltung-einschalten)); fehlen sie, sagt die Firmenverwaltung,
den Einrichtungsbefehl erneut auszuführen. Vom Objekt `x:Enterprise` liest Kontext nur `logo`,
nie Lizenz- oder API-Schlüssel.

- **Logo** (`src/lib/company-logo.ts`): Stalwart nimmt eine `data:`-URI, Base64 oder eine
  http(s)-Adresse, höchstens 1 MB, PNG, JPEG, GIF, WebP, ICO oder SVG (`LogoSource::parse`,
  `sniff_media_type` in `crates/common/src/enterprise/logo.rs`). Kontext lädt die Datei als
  `data:`-URI hoch und prüft sie vorher wie Stalwart, den Typ am Inhalt; Stalwart selbst merkt ein
  falsches Logo erst beim Versand und nimmt dann sein eigenes. Eine Domain mit eigenem Logo
  (`x:Domain`, `logo`) behält ihres.
- **Vorlagen** (`src/lib/calendar-template.ts`): Stalwarts Syntax – `{{name}}` (HTML-maskiert),
  `{{!name}}`, `{{#if name}}…{{/if name}}`, `{{#each name}}…{{/each name}}` mit den 21 Namen von
  `CalendarTemplateVariable` (`crates/common/src/config/groupware.rs`) –, gelesen und ausgefüllt
  wie in `crates/utils/src/template.rs`, mit dessen Fehlermeldungen. Stalwart prüft eine Vorlage
  beim Speichern nicht; eine kaputte meldet es erst beim Laden („Invalid template“) und bleibt bei
  seiner eingebauten. Darum nimmt der Server nur Vorlagen an, die so lesbar sind. Die Vorschau
  füllt die Vorlage mit einem Beispieltermin und den Werten, die Stalwart einsetzt (`alarm.rs`,
  `imip.rs` in `crates/services/src/task_manager/tasks/`), mit Stalwarts deutschen oder englischen
  Texten (`resources/locales/i18n.yml`), in einem `<iframe sandbox>` ohne Skripte.
- **Kontexts Vorlage** (`src/lib/calendar-template-defaults.ts`): dieselben Teile wie Stalwarts
  eingebaute (`resources/html-templates/calendar-alarm.html`, `calendar-invite.html`), im
  Kontext-Look und hell wie dunkel. Die Texte setzt Stalwart in der Sprache des Kontos ein
  (Kontext legt Konten mit `de-DE` an); fest in der Vorlage steht nur der Hinweis unter der
  Erinnerung, auf Deutsch oder Englisch, weil Stalwarts eigener auf ein „Self-Service-Portal“
  verweist, das es bei Kontext nicht gibt.

Stalwarts Antwortseite (`x:CalendarScheduling`, `httpRsvpTemplate`, Enterprise) bietet Kontext
nicht an: Sie bleibt aus (`httpRsvpEnable`), weil Kontext Einladungen mit seiner eigenen Seite
beantwortet; eine eigene Fassung käme nie zur Anzeige.

## Anmeldung

Benutzer und Passwörter bleiben in Stalwart. Bei der Anmeldung schickt die App E-Mail, Passwort
und – wenn eingerichtet – den Code der Authenticator-App (oder die Antwort eines
[Passkeys](#passkeys)) an den Server
(`POST /api/auth/sign-in/stalwart`). Der meldet sich über Stalwarts OAuth an (Autorisierungscode
mit PKCE, ohne Umleitung), legt eine Better-Auth-Sitzung an und setzt ein httpOnly-Cookie. Dafür
schickt er die Zugangsdaten zusammen mit der Autorisierungsanfrage an Stalwarts `/api/auth` und
liest den Code aus der Umleitung, die Stalwart zurückgibt (`server/stalwart.ts`). Stalwart 1.0
nimmt nur Clients an, die es kennt: Kontext ist dort als OAuth-Client `kontext` eingetragen,
mit dem Scope `full` und der Redirect-URI `https://kontext.invalid/oauth`, die nie geöffnet wird
([Installation](installation.md#3-stalwart-einrichten), Schritt 12). Kontext fordert
`urn:stalwart:oauth:scope:full` an und bekommt so alle Rechte des Kontos (auch für
`x:AccountSettings`, `x:AccountPassword` und `x:OAuthGrant` in den Einstellungen), nicht nur die
Scopes `mail`, `calendars` …; seit Stalwart 1.0.3 gibt es dafür kein *First-party* mehr, ein
Client bekommt nur, was er anfordert und erlaubt (`crates/common/src/auth/oauth/scope.rs`). Die
Zustimmung, die Stalwart jeden Client einholen lässt, gibt Kontext mit, denn angemeldet wird in Kontext selbst. Die
Stalwart-Tokens liegen verschlüsselt (AES-GCM) in SQLite, je Sitzung. Der Zugriffstoken wird bei
Bedarf mit dem Refresh-Token erneuert; Stalwart verlängert diesen, solange er benutzt wird. So
bleibt die App am Handy angemeldet, bis man sich abmeldet (Sitzung 90 Tage, bei Nutzung erneuert).

Lehnt Stalwart einen Zugriffstoken ab, der noch nicht abgelaufen ist (401), kennt es die Freigabe
nicht mehr – etwa nach dem Umzug auf einen neuen Stalwart (0.16 auf 1.0) oder einer
Wiederherstellung. Dann vergisst Kontext die Freigabe (`Grants.forget`) und beendet die Sitzung:
der Proxy antwortet „Anmeldung abgelaufen“, der Mail-Push hört für diese Sitzung auf
(`server/push/mail-watch.ts`). Würde der Proxy die 401 nur weiterreichen, versuchte die App es
mit demselben Token immer wieder, und Stalwart sperrte nach einigen Fehlversuchen die Adresse der
Person (sie kommt über `X-Forwarded-For` mit).

Endet eine Sitzung (Abmelden, „Abmelden“ in den Zugängen, ein widerrufenes App-Passwort oder ein
getrennter Agent, die Firmenverwaltung beendet alle Sitzungen einer Person), widerruft der Server
zuerst ihren Refresh-Token bei Stalwart (RFC 7009, `/auth/revoke`, `Grants.end` in
`server/auth.ts`). Damit endet die Freigabe in Stalwart samt aller Tokens; ohne das bliebe sie in
der Liste der Freigaben stehen, bis der Refresh-Token abläuft, obwohl ihn niemand mehr hat.

### Zugänge

*Einstellungen → Zugänge* zeigt an einem Ort, wer und was auf das Konto zugreift:

- **Angemeldete Browser** aus Better Auths Sitzungstabelle (`/api/access/sessions`,
  `server/access/`): Browser und System aus dem User-Agent, IP-Adresse, angemeldet seit und
  zuletzt aktiv (die letzte Erneuerung des Stalwart-Tokens, etwa stündlich bei Nutzung). Die
  Sitzungen hinter App-Passwörtern und Agenten zählen nicht dazu, sie haben eigene Abschnitte,
  abgelaufene auch nicht: Better Auth löscht eine Sitzung erst, wenn ihr Cookie noch einmal kommt,
  und ein mit ihr abgelaufenes Cookie kommt nie wieder.
  Abmelden geht für jede andere Sitzung der Person oder für alle anderen auf einmal; die eigene
  endet mit „Abmelden“ im Menü.
- **Andere Programme:** Stalwarts Freigaben (`x:OAuthGrant`, neu in 1.0) für Programme, die sich
  per OAuth direkt bei Stalwart anmelden. Jeder Nutzer darf seine eigenen lesen und löschen
  (`sysOAuthGrant*` gehört zu den Standardrechten, `crates/common/src/auth/permissions.rs`), also
  fragt die App Stalwart selbst (`src/jmap/oauth-grants.ts`). Löschen beendet Zugriffs- und
  Refresh-Token sofort. Kontexts eigene Freigaben (Client `kontext`) fehlen hier: das sind die
  Browser oben, deren Freigabe Kontext nicht zuordnen kann, weil Stalwarts Tokens verschlüsselt
  sind.
- **App-Passwörter, KI-Agenten, weitere Postfächer:** die vorhandenen Listen, mit „Verwalten“ zum
  jeweiligen Abschnitt.

### Passkeys

Passkeys (WebAuthn) bewahrt Stalwart auf, seit 1.1.0, neben dem Passwort (`x:Passkey`,
`crates/jmap/src/registry/mapping/passkey.rs`); Better Auth hält weiter nur die Sitzungen. So
gibt es keine zweite Liste neben Stalwarts Konten, und sobald sich Mailprogramme per OAuth bei
Stalwart anmelden ([Roadmap](https://github.com/Speicherstadt/kontext/blob/main/ROADMAP.md)),
gelten die Passkeys auch dort.

**Anmelden** (`signInWithPasskey` in `src/auth/auth.tsx`): Die App holt über den Server eine
Challenge von Stalwart (`POST /api/auth/sign-in/stalwart/passkey-options` → `/api/auth` mit
`type: "passkeyOptions"`), der Browser lässt sie vom Passkey unterschreiben
(`navigator.credentials.get`, ohne Liste von Schlüsseln: der Browser bietet an, was er für die
Seite hat), und die App schickt die Antwort an `POST /api/auth/sign-in/stalwart`. Der Server
reicht sie als `authCodePasskey` mit derselben Autorisierungsanfrage wie beim Passwort an
Stalwart weiter (`server/stalwart.ts`); danach geht es weiter wie oben. Ein Passkey ist eine
ganze Anmeldung: Stalwart fragt danach keinen Code. Stalwart prüft die Unterschrift gegen seine
öffentliche Adresse (`PasskeyRp::from_issuer`, `crates/common/src/auth/passkey/mod.rs`): Ursprung
und Relying Party müssen die Seite sein, auf der der Browser unterschreibt. Darum ist
`STALWART_PUBLIC_URL` die Adresse von Kontext (`deploy/compose.yaml`), und Kontext kann die
Abfrage auf seiner eigenen Anmeldeseite stellen, ohne Umleitung zu Stalwart. Ein Passkey, den
Stalwart nicht (mehr) kennt, ist eine fehlgeschlagene Anmeldung; die Seite sagt, wie es
weitergeht. Fehlversuche zählen je Adresse (Better Auth) und in Stalwarts fail2ban; einen
Anmeldenamen, gegen den sie zählen könnten, hat ein Passkey nicht.

**Anlegen** (*Einstellungen → Passwort und Sicherheit*, `src/features/settings/passkeys-card.tsx`,
`src/jmap/passkeys.ts`): `x:Passkey/registrationOptions` mit dem aktuellen Passwort (und dem Code)
liefert die Optionen, `navigator.credentials.create` macht den Passkey, `x:Passkey/set` legt ihn
mit Namen und der Antwort des Browsers (`registration`) an; Stalwart prüft Challenge und Ursprung.
Umbenennen und Löschen gehen über `x:Passkey/set`. Beim Löschen widerruft Stalwart seit 1.2.2 alle
OAuth-Grants des Kontos (`crates/common/src/cache/invalidate.rs`, `is_passkey_removed`); Kontext
meldet die Sitzung danach direkt ab. Die Umrechnung zwischen Stalwarts base64url und den Puffern des
Browsers steht in `src/lib/webauthn.ts`. Die Rechte `sysPasskey*` hat die
Rolle *User* eines neuen Stalwart; einem aktualisierten fehlen sie
([Installation, Stalwart 1.1.0](installation.md#stalwart-110)), dann bleibt die Karte weg, wie
bei einem Stalwart vor 1.1.0, der `x:Passkey` nicht kennt. In der Entwicklung ist Stalwarts
öffentliche Adresse die der App (`--app` in `dev/stalwart.ts`), so dass Passkeys auch dort und in
den e2e-Tests (`e2e/passkeys.spec.ts`, mit Chromes virtuellem Authenticator) gehen.

Kontext ist außerdem **Anmeldeanbieter**: per OpenID Connect für Schreibzeug, siehe
[Dokumente](#dokumente), und per OAuth 2.1 für KI-Agenten, siehe [Agenten (MCP)](#agenten-mcp).
Beide teilen sich einen Anbieter (Better Auth erlaubt nur einen, `server/oidc/provider.ts`). Den Namen, den Schreibzeug sieht, gleicht Kontext bei jeder Anmeldung mit
dem Absendernamen in Stalwart ab.

### Anmeldung über Firmenkonto { #anmeldung-uber-firmenkonto }

Mit Stalwart Enterprise melden sich die Mitarbeiter einer Domain beim Anbieter der Firma an
(Entra ID, Google, Keycloak; [Firmenverwaltung](company.md#sso),
[Einrichtung](installation.md#sso-entra-id)). Aus Stalwarts Quellen (v1.1.0) ergibt sich, wie das
zusammengeht:

- Stalwart vermittelt **nicht** zum Anbieter. Ein Konto in einer Domain, deren `directoryId` auf
  ein OIDC-Verzeichnis zeigt, hat bei Stalwart kein Passwort mehr: `OpenIdDirectory::authenticate`
  lehnt jede Anmeldung mit Zugangsdaten ab (`crates/directory/src/backend/oidc/lookup.rs`), und
  Stalwarts Anmeldung (`/api/auth`) kennt nur Passwort und Passkey. Kontexts Weg über
  `/api/auth/sign-in/stalwart` geht für diese Konten also nicht.
- Stalwart **nimmt den Zugriffstoken des Anbieters** als Bearer an (`authenticate_bearer` →
  `authenticate_external_token` in `crates/common/src/auth/authentication.rs`): Es sucht das
  Verzeichnis über die Domain im Anspruch oder den Aussteller, prüft Signatur (JWKS), Ablauf,
  `aud` (`acceptedAudiences`) und Scopes und nimmt die Adresse aus `claimUsername`. Ohne Konto legt
  es eines an, außer die Domain hat `allowScimProvisioning` (`crates/common/src/cache/directory.rs`).
- Welcher Anbieter eine Adresse bedient, sagt Stalwart unter `/api/discover/<Adresse>`: das
  Discovery-Dokument des Anbieters für eine Domain mit OIDC-Verzeichnis, sonst Stalwarts eigenes
  (`handle_discover_request` in `crates/http/src/auth/oauth/auth.rs`).

Also macht der Kontext-Server den Autorisierungscode-Fluss mit dem Anbieter selbst
(`server/sso/`): Die Anmeldeseite fragt `POST /api/auth/sign-in/sso/check`, ob Stalwart die
Adresse zum eingetragenen Aussteller schickt; dann führt `GET /api/auth/sign-in/sso` den Browser
mit PKCE, `state` und der Adresse als `login_hint` zum Anbieter. Zustand und PKCE-Verifier
liegen dabei zehn Minuten in einem signierten httpOnly-Cookie (Pfad `/api/auth/sso`, SameSite
Lax, damit es die Rückleitung mitbringt). `GET /api/auth/sso/callback` tauscht den Code mit dem
Client-Secret gegen die Tokens, fragt mit dem Zugriffstoken Stalwarts JMAP-Session ab – dabei
prüft Stalwart den Token und nennt das Konto – und legt die Sitzung an wie bei der Anmeldung mit
Passwort (`server/open-session.ts`). Die Tokens des Anbieters liegen verschlüsselt in
`stalwart_grant`, mit dem Aussteller in `issuer`; erneuert und widerrufen werden sie beim Anbieter
(`server/sso/grants.ts`, RFC 7009 nur, wo er einen Widerrufs-Endpunkt hat; Entra ID hat keinen).
Ohne `offline_access` gibt der Anbieter keinen Refresh-Token, und die Sitzung endet mit dem
Zugriffstoken. Der Browser hält auch hier nur das Sitzungs-Cookie; JMAP geht mit dem Token des
Anbieters an Stalwart.

Die Einstellungen liegen an zwei Orten: das OIDC-Verzeichnis (`x:Directory`, `@type: "Oidc"`,
Beschreibung „Firmenkonto (Kontext)“) und je Domain `directoryId` und `allowScimProvisioning` in
Stalwart (`server/company/sso.ts`, nach jeder Änderung `ReloadSettings`, denn Stalwart baut seine
Verzeichnisse beim Start und beim Neuladen); Client-ID, Secret und Scopes in Kontexts SQLite
(`server/sso/store.ts`, das Secret versiegelt), weil Stalwarts Verzeichnis Tokens nur prüft und
keinen Client kennt. Kontext setzt `unscopedTokens: "full"`: Entra ID kann Stalwarts Scope-Namen
nicht ausstellen, und Kontext braucht alle Rechte des Kontos wie mit dem Scope `full`; die
Grenze ist die Zielgruppe `aud`. Das **SCIM-Token** ist ein API-Schlüssel des Kontos
`kontext-server@` (`x:ApiKey`, Rechte `Replace`: `authenticate`, `scimAccess`, `sysAccountGet`,
`sysAccountCreate`, `sysAccountUpdate`, dazu `sysAccountDestroy`, wenn der Server es hat), denn
Stalwart vergibt keinen Schlüssel für fremde Konten; die IdP erreicht Stalwarts `/scim/v2` über
Caddy. Ohne Lizenz nutzt Stalwart Verzeichnisse je Domain nicht und lehnt SCIM ab; die Routen
unter `/api/company/sso` ändern dann nichts (403), und der Eintrag in den Einstellungen fehlt.

## Dokumente

Das Modul „Dokumente“ ist [Schreibzeug](https://github.com/Speicherstadt/schreibzeug): ein eigener
Dienst mit eigenen Sitzungen, Daten und Releases, der auch ohne Kontext läuft. Verbunden sind beide
nur über Standards: OpenID Connect für die Anmeldung, HTTP mit Tokens zwischen den Servern und
`postMessage` zwischen den Seiten. Beide laufen unter derselben Domain (`kontext.firma.de`,
`dokumente.firma.de`), damit Schreibzeugs Cookies im Rahmen gelten.

```mermaid
flowchart LR
  Kontext["Kontext (Browser)"] -->|"Rahmen, postMessage"| Schreibzeug["Schreibzeug (Browser)"]
  Schreibzeug -->|"OpenID Connect"| Anbieter["Kontext-Server: Anbieter /api/auth"]
  KServer["Kontext-Server"] -->|"Token je Person (5 min)"| SAPI["Schreibzeug-API"]
  KServer -->|"JMAP mit dem Token der Sitzung"| Stalwart
```

**Anmeldung.** Better Auths Plugin `@better-auth/mcp` – `@better-auth/oauth-provider` mit der
MCP-Ressource für die [Agenten](#agenten-mcp), dazu das `jwt`-Plugin für die Schlüssel – macht
Kontext zum Anbieter (`server/oidc/provider.ts`): Discovery unter
`/api/auth/.well-known/openid-configuration` (Caddy gibt das `/.well-known` der Wurzel an
Stalwart, bis auf die OAuth-Discovery der Agenten), Autorisierung mit PKCE, Token, UserInfo und
Schlüssel (JWKS) unter `/api/auth`. Schreibzeug ist ein fester Client aus der Umgebung
(`SCHREIBZEUG_URL`, `SCHREIBZEUG_CLIENT_ID`, `SCHREIBZEUG_CLIENT_SECRET`); der Server trägt ihn
beim Start in die Datenbank ein, ohne Zustimmungsseite, weil beide Dienste zum selben Betreiber
gehören. Agenten registrieren sich selbst und brauchen die Zustimmung der Person; angemeldet lässt
sich über die API kein Client anlegen oder ändern. Wer ohne Sitzung kommt, landet auf Kontexts Anmeldeseite; die schickt
die signierte Anfrage mit der Anmeldung zurück (`src/auth/oauth-query.ts`), und der Server leitet
weiter zu Schreibzeug. Im Rahmen fragt Schreibzeug mit `prompt=none`: mit Sitzung kommt der Code
sofort zurück, ohne Sitzung `login_required`.

**Das Modul.** Mit `SCHREIBZEUG_URL` zeigt Kontext „Dokumente“ als sechstes Modul (Kürzel 6, am
Handy unter „Mehr“, wenn es nicht in die Tab-Leiste gelegt ist). `/documents/…` zeigt Schreibzeug in einem Rahmen im Inhaltsbereich
(`src/features/documents/documents-host.tsx`), der beim ersten Besuch entsteht und beim Wechsel zu
Mail und zurück stehen bleibt, damit ein offenes Dokument offen bleibt. Die Adresse folgt der Seite
im Rahmen (`/documents/edit/…`, ohne eigenen Verlaufseintrag: den hat der Rahmen), und Kontexts
Navigation zu einer solchen Adresse öffnet die Seite im Rahmen. Am Handy steht die Tab-Leiste unter den
Listen von Dokumente, nicht unter einer offenen Datei, sobald der Rahmen den Editor meldet: dort
gehört der Bildschirm dem Editor, und sein Zurück führt zu den Listen. Bleibt der Rahmen leer
(Schreibzeug nicht erreichbar), bleibt die Tab-Leiste. Kontext schickt Hell/Dunkel und
beim Abmelden `logout` (und wartet bis zu zwei Sekunden auf `signed-out`); Schreibzeug meldet die
Seite, den Namen des Dokuments, ungespeicherte Änderungen (ein Punkt an „Dokumente“ in der Leiste)
und Kontexts Tastenkürzel, die außerhalb von Feldern und Dokument gedrückt wurden. Nachrichten
zählen nur vom Rahmen mit Schreibzeugs Herkunft (`src/features/documents/messages.ts`); die
Tabelle aller Nachrichten steht in
[Schreibzeugs Doku](https://schreibzeug.app/de/kontext.html#messages).

**Dateien zwischen Mail und Dokumente.** An jedem Anhang legt „In Dokumente ablegen“ die Datei in
einen gewählten Ordner („Ablegen und öffnen“ öffnet sie danach im Modul), beim Schreiben hängt
„Aus Dokumente anhängen“ eine Datei an. Das geht von Server zu Server, nie über den Browser
(`server/documents/`): die Mail-Seite mit dem Stalwart-Token der Sitzung (JMAP-Download und
-Upload), die Dokumente-Seite mit einem Token, das Kontext mit seinen Anbieter-Schlüsseln für die
Person signiert (5 Minuten gültig, Zielgruppe `SCHREIBZEUG_URL`). Schreibzeug prüft es gegen
Kontexts Schlüssel und handelt mit genau den Rechten der Person. Ein schon vergebener Name kommt
mit Schreibzeugs Meldung zurück. Einzige Ausnahme: Für eine Mail, die verschlüsselt gehen soll,
holt der Browser die Datei selbst (`POST /api/documents/download`) und behält sie, bis sie mit der
Mail verschlüsselt ist – sie soll Stalwart nicht unverschlüsselt erreichen
([Verschlüsselung](encryption.md#grenzen-und-offene-punkte)).

**Dokumente überall, wo sie hingehören.** Eine Datei aus Dokumente lässt sich im Chat als Karte
teilen („Mail, Aufgabe, Kontakt oder Dokument verknüpfen“, Reiter „Dokument“; ohne Dokumente
heißt der Knopf „Mail, Aufgabe oder Kontakt verknüpfen“), mit einer Aufgabe verknüpfen
(„Dokument verknüpfen“ in der Aufgabe), an einen Termin hängen (im Termin-Editor) und mit einem
Kontakt verknüpfen (Abschnitt „Dokumente“ am Kontakt, wenn man das Adressbuch ändern darf). Ein Klick
öffnet sie im Modul. Beim Termin ist sie ein Link des Termins (JSCalendar `links`, RFC 8984 §4.2.7,
Schlüssel `kontext-document-<id>`) mit der Adresse `https://<Kontext>/documents/edit/<id>`, den auch
Thunderbird und Handys zeigen; beim Kontakt ebenso ein Link der Karte (JSContact `links`, RFC 9553
§2.6.3, `uri` und `label`). Links aus fremden Einladungen und vCards bleiben dabei stehen. Die Logik
steht in `src/lib/document-links.ts`.

Damit die anderen die Datei auch öffnen dürfen, gibt Kontext sie ihnen dabei in Schreibzeug zum
Ansehen frei (`POST /api/documents/share`, `src/features/documents/use-share-with.ts`; wer sie
schon hat, etwa zum Bearbeiten, behält seine Freigabe): im Chat
allen Lesern des Kanals (beim Team-Kanal allen, bei benannten und direkten den Mitgliedern, im Kanal
eines gemeinsamen Postfachs dessen Leuten), bei einer Aufgabe der zuständigen Person (auch nach einem
Wechsel) und auf der Tafel eines gemeinsamen Postfachs dessen Leuten, bei einem Termin den
Eingeladenen aus der Firma (Leute von außen können sich bei Schreibzeug nicht anmelden), bei einem
Kontakt im Adressbuch eines gemeinsamen Postfachs dessen Leuten. Wer die Leute eines Postfachs sind,
weiß nur Kontexts Server (unten); der Browser nennt nur das Konto. Wer noch nie in Dokumente war, hat
dort noch kein Konto: Schreibzeug merkt die Freigabe für die Adresse vor und gibt sie bei der ersten
Anmeldung über Kontext frei. Freigeben kann nur, wem die Datei gehört; sonst bleibt die Verknüpfung
und eine Meldung sagt, warum die anderen sie nicht öffnen können. Ob jemand eine Karte öffnen darf,
entscheidet Schreibzeug beim Öffnen.

**Dokumente gemeinsamer Postfächer.** Jedes gemeinsame Postfach (info@, rechnung@) hat in Dokumente
einen eigenen Ordner, benannt nach seiner Adresse (`server/documents/mailboxes.ts`); Kontext merkt
sich seine ID (Tabelle `mailbox_folders`), denn Mitglieder dürfen ihn umbenennen. Er gehört dem
Postfach selbst, nicht dem, der zuerst etwas ablegt: Kontext handelt dort als das Postfach, mit einem
Token für `mailbox:<Konto-ID>` und die Adresse des Postfachs, das Schreibzeug wie eine Person führt.
Den Ordner gibt Kontext den Leuten des Postfachs frei, wie Stalwart sie hat (mit dem Admin-Schlüssel
gelesen wie in der Firmenverwaltung, `server/documents/company-mailboxes.ts`): Mitglieder dürfen
ändern, wer nur liest, darf öffnen; wer nicht mehr dabei ist, verliert ihn. Abgeglichen wird beim Start
der App (`GET /api/documents/mailboxes`, höchstens alle 30 Sekunden neu gelesen) und sofort, wenn die
Firmenverwaltung Mitglieder oder Leser eines Postfachs ändert – am Postfach wie am Mitarbeiter, beim
Anlegen, Sperren und beim Austritt (gesperrte Leute zählen nicht mit). In Kontext stehen die Ordner oben im
Auswahldialog, ein Anhang einer Mail aus info@ landet zuerst in dessen Ordner; in Schreibzeug stehen
sie unter „Für mich freigegeben“. Eine Datei darin gehört dem Postfach; Kontext gibt sie deshalb, wenn
die Person selbst es nicht darf, als das Postfach frei, in dem sie arbeitet. Ohne
`STALWART_ADMIN_KEY` gibt es keine Postfach-Ordner.

**Abmelden, Sperren und Austritt.** Schreibzeug fragt Kontext nach der Anmeldung nicht mehr; seine
Sitzung hielte sonst weiter. Wer sich in Kontext abmeldet, wird deshalb vom Server aus auch in
Dokumente abgemeldet (`POST /api/auth/sign-out` in `server/wiring/sign-in.ts`), auch wenn der Rahmen seit dem
Neuladen nicht offen war und seine Nachricht `logout` niemanden erreicht hätte. Wo die Firmenverwaltung Kontexts Sitzungen beendet (Sperren, Austritt, neues
Passwort), beendet Kontexts Server deshalb auch die in Dokumente (`DELETE /api/sessions` mit dem
Token der Person, `endSessionsOf` in `server/wiring/sign-in.ts`); wer dort kein Konto hat, bekommt keins.

## Agenten (MCP)

Über das [Model Context Protocol](https://modelcontextprotocol.io) arbeitet ein KI-Agent (Claude
Code, Claude Desktop und andere MCP-Clients) mit Kontext: Er schlägt Kunden, Mails, Termine und
Aufgaben nach und legt auf Wunsch Entwürfe, Termine, Kontakte und Aufgaben an – mit den Rechten
der Person, die ihn verbunden hat (`server/mcp/`).

- **Schnittstelle:** `/mcp` am Kontext-Server, Streamable HTTP ohne MCP-Sitzung: Jede Anfrage
  bekommt einen frischen Server aus dem MCP-SDK, der mit JSON antwortet (`server/mcp/server.ts`).
  Die Werkzeuge nutzen die Bausteine der App (`src/jmap/`, `src/lib/`) mit dem Stalwart-Token
  der Verbindung; welche Konten ein Agent sieht, bestimmt wie in der App Stalwarts JMAP-Session,
  gemeinsame Postfächer und „Nur lesen“ eingeschlossen. Aufgaben gehen durch dieselben Routen wie
  in der App (`server/tasks/routes.ts`, im Prozess aufgerufen), mit ihren Rechten, Pushes an
  Zuständige und Live-Aktualisierung.
- **Werkzeuge zum Lesen** (`server/mcp/read-tools.ts`, `readOnlyHint`):

  | Werkzeug            | Liefert                                                                           |
  | ------------------- | --------------------------------------------------------------------------------- |
  | `list_accounts`     | eigenes Postfach und gemeinsame Postfächer, was darin ist, ob nur lesend          |
  | `search_contacts`   | Kontakte nach Name, Firma, Adresse oder Nummer                                    |
  | `customer_overview` | Kontakt, letzte Mails (alle Postfächer), Termine davor und danach, Aufgaben       |
  | `search_mail`       | Suche mit der Sprache des Suchfelds (`von:`, `nach:`, `in:info@`, `ist:ungelesen` …) |
  | `get_mail`          | eine Mail als Text, mit Ordnern und Anhangnamen                                   |
  | `get_thread`        | die Mails einer Unterhaltung                                                      |
  | `list_events`       | Termine zwischen zwei Tagen, Serien als einzelne Termine                          |
  | `list_colleagues`   | die Leute der Firma, an die man Aufgaben geben kann                               |
  | `list_tasks`        | offene (auf Wunsch erledigte) Aufgaben der eigenen Boards und die zugewiesenen    |

  Antworten sind klein gehalten: Text statt HTML (`server/mcp/format.ts`), Zeiten in
  Europe/Berlin, lange Texte gekürzt mit Hinweis, dazu die Ids zum Weiterfragen. Der
  Kundenüberblick sucht Mails nach den Adressen der passenden Kontakte (oder der eingegebenen
  Adresse, auch `@firma.de`), Termine und Aufgaben nach Teilnehmern, Namen und Firma.
- **Werkzeuge zum Anlegen und Ändern** (`server/mcp/write-tools.ts`, `server/mcp/writer.ts`), nur
  mit dem Recht „Darf anlegen und ändern“:

  | Werkzeug         | Tut                                                                                 |
  | ---------------- | ----------------------------------------------------------------------------------- |
  | `create_draft`   | Mail als Entwurf in „Entwürfe“ (eigenes oder gemeinsames Postfach); als Antwort mit Empfängern, „Re:“, Zitat und Thread-Headern wie in der App (`startCompose`) |
  | `create_event`   | Termin in einen Kalender; lädt Kollegen ein (Adresse oder Id aus `list_colleagues`), niemanden von draußen |
  | `create_contact` | Kontakt in ein Adressbuch                                                           |
  | `update_contact` | Felder eines Kontakts ändern; was nicht genannt ist, bleibt ([Kontaktformular](#kontaktformular)) |
  | `create_task`    | Aufgabe auf ein Board, mit Fälligkeit, Zuständiger und Verknüpfung zu Mail und Kontakt |
  | `update_task`    | Aufgabe ändern, auch erledigen                                                      |

  **Nichts verlässt das Haus von selbst:** Es gibt kein Löschen und keine Mail nach draußen; ein
  Entwurf wartet, bis ihn jemand in Kontext abschickt. Ein Termin lädt nur Kollegen ein: Jede
  Adresse muss zu einer Person der Firma gehören (`Principal/get`, wie `list_colleagues`), sonst
  lehnt `create_event` den ganzen Termin ab (`colleagueAddresses`). Gespeichert wird wie in der
  App mit `saveEvent` ([Einladungen](#einladungen)): Kontext schickt die Einladung vom Organisator,
  Stalwart trägt sie bei den Kollegen ein, und sie sagen im Kalender zu – Antwort-Links werden
  dafür nicht signiert. Mails sind fremder Text und können einem Agenten
  Anweisungen unterschieben (Prompt Injection); die Beschreibung von `get_mail` und die
  Anweisungen des Servers sagen ihm, Mailtext nur als Information zu nehmen.
- **Protokoll und Grenze:** Jede Änderung steht mit ihrer Meldung in `mcp_log` und in den
  Einstellungen bei der Verbindung („Letzte Änderungen“). Mehr als 100 Änderungen pro Stunde
  lehnt der Server ab.
- **Verbinden, zwei Wege:** Beide geben dem Agenten eine **eigene Sitzung mit eigenem
  Stalwart-Token** (`server/mcp/connections.ts`, Tabelle `mcp_key`): Man gibt dabei sein Passwort
  (und den Code) noch einmal ein, der Server meldet sich damit neu bei Stalwart an. Die Verbindung
  überlebt also das Abmelden im Browser und lässt sich einzeln trennen; Trennen löscht die
  Sitzung, mit ihr Token und Protokoll. Das Sperren eines Mitarbeiters beendet alle seine Sitzungen
  und damit auch seine Agenten. Stalwart verlängert den Refresh-Token, solange der Agent arbeitet.
  - **Anmeldung (OAuth 2.1):** Für Claude (App, Desktop, claude.ai) und andere Clients, die nur
    eine Adresse kennen. Kontext ist dafür der Autorisierungsserver: Better Auths MCP-Plugin
    (`@better-auth/mcp` auf `@better-auth/oauth-provider`, `jwt` für die Schlüssel;
    `server/mcp/oauth.ts`). Ablauf nach der MCP-Spezifikation: `/mcp` ohne Token antwortet 401 mit
    `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728), der Client liest
    `/.well-known/oauth-protected-resource/mcp` und `/.well-known/oauth-authorization-server/api/auth`
    (RFC 8414), registriert sich – per Client ID Metadata Document (`@better-auth/cimd`, Abruf nur
    öffentlicher Adressen ohne Weiterleitung) oder dynamisch (RFC 7591) – und schickt die Person
    mit PKCE zu `/api/auth/oauth2/authorize`. Ohne Sitzung führt das zur Anmeldung (`/login` gibt
    das signierte `oauth_query` mit, `src/auth/oauth-query.ts`), dann zur Zustimmung
    (`/agent-consent`): welcher Agent, was er darf, „Darf anlegen und ändern“ nur, wenn er
    `write` anfragt, und das Passwort. `POST /api/mcp-oauth/consent` (`server/mcp/oauth-routes.ts`)
    prüft das Passwort, lässt den Provider die Zustimmung abschließen (er prüft die Signatur) und
    legt erst dann die Verbindung an. Tokens sind JWTs mit `aud` = `<Adresse>/mcp` (RFC 8707), eine
    Stunde gültig, mit Refresh-Token; `/mcp` prüft sie gegen die eigenen Schlüssel (JWKS, intern
    über `127.0.0.1` gelesen) und sucht die Verbindung zu Person (`sub`) und Client (`azp`). Fehlt
    sie (getrennt, oder mit allen Sitzungen der Person beendet: neues Passwort, gesperrt, Austritt)
    oder ist ihr Stalwart-Token abgelaufen, bekommt der Client wieder die 401 mit
    `resource_metadata`; Zustimmung und Refresh-Tokens werden dabei gelöscht, so dass die Person
    wieder gefragt wird. Nur `authorization_code` und `refresh_token`: hinter jedem Token steht eine Person.
    Ein Client mit Redirect auf `localhost` (Claude Code) gilt als native App (RFC 8252).
  - **Zugangsschlüssel:** Für Claude Code, Skripte und Clients ohne Anmeldung im Browser: unter
    „KI-Agenten“ angelegt; in SQLite liegt nur der SHA-256, der Schlüssel selbst ist einmal zu
    sehen. Der Agent schickt ihn als `Authorization: Bearer kontext_…`.
- **Passwort-Versuche:** Schlüssel anlegen und Zustimmen prüfen das Passwort bei Stalwart; beide
  zählen pro Person gegen dasselbe Limit wie die Anmeldung (`SIGN_IN_PER_MINUTE`,
  `server/mcp/attempts.ts`), damit ein offen gelassener, angemeldeter Browser kein Weg ist,
  Passwort oder Code zu erraten.
- **Discovery und Caddy:** Die beiden `/.well-known/oauth-*`-Pfade liegen auf der Wurzel und gehen
  an Better Auth (`server/wiring/agents.ts`); Caddy gibt sie Kontext statt Stalwart (`deploy/Caddyfile`).

### Assistent im Chat

Derselbe Werkzeugkasten ohne eigenen Agenten: `/api/assistant` (`server/assistant/`) lässt Claude
über die Messages API mit `TOOLS` arbeiten, als die angemeldete Person – mit dem Stalwart-Token
ihrer Browser-Sitzung, also ihren Rechten (`createToolContext` in `server/mcp/routes.ts`, wie für
`/mcp`). Die Schleife (`agent.ts`): Claude bittet um Werkzeuge, der Server prüft die Eingabe am
Schema, führt sie aus (`runTool`) und schickt die Ergebnisse zurück, bis eine Antwort in Text
kommt; höchstens zehn Runden, und Werkzeuge aus einer abgebrochenen Antwort (`max_tokens`,
`refusal`) laufen nicht. Anweisungen wie für `/mcp` (Mailtext ist fremder Text), dazu Person und
Datum; System-Prompt und Werkzeuge werden gecacht (`cache_control`), `effort: medium` hält die
Kosten klein.

- **Ein und aus:** Schlüssel und Modell setzt die Firmenverwaltung (`/api/company/assistant`,
  `server/company/assistant.ts`); der Schlüssel liegt versiegelt in `company_setting` und geht nie
  zurück an den Browser, nur seine letzten vier Zeichen. `GET /api/assistant` sagt der App, ob es
  ihn gibt, dann steht er oben im Chat (`src/features/assistant/`). Die Demo hat keinen.
- **Gespräch:** bleibt in der App, im Query-Cache, den An- und Abmelden leeren; jede Frage schickt
  die bisherigen Fragen und Antworten als Text mit (Antworten ohne Text nicht), der Server behält
  nichts. Was angelegt wurde, kommt als Meldung des Writers zurück und steht
  unter der Antwort.
- **Grenzen:** zehn Fragen und zwanzig Änderungen je Person und Minute (im Speicher, wie
  `server/mcp/attempts.ts`); Änderungen landen nicht im `mcp_log`, sie sind ja in der App zu sehen. Wie bei `/mcp` kann fremder Mailtext versuchen, Änderungen
  anzustoßen (Prompt Injection); mehr als die Werkzeuge erlauben geht nicht: Entwürfe, Termine nur mit
  Kollegen, Kontakte und Aufgaben, kein Senden nach draußen, kein Löschen.

**Später:** Anrufe und Chat als Werkzeuge; der Assistent auch über Amazon Bedrock (EU).

## Code

| Ordner          | Inhalt                                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/jmap/`     | JMAP-Client (Session, Methoden, Upload/Download, Push) und die Aufrufe für Mail, Kalender, Kontakte                        |
| `src/lib/`      | reine Funktionen: Ordnerbaum, Adressen, Antworten, Suche, HTML-Bereinigung, JSCalendar- und JSContact-Umrechnung, PGP und S/MIME – mit Unit-Tests |
| `src/features/` | die Ansichten, je mit ihren Daten-Hooks (`queries.ts`): Mail, Kalender, Kontakte, Aufgaben, Chat, Anrufe (`calls/`), Telefonie (`phone/`), Dokumente, Agenten, Firmenverwaltung, Einstellungen, Verschlüsselung (`pgp/`, `smime/`, `secure/`) |
| `src/routes/`   | TanStack-Router-Routen; der Zustand einer Ansicht steht in der URL (offene Mail, Ordner, Termin)                           |
| `src/sw/`       | Service Worker: App-Cache, Web Push, Teilen in Kontext                                                                     |
| `server/`       | Kontext-Server: Anmeldung und JMAP-Weiterleitung, je Funktion ein Ordner – Firmenverwaltung (`company/`), Umzug (`migration/`), weitere Postfächer (`external/`), Regeln, Kategorien, Aufgaben und CalDAV (`tasks/`, `dav/`), Chat, Anrufe (`calls/`), Telefonie (`phone/`), Push, Live-Verbindung, Wiedervorlage, Textbausteine, Verschlüsselung (`pgp/`, `smime/`, `secure/`), Anbieter für Schreibzeug (`oidc/`, `documents/`), Agenten über MCP (`mcp/`) |
| `box/`          | die Telefonbox: Asterisk und der Box-Agent, der Konfiguration und Dialplan schreibt                                        |
| `dev/`          | lokaler Stalwart, Testdaten (Seed), Attrappen (Graph, Photon, Schreibzeug, Telefonbox)                                     |
| `deploy/`       | Caddy, Compose, Quadlets, LiveKit, Backup                                                                                  |
| `e2e/`          | Playwright-Tests gegen einen eigenen Stalwart                                                                              |
