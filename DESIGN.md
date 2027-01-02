# Gestaltung von Kontext

Regeln für alles, was man in Kontext sieht und bedient, für Menschen und Agenten. Vorbild sind die Mockups („Mail UI
Mockup“): ruhig, dicht, Zinc-Grautöne, Geist. Maßstab für neue Ansichten und den Skill `design-pruefen`; eine neue
Regel kommt im selben Pull Request hierher wie die Änderung, die sie braucht.

## Grundsätze

- **Betriebsmodus Operate & Read:** Arbeitswerkzeug für Mail, Kalender, Kontakte, Aufgaben, Chat, Telefonie und
  Dokumente. Ruhe, Scanbarkeit und kurze Wege zählen mehr als Dekoration.
- **Ruhig und dicht:** klare Linien statt Schatten; Schatten nur an schwebenden Elementen (Dialoge, Popovers, Menüs).
  Keine Verläufe, außer zum Ausblenden einer Leiste, die zur Seite weitergeht.
- **Eine Hauptaktion je Ansicht** (`primary`); sekundäre Aktionen sind `outline`, `ghost` oder `subtle`, Löschen ist
  `danger`.
- **Maßstab shadcn/ui (new-york-v4):** Die Höhen der Bausteine (`md` 36 px, `sm` 32 px, Icon-Buttons 36/32 px)
  folgen shadcn/ui, bei Touch größer (siehe „Tippziele“); ein neuer Baustein nimmt dort seine Maße, wo diese Datei
  nichts anderes sagt. Bewusst eigen sind Geist, die Zinc-Töne, `rounded-lg`, keine Schatten an Buttons und Feldern,
  die Varianten (`danger` als rote Schrift auf Rahmen statt gefüllt), `sm` mit 13 px, `lg` 44 px mit 16 px, `iconLg`
  44 px, Icons mit 1,25 px Strich, der Fokusring (2 px in `--fg` mit Abstand) und „Abbrechen“ als `ghost`. Eine neue
  Abweichung kommt mit Grund hierher.
- **Leitlinie** für das Aussehen ist der Skill [unslop](https://github.com/heydamir/unslop).
- **Geprüfte Skalen:** Schriftgrößen, Icon-Größen, 4-px-Raster, Satzschreibung, Bewegungsregeln und Farben prüft
  `src/design-rules.test.ts` automatisiert.

## Farben und Tokens

Tailwind CSS v4 mit Zinc-Grundpalette in `src/styles.css` (dort stehen alle konkreten Werte); keine rohen Farbwerte in
Komponenten. Hell als Standard, Dunkelmodus über Klasse `.dark` am `<html>` (Wahl der Person oder System).

| Token | Wofür |
| --- | --- |
| `--bg`, `--side`, `--subtle`, `--hover` | Fläche, Seitenleiste, ruhige Flächen, Hover |
| `--fg`, `--muted` | Inhalt und Nebentext |
| `--border` | Linien und Rahmen |
| `--primary`, `--onprimary` | Hauptaktion und Text darauf |
| `--accent`, `--accent-fill`, `--accent-ink`, `--today-ink` | Akzent (Blau); `--accent-fill` hinter weißem Text, `--accent-ink` auf blauer Fläche und `--today-ink` auf der kräftigeren von heute für WCAG-AA (4,5:1) |
| `--success`, `--warn`, `--danger` | Erfolg (auch geprüft, frei, online, Anruf annehmen), Warnung, Fehler/Löschen; `--warn` hell so dunkel, dass Text auf seiner Tönung (`bg-warn/10`, `/15`) 4,5:1 hält |
| `--flag`, `--flag-strong`, `--flag-ink` | Zeile einer markierten Mail (offen, ausgewählt oder unter der Maus `--flag-strong`) und ihre Flagge. Andere ausgewählte Zeilen tragen `bg-accent/8`, offen oder unter der Maus `/12` (auf `--side`, wie in den Kontakten, `/10`); `/15` ist für Nebentext zu dunkel |
| `--hue-red`, `-orange`, `-yellow`, `-green`, `-teal`, `-blue`, `-violet`, `-pink`, `-gray` | Die eine Palette zum Unterscheiden: Kategorien, Kalender, Aufgabenspalten, Dateiarten. Der Punkt trägt die Farbe und steht außer in der Farbwahl und der Monatsansicht am Handy immer neben seinem Namen (er hält nicht überall 3:1); ein Abzeichen `bg-hue-…/12` mit `text-hue-…-ink` (4,5:1). Was etwas bedeutet (Fehler, Warnung, Erfolg), nimmt `--danger`, `--warn`, `--success`; Tailwinds Palette (`red-600`) ist gesperrt (`src/design-rules.test.ts`) |
| `--mine-fill` | Abzeichen einer mir zugewiesenen, offenen Mail, mit weißem Text. Nicht der Akzent: Blau heißt in der Liste ungelesen oder ausgewählt |
| `--note`, `--noteborder` | Hinweise und Notizen |
| `--bubble`, `--bubble-own` | Chat-Blasen (fremde grau, eigene leicht im Akzent, mit 4,5:1 auch für Erwähnungen) |

## Typografie, Icons und Maße

- **Geist** (`@fontsource-variable/geist`) für die Oberfläche, **Geist Mono** (`@fontsource-variable/geist-mono`) für
  Adressen, Codes und technische Werte; Grundgröße 14 px am `body` (`line-height: 1.45`).
- **Schriftgrößen-Skala** (`src/design-rules.test.ts`): `11`, `12`, `13`, `14`, `16`, `18`, `22`, `30` px.
  16 ist am Handy der Fließtext, 18 am PC der Titel einer Spalte, 22 der Titel von Mail, Aufgabe oder Kontakt, 30 am
  Handy der Seitentitel.
- **Schriftschnitte:** 400 und 500; 600 nur für Titel, das Logo und Ungelesenes.
- **Raster:** 4-px-Schritte für Höhen, Innenabstände und Radien; 2-px-Schritte nur unter 20 px.
- **Verschachtelte Radien:** innen = außen − Abstand, etwa ein Umschalter mit 10 px außen, 4 px Abstand, 6 px innen.
- **Icons** aus `lucide-react` in der Skala `10`, `12`, `14`, `16`, `20`, `24`, `32` px (`10` nur in Punkten/Checkboxen,
  `24`/`32` für Leerzustände und große Kacheln). Einheitliche Strichstärke `1.25px` über `.lucide` in `src/styles.css`
  (`vector-effect: non-scaling-stroke`), nie `strokeWidth=` an einzelnen Icons. Icons tragen die Farbe ihres Textes;
  KI bekommt kein Funkeln (Sparkle).
- **Satzschreibung:** kein `tracking-tight`, kein `italic` für Labels, `uppercase` nur für Mono-Codes (z. B.
  Wiederherstellungscodes) und Dateiendungen. Labels stehen auch sonst ohne Versalien, weite Laufweite und Kursive.

## Aufbau und Bildschirmgrößen

- **App-Leiste links (Desktop):** schmale Navigationsleiste (`src/shell/app-shell.tsx`) für „Start“ (Kürzel `0`) und
  die Module Mail, Kalender, Kontakte, Aufgaben, Chat (`1`–`5`), optional Dokumente/Schreibzeug (`6`) und
  Telefonie sowie Benutzermenü mit Speicherstand und Einstellungen. Wer die Firma verwaltet, hat über
  den Einstellungen den Punkt „Verwaltung“ (`/admin`): Was für alle gilt, steht nicht zwischen den persönlichen
  Einstellungen.
- **Startseite (`src/features/start/`):** in jeder Breite eine Spalte, je Bereich eine Kachel mit Rahmen in voller
  Breite, höchstens 1040 px und zentriert; die Fensterbreite ordnet nie um.
  - **Zeilen:** am Handy zweizeilig wie in der Mailliste (Avatar 28 px, Punkt für Ungelesen, Zeit rechts, getönte
    Markierte, derselbe Hover), ab `md` eine Zeile (40 px, bei Touch 44 px) mit mehr Angaben: Bild, erste Spalte
    (160 px, ab `lg` 192 px: wer oder wann), Inhalt, rechts Zeichen und Zeit. Die Spalten stehen in den Kacheln
    untereinander (`tile-row.tsx`, ein DOM für beide Breiten); nur Aufgaben behalten die Zeile ihrer App, ab `md` Titel
    und Angaben nebeneinander.
  - **Leere Kachel:** bleibt klein stehen und sagt es in einem Satz, ab `md` neben dem Titel, auch wenn alle leer sind.
  - **Zeile unter dem Datum:** 16 px Abstand, 24 px vor der ersten Kachel. Sie nennt, was heute ansteht, oder „Alles
    erledigt“ mit dem nächsten Termin, und bleibt einzeilig: Was nicht hineinpasst, fällt hinten weg (Termine, Mails,
    überfällige Aufgaben, Chats). Anderes Offenes nennt sie nur, wenn sie sonst leer wäre. Ihr Platz bleibt, solange
    eine Kachel zu sehen ist.
  - **Alles erledigt:** unter den Kacheln drei Knöpfe mit ihrer Taste (neue Mail, Suche, Kürzel), nur mit Maus.
  - **Laden:** Platzhalter sind so viele und so hoch wie die Zeilen beim letzten Besuch: Was nachlädt, verschiebt
    nichts. Zeilen kommen erst, wenn alle Postfächer oder Kalender der Kachel geantwortet haben. Begrüßung und Zeile
    unter dem Datum warten hinter einem Balken, bis ihr Text feststeht. Zwischen Ladebild und Seite kommt kein leeres
    Bild.
- **Aufklappen in der Seitenleiste:** Abschnitte und Ordner mit Unterordnern tragen den Pfeil links in der
  Symbolspalte. Die Kopfzeile des eigenen Postfachs ist `font-semibold`, die der anderen `font-medium`.
- **Zahlen in der Seitenleiste:** rechtsbündig untereinander, an der Kopfzeile wie an jeder Zeile, mit und ohne „…“.
  Mit der Maus macht die Zahl dem Menü erst beim Überfahren Platz. Bei Touch und unter `md` steht „…“ immer da, und
  in Zeilen ohne Menü rückt die Zahl um seine Breite ein; nur an Kopfzeilen mit „+“ und „…“ steht sie weiter links
  (`folder-menu.tsx`, `sidebar-count.tsx`).
- **Spalten:** Modul-Seitenleiste einheitlich `--spacing-sidebar: 236px` ab `lg`, damit beim Modulwechsel nichts
  springt; Liste und Detailansicht nebeneinander ab `md` (768 px).
- **Mailliste:** 320 px, ab `xl` bis 408 px, damit alle Aktionen der Auswahl nebeneinander passen; am rechten Rand
  ziehbar (320–640 px, je Gerät gemerkt). Die Leseansicht
  behält mindestens 360 px, ab `xl` 608 px. Die Aktionen brechen nie um: Was nicht passt, steht unter „…“.
- **Handy (unter `md`):** eine Ansicht nach der anderen über die URL, Tab-Leiste unten, sichere Bereiche (`safe-top`,
  `safe-bottom`), kein Pinch-Zoom (`touch-action: pan-x pan-y`), auf iOS mindestens 16 px in Eingabefeldern gegen
  Auto-Zoom (`src/styles.css`). In Mail und Kontakten scrollt der Kopf mit der Liste weg; nur die Auswahl-Leiste
  bleibt oben stehen (`list-frame.tsx`, `contacts-head.tsx`). Auch der Betreff einer geöffneten
  Unterhaltung scrollt mit weg; ab `md` bleibt er stehen (`conversation-view.tsx`).
  Der Ordner-Bildschirm behält das Gerüst der Mailliste (`folder-screen.tsx`): Knopf links (`☰` wird zu `X`), Suche,
  „Neue Mail“, Titel, Feld und Tab-Leiste stehen an derselben Stelle und sind gleich groß, der Grund ist `--bg`. Ein
  Bildschirm, der einen anderen auf- und zuklappt, übernimmt dessen Gerüst; `e2e/phone-folders.spec.ts` misst es.
- **Scrollbar:** dünn in `--border` (`scrollbar-width: thin`).
- **Klickzeiger:** Buttons und jedes `label` mit einer aktiven Checkbox oder einem aktiven Radio zeigen ihn über
  `src/styles.css`, beim Label auch über dem Text, der mitschaltet; ebenso das Label einer aktiven Auswahl
  (`Select`), um sie herum oder mit `htmlFor` direkt davor. Labels von Text-, Datums- und Zeitfeldern zeigen ihn
  nicht, in diese Felder tippt man. Nie `cursor-pointer` von Hand an solchen Labels.
- **Keine toten Ränder:** Was wie ein Bedienelement aussieht, reagiert bis an seinen gezeichneten Rand, mit der Maus
  und bei Touch.
    - Eine Zeile, die beim Überfahren aufleuchtet, öffnet überall, nur die Spalte mit dem Kästchen schaltet dieses; der
      Abstand steht dafür im Link, nicht in der Zeile. Ausnahme: Zeilen zum Ziehen („Startseite anpassen“).
    - Umschalter tragen `segments` (`src/styles.css`): Rand und Lücken der Leiste gehören dem Nachbarn. Nicht auf einem
      `<fieldset>`, dort wirkt es nicht, sondern auf `role="group"`.
    - Ein Kasten um ein Eingabefeld setzt den Cursor hinein und zeigt den Textzeiger.
    - Geprüft in `e2e/click-areas.spec.ts` und `src/design-rules.test.ts`.
- **Zeiger im Zeitraster:** über freier Zeit der normale Pfeil wie in Kalendern üblich, auch wo ein Klick einen
  Termin anlegt; `grab` über einem verschiebbaren Termin, `row-resize` zum Aufziehen eines Zeitraums und an der
  Unterkante eines Termins, `grabbing` beim Verschieben. Während gezogen wird, gilt der Zeiger auf der ganzen
  Seite, als Klasse an `<html>` (`DRAGGING_CLASS` in `use-drag.ts`): Die Maus fährt dabei auch über Knöpfe, Stunden
  und andere Termine mit eigenem Zeiger, der gezogene Termin selbst ist ausgeblendet.
- **Ziehen im Zeitraster:** nur mit der Maus, Touch und Stift scrollen. `Escape`, ein Abbruch durch den Browser
  oder ein Wechsel in ein anderes Fenster verwerfen es, ohne zu speichern, zu öffnen oder anderes zu schließen
  (`use-grid-drag.ts`, für Aufziehen, Verschieben und Länge). Nahe am oberen oder unteren Rand scrollt das Raster
  mit, mit „Bewegung reduzieren“ in Sprüngen von einer Stunde (`use-edge-scroll.ts`); die
  Vorschau folgt der Maus nur im sichtbaren Teil, und ihre Uhrzeit bleibt im Blick, wenn der Anfang oben
  hinausscrollt. Ein Termin lässt sich nicht
  über Mitternacht schieben: Danach ließe er sich nicht mehr ziehen.

## Bausteine

- **Grundbausteine in `src/components/ui/`** im Stil von shadcn/ui auf Radix (`@radix-ui/*`) mit Varianten über
  `class-variance-authority`: `Button` (`primary`, `outline`, `ghost`, `subtle`, `danger`; Größen `sm`, `md`, `lg`,
  `icon`, `iconSm`, `iconLg`), `Dialog` + `DialogActions`, `Menu`, `Popover`, `Select`, `Checkbox`, `Switch`, `Input`,
  `DateInput`, `TimeInput`, `Tooltip`, `Toast`, `Kbd`, `Avatar`, `Mark`.
- **Marken (`src/components/ui/mark.tsx`):** kurze Hinweise neben einem Namen oder in einer Zeile, als Pille aus Symbol
  (12 px) und Text (11 px, 18 px hoch). Keine eigenen Pillen daneben bauen.
  - **Töne:** `danger` für Täuschung („Ähnliche Domain“, „Name passt nicht“), `warn` für Vorsicht („Extern“, geplanter
    Versand), `accent` für Zusammenhänge („Aus Mail“, Wiedervorlage), `neutral` für alles ohne Wertung („Erster
    Kontakt“, „Frühere Mails im Spam“). Neutral trägt `--border` auf `--bg` statt `--subtle`: `--subtle` ist gleich `--hover` und verschwände auf
    der Zeile unter der Maus; für die Abzeichen mit Adresse gilt dasselbe. Geprüft in `mark-contrast.test.ts`.
  - **Erklärung** nie als `title`. In einem Link oder Knopf `Mark` oder `MarkSymbol`: `Tooltip` und `sr-only`-Text, kein
    Knopf darin. Beim Lesen `ExplainedMark`: ein Knopf, der sie auch beim Antippen zeigt.
  - **Platz:** Eine Marke am Absender wird nie abgeschnitten. In der Liste behält nur die
    erste ihren Text, `danger` steht immer vorn; die übrigen zeigen ihr Symbol (`lib/sender-marks.ts`). Beim Lesen kürzt sich der Name, und die Marken brechen um
    (6 px Zeilenabstand, damit jede mit der Maus für sich zu treffen ist).
- **Bilder neben Namen (`src/components/ui/avatar.tsx`):** Personen sind rund, Firmenlogos eckig (`rounded-md`), damit man
  beides unterscheidet; Logos stehen auch im Dunkelmodus auf Weiß, weil sie dafür gemacht sind.
- **Felder mit Hinweis oder Fehler (`src/components/ui/field.tsx`):** `Field` hält Label, Feld, Hinweis und Fehler
  zusammen. Der Hinweis steht unter dem Feld (12 px, `--muted`) und beschreibt es (`aria-describedby`), der Fehler
  darunter in `--danger` mit `role="alert"` (`aria-invalid`, `aria-errormessage`) beschreibt es ebenfalls, weil viele
  Screenreader `aria-errormessage` nicht vorlesen. Beide stehen außerhalb des Labels, sonst wären sie Teil des Namens.
  Wo `Field` nicht passt, gibt `useHint` denselben Hinweis samt ID für `aria-describedby` (Schalter, Auswahl neben einer
  Beschriftung); `CheckboxField` setzt ihn unter eine Checkbox vor ihrem Label. Ein Klick auf den Hinweis schaltet die
  Checkbox dann nicht um.
- **Höhen der Bedienelemente:** Buttons und Felder derselben Größe sind gleich hoch und gleich groß beschriftet (auf
  iOS haben Felder 16 px, siehe „Handy“): `md` 36 px (`h-9`) mit 14 px für `Button`, `Input`, `Select`, `DateInput`
  und `TimeInput`, `sm` 32 px (`h-8`) mit 13 px für `Button` und `Select`. Ein Auslöser, der ein Feld öffnet (z. B.
  „+ Aufgabe“ im Board), ist so hoch wie das Feld, damit nichts springt. `src/design-rules.test.ts` prüft, dass `md`
  bei allen fünf übereinstimmt und dass nichts mit `h-9` in 13 px beschriftet ist. Mit dem Finger gilt „Tippziele“.
- **Tippziele:** Bei `pointer: coarse` (Handy, Tablet, Laptop mit Touch als Hauptzeiger) ist jedes Ziel mindestens
  44 × 44 px groß. Es zählt der Zeiger, nicht die Breite; mit der Maus ändert sich nichts.
  - **Wirklich 44 px hoch** (`pointer-coarse:h-11`) sind `md` und `icon` von `Button`, Felder, Auswahlen, Datum und
    Uhrzeit, Zeilen in Menüs und Listen und Zeilen mit einer Checkbox oder einem Schalter. Ein Hinweis darunter bleibt
    so frei.
  - **Klein gezeichnet, groß zu treffen** (`tap-area` in `src/styles.css`, ein unsichtbares `::after` hinter
    dem Inhalt) sind `sm`, `iconSm`, das Schließen-X und eigene kleine Knöpfe und Links. Jedes `Button` hat die Klasse
    schon.
  - **Nachbarn:** Liegen zwei kleine Knöpfe eng, überlappen die Flächen; der hintere bekommt den Streifen dazwischen.
    Das ist hingenommen. Nur wo ein Fehltipp etwas zerstört (Löschen neben Öffnen), liegt Abstand dazwischen, oder die
    Fläche wird zum Nachbarn hin begrenzt (`pointer-coarse:after:left-0`, so bei „Später senden“ neben „Senden“; in der
    Auswahlleiste endet jede in der Lücke), oder der Nachbar liegt darüber (`relative`, so das Feld hinter dem × einer
    Adresse).
  - **Ausnahme Marken** (`ExplainedMark`): 26 px hoch. Sie brechen übereinander um, mit 44 px träfe ein Tipp die
    Nachbarin; WCAG 2.5.8 verlangt 24 px, und hinter dem Tipp steht nur eine Erklärung.
  - **Behälter mit `overflow`** schneiden die Fläche ab: Eine Leiste, die seitlich scrollt, ist deshalb bei Touch
    selbst 44 px hoch. In der App-Leiste sind die Einträge bei Touch wirklich 44 × 44 px groß (das
    Benutzermenü über `tap-area`) und rücken enger zusammen; reicht die Höhe nicht, scrollt sie und
    blendet unten aus, solange dort etwas folgt.
  - **Ausnahmen:** In der Leiste über der Mail bleiben die Symbole 36 px breit; Termine und Aufgaben im
    Zeitraster und im Monat sind so hoch wie ihre Zeit oder Zeile; Tage im kleinen Monat sind 44 px hoch, aber nur so
    breit wie ein Siebtel der Seitenleiste; Links im Fließtext.
  - Eine Ansicht setzt keine eigene Höhe fürs Handy (`h-11 md:h-9`). `src/design-rules.test.ts` prüft die Bausteine und
    diese Regel, `e2e/touch-targets.spec.ts` misst und tippt neben den gezeichneten Rand.
- **Menüs (`src/components/ui/menu.tsx`) und Popover (`src/components/ui/popover.tsx`):** nicht modal (`MenuRoot`;
  `PopoverRoot` behält den Standard von Radix): Ein modales Menü versteckt die Seite per `aria-hidden`, deren Links aber
  fokussierbar bleiben (axe: `aria-hidden-focus`). `Escape` schließt es und gibt den Fokus an den Knopf zurück. Ein
  Klick oder Tipp neben ein offenes Menü oder Popover (Glocke, Reaktionen, Farbwahl) schließt es nur: Der Klick erreicht
  nicht, was dort liegt (am Handy öffnet keine Mail), der Fokus bleibt, wo der Druck ihn hingesetzt hat. Was schon auf
  das Drücken reagiert, wirkt weiter, etwa ein anderer Menüknopf; ein Rechtsklick auf die nächste Zeile öffnet deren
  Menü. Ausnahme sind die Popover von `DateInput` und `TimeInput` (`FieldPopoverContent`): Sie hängen an einem Feld,
  meist in einem Dialog; ein Klick daneben, etwa auf „Speichern“ oder das nächste Feld, wirkt gleich. Ebenso die Reaktionen im
  Chat, solange sie nur vom Überfahren offen sind: Sie nehmen keinen Fokus und lassen den Klick durch. Die Farbwahl im
  Kategorien-Dialog hängt an einem eigenen Knopf und folgt der Regel: Bei offener Farbwahl schließt der erste Klick auf
  „Speichern“ nur sie.
- **Aktionen an einer Chat-Nachricht (`src/features/chat/message-actions.tsx`, `message-menu.tsx`):** Die Leiste
  steht beim Überfahren neben der Blase auf deren freier Seite, ohne Rahmen und Schatten, nie über Text oder Namen.
  „Reagieren“ sitzt direkt an der Blase und klappt schon beim Überfahren auf, ohne den Fokus zu nehmen; ein Klick
  hält es offen. Reicht der Platz nicht (schmales Fenster), fehlt „Antworten“ in der Leiste. „…“ und Rechtsklick
  öffnen dasselbe Menü: Reaktionen als Reihe oben, dann die Aktionen, Bearbeiten und Löschen abgesetzt am Ende. Ein
  Bild hat dort Öffnen, Kopieren und Speichern. Die eigene Reaktion trägt in der Reihe einen Rahmen in `--accent`.
  Nach dem Bearbeiten und nach einem Dialog steht der Fokus auf „Aktionen zur Nachricht“ (`data-message-actions`),
  egal was die Nachricht enthält; nach einem Rechtsklick auf ein Foto auf dem Foto.
- **Dialoge (`src/components/ui/dialog.tsx`):** zentriert auf dem Desktop, Bottom-Sheet über der Tastatur auf dem Handy.
  `DialogActions` setzt die Hauptaktion ganz rechts, Abbrechen links daneben (`ghost`; ist Abbrechen der sichere Ausweg
  einer Warnung wie bei Link-Warnung und riskantem Anhang, ist es selbst die Hauptaktion), zerstörerische Aktionen über
  `leading` ganz links. Die Aktionen sind das letzte Element im Dialog und bleiben beim Scrollen am unteren Rand stehen,
  außer das Fenster ist niedriger als 320 px (400 % Zoom). Die Linie darüber erscheint nur, solange darunter noch Inhalt
  folgt (ohne Scroll-Timeline im Browser und mit „Bewegung reduzieren“ steht sie immer). Fehler des Formulars gehen als
  `problem` an `DialogActions` statt an das Ende des Inhalts, das weggescrollt sein kann. Die Leiste bleibt am Handy (ab
  375 px) bei höchstens zwei Reihen; was darüber hinausgeht, steht im Inhalt (Löschen einer Terminserie). Fokus kehrt auch
  bei URL-geöffneten Dialogen zum Auslöser zurück, bei einem Menüeintrag zum Knopf des Menüs, außer etwas anderes hat ihn
  schon; `Escape` schließt bei offener Combobox-Liste zuerst die Liste. Innen sind es rundum 20 px, unten mit
  Home-Balken so viel, wie er braucht; `safe-bottom` ist für Leisten am Bildschirmrand und ließe nur 8 px.
- **Mail schreiben (`src/features/mail/composer-actions.tsx`, `composer-keys.ts`):** Tab weicht an drei Stellen von der
  sichtbaren Reihenfolge ab. Vom Betreff geht es gleich in den Text, an der Formatierungsleiste vorbei (Umschalt+Tab
  führt vom Text in die Leiste). Nach dem Text und den Anhängen kommen „Senden“ und „Später senden“, erst dann die Knöpfe
  links davon, obwohl „Senden“ rechts außen steht (`order-last`). Grund: Nach dem Text ist Senden der nächste Schritt,
  „Verwerfen“ soll nicht dazwischenliegen. Darum sind auch die Links einer HTML-Signatur und „Signatur entfernen“ kein
  Halt: Mit der Tastatur wählt Pfeil runter die Signatur aus, die Löschtaste entfernt sie. Passen die Zeit einer Erinnerung oder die Frist bei „Vertraulich senden“ nicht
  in die Zeile, stehen sie darüber (`order-first`), kommen mit Tab aber weiter nach den Schaltern: So ist die Reihenfolge
  in jeder Breite gleich. Die Zeile darüber nennt, wofür die Zeit ist („Erinnerung:“), sonst liest sie sich wie „Später
  senden“. „Senden“ bleibt ab etwa 350 px Fensterbreite (normale Schriftgröße) in der Zeile der übrigen Knöpfe.
- **Mail schreiben am Handy (`src/features/mail/composer.tsx`):** Unter `md` scrollen Adressen, Betreff und Text gemeinsam
  im Rahmen. Stehen bleiben die Formatierungsleiste, die Anhänge (höchstens 80 px, darin scrollbar) und die Leiste mit
  „Senden“. Die Formatierungsleiste ist dort eine Reihe, die zur Seite scrollt; solange rechts etwas folgt, blendet sie
  dort aus, denn die Knöpfe enden je nach Breite genau am Rand und sähen sonst vollständig aus. Wird es mit der Tastatur
  eng und steht die Schreibmarke im Text, rückt der Text an den Anfang (`use-text-in-view.ts`).
- **Entwurf öffnen (`src/features/mail/composer-fill.ts`):** Bei Touch geht der Fokus auf das Formular statt in den Text,
  sonst verdeckte die Tastatur, was man zuerst lesen will. Eine Antwort geht über dem Zitat weiter, nicht dahinter.
- **Kopf der Mail am Handy (`src/features/mail/composer-fields.tsx`):** Der Platz gehört dem Text, „Antwort an“ kommt
  erst mit „Cc / Bcc“.
- **Mail verlassen (`src/features/mail/composer-draft.ts`):** Nach Senden, Verwerfen, Schließen und „Als Entwurf
  speichern“ geht der Fokus in die Mail, die dann offen ist (nach Antwort oder Weiterleitung), sonst in die Nachrichtenliste,
  nie auf `body`. „Verwerfen“ fragt nur, wenn etwas verloren ginge (Geschriebenes oder ein geöffneter Entwurf). Von einer
  Mail mit „Vertraulich senden“ gibt es keinen Entwurf: Hier fragt auch das Schließen und jeder andere Weg aus dem Formular.
- **Mail senden (`src/features/mail/composer-actions.tsx`):** Solange der Versand läuft, ist die ganze Leiste unter der
  Mail gesperrt (`fieldset disabled`): Aufhalten ließe er sich damit nicht. Scheitert er, geht der Fokus auf „Senden“.
- **Leiste unter der Mail (`src/features/mail/composer-switches.tsx`):** In der Zeile steht, was die meisten Mails
  brauchen; Lesebestätigung, Zustellbestätigung und Erinnerung stehen in jeder Breite unter „…“, das Farbe und
  Punkt trägt, sobald darin etwas an ist, und es im Namen nennt. „Anhängen“ und „Vertraulich“ tragen ihren Namen nur, wo alles in eine Zeile passt (`NAMED`).
  Bei Touch sind die Knöpfe 44 px hoch (siehe „Tippziele“) und stehen enger, damit die Zeile hält.
  Verschwindet das „…“ eines offenen Menüs, weil sich die Breite ändert, schließt das Menü. Verschwindet die Auswahl für
  Empfänger ohne Schlüssel, geht der Fokus auf „…“, nicht auf „Senden“: Ein zweites Enter schickte die Mail sonst ab.
- **Rückfragen (`src/components/ui/confirm.tsx`):** Rückfragen sind ein Dialog der App, nie `window.confirm`: Das Fenster
  des Browsers passt nicht zum Aussehen, zur Sprache der Knöpfe und zum Dunkelmodus, und manche Umgebungen unterdrücken
  es. `const confirm = useConfirm()` in der Komponente, im Handler `await confirm({ title, text?, action, destructive? })`
  (true für die Aktion). Der Titel ist die Frage (ein Satz danach steht als Text darunter), der Knopf nennt die Aktion
  („Kalender löschen“ statt „OK“, bei Löschen und Entfernen `danger`), daneben „Abbrechen“. Der Fokus steht beim
  Öffnen auf „Abbrechen“, `Escape` bricht ab, danach kehrt der Fokus zum Auslöser zurück, bei einem Menüeintrag zum
  Knopf des Menüs, nach einem Rechtsklick-Menü zum Bedienelement der Zeile (bei einem Kalender die Checkbox).
  Ist er mit dem Gelöschten weg, geht der Fokus von selbst zum nächsten, sonst zum vorigen Link oder Knopf der
  Liste (`src/lib/focus.ts`), in einer Liste nur aus Checkboxen ebenso zur nächsten oder vorigen Checkbox. Bleibt
  die Liste leer, geht er zu dem, was ihr am nächsten steht, etwa der nächsten Gruppe (Aufgaben, Kontakte), nach der
  letzten der vorigen. Steht der Auslöser in
  keiner Liste („…“ über dem offenen Kanal), kommt erst der Rest seiner Ansicht, dann die Liste, deren offener Eintrag
  `aria-current` trägt. Ein Blatt, das sich mit der Auswahl schließt, nennt seinen Knopf mit `data-opener`; ein
  Bereich, der den Fokus beim Schließen selbst weitergibt (Schreiben einer Mail), trägt `data-own-focus`. Der Dialog
  schließt sich mit dem Ja, bevor der Server antwortet. Bei den gelöschten Elementen ist die Zeile bis dahin gedämpft
  (`aria-busy`) und gesperrt, der Auslöser mit `aria-disabled` statt `disabled`, sonst verlöre er den Fokus
  (`src/features/deleted-items/deleted-items-list.tsx`). Die Rolle ist `alertdialog`, damit Screenreader sie als Warnung ansagen. Eine Frage an Ort und
  Stelle, die den Knopf ersetzt, bis man antwortet, bleibt `ConfirmButton` (`src/features/company/fields.tsx`).
- **Meldungen (`src/components/ui/toast.tsx`):** ohne Aktion 4 s, mit Aktion 10 s und nicht, solange Maus oder Fokus
  darauf sind; mit eigener Frist (`duration`, „Senden rückgängig“) genau so lange. „Rückgängig“ immer über `undo`, nie als `action`: Dazu gehören `z` und Strg+Z und die Ansage für
  Screenreader (`sr-only`, die Meldung sieht mit und ohne gleich aus). Andere Aktionen haben keine Taste. Höchstens
  drei zugleich; eine neue verdrängt zuerst eine ohne Aktion.
- **Suche über alles (`src/features/search/`):** ein Dialog mit fester Höhe, damit er beim Eintreffen der Treffer
  nicht springt; am Handy so hoch wie der Platz über der Tastatur. Der erste Treffer ist gewählt (`bg-hover`), Pfeile und Maus
  wählen denselben Zustand, nie zwei Zeilen zugleich.
- **Tooltips & Kürzel:** `Button` zeigt `title` über die eigene `Tooltip`-Komponente statt Browser-Tooltip, optional mit
  Tastenkürzel (`shortcut`). Kürzel-Hilfe über `ShortcutsDialog`.
- **Einstellungen:** Abschnitte in Karten (`src/components/settings-card.tsx`). Die Übersicht ist in Gruppen
  geordnet (`src/features/settings/settings-groups.ts`): Ein neuer Bereich kommt in die Gruppe, in der man ihn sucht,
  eine Gruppe hat höchstens acht Einträge. Ein langer Name bricht um, sein Eintrag wächst mit. Gruppentitel
  stehen in `--fg` (13 px, am Handy 14 px, 500) statt wie in anderen Seitenleisten in 12 px und `--muted`: Die Liste
  ist so lang, dass man sie an den Gruppen überfliegt. Die Verwaltung ist gleich aufgebaut.
- **„Extern“ in der Mailliste:** nur der Globus in `--muted` mit `Tooltip` und `sr-only`-Text, denn fast jede Mail trägt
  ihn; ausgeschrieben beim Lesen. Für die übrigen gilt „Marken → Platz“.
- **Termine im Zeitraster:** nur ganze Zeilen. Was in der Höhe nicht passt (zuerst der Ort, dann die Zeit), fehlt
  ganz; eine Stunde zeigt Titel, Zeit und Ort.
- **Tage im Kalender:** Gefüllt heißt gewählt (`bg-primary text-onprimary`), dort beginnt „Neuer Termin“. Blau heißt
  heute: `bg-accent/24` mit `text-today-ink` (600), sichtbar, aber leiser als die Wahl. Ist heute gewählt, ist es blau
  gefüllt (`--accent-fill`). So im kleinen Monat, über der Woche und im Monat (`markColor` in `day-marks.tsx`).
  - Kleiner Monat (`mini-month.tsx`): Ein Band in `bg-accent/10` zeigt die Tage der Ansicht daneben, im Monat keins
    (es wäre das ganze Blatt). Dunkler darf das Band nicht sein, sonst fällt Nebentext darauf unter 4,5:1.
  - Über einem einzelnen Tag ist nichts gefüllt: Er ist immer der gewählte.
  - Wochenleiste am Handy: heute in `--accent`, der gewählte Tag immer in `--primary`.
  - Erzwungene Farben: der gewählte Tag gerahmt, heute unterstrichen.
  - Abweichend füllt die Datumsauswahl in Formularen (`month-grid.tsx`) den gewählten Tag immer in `--accent-fill`.
  - Screenreader hören das als Beschreibung (`useDayMarks`), denn der Router überschreibt `aria-current="date"`.
- **Composer (Tiptap):** eigene Stile unter `.editor-content .ProseMirror` in `src/styles.css` (`15px`, `line-height:
  1.6`, Tabellen scrollbar, Bild-Größengriffe bei Hover/Auswahl).

## Barrierefreiheit und Bewegung

- Fokusring `2px solid var(--fg)` mit `outline-offset: 2px` (`:focus-visible`). Bereiche so hoch wie das Fenster (`main`,
  `data-skip-target`) tragen ihn innen (`-2px`), außen wäre er am Fensterrand abgeschnitten.
  - Zeile der Mailliste: Ring um die ganze Zeile, innen (`-2px`). Grund: Die Zeile schneidet für das Wischen ab, was
    über sie hinausragt.
- **Eingabefelder:** Sie zeigen den Fokus mit demselben Ring wie Buttons und Links.
  - `Input`, `Textarea` und das Feld von `Select` (Variante `field`) behalten dafür den globalen `:focus-visible`-Ring.
  - Ein Feld aus Rahmen und blankem Feld darin (Icon, Chips, Composer: Pille am Handy, Rahmen ab `md`) trägt
    `focus-ring-within` (`src/styles.css`, gleiche Werte über `--focus-ring` und `--focus-offset`). Das innere Feld
    behält `outline-none`, damit kein zweiter Ring entsteht. Der Rahmen zeigt den Ring nur beim Textfeld: Ein Button
    darin (Chip, Werkzeug des Composers) trägt ihn selbst.
  - Der Rahmen wechselt beim Fokus weiter auf `--muted`, der Ring kommt dazu. Grund: Ein einheitliches Fokuszeichen ist
    leichter zu lernen und zu prüfen als ein 1 px dünner Rahmenwechsel (`--muted` auf `--bg`: 5,5:1 hell, 7,8:1 dunkel;
    der Ring `--fg` auf `--bg`: 19,9:1 und 19,1:1).
  - Textfelder treffen `:focus-visible` auch bei Klick und Tipp, der Ring erscheint also auch mit Maus und Finger; das
    ist gewollt.
  - Der Ring steht 2 px außerhalb. Ein Container mit `overflow` braucht dort Innenabstand, ein scrollender (Dialog,
    Bottom-Sheet) `scroll-py-2`, über stehenden Aktionen unten deren Höhe (`--dialog-foot`), damit ein Feld nahe am Rand beim Fokus
    ganz mit Ring zu sehen ist.
    `e2e/field-focus.spec.ts` prüft das.
- **Rahmen ohne Fokus:** bleibt `--border` (auf `--bg` rund 1,3:1). Grund: Ein Feld ist über Beschriftung und Lage zu
  erkennen; WCAG 1.4.11 (3:1) verlangt den Rahmenkontrast nur, wo das Feld ohne Rahmen nicht zu erkennen wäre.
  Dunklere Rahmen würden das ruhige Bild ohne Nutzen ändern. Felder ohne Rahmen (Titel in der Aufgabe, Zeilen im
  Verfasser) sind davon nicht berührt.
- Kontrast nach WCAG AA (4,5:1 für Text, 3:1 für Bedienelemente) in Hell und Dunkel. Ausnahme: der Rahmen eines Eingabefelds
  ohne Fokus (siehe „Rahmen ohne Fokus“); der Fokusring hält die 3:1 ein.
- **Erzwungene Farben** (Kontrastdesigns von Windows) nehmen Flächen und Schatten weg. Ausgewähltes, Offenes und
  Hervorgehobenes bekommt dann einen Rahmen in `Highlight`, Deaktiviertes `GrayText`, beides zentral in `src/styles.css`
  nach `aria-current`, `aria-pressed`, `aria-selected`, `data-highlighted` und `disabled`. Ein neuer Zustand braucht also
  nur das passende Attribut (`data-on` an einem Knopf, der ein Menü öffnet, und am gewählten Tag, weil
  `aria-current="date"` heute meint), eine Karte um ein verstecktes Feld die Form `label > input.sr-only`. Der Router setzt
  `aria-current` selbst und übergeht dabei Suchwerte, die nur in der Adresse stehen: Soll ein Link nur ohne sie als
  aktiv gelten („Alle“ neben „Ungelesen“), braucht er `activeOptions={{ exact: true }}`.
- **Bewegung** nur an Farbe, Deckkraft und `transform`, nie an Breite, Höhe oder Position. Pulsieren nur, was gerade
  live ist (Anruf, Aufnahme, Tippen, Laden).
- **Eintritte:** Was auftaucht, kommt ein Stück aus der Richtung, aus der es stammt. Dauer, Kurve und Weg legt
  `src/styles.css` fest; eine Komponente nimmt eine dieser Klassen, nichts Eigenes (geprüft in `src/design-rules.test.ts`).

  | Klasse | Wofür | Bewegung |
  | --- | --- | --- |
  | `enter-content` | der Inhalt neben einer Liste ab `md` | 180 ms, 14 px von rechts |
  | `enter-dialog` | Dialog | am Handy als Sheet 240 ms von unten, sonst 180 ms und 8 px |
  | `enter-pop` | Menü, Auswahl, Popover, Karte eines Anrufs | 120 ms, 4 px vom Knopf weg |
  | `enter-notice` | Meldung und Anruf am unteren Rand | 120 ms, 8 px von unten |
  | `enter-fade` | an Ort und Stelle: Hintergrund eines Dialogs, aufgeklappte Karte, Kalenderansicht | 180 ms, nur Deckkraft |

  - **Nur beim Auftauchen.** Eine Änderung am Offenen (gelesen, markiert, neue Antwort) startet nichts neu: Der `key`
    folgt der Mail, dem Kontakt oder der Aufgabe, nicht ihrem Stand. Schließen ist sofort, damit Fokus und Tasten nicht
    warten. Schnelles Blättern (j, k) kommt ohne Bewegung.
  - **Kein leeres Bild:** Am Desktop beginnt der neue Inhalt nie ganz durchsichtig, denn der alte ist sofort weg. Lädt
    eine Mail noch, bleibt die bisherige 150 ms stehen (nicht bedienbar, `use-next-mail.ts`), danach kommt ein
    Platzhalter in ihrer Form (`mail-placeholder.tsx`). Neue Ansichten zeigen beim Laden einen Platzhalter statt eines
    bloßen „Lädt …“.
  - **Ruhig bleibt**, was beim Tippen oder Überfahren erscheint (Vorschläge, Tooltips), was in einer Liste dazukommt
    oder geht, und die Auswahlleiste.
- **Ansichten am Handy** gleiten gemeinsam, 300 ms: Die neue (Mail, Verfasser, Kanal, Kontakt, Aufgabe, Einstellung)
  schiebt sich von rechts über die alte, die ein Stück zurückweicht und dunkler wird; zurück geht es umgekehrt.
  Mailliste und Ordner liegen nebeneinander, ihre oberste Zeile und die Tab-Leiste stehen still.
  - Der Browser zeigt dabei Bilder beider Ansichten (View Transitions, `src/shell/screen-motion.ts` und `slide-…` in
    `src/styles.css`). Eine Komponente braucht dafür nichts, nur was fest über den Ansichten schwebt, eine Klasse
    `over-screens-…` mit eigenem Namen, sonst läge es so lange darunter.
  - Die Richtung folgt der Tiefe der Ansicht in der Adresse (`src/shell/screen-slide.ts`); eine neue Ansicht über einer
    Liste trägt sich dort ein.
  - Was gleitet, nimmt keine Tipps an. Darum beendet eine Berührung die Bewegung sofort und trifft die neue Ansicht.
  - Nichts gleitet beim Laden, beim Wechsel der App über die Tab-Leiste, wenn der Browser den Wisch zurück selbst
    zeigt, mit „Bewegung reduzieren“ und in Browsern ohne View Transitions samt Typen.
- `prefers-reduced-motion: reduce` schaltet Animationen, Übergänge und Smooth-Scroll sofort ab (`src/styles.css`).
- Keine Layout-Animationen (`transition-all`) und kein Wachsen bei Hover (`hover:scale*`, geprüft in
  `src/design-rules.test.ts`).

## Texte und Testdaten

- **Kurze Meldungen** (Toasts, leere Listen) enden ohne Punkt; ganze Sätze und Hinweise, die mit anderen kombiniert
  werden, behalten ihn.
- Oberfläche zweisprachig in `messages/de.json` und `messages/en.json` über Paraglide (`m.*`), geprüft durch
  `src/messages-usage.test.ts`; Datum und Zahlen über `src/lib/locale.ts`.
- **Anrede „Sie“:** Die deutsche Oberfläche siezt, auch in Meldungen des Servers, Push-Nachrichten, Mails und
  öffentlichen Seiten, denn Kunden und Partner lesen sie mit. Eine Aufforderung heißt „Wählen Sie …“ oder steht in der
  Grundform („Datei wählen“), nie „Wähle …“. `src/messages-address.test.ts` meldet einen „du“-Text in
  `messages/de.json`. Was Personen selbst schreiben (Chat, Mails, Fragen an den Assistenten), bleibt, wie es ist.
- **Eigenes in der Ich-Form, Sätze dazu neutral:** Namen für Eigenes heißen „Mein Postfach“, „Mir zugewiesen“, „Geteilt
  mit mir“, englisch „My mailbox“, „Assigned to me“. Leertexte, Zahlen und kurze Sätze direkt dazu sprechen niemanden an:
  „Keine offenen Mails“, „3 seit dem letzten Besuch“. Längere Hinweise und Aufforderungen siezen („Wählen Sie …“). Kein
  Text mischt beides, außer er nennt eine Beschriftung in Anführungszeichen („Mein Board“). Der Test meldet in beiden
  Sprachen jede Mischung und jeden Leertext (`*_empty`), der jemanden anspricht.
- Screenshots (`bun run screenshots`, `e2e/screenshots.spec.ts`) nur mit den ausgedachten Testdaten „Weber
  Haustechnik“ (`dev/seed-data.ts`, `dev/seed-pim.ts`).
