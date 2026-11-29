## 1. Zusatz-Features (Kuratiert)

TerraLog startet auf der Weltkarte. Ein Klick auf ein Land öffnet dessen Detailansicht. „Land als besucht markieren“ funktioniert sofort und ohne Datum. Wer genauer dokumentieren möchte, aktiviert für dieses Land „Städte erfassen“ oder fügt einen Tagebucheintrag hinzu. Diese drei Aktionen bleiben getrennt bedienbar.

| Zusatz-Feature | Umfang | Entscheidung für Sol |
|---|---|---|
| Kontinent-Fortschritt | Weltweit und je Kontinent besuchte Länder als Bruch und gerundeten Prozentwert anzeigen. Die Zählweise ist an der Anzeige abrufbar. | **MVP** |
| Ortsuche | Alle Länder und Gebiete auch per Tastatur auswählen. Im Stadtmodus lokal im geöffneten Land suchen und bei fehlendem Treffer einen eigenen Ort anlegen. | **MVP** |
| Hell, Dunkel und System | Systemeinstellung beim ersten Start übernehmen. Eine explizite Wahl lokal speichern und mit exportieren. | **MVP** |
| Reise-Timeline | Länderübergreifende Chronik aus vorhandenen Besuchen aufbauen. Die Detailansicht eines Ortes enthält schon im MVP dessen Besuchsliste. | **Später** |
| Wunschliste | Geplante Ziele mit eigenem Status führen und vom Reisefortschritt trennen. | **Später** |

## 2. Tech-Stack & Performance-Vorgaben

| Bereich | Verbindliche Entscheidung |
|---|---|
| Build | Node 24 LTS, npm, Vite 8, `@vitejs/plugin-react` 6, React und React DOM 19, TypeScript 5.9 im Strict-Modus. Sol pinnt kompatible Patchstände und checkt das npm-Lockfile ein. CI verwendet `npm ci`. [Vite 8](https://v8.vite.dev/blog/announcing-vite8) |
| Oberfläche | Deutschsprachige SPA, funktionale React-Komponenten, native Formulare und CSS mit Custom Properties, Systemschrift. React verwaltet Auswahl und fachliche Aktionen. Das DOM der Karte bleibt während einer Geste stabil. |
| Karte | SVG mit `d3-geo` 3 (Equal Earth), `topojson-client` 3, `d3-selection` 3, `d3-zoom` 3 und `d3-transition` 3. Projektion, Pfade und Markerkoordinaten bei Geometrie- oder Größenwechsel berechnen. Pan/Zoom transformiert nur die gemeinsame SVG-Gruppe. [D3-Projektionen](https://d3js.org/d3-geo) |
| Daten und Austausch | IndexedDB über `idb` 8, Zod 4 für Laufzeitvalidierung. Browser-APIs für UTF-8, Gzip-Streams, Base64url, Datei-Download und Clipboard. Dieselbe Prüfung gilt für Datei, lokalen Datenstand und die jeweiligen Share-Typen. [idb](https://github.com/jakearchibald/idb) · [Compression Streams](https://developer.mozilla.org/en-US/docs/Web/API/Compression_Streams_API) |
| Datenaufbereitung und Tests | `mapshaper` für gemeinsame Polygonkanten und TopoJSON, `fflate` zum Entpacken der Quelldaten, beide nur als Entwicklungsabhängigkeiten. Vitest 4.1 oder neuer innerhalb 4.x, `fake-indexeddb` und `@playwright/test` 1.x. Typdeklarationen für React, React DOM, Node, die vier D3-Module, GeoJSON, TopoJSON Client und Specification als Dev-Abhängigkeiten. [Vitest und Vite 8](https://vitest.dev/blog/vitest-4-1) |

**Weltkatalog und Zählweise.** V1 führt die 249 zugewiesenen ISO-3166-1-Alpha-2-Codes und zusätzlich `XK` für Kosovo. Alle 250 Ziele sind suchbar, markierbar, teilbar und tagebuchfähig. Der Weltfortschritt zählt 195 Staaten, nämlich 193 UN-Mitglieder sowie den Heiligen Stuhl (`VA`) und Palästina (`PS`). Taiwan, Kosovo und Gebiete sind als weitere Reiseziele auswählbar. Für die Kontinente gilt die feste Zuordnung aus dem Katalog auf Basis von GeoNames (`AF, AS, EU, NA, SA, OC, AN`), genau ein Kontinent je Ziel. Die Kontinentanzeige verwendet dieselbe 195er-Menge, bei Nenner null erscheint „keine gezählten Staaten“. Landnamen auf Deutsch, Zuordnungen und Fokuskoordinaten werden mit dem Katalog versioniert. [ISO 3166](https://www.iso.org/standard/72482.html) · [UN-Mitglieder und Beobachterstaaten](https://www.un.org/tr/node/44724) · [GeoNames](https://www.geonames.org/export/)

**Karten- und Städtedaten.**

- Natural Earth Admin 0 Map Units 1:50m als Quelle verwenden. Jede Karteneinheit über ihren stabilen Quellschlüssel explizit einem Katalogziel oder einer neutralen Fläche zuordnen. Einheiten desselben Ziels vereinigen, gemeinsam vereinfachen, quantisieren und als TopoJSON-Objekt `countries` ausgeben. D3-kompatible Ringorientierung an Landflächen und Löchern prüfen. Jedes Ziel hat außerdem einen geprüften Fokuspunkt im Hauptgebiet. Fehlende oder bei Weltansicht zu kleine Polygone erhalten dort einen auswählbaren Punkt. Das gilt auch für Inseln und Kleinstaaten. [Natural Earth Map Units](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-details/) · [Nutzungsbedingungen](https://www.naturalearthdata.com/about/terms-of-use/)
- GeoNames `cities15000.zip` einmalig zur Datenaufbereitung einlesen, nach ISO-Code gruppieren und je Land maximal 150 Orte übernehmen. Hauptstadteinträge (`PPLC`) zuerst, dann Einwohnerzahl absteigend, bei Gleichstand numerische GeoNames-ID aufsteigend. Ausgeben gemäß `CityPackV1` in Abschnitt 3. Fehlende Katalogorte lassen sich im aktiven Land mit Namen und Koordinaten per Kartenklick oder numerischer Eingabe erfassen. Die gewählte Länderzuordnung wird vor dem Speichern angezeigt. [GeoNames-Dumps und Lizenz](https://www.geonames.org/export/) · [Format der Quelldaten](https://download.geonames.org/export/dump/readme.txt)
- Die versionierten Roharchive liegen nur unter `data/vendor/`. Herkunft, Abrufstand, SHA-256, Lizenz und Änderungen in der Quellenliste vermerken. Erzeugte öffentliche Assets einchecken. Der reguläre Build braucht nach `npm ci` keinen Datenanbieter. In der App ist „Datenquellen“ erreichbar, mit Natural Earth sowie GeoNames, CC BY 4.0 und Bearbeitungshinweis.
- Katalog und Weltgeometrie parallel vom eigenen Pages-Ursprung laden. Städte erst bei Öffnung der Stadtauswahl eines Landes abrufen. Leere Länderpakete enthalten ein leeres Array. Pro Land nur eine laufende Anfrage, erfolgreiche Pakete im Arbeitsspeicher cachen. Bei Länderwechsel späte Ergebnisse ihrem ursprünglichen Land zuordnen. Ein Ladefehler bietet „Erneut versuchen“ und „Eigenen Ort anlegen“. Gespeicherte Marker und geteilte Ziele funktionieren aus ihrem eigenen Datenstand.
- **Budgets für den Produktionsbuild**, gemessen in KiB (1.024 Bytes) mit Gzip-Stufe 9 als einheitlichem Vergleich. Für das erste HTML, CSS und initial benötigte JavaScript gilt zusammen ≤ 220 KiB, Weltgeometrie ≤ 180 KiB, Länderkatalog ≤ 35 KiB, jedes Städtepaket ≤ 24 KiB. Normale minifizierte JSON-Dateien veröffentlichen und HTTP-Komprimierung dem Host überlassen. Beim Kaltstart fallen null Städteabrufe und null Anfragen an Dritte an. Auch die Empfängeransicht lädt externe Inhalte erst auf ausdrücklichen Klick.

**Karte und Bedienung.** Weltansicht 1×, Zoom bis 32×, begrenztes Verschieben, Tasten für Zoom und Zurücksetzen. Beim Fokussieren den sichtbaren Kartenausschnitt abzüglich Detailpanel verwenden. Bei weit verstreuten Landesteilen oder Datumsgrenzen den Fokuspunkt und einen im Katalog hinterlegten Zoom nutzen. Maus und Trackpad unterstützen Ziehen und Zoomen, Touch unterstützt Ziehen und Pinch auf der Karte. Die Besuchsmarkierung erfolgt über eine eigene Aktion im Detail. Fokus und Hover heben ein Ziel schon vor der Markierung hervor. Übergänge dauern 180–300 ms, eine neue Geste unterbricht sie. Besuchte Flächen erhalten eine Akzentfarbe, die zugehörige Marke beim Setzen einen kurzen Impuls. Bei reduzierter Bewegung erfolgt der Wechsel sofort und die Marke erscheint statisch. Die Ländersuche bietet auch für kleine oder überlappende Ziele einen vollständigen Tastaturpfad.

**Linkvorschau.** Ab 900 CSS-Pixeln öffnet „Geteilte Ansicht“ links Karte mit Notiz und rechts die externe Vorschau. Darunter erscheint das Detail als Bottom-Sheet, in dem „Details“ und „Vorschau“ umschalten. Schließen oder Escape stellt Auswahl, Kamera und Fokus wieder her. Ein Link wird erst nach „Vorschau von [Hostname] laden“ als Frame angefordert. Für `photos.google.com`, `photos.app.goo.gl` und `goo.gl/photos/…` direkt den Ersatz „Vorschau durch Anbieter blockiert – Direkt in neuem Tab öffnen“ zeigen, ohne einen Frame oder eine Weiterleitung abzurufen. Für andere externe HTTPS-Ziele einen betitelten Frame mit `sandbox="allow-scripts"` und `referrerpolicy="no-referrer"` anbieten. Links zum eigenen Ursprung nur direkt öffnen. Ein dauerhaft sichtbarer Direktlink öffnet die validierte Originaladresse mit `noopener noreferrer`. „Vorschau fehlt?“ schaltet jederzeit zur Ersatzansicht. Nach acht Sekunden einen neutralen Hinweis einblenden, der Frame bleibt bedienbar. Browser lösen `load` auch bei gesperrten Frames aus und unterdrücken deren `error`-Ereignis. Eine Sperre durch X-Frame-Options oder CSP bleibt deshalb von außen ungewiss. [Verhalten von iframe-Ereignissen](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe#error_and_load_event_behavior)

## 3. Datenmodell & URL-Schema (Exakte TypeScript-Interfaces)

Die Deklarationen bilden den Vertrag für `src/domain/types.ts`. Pflichtfelder mit `null` sind explizite JSON-Werte. Die ID-Typen werden an jeder Datengrenze nach den Regeln unterhalb der Deklarationen geprüft.

```typescript
export type CountryId = string
export type UUID = string
export type CityId = `gn:${number}` | `own:${string}`
export type Continent = 'AF' | 'AS' | 'EU' | 'NA' | 'SA' | 'OC' | 'AN'
export type Theme = 'system' | 'light' | 'dark'

export interface Coordinates {
  lon: number
  lat: number
}
export interface CountryDefinition {
  id: CountryId
  name: string
  continent: Continent
  countsForProgress: boolean
  focus: Coordinates
  focusZoom: number
  worldPoint: boolean
}
export interface CatalogCity {
  id: `gn:${number}`
  name: string
  admin1: string | null
  point: Coordinates
}
export interface CityPackV1 {
  version: 1
  countryId: CountryId
  cities: CatalogCity[]
}

export type VisitDate =
  | { precision: 'year'; year: number }
  | { precision: 'month'; year: number; month: number }
  | { precision: 'day'; year: number; month: number; day: number }
export interface CountryTarget {
  kind: 'country'
  countryId: CountryId
}
export interface CityTarget {
  kind: 'city'
  countryId: CountryId
  cityId: CityId
}
export type Target = CountryTarget | CityTarget
export interface CountryTracking {
  countryId: CountryId
  cityMode: boolean
  marked: boolean
}
export interface SavedCity {
  id: CityId
  countryId: CountryId
  name: string
  admin1: string | null
  point: Coordinates
  marked: boolean
}
export interface Visit {
  id: UUID
  target: Target
  date: VisitDate
  note: string
  link: string | null
}
export interface AppStateV1 {
  version: 1
  theme: Theme
  countries: CountryTracking[]
  cities: SavedCity[]
  visits: Visit[]
}
export interface StoredStateV1 {
  revision: number
  state: AppStateV1
}
export interface BackupV1 {
  format: 'terralog-backup'
  version: 1
  exportedAt: string
  state: AppStateV1
}

export interface SharedCountryV1 {
  kind: 'country'
  countryId: CountryId
  name: string
  point: Coordinates
}
export interface SharedCityV1 {
  kind: 'city'
  countryId: CountryId
  name: string
  point: Coordinates
}
export type SharedPlaceV1 = SharedCountryV1 | SharedCityV1
export interface SharedVisitV1 {
  place: SharedPlaceV1
  date: VisitDate
  note: string
  link: string | null
}
export interface VisitShareV1 {
  version: 1
  kind: 'visit'
  visit: SharedVisitV1
}
export interface CountryHighlightV1 {
  version: 1
  kind: 'country-highlight'
  country: SharedCountryV1
  visits: SharedVisitV1[]
}
export type SharePayloadV1 = VisitShareV1 | CountryHighlightV1
export type SessionView =
  | { mode: 'journal'; selected: Target | null }
  | { mode: 'share'; payload: SharePayloadV1 }
  | { mode: 'invalid-share'; message: string }
```

**Identitäten, Daten und Grenzen.** `CountryId` ist ein Mitglied des V1-Katalogs. `gn:` trägt eine positive dezimale GeoNames-ID ohne führende Nullen, `own:` eine mit `crypto.randomUUID()` erzeugte UUIDv4 in Kleinschreibung. Besuchs-IDs folgen derselben UUID-Regel. Stadtname 1–120 Unicode-Codepunkte, `admin1` höchstens 30. Eigene Städte verwenden `admin1: null`. Koordinaten sind endliche Zahlen in WGS84 mit Länge −180…180 und Breite −90…90, bei Erfassung auf fünf Nachkommastellen runden. D3 erhält sie in der Reihenfolge Länge, Breite. Jahreszahl 1…9999, Monat 1…12, Tage gregorianisch einschließlich Schaltjahr prüfen. Jede Präzision akzeptiert nur die zugehörigen Felder. Datum ohne Uhrzeit und ohne Zeitzonenumrechnung anzeigen. Besuchsliste absteigend nach Jahr, Monat und Tag sortieren, fehlende Teile nur beim Sortieren als 0 behandeln, Gleichstand nach ID aufsteigend. Notiz als Klartext bis 4.000 Unicode-Codepunkte, auch leer. Link optional, absolut, HTTPS, mit Host und ohne Zugangsdaten, maximal 2.048 Zeichen. Erneut beim Einbetten und Öffnen prüfen.

**Zustandsregeln.**

- Erststart mit Version 1, Theme `system` und drei leeren Arrays. Ein fehlender Länderdatensatz bedeutet `cityMode=false` und `marked=false`. Beim ersten Schreibvorgang für das Land den Datensatz anlegen. Ein Stadtziel erfordert eine gespeicherte Stadt mit passendem Land. Ein Besuch darf eine Stadt in derselben Transaktion anlegen. IDs je Sammlung sind eindeutig. Mehrere Besuche am selben Ort und Tag sind zulässig.
- Eine Stadt gilt als besucht, sobald ihre explizite Marke oder mindestens ein Besuch vorliegt. Ein Land gilt als besucht durch die eigene Marke, einen Landesbesuch oder mindestens eine besuchte Stadt. Häkchen, Flächenfarbe und Fortschritt folgen dieser Ableitung. „Markierung entfernen“ entfernt nur die explizite Marke. Bleibt ein Ort über Besuche besucht, zeigt das Detail die Ursache. Besuch löschen erfordert eine eigene Aktion. Fallen alle Gründe weg, sinkt der Zähler. Ein eigener Ortsentwurf ohne Marke und ohne Besuch erhöht keinen Zähler.
- Der Stadtmodus steuert pro Land Erfassung und Sichtbarkeit seiner besuchten Stadtmarker. Ausschalten bewahrt Städte, Besuche, Landesmarke und Fortschritt. Das Landesdetail zeigt weiterhin die Anzahl der Stadtbesuche und den Schalter zum Einblenden. In der Share-Ansicht ist das geteilte Ziel immer sichtbar. Stadtname und Koordinaten werden bei der ersten Übernahme aus dem Katalog mitgespeichert, damit spätere Katalogänderungen und fehlende Städtepakete die Historie erhalten.
- IndexedDB-Datenbank `TerraLog:journal`, DB-Version 1, Store `snapshots`, Schlüssel `current`. Revision startet bei 0, steigt bei jeder Änderung. Lese-, Vergleichs- und Schreibschritt für die Revision in einer `readwrite`-Transaktion ausführen. Nach Commit andere Tabs über einen namensgleichen BroadcastChannel benachrichtigen und bei Fensterfokus neu einlesen. Bei veralteter Bearbeitung Entwurf erhalten und Konflikt anzeigen. Bei veralteter Importvorschau neu vergleichen und bestätigen lassen. „Gespeichert“ erscheint erst nach Transaktionsabschluss. Bei gesperrtem Speicher oder Quotenfehler bleibt der Entwurf kopierbar, der letzte gespeicherte Stand exportierbar, soweit lesbar. Bei unbekannter Version oder beschädigtem Bestand Schreibzugriff sperren und einen lesbaren Rohdatenstand zum Download anbieten.

**Backup und Restore.** Exportiert wird der vollständige persistente Zustand einschließlich eigener Orte, abgeschalteter Modi und Theme als kompaktes UTF-8-JSON `terralog-backup-YYYY-MM-DD.json`. `exportedAt` ist ein UTC-Zeitstempel im Format von `toISOString()`. Kamera, Auswahl, fremde Shares, Revisionszähler und öffentliche Datenpakete gehören zur Sitzung bzw. zum Build. `AppStateV1` ist beim Schreiben auf 8 MiB kompaktes UTF-8-JSON begrenzt, die Importdatei vor dem Lesen auf 10 MiB. So bleibt jeder reguläre Export wieder importierbar.

1. Datei parsen, Format und beide Versionen prüfen, unbekannte Felder, ungültige Werte, doppelte Schlüssel-IDs und verwaiste Referenzen mit verständlichem Feldpfad zurückweisen. Erst den vollständigen Eingang prüfen, dann die Vorschau mit Anzahl neuer, gleicher und abweichender Datensätze anzeigen.
2. **Zusammenführen** ist die Vorauswahl. Neue IDs übernehmen. Bei gleichem Land bzw. gleicher Stadt explizite Marken per logischem ODER vereinigen. Bei bestehenden Ländern den lokalen Stadtmodus, bei bestehenden Städten lokale Namen und Koordinaten sowie `admin1` behalten. Bei gleicher Besuchs-ID und gleichem Ziel bleibt die lokale Fassung. Abweichende Werte und gewinnende Seite in der Vorschau ausweisen. Lokales Theme behalten. Gleiche Stadt-ID unter anderem Land oder gleiche Besuchs-ID mit anderem Ziel ist ein Identitätskonflikt und sperrt „Zusammenführen“. Wiederholter Import erzeugt keine Duplikate.
3. **Überschreiben** zeigt vor der gesonderten Bestätigung auch die Anzahl entfallender Einträge und bietet den Export des bisherigen Stands an. Exakt den Dateizustand einschließlich Theme übernehmen. In beiden Modi das Gesamtergebnis erneut validieren, Größenlimit und Revision prüfen und atomar speichern. Abbruch, Validierungs- oder Speicherfehler lassen den vorherigen Datenstand vollständig erhalten.

**Freigabelink V1.** Öffentliche Adresse ist `https://sl3ndrr.github.io/TerraLog/#share=1.<daten>`. Zur Laufzeit aus eigener Origin und Vite-Basispfad bilden. `<daten>` ist das UTF-8-JSON genau eines `SharePayloadV1`, mit Gzip komprimiert und anschließend als Base64url ohne Padding kodiert. Die äußere 1 bezeichnet den Codec, die innere 1 das Datenschema. Keine Query-Parameter, lokalen IDs oder Abhängigkeiten von einem fremden Reisebuch. Der Fragmentinhalt bleibt beim HTTP-Abruf im Browser. Jede Person mit dem vollständigen Link kann den Inhalt lesen und weitergeben. Diesen Hinweis zusammen mit den tatsächlich ausgewählten Inhalten vor dem Kopieren zeigen. [URI-Fragmente](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment)

- „Besuch teilen“ serialisiert genau einen Besuch. „Landes-Highlight teilen“ nimmt den Landesfokus und null bis drei vom Nutzer ausgewählte Besuche desselben Landes einschließlich ihrer jeweiligen Orte auf. Ohne Auswahl entsteht eine Ortskarte. Bei Landeszielen stammen Name und Punkt aus dem Katalog, bei Städten aus dem gespeicherten Datensatz. Die Vorschau erlaubt es, Notiz oder Link nur für diese Freigabe zu entfernen. Bei zu großem Link Auswahl verkleinern oder Text ausdrücklich kürzen. Nichts stillschweigend abschneiden.
- Beim Senden und Lesen höchstens 8.192 Zeichen für die fertige URL und 64 KiB dekomprimierte UTF-8-Daten zulassen. Empfänger prüft Länge, exaktes Präfix und Base64url-Alphabet vor dem Dekodieren, begrenzt den Gzip-Ausgabestream beim Lesen, dekodiert UTF-8 strikt und prüft danach JSON, Version, Struktur und Werte. Für Shared-Ortsnamen gelten dieselben Textgrenzen wie für Städte. Unbekannte Version, kaputter oder zu langer Link führt zu „Dieser Reiselink kann nicht geöffnet werden“ mit Rückkehr zur eigenen Karte. Clipboard-Fehler zeigen ein markiertes, manuell kopierbares Textfeld.
- Bei Erstaufruf und `hashchange` zuerst die Ansicht bestimmen. Ein gültiger Share fokussiert nach Kartenbereitschaft den Ort bzw. den Landesfokus und öffnet das Detail mit allen ausgewählten Daten. Bei mehreren Besuchen wechselt deren Auswahl Marker, Notiz und Vorschauziel zusammen. Diese Ansicht funktioniert auch mit leerer oder gesperrter IndexedDB. Ein fremder Share schreibt weder beim Öffnen noch beim Schließen ins Tagebuch. „Eigene Karte“ entfernt das Fragment und lädt die lokale Sitzung. Browser-Zurück/Vorwärts muss zu dem tatsächlich in der Adresszeile stehenden Zustand führen.

## 4. Verzeichnis- & Komponentenstruktur

Alle Pfade beginnen im Repository-Root. `<CC>` steht für je eine konkrete Datei pro Katalogcode, etwa `public/data/v1/cities/DE.json`. `dist/` entsteht ausschließlich beim Build.

| Pfad | Verantwortung |
|---|---|
| `IMPLEMENTATION_PLAN.md` | Enthält den Architekturvertrag und die Abnahme für Sol. |
| `.gitignore` | Schließt installierte Pakete, Build-Ausgaben und lokale Testartefakte von Git aus. |
| `.nvmrc` | Hält die in Entwicklung und CI verwendete Node-24-Patchversion fest. |
| `package.json` | Definiert Abhängigkeiten und die Befehle für Entwicklung, Datenerzeugung, Tests, Build und Vorschau. |
| `package-lock.json` | Fixiert die vollständige npm-Auflösung für reproduzierbare Installationen. |
| `tsconfig.json` | Aktiviert strikte Typprüfung, DOM- und Vite-Typen, React-JSX und die Prüfung ohne Ausgabe. |
| `vite.config.ts` | Definiert React-Plugin, Pages-Basispfad, Browserziel, Manifest und Ausgabeverzeichnis. |
| `vitest.config.ts` | Beschränkt die Unit-Test-Erkennung auf `tests/*.test.ts`. |
| `playwright.config.ts` | Startet die Produktionsvorschau und konfiguriert Chromium, Firefox und WebKit mit dem Pages-Basispfad. |
| `index.html` | Liefert den deutschsprachigen HTML-Einstieg, den Viewport und die React-Mountstelle. |
| `.github/workflows/deploy.yml` | Prüft den Produktionsbuild und veröffentlicht das freigegebene Pages-Artefakt. |
| `data/vendor/ne_50m_admin_0_map_units.zip` | Enthält den für die Geometrie verwendeten Natural-Earth-Quellstand. |
| `data/vendor/cities15000.zip` | Enthält den für Städtepakete verwendeten GeoNames-Quellstand. |
| `data/sources.lock.json` | Verzeichnet die Downloadadressen, Versionen bzw. Stichtage, Hashes und Lizenzen der Datenquellen. |
| `data/country-registry.json` | Hält die geprüften 250 Länderdefinitionen einschließlich Anzeigename, Zählgruppe, Kontinent, Punktdarstellung und Fokus fest. |
| `data/map-units.json` | Ordnet jede Natural-Earth-Quell-ID des festgeschriebenen Archivs einem Zielcode oder dem neutralen Wert null zu. |
| `scripts/prepare-data.mjs` | Prüft die Quelldateien und erzeugt deterministisch Katalog, Weltgeometrie und Städtepakete. |
| `scripts/check-assets.mjs` | Prüft Abdeckung, Datenreferenzen und Gzip-Budgets anhand der veröffentlichten Dateien und des Vite-Manifests. |
| `public/data/v1/countries.json` | Liefert die Liste der `CountryDefinition`-Datensätze für Suche, Fokus und Statistik. |
| `public/data/v1/world.topo.json` | Liefert vereinfachte Flächen mit Zielcode bzw. neutralem Flächenattribut für die Weltkarte. |
| `public/data/v1/cities/<CC>.json` | Liefert ausschließlich das `CityPackV1` des angeforderten Landes. |
| `public/attribution.txt` | Nennt Urheber, Quellstände, Bearbeitungen und Lizenzlinks der öffentlichen Kartendaten. |
| `src/main.tsx` | Startet die Anwendung und lädt die gemeinsamen Styles. |
| `src/App.tsx` | Koordiniert Datenstart, Hashwechsel, Auswahl, Theme, Fokuswechsel und Fehlermeldungen der Sitzung. |
| `src/styles.css` | Definiert Darstellung, Themes, Fokuszustände, Breakpoints und reduzierte Bewegung. |
| `src/domain/types.ts` | Enthält die Typverträge aus Abschnitt 3. |
| `src/domain/validation.ts` | Prüft Eingaben, Datenversionen, Referenzen, Datum, Koordinaten, Textgrenzen und URLs. |
| `src/domain/journal.ts` | Führt fachliche Änderungen aus und leitet Besuchsstatus, sortierte Einträge und Fortschritt ab. |
| `src/data/catalog.ts` | Lädt und prüft die statischen Daten relativ zum Basispfad und verwaltet den Städtecache. |
| `src/data/storage.ts` | Verwaltet IndexedDB-Transaktionen, Revisionskonflikte, Speicherfehler und Tab-Synchronisierung. |
| `src/data/backup.ts` | Exportiert JSON und berechnet für beide Importmodi die Vorschau und den validierten Folgezustand. |
| `src/share/codec.ts` | Baut und liest die größenbegrenzten, versionierten Share-Fragmente. |
| `src/share/snapshot.ts` | Erzeugt aus der bewussten Auswahl die eigenständigen Besuchs- und Länderfreigaben. |
| `src/map/WorldMap.tsx` | Rendert Weltflächen, Auswahlpunkte und sichtbare Stadtmarker und meldet die Ortsauswahl. |
| `src/map/camera.ts` | Berechnet Projektion, Pan-Grenzen, Zoom und unterbrechbare Fokusfahrten für den sichtbaren Ausschnitt. |
| `src/ui/PlaceSearch.tsx` | Bietet Tastatursuche für Länder und Städte sowie den Einstieg in die manuelle Ortserfassung. |
| `src/ui/PlaceDetails.tsx` | Zeigt Marken, Stadtmodus, Ortsanlage und Besuche für ein gewähltes Land oder eine Stadt. |
| `src/ui/VisitEditor.tsx` | Erfasst und bearbeitet Kalenderpräzision, Notiz und Link eines Besuchs. |
| `src/ui/Progress.tsx` | Zeigt die Welt- und Kontinentwerte zusammen mit ihrer Zählweise. |
| `src/ui/BackupPanel.tsx` | Führt durch Export, Dateiwahl, Importvergleich und Bestätigung. |
| `src/ui/SharePanel.tsx` | Zeigt die Auswahl vor dem Teilen und das schreibgeschützte Detail beim Empfang. |
| `src/ui/DetailLayout.tsx` | Ordnet Karte, Detail, Bottom-Sheet und Linkvorschau passend zum verfügbaren Platz an. |
| `src/ui/LinkPreview.tsx` | Steuert Anbieterprüfung, bewusste Aktivierung, Frame-Lebenszyklus und Direktlink. |
| `tests/journal.test.ts` | Prüft Statusableitung, Datumspräzision, Datengrenzen und Mehrfachbesuche. |
| `tests/storage-backup.test.ts` | Prüft Persistenz, Importmodi, Konflikte und atomaren Abbruch mit simuliertem IndexedDB. |
| `tests/share.test.ts` | Prüft Codec, Auswahlgrenzen, Validierung und eigenständige Freigaben. |
| `tests/e2e/terralog.spec.ts` | Prüft die zentralen Reise-, Freigabe-, Vorschau- und Restore-Abläufe gegen den statischen Build. |

## 5. Ausführungsplan für GPT-6.2 Sol (Atomare Arbeitspakete)

Jede Zeile endet mit einer beobachtbaren Abnahme. Die erste durchgängige Reise ist ein allein markiertes Land, die zweite ein Land mit zwei Besuchen derselben Stadt. Beide Fälle bis zum Release als Regressionstests beibehalten.

**Phase 1 – Statische Basis und Geodaten**

| Schritt | Umsetzung | Akzeptanzkriterium |
|---|---|---|
| 1.1 Build festlegen | Dateien für Vite, TypeScript, npm und HTML anlegen. In `vite.config.ts` für Entwicklung, Build und Preview `base` auf exakt `/TerraLog/`, `build.outDir` auf `dist`, `build.target` auf `es2022` und `build.manifest` auf `true` setzen. Für öffentliche Dateien immer `import.meta.env.BASE_URL` voranstellen. | Nach `npm ci` und `npm run build` liefert `npm run preview` unter `/TerraLog/` die Startseite. Kein referenziertes Asset verlangt `/assets/` oder `/data/` auf Domain-Ebene. [Vite auf GitHub Pages](https://vite.dev/guide/static-deploy.html#github-pages) |
| 1.2 Katalog festschreiben | Quellen und Mapping erfassen, deutsche Namen, Ländergruppe, Kontinent sowie Fokuswerte prüfen. Zielcode auf jedes Polygon übertragen, neutrale Flächen explizit kennzeichnen. | Genau 250 eindeutige Ziele, 195 zählend, je Ziel ein gültiger Fokus. Jede Quellfläche ist zugeordnet und jedes Ziel hat eine Fläche oder einen sichtbaren Auswahlpunkt. Vatikan, Palästina, Kosovo, Taiwan und Tuvalu haben je eine eigene ID und einen Kartenanker, auch wenn ein Quellpolygon fehlt. |
| 1.3 Assets erzeugen | `npm run data:prepare` aus den festgeschriebenen Archiven ausführen und Ergebnisse einchecken. Für Städte die Länderkennung im Paket gegen Pfad und Katalog prüfen. | Zwei Läufe liefern bytegleiche Dateien. Es gibt 250 Pakete mit je 0–150 eindeutigen Orten. Ab diesem Schritt führt `npm run build` nach Typprüfung und Vite auch `scripts/check-assets.mjs` aus. Die Größenbudgets für Kartendaten greifen, die Attribution ist erreichbar und eine falsche Quellprüfsumme bricht die Erzeugung ab. |

**Phase 2 – Lokales Reisebuch und interaktive Karte**

| Schritt | Umsetzung | Akzeptanzkriterium |
|---|---|---|
| 2.1 Domäne umsetzen | Typen aus Abschnitt 3 übernehmen, strikte Validatoren, Mutation und Ableitung zentral implementieren. | Tests unterscheiden Jahr 2024, März 2024 und 29.02.2024. Der 29.02.2023 wird abgelehnt. Deutschland plus zwei Besuche in Berlin ergeben weltweit 1/195. Alle Marken und Besuche entfernen führt zu 0/195. |
| 2.2 Speicherung anschließen | Lokales Reisebuch erst im Journalmodus öffnen, erfolgreich geprüfte Änderungen transaktional speichern und nach Commit anzeigen. | Neuladen erhält den Zustand. Gleichzeitige Bearbeitung desselben Besuchs in zwei Tabs meldet einen Konflikt. Ein simulierter Quotenfehler bestätigt keinen Schreibvorgang, der vorige Stand bleibt lesbar. |
| 2.3 Weltansicht bauen | SVG-Karte, Fokus, Zoom, Fortschritt, Suche und Themes verbinden. Stadtmarker aus `SavedCity` beziehen und ihre Hit-Fläche beim Zoomen stabil halten. | Maus, Touch und Tastatur führen zum selben Landesdetail. Zoom/Pan erzeugt keine neuen Netzwerkabrufe oder Pfadberechnungen pro Frame. Über die Suche erreichbare Kleinstaaten erhalten einen sichtbaren Fokus. Systemtheme und manuelle Auswahl sind unterscheidbar. |
| 2.4 Ortserfassung vervollständigen | Separate Aktionen für Landesmarke, City-Toggle, Trefferauswahl, eigene Stadt und Besuchs-CRUD anschließen. Bei gleichen Städtenamen Region und bei Bedarf Koordinaten anzeigen. | Frankreich lässt sich ohne Datum abhaken. Für Japan lassen sich bei aktivem Modus zwei Besuche zu derselben Stadt und ein eigener Ort anlegen. Nur Japans Paket wird beim Öffnen seiner Stadtauswahl geladen. Toggle aus/ein erhält alle Daten und den Länderzähler, blendet aber die zugehörigen Marker aus/ein. Bearbeiten und Löschen eines einzelnen Besuchs wirken nur auf dessen ID. |

**Phase 3 – Datenaustausch und Empfängeransicht**

| Schritt | Umsetzung | Akzeptanzkriterium |
|---|---|---|
| 3.1 Backup und Restore liefern | Dateidownload, zweistufigen Import mit Vorschau und Revisionsprüfung anschließen. | Export → Überschreiben in leerem Profil ergibt denselben fachlichen Zustand. Zweimal Zusammenführen erzeugt keine zusätzlichen Zeilen. Tests belegen lokale Vorrangregeln, Abbruch bei widersprüchlichem Ziel, unbekannter Version, überschrittener Größe und verwaister Stadt-ID. Abbrechen verändert keine Daten. |
| 3.2 Share-Codec und Erzeugung liefern | Einzelbesuch und Landes-Highlight separat aufbauen, Auswahl und tatsächlichen Inhalt vor dem Kopieren zeigen. | Umlaute, Emoji, mehrzeilige Notiz, alle drei Datumspräzisionen und Link überstehen den Roundtrip. Ein fremder Besuch außerhalb der Auswahl und alle lokalen IDs fehlen im dekodierten Payload. Tests decken Grenzlänge und zu großen Gzip-Ausgabestrom ab. Eine entfernte Notiz bleibt im eigenen Tagebuch erhalten. |
| 3.3 Empfängerfluss liefern | Share vor Persistenzzugriff auswerten, Karte fokussieren und das schreibgeschützte Detail öffnen. Fehler- und Rückkehrpfad anschließen. | Ein frisches Browserprofil öffnet einen Stadtbesuch beim Reload direkt mit Marker, Datum, Text und Link. Auch ein Land ohne Besuche ist teilbar. Länder-Highlights mit drei Besuchen erlauben Ortswechsel. Ein geteilter eigener Ort braucht kein Städtepaket. Vor und nach dem Öffnen sind lokale Einträge identisch, im frischen Profil wird keine Journal-DB angelegt. |
| 3.4 Split-Screen und Ersatzansicht liefern | Desktopspalten, mobile Umschaltung und Anbieterbehandlung aus Abschnitt 2 verbinden. Beim Wechsel oder Schließen den alten Frame entfernen. | Ein im Browsertest kontrolliertes, einbettbares HTTPS-Dokument erscheint rechts erst nach Aktivierung. Google-Fotos-Testlinks lösen null Anbieterabrufe aus und zeigen den geforderten Ersatztext. Ein kontrollierter Fremdursprung mit `X-Frame-Options: DENY` bzw. CSP `frame-ancestors 'none'` lässt den Direktlink erreichbar. Tests brauchen kein öffentliches Testalbum. |

**Phase 4 – Geräteabnahme und GitHub Pages**

| Schritt | Umsetzung | Akzeptanzkriterium |
|---|---|---|
| 4.1 Geräte und Bedienhilfen prüfen | In Playwright Chromium, Firefox und WebKit sowie Touch-Viewports prüfen. Testgrößen 390×844, 768×1024 und 1440×900. Im Sheet Fokus beim Öffnen setzen und beim Schließen zurückgeben. Alle Aktionen haben zugängliche Namen, sichtbare Tastaturfokusse und mindestens 44×44 CSS-Pixel große Bedienelemente außerhalb der Kartenflächen. | Auf dem Smartphone sind Notiz, Link, Speichern und Schließen auch mit Bildschirmtastatur und gescrolltem Sheet erreichbar. Am Tablet funktionieren Wechsel zwischen Karte und Vorschau sowie Pinch-Zoom. Am Desktop bleiben Karte und Notiz im Split sichtbar. Bei reduzierter Bewegung gibt es keine Kamerafahrt. Status ist über Text oder Symbol und Farbe erkennbar. |
| 4.2 Produktionsstand abnehmen | `npm test` (Vitest, einmalig), `npm run build` (Typprüfung, Vite-Build und Assetprüfung in dieser Reihenfolge) und `npm run test:e2e` gegen `vite preview` ausführen. Im Assetcheck initiale statische Imports einschließlich CSS transitiv genau einmal summieren. Kaltstart und Shareaufruf im Netzwerkprotokoll prüfen. | Alle Tests und Budgets sind grün. Ein Besuch ist nach Reload vorhanden, ein Backup nach Restore nutzbar, ein unveränderter Share-Link im zweiten Kontext lesbar. Das Netzwerkprotokoll enthält bis zur externen Nutzeraktion nur statische TerraLog-Dateien. |
| 4.3 Pages-Workflow anschließen | In Settings → Pages die Quelle „GitHub Actions“ setzen. Workflow auf Push nach `main` und manuell für `main` auslösen. Prüfjob unter Ubuntu mit `contents: read` und `pages: read`, `actions/checkout`, `actions/setup-node` aus `.nvmrc`, npm-Cache, `npm ci`, Unit-Tests, `npm run build`, Playwright-Browserinstallation mit Systemabhängigkeiten und E2E ausführen. `actions/configure-pages` für Pages-Metadaten einsetzen und ausschließlich `dist/` mit `actions/upload-pages-artifact` hochladen. Separater Deployjob benötigt den erfolgreichen Prüfjob, die Umgebung `github-pages`, `pages: write` und `id-token: write`. Mit `actions/deploy-pages` veröffentlichen und dessen `page_url` als Umgebungs-URL ausweisen. Offizielle Actions auf verifizierte Release-Commit-SHAs pinnen, Deployments in der Concurrency-Gruppe `pages` serialisieren. | Ein fehlgeschlagener Test verhindert die Veröffentlichung. Der erfolgreiche Workflow liefert unter `https://sl3ndrr.github.io/TerraLog/` HTML, Karten- und Städteassets mit HTTP 200. Einen vorab erzeugten Share-Link direkt in einem frischen Tab öffnen und neu laden. Ausschnitt und Detail bleiben korrekt. Abschließend aus einem sauberen Checkout mit `npm ci` und `npm run build` den freigegebenen Stand bestätigen. [GitHub-Pages-Workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) |
