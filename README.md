# TerraLog

TerraLog ist ein Reisebuch mit interaktiver Weltkarte. Reiseeinträge werden lokal im Browser gespeichert. Die App unterstützt Backups und Freigaben.

## Lokal starten

Für die lokale Entwicklung und den Pages-Build gilt Node.js 26.15.0 LTS aus `.nvmrc` mit npm 12.2.3. Das Projekt unterstützt außerdem Node.js 24 LTS ab 24.24.0.
Mit nvm unter macOS oder Linux wählen `nvm install` und `nvm use` die Version aus `.nvmrc`.

```sh
npm install --global npm@12.2.3
npm ci
npm run dev
```

`npm test` führt die Unit-Tests aus. `npm run build` erstellt den Produktionsbuild.
Mit `npx playwright install chromium firefox webkit` und anschließend `npm run test:e2e` lässt sich der Produktionsbuild unter `/TerraLog/` in drei Browsern und den beiden Geräteprofilen prüfen.
`npm run data:prepare` erzeugt die eingecheckten Karten- und Städtepakete aus den versionierten Quellarchiven.

## Mitwirkende

- [sl3ndrr](https://github.com/sl3ndrr)
- [Codex](https://github.com/codex)
