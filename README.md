# Zio Enzuccio TV

Applicazione TV in diretta (RSI LA 1, RSI LA 2, TV8, Canale 5, Rai, Mediaset, LA7 e palinsesto giornaliero) pronta per **GitHub Pages** (`https://mrrearm.github.io/zioenzucciotv/`) e **App Android (APK + PWA)**.

## Pubblicazione automatica (GitHub Pages + APK Android)

Ad ogni push sul branch `main`, il workflow **Deploy GitHub Pages & Build APK Android** esegue in automatico:
1. **Build & Deploy su GitHub Pages** → pubblica il sito su `https://mrrearm.github.io/zioenzucciotv/` (assicurati che in **Settings → Pages → Build and deployment → Source** sia selezionato **GitHub Actions**).
2. **Build APK Android** → compila automaticamente **`ZioEnzuccioTV-Android.apk`** scaricabile dalla scheda **Actions → Artifacts (`ZioEnzuccioTV-Android-APK`)** con:
   - **Icona app** dal logo caricato (standard + adaptive icon).
   - **Protezione barre di sistema Android**: la barra superiore (orario e percentuale batteria) e la barra inferiore (pulsanti di navigazione) restano sempre visibili (anche su Android 15+).
   - **RSI LA 1, RSI LA 2, TV8, Rai e Mediaset pronti direttamente nell'app Android** senza blocchi Mixed Content.

## Abilitare RSI LA 1 e RSI LA 2 anche online su GitHub Pages (`mrrearm.github.io/zioenzucciotv`)

GitHub Pages è un hosting **statico solo HTTPS** (senza server Node.js), quindi i browser bloccano i flussi HTTP diretti di RSI LA 1 e RSI LA 2 per sicurezza Mixed Content. Per vederli direttamente anche su `mrrearm.github.io/zioenzucciotv`:
1. Pubblica il backend di questo progetto (es. Cloud Run / Render / Railway — `npm run build && npm start`) per ottenere un URL HTTPS pubblico.
2. Nel repository GitHub vai su **Settings → Secrets and variables → Actions → Variables** e aggiungi la variabile:
   - **Nome:** `VITE_API_BASE_URL`
   - **Valore:** l'URL HTTPS del tuo server pubblicato (es. `https://tuo-server.example.com`)
3. Riavvia il workflow dalla scheda **Actions**: GitHub Pages userà automaticamente il proxy HTTPS per **RSI LA 1**, **RSI LA 2**, **TV8**, **Rai 4/5/Movie/Premium** e la guida TV live.
