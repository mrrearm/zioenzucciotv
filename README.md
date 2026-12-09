# Zio Enzuccio TV

Applicazione TV in diretta (RSI LA 1, RSI LA 2, TV8, Canale 5, Rai, Mediaset, LA7 e palinsesto giornaliero) pronta per **GitHub Pages** (`https://mrrearm.github.io/zioenzucciotv/`) e **App Android (APK + PWA)**.

## Pubblicazione su GitHub Pages (`mrrearm.github.io/zioenzucciotv`)

1. Crea il repository **`zioenzucciotv`** sull'account GitHub **`mrrearm`** (oppure collegalo se esiste già) e carica il codice sul branch `main`:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Prima pubblicazione Zio Enzuccio TV"
   git remote add origin https://github.com/mrrearm/zioenzucciotv.git
   git push -u origin main
   ```
2. Su GitHub apri **Settings → Pages → Build and deployment → Source** e seleziona **GitHub Actions**.
3. Al termine del workflow **Deploy Zio Enzuccio TV su GitHub Pages**, l'app sarà online su:
   **`https://mrrearm.github.io/zioenzucciotv/`**

> **Opzionale (Proxy RSI & Guida TV Live da server):** se desideri collegare anche il proxy live da GitHub Pages e dall'APK Android, vai in **Settings → Secrets and variables → Actions → Variables** e aggiungi `VITE_API_BASE_URL` con l'URL pubblico del tuo server pubblicato.

## Scaricare l'App Android (`.apk`)

- Ad ogni push su `main`, il workflow **Build APK Android Zio Enzuccio TV** compila automaticamente l'APK Android con:
  - **Icona app** generata dal logo ufficiale di Zio Enzuccio TV (standard + adaptive icon).
  - **Protezione barre di sistema Android**: la barra superiore con orario e percentuale batteria e la barra inferiore dei pulsanti di navigazione restano sempre visibili e non vengono mai coperte dall'app (incluso Android 15+).
- Apri la scheda **Actions → Build APK Android Zio Enzuccio TV → Artifacts** e scarica **`ZioEnzuccioTV-Android-APK`**.
- Inoltre, aprendo `https://mrrearm.github.io/zioenzucciotv/` da Chrome su Android o Safari su iPhone, puoi installarla subito come **App (PWA)** tramite il pulsante **Installa App** nell'intestazione.
