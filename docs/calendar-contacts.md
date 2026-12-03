---
description: >-
  Kalender und Kontakte für das Team auf dem eigenen Server: geteilte Kalender, Einladungen,
  Verfügbarkeit wie in Outlook, Videobesprechung am Termin, Kontakte mit letzten Mails und
  Terminen, Gruppen, vCard, CalDAV und CardDAV für Handy und Thunderbird.
---

# Kalender und Kontakte

Kalender und Adressbücher liegen in Stalwart und sprechen JMAP, CalDAV und CardDAV: Was in
Kontext steht, steht auch am iPhone, unter Android (DAVx⁵) und in Thunderbird.

![Kalender in der Wochenansicht mit Baubesprechung, Wartungstermin und Monatsübersicht](screenshots/calendar.png)

## Kalender

- **Tag, Woche, Arbeitswoche, Monat und Liste**; Termine per Ziehen verschieben, wiederkehrende Termine ändern
  oder löschen: „Nur dieser Termin“, **„Dieser und alle folgenden“** oder „Alle Termine der
  Serie“. Ab einem Termin endet die bisherige Serie davor, und ab dort beginnt eine neue mit den
  Änderungen – wie bei Google und Outlook. [Mehr](architecture.md#wiederkehrende-termine)
- **Arbeitswoche und Arbeitszeiten:** Die Arbeitswoche zeigt Montag bis Freitag ohne das
  Wochenende; die gewählte Ansicht steht in der Adresse und bleibt beim Blättern und Neuladen.
  Unter *Einstellungen → Darstellung → Arbeitszeiten* pflegt jede Person ihre Arbeitszeiten
  (Wochentage, auch mehrere Zeitblöcke pro Tag, sowie die Zeitzone) im Konto auf dem Server
  (`x:CalendarSettings`). Kollegen sehen Zeiten außerhalb als „Außerhalb der Arbeitszeit“, und
  „Wer hat Zeit?“ schlägt dort keine Termine vor. Tag und Woche im Kalender richten ihren
  sichtbaren Bereich automatisch nach den gespeicherten Arbeitszeiten aus (ohne Angabe 7 bis 18
  Uhr). Am Handy gibt es keine Arbeitswoche, es zeigt einen Tag mit der Wochenleiste darüber.

  ![Termin einer Serie bearbeiten mit „Dieser und alle folgenden“](screenshots/series-following.png)

- **Termine suchen:** Das Feld „Termine suchen“ oben (am Handy hinter der Lupe) findet Termine
  nach Titel, Ort, Beschreibung und Teilnehmern („Hoffmann“), vergangene wie kommende, in den
  eingeblendeten Kalendern; die kommenden stehen oben. Eine Serie erscheint einmal. Ein Treffer
  öffnet den Termin an seinem Tag. [Mehr](architecture.md#termine-und-aufgaben-suchen)
- **Einladungen in der Mail:** Kommt eine Einladung per Mail – aus Outlook, Google, Apple oder von
  Kollegen –, steht über dem Text, was, wann und wo, ob der Termin schon im Kalender steht und
  was man geantwortet hat, dazu **Zusagen**, **Vielleicht**, **Absagen** und **In den Kalender**.
  Die Antwort geht an den Organisator, der Termin landet im Kalender; sagt der Organisator ab,
  nimmt „Aus dem Kalender entfernen“ ihn heraus. [Mehr](architecture.md#einladungen-in-der-mail)

  ![Einladung von Petra Keller in der Mail mit Zusagen, Vielleicht, Absagen und In den Kalender](screenshots/mail-invitation.png)

- **Einladungen** mit Zusage und Absage; die Glocke zeigt, was noch auf Antwort wartet, und die
  Termine des Tages.
- **Räume und Geräte buchen:** Hat die Firmenverwaltung Räume oder Geräte angelegt, erscheint im
  Termin das Feld „Raum oder Gerät“. Die Verfügbarkeit zeigt direkt, wann der Raum frei ist;
  Stalwart sagt automatisch zu oder lehnt eine Doppelbuchung ab, und die Antwort steht wie bei
  Personen am Termin. Verwalter sehen die Kalender ihrer Räume direkt in der Kalenderliste.
- **Erinnerung je Termin:** von „Zu Beginn“ bis „1 Woche vorher“, ganztägige Termine morgens am
  Tag oder an Tagen davor; als **Hinweis** auf den Geräten oder als **Mail**. Beides kommt auch,
  wenn Kontext zu ist: die Mail verschickt Stalwart, den Hinweis bringt der Kontext-Server als
  Push (wo Benachrichtigungen an sind). Neue Termine erinnern wie bisher 15 Minuten vorher per
  Hinweis. [Mehr](architecture.md#erinnerungen-an-termine)

  ![Neuer Termin mit Erinnerung einen Tag vorher per Mail](screenshots/event-reminder.png)
- **Name und Farbe:** In *Kalender verwalten* öffnet der Stift neben einem eigenen Kalender
  seinen Namen und seine Farbe (sieben zur Wahl). [Mehr](architecture.md#adressbucher-und-kalender-teilen)
- **Erinnerung je Kalender:** In *Kalender verwalten* öffnet die Glocke neben einem Kalender die
  Erinnerung, die neue Termine in ihm bekommen, getrennt für Termine mit Uhrzeit und ganztägige.
  Etwa „Baustellen“: einen Tag vorher per Mail. Der neue Termin übernimmt sie ins Formular, man
  kann sie dort noch ändern. Die Einstellung gilt für einen selbst und liegt in Stalwart am
  Kalender (`defaultAlertsWithTime`, `defaultAlertsWithoutTime`); in einem geteilten Kalender
  gilt, solange man keine eigene setzt, die der Person, der er gehört. Ohne Einstellung bleibt es bei 15 Minuten vorher, ganztägig bei
  keiner.

  ![Erinnerung für „Mein Kalender“: 30 Minuten vorher, ganztägig einen Tag vorher per Mail](screenshots/calendar-default-reminder.png)

- **Termin duplizieren:** Am Termin öffnet „Duplizieren“ den Editor mit einer Kopie: gleicher
  Titel, Ort, Videobesprechung, Teilnehmer, Notizen, Erinnerung, „Anzeigen als“, Kalender,
  Dokumente und Dauer – etwa für den zweiten Termin auf der Baustelle. Das Datum ist zunächst das
  des Originals; wer den Beginn ändert, nimmt das Ende mit. Gespeichert wird ein neuer Termin, die
  Teilnehmer bekommen also eine Einladung wie bei jedem neuen. Von einer Serie kopiert Kontext
  nur den einen Termin, ohne Wiederholung (sie lässt sich im Editor neu wählen); die Kopie hat
  nichts mehr mit der Serie zu tun. Duplizieren geht auch bei Terminen, die man nur lesen darf
  (etwa eine Einladung), dann landet die Kopie im eigenen Kalender.

  ![Termin „Baubesprechung Hoffmann“ als Kopie im Editor](screenshots/event-duplicate.png)

- **Aufgabe zum Termin:** im Termin legt „Aufgabe zum Termin“ eine Aufgabe an, die mit ihm
  verknüpft ist – von der Aufgabe kommt man mit einem Klick zurück zum Termin
  ([Aufgaben](tasks.md)).

- **Beginn verschieben:** Wer Datum oder Uhrzeit des Beginns ändert, nimmt das Ende mit; die
  Dauer bleibt, wie bei Google und Apple.
- **Einladungen im Kontext-Look:** Kontext verschickt sie selbst, im Namen des Organisators, mit
  Zeit samt Zeitzone, Ort, Videobesprechung, Teilnehmern und den Knöpfen Ja / Nein / Vielleicht.
  Ein Klick genügt, auch für Kunden ohne Konto; Gmail, Outlook und Apple zeigen außerdem ihre
  eigenen Knöpfe. Änderungen und Absagen gehen genauso hinaus. [Mehr](architecture.md#einladungen)
- **Als info@ einladen:** Ein Termin im Kalender eines gemeinsamen Postfachs (info@, rechnung@)
  lädt als das Postfach ein: info@ ist der Organisator, die Einladung geht von info@ hinaus und
  liegt in dessen „Gesendet“, und die Antworten kommen an info@ zurück – an alle, die das Postfach
  betreuen, nicht an den Kollegen, der ihn eingetragen hat. [Mehr](architecture.md#einladungen)
- **Kollegen einladen:** Im Feld „Teilnehmer“ schlägt Kontext beim Tippen die Kollegen aus der
  Firma vor (danach Kontakte und Kontaktgruppen); die Adresse muss man nicht kennen.
- **Wer ist frei?** Beim Einladen von Kollegen zeigt Kontext, wer zu der Zeit belegt ist, und
  schlägt die nächsten Zeiten vor, in denen alle frei sind – wie Outlooks
  Terminplanungs-Assistent. In der Firma sieht jeder, wann Kollegen belegt sind (ohne Titel);
  abschaltbar je Kalender. [Mehr](architecture.md#verfugbarkeit)
- **Private Termine:** „Privat“ im Editor (in den eigenen Kalendern und denen der gemeinsamen
  Postfächer) behält die Einzelheiten für sich: Wer den Kalender über eine Freigabe sieht –
  Vertretung, Kollegen mit Leserecht –, sieht nur „Privat“ mit der Zeit, ohne Titel, Ort, Notizen
  und Teilnehmer, und kann den Termin nicht ändern. Die Einzelheiten lässt schon Stalwart weg.
  Private Termine tragen ein kleines Schloss. [Mehr](architecture.md#private-termine)
- **Feiertage eintragen:** Unter *Kalender verwalten* das Bundesland wählen; Kontext legt den
  Kalender „Feiertage <Bundesland>“ an und trägt die gesetzlichen Feiertage für dieses und
  nächstes Jahr ein, ganztägig und als „frei“ (sie blockieren niemandes Verfügbarkeit). Über
  CalDAV stehen sie auch am Handy. Im neuen Jahr noch einmal klicken ergänzt, was fehlt.
  [Mehr](architecture.md#feiertage)
- **Kalender abonnieren:** Unter *Kalender verwalten* einen Kalender über seine Adresse einbinden
  (iCal, `webcal://`), etwa Schulferien, Müllabfuhr oder die Termine eines Lieferanten. Er steht
  als eigener Kalender da, auch über CalDAV am Handy, aktualisiert sich alle sechs Stunden (oder
  auf Knopfdruck) und zählt nicht für die Verfügbarkeit. „Abo beenden“ löscht ihn wieder.
  [Mehr](architecture.md#kalender-abonnieren)

  ![Kalender verwalten mit einem abonnierten Kalender und der Adresse eines zweiten](screenshots/calendar-subscriptions.png)

- **Termine aus einer Datei übernehmen:** Unter *Kalender verwalten → Aus Datei übernehmen* eine
  iCalendar-Datei (`.ics`) wählen – etwa einen Export aus Google, Outlook oder Apple oder die
  Termine eines Lieferanten – und den Kalender, in den sie sollen (eigene, geteilte zum Bearbeiten
  und die von info@ & Co.). Die Vorschau zeigt jeden Termin mit Datum und Uhrzeit, Serien als
  „Serie“, und wie viele neu und wie viele schon vorhanden sind (gleiche UID); „Übernehmen“ trägt
  nur die neuen ein. Serien behalten ihre geänderten Termine. Teilnehmer bekommen keine
  Nachricht. Anders als ein Abo bleibt nichts verbunden: Eine neue Fassung der Datei noch einmal
  übernehmen ergänzt nur, was dazukam. [Mehr](architecture.md#termine-aus-einer-datei)

  ![Kalender verwalten mit der Vorschau einer .ics-Datei: vier neue Termine, einer schon vorhanden](screenshots/calendar-ics-import.png)

- **Kalender als .ics exportieren:** Unter *Kalender verwalten* speichert der Pfeil nach unten
  neben einem Kalender (eigenen wie geteilten) alle seine Termine als `<Kalender>.ics`, vergangene
  und kommende, Serien mit ihren geänderten und ausgelassenen Terminen, Teilnehmer mit ihren
  Antworten; ein abgesagter oder vorläufiger Termin bleibt es (`STATUS`). Die Datei lässt sich in Google, Outlook, Apple oder einem anderen Kontext wieder
  übernehmen. Erinnerungen bleiben draußen.

- **Kalender drucken:** Der Drucker oben im Kalender (oder Strg+P, die Taste `p`) druckt die
  offene Ansicht auf A4 quer, etwa für die Pinnwand in der Werkstatt: in Woche und Tag die
  Woche als sieben Spalten mit allen Terminen samt Uhrzeit und Ort, ganztägige zuerst; im Monat
  das Monatsraster mit Uhrzeit und Titel, was nicht in einen Tag passt, als „+2 weitere“; in der
  Liste die nächsten sieben Tage ab ihrem ersten. Gedruckt werden die Kalender, die gerade
  angezeigt sind, mit ihren Farben oben als Legende, unten steht, wann gedruckt wurde. Aufgaben
  kommen nicht aufs Papier. Wie beim Drucken einer Mail geht nur dieses Blatt an den Drucker,
  nicht die App, und es lädt nichts von außen nach.

  ![Die gedruckte Woche: sieben Spalten mit Terminen, Uhrzeit und Ort](screenshots/calendar-print.png)

- **Kalender teilen** mit Kollegen: nur Verfügbarkeit, lesen oder bearbeiten. Alle Kalender
  samt Postfach und Kontakten auf einmal: [Vertretung](mail.md#abwesenheit-und-signaturen).
- **Kalender ein- und ausblenden** mit dem Haken in der Seitenleiste: gilt auf allen Geräten, auch
  für die Kalender von Kollegen; bei den anderen bleibt der Kalender, wie er ist.
- **Orte vorschlagen:** Im Feld „Ort“ schlägt Kontext ab drei Buchstaben Adressen und Firmen vor
  (aus OpenStreetMap), etwa „Bäckerei Müller, Hauptstraße 5, 79098 Freiburg“; freier Text wie
  „Besprechungsraum 2“ geht weiter. Was man dort tippt, schickt der Kontext-Server an den
  Ortsdienst Photon (komoot), nicht der Browser; abschaltbar mit `PLACES_URL=`.
  [Mehr](architecture.md#orte-im-termin)
- **In Karten öffnen:** Am Termin öffnet der Link den Ort in Apple Karten (iPhone, iPad, Mac) oder
  Google Maps (sonst); am Handy öffnet sich die Karten-App, die Navigation ist einen Tipp entfernt.
  Kontext selbst zeigt keine Karte.
- **Videobesprechung am Termin:** Ein Klick legt einen Link an; Kunden kommen im Browser ohne
  Konto dazu, sobald jemand aus der Firma da ist. Siehe [Team-Chat und Videocalls](chat.md#videocalls-und-besprechungen).
- **Aufgaben im Kalender:** die eigenen offenen Aufgaben am Tag ihrer Fälligkeit. In Woche und
  Tag stehen Aufgaben mit Uhrzeit zu dieser Zeit im Raster; Aufgaben ohne Uhrzeit und
  überfällige (auf heute) stehen bei den ganztägigen Terminen.
- **Geburtstage:** Die Geburtstage aus den Kontakten (aus allen Adressbüchern, die man sieht)
  stehen als ganztägige Termine im Kalender, mit dem Alter, wenn das Geburtsjahr bekannt ist
  („Petra Keller (52)“), sonst nur mit dem Namen. Ein Klick öffnet den Kontakt. Wer am 29. Februar
  geboren ist, steht in anderen Jahren am 28. Februar. Unter *Meine Kalender* blendet das Häkchen
  bei „Geburtstage“ sie aus (je Gerät). Der Kalender wird in Kontext aus den Kontakten berechnet:
  Er ist immer aktuell, lässt sich aber nicht bearbeiten und steht nicht über CalDAV am Handy.
  [Mehr](architecture.md#geburtstage)

  ![Der Monat mit vier Geburtstagen aus den Kontakten, „Geburtstage“ unter Meine Kalender](screenshots/birthdays.png)

- **Dokumente am Termin:** eine Datei aus [Dokumente](documents.md) anhängen, die Eingeladenen
  dürfen sie öffnen.
- **Am Handy:** Tagesansicht mit Wochenleiste, Monat und Liste.

## Kontakte

- **Der Kunde auf einen Blick:** die letzten Mails mit ihm (auch aus info@), die nächsten
  Termine, offene Aufgaben (verknüpft mit ihm oder mit einer Mail mit ihm, aus jedem Postfach),
  verknüpfte Dokumente, letzte Anrufe und „Anrufen“ über die [Telefonie](telephony.md#was-man-damit-tut).
- **Anlegen und bearbeiten**, auch „Als Kontakt speichern“ direkt neben einer Mail: mehrere
  Nummern mit ihrer Art (Mobil, Büro, Privat, Fax) und mehrere Mail-Adressen („+ Nummer“,
  „+ E-Mail“), Position und Abteilung, Website, Geburtstag (er erscheint im Kalender bei
  „Geburtstage“), PLZ und Land als eigene Felder. Was ein Kontakt vom Handy oder aus einer vCard
  sonst noch hat, bleibt beim Bearbeiten erhalten. [Mehr](architecture.md#kontaktformular)
- **Fotos** an Kontakten: zu sehen in der Liste, neben ihren Mails und wenn sie anrufen; über
  CardDAV auch am Handy. Jeder legt außerdem unter *Einstellungen → Profil* ein eigenes Foto für
  Chat, Anrufe und Aufgaben an. [Mehr](architecture.md#fotos)
- **Gruppen** wie „Lieferanten“, an die eine Mail geht.
- **vCard-Import und -Export**, **CSV-Import** (eine Kundenliste aus Excel oder ein Export aus
  Outlook oder Google; UTF-8, UTF-16 oder Windows-1252, „;“ oder „,“) unter *Adressbücher*: Kontext
  ordnet die Spalten nach ihrer Überschrift den Feldern des Kontakts zu (Vorname, Firma, E-Mail,
  Mobil, PLZ …) und zeigt dazu die ersten Zeilen; jede Zuordnung lässt sich ändern oder auf „nicht
  übernehmen“ stellen. Bei Googles Export kommt die Art einer Nummer (Mobil, Fax …) aus ihrer
  Bezeichnung. Doppeltes wird beim Import erkannt.
- **Weitere Kontakte** wie bei Google: Wer einem geschrieben hat oder wem man geschrieben hat,
  aber in keinem Adressbuch steht, erscheint hier – mit „Zu Kontakten hinzufügen“ und „Mail
  schreiben“. Kontext liest dafür die letzten 500 Mails jedes Postfachs (ohne Spam und
  Papierkorb); Newsletter (`List-Id`, `List-Unsubscribe`), Absender wie `noreply@`, Kollegen und
  die eigenen Adressen fehlen. Gespeichert wird nichts: Wer Kontakt wird, verschwindet aus der
  Liste.
- **Zusammenführen und korrigieren:** Kontakte mit derselben Mail-Adresse, Telefonnummer
  (`07223 4711` und `+49 7223 4711` zählen gleich) oder demselben Namen schlägt Kontext zum
  Zusammenführen vor, die Zahl steht neben dem Eintrag. Es bleibt der vollständigste Kontakt; er
  bekommt alle Adressen, Nummern, Notizen, Links und Adressbücher der anderen, und Gruppen
  zeigen auf ihn. Zusammengeführt wird nur innerhalb eines Kontos und nur, wo man schreiben
  darf. Namen ganz in Groß- oder Kleinbuchstaben („MAX MUSTERMANN“) bietet Kontext in üblicher
  Schreibweise an. „Ignorieren“ merkt sich der Browser.
- **Adressbücher teilen** mit Kollegen – lesen oder bearbeiten, alle auf einmal mit der
  [Vertretung](mail.md#abwesenheit-und-signaturen). Eigene Adressbücher lassen sich unter
  *Adressbücher* mit dem Stift umbenennen.
- **Verschieben nach …** am Kontakt (und für mehrere ausgewählte) legt ihn in ein anderes
  Adressbuch desselben Kontos, etwa aus „Meine Kontakte“ nach „Lieferanten“. Angeboten werden nur
  Adressbücher, in die man schreiben darf, und nur, wenn man ihn aus seinem jetzigen herausnehmen
  darf. [Mehr](architecture.md#adressbucher-und-kalender-teilen)
- **Mehrere Kontakte auf einmal:** Das Kästchen vor einem Kontakt wählt ihn aus, mit Umschalt
  alle bis dorthin, mit Strg/⌘ einzelne dazu; am Handy beginnt „Auswählen“ oder langes Drücken
  die Auswahl, dann wählt ein Tipp (nicht, während ein Kontakt oder eine Gruppe bearbeitet wird). Über der Liste stehen dann „Zu Gruppe hinzufügen“, „Verschieben nach …“, „Als vCard
  exportieren“ (eine Datei `Kontakte.vcf`) und „Löschen“ (eine Frage mit der Anzahl; nicht, wenn
  ein Kontakt aus einem nur zum Lesen geteilten Adressbuch dabei ist). Gruppen
  bietet Kontext an, wenn alle ausgewählten Kontakte im selben Konto liegen wie die Gruppe und
  man sie ändern darf: Mitglieder nennt eine Gruppe über die `uid` der Karte, und die gilt nur
  innerhalb eines Kontos (RFC 9553).

![Kontakt Markus Hoffmann mit nächsten Terminen und letzten Mails](screenshots/contacts.png)

![Drei Kontakte ausgewählt, darüber Gruppe, vCard und Löschen](screenshots/contacts-bulk.png)

## Mit anderen Programmen

Stalwart ist zugleich CalDAV- und CardDAV-Server: Handy und Thunderbird finden Kalender und
Adressbücher über `https://kontext.firma.de/.well-known/caldav` bzw. `…/carddav` und die eigene
Mail-Adresse. Aufgaben stellt Kontext als eigene CalDAV-Aufgabenlisten bereit, siehe
[Aufgaben](tasks.md#in-thunderbird-und-am-handy).
