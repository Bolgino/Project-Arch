# Azimut.Arch

Sito del gruppo per l'**Armadio** (distintivi, specialità, kit promessa) e la **Cambusa** (menu dei campi, lista della spesa, ricette, dispensa). È pensato per il telefono e si può installare come app.

## File

| File | A cosa serve |
| --- | --- |
| `index.html` | Portale con le due frecce: Armadio e Cambusa |
| `aiuto.html` | Guida completa (le stesse istruzioni del tasto **?** in alto, scritte in `AIUTO` dentro `common.js`) |
| `armadio.html`, `armadio.js` | Negozio con zaino, richieste "Serve!", gestione (inventario, ordine al Centro Forniture, carico, kit, movimenti, statistiche) |
| `cambusa.html`, `cambusa.js` | Menu dei campi salvati, lista della spesa, ricette per pasto, dispensa, gestione |
| `common.js`, `common.css` | Codice e stile comuni: configurazione, accesso admin, fogli, avvisi, icone |
| `sw.js`, `manifest.json` | App installabile e funzionamento offline |
| `fonts/` | Barlow Condensed e Atkinson Hyperlegible (licenza OFL) |
| `supabase/migrations/` | Modifiche al database, da applicare in ordine |
| `supabase/functions/notify-admin/` | Funzione che manda le email all'admin |
| `supabase/functions/crea-capo/` | L'admin crea gli account dei capi o dà loro una password nuova |
| `controlla-scadenze.js` | Controllo giornaliero delle scadenze della cambusa (GitHub Action) |

## Manutenzione

In `common.js` c'è `MANUTENZIONE = { portale, armadio, cambusa }`: metti `true` per chiudere una pagina al pubblico. L'admin la vede lo stesso.

## Database

1. `20261014090000_funzioni_armadio_cambusa.sql` aggiunge tabelle, colonne e funzioni. Funziona anche col sito vecchio.
2. `20261014090100_chiusura_accessi.sql` chiude il database: tutti leggono, solo l'admin scrive. Prelievi e rifornimenti passano dalle funzioni controllate. **Va applicata solo dopo che il sito nuovo è online**, perché il sito vecchio scriveva direttamente sulle tabelle.

3. `20261202115850_capi.sql` aggiunge i capi. Compatibile col sito vecchio.

Ruoli nella tabella `profili`:
- `admin`: può fare tutto, e da **Il tuo account → Gestisci capi** aggiunge capi, cambia ruoli, dà password nuove.
- `capo`: può caricare nell'armadio il materiale comprato (tab **Carico**). Ogni carico finisce nei movimenti col suo nome e manda un'email all'admin.
- `sospeso`: entra ma non può fare niente.

## Email

`notify-admin` legge la chiave di Resend dal secret `RESEND_API_KEY` del progetto Supabase (Edge Functions → Secrets). Il destinatario è sempre l'admin, chi chiama la funzione non può cambiarlo.

## Novità

Quando qualcuno apre il sito dopo un aggiornamento, compare una finestra con le novità che lo riguardano: chi non è entrato vede quelle per tutti, i capi anche quelle per i capi, l'admin anche le sue. Ognuno le vede una volta sola; si possono rivedere da **Novità** in fondo alla pagina iniziale o dal tasto **?**.

Quando pubblichi una versione nuova:

1. In `novita.js` cambia `VERSIONE` (es. da `'2.4'` a `'2.5'`).
2. Sempre in `novita.js`, aggiungi in cima a `NOVITA` un blocco con la stessa versione, la data e le voci. Per ogni voce: `per` (`'tutti'`, `'capi'` o `'admin'`), `dove` (`'Sito'`, `'Armadio'` o `'Cambusa'`), `titolo` e `testo`.
3. In `sw.js` cambia `CACHE_NAME`, così i telefoni scaricano i file nuovi.

Se un aggiornamento non cambia niente per chi usa il sito, non serve toccare `novita.js`.

## Senza rete

Ogni pagina salva nel telefono l'ultima copia dei dati che ha letto (`rete.leggiTutto` in `common.js`). Se manca la rete mostra quella, con una barra in alto.

Quello che si fa senza rete finisce in una coda nel telefono (`coda` in `common.js`) e parte da solo quando torna la connessione:

- prelievi dall'armadio
- richieste
- spunte della lista della spesa
- modifiche al menu aperto

Se il server rifiuta un prelievo arrivato dalla coda (per esempio perché nel frattempo i pezzi sono finiti), l'admin riceve un'email per sistemare i numeri. Tutto il resto (inventario, carichi, ricette, gestione) richiede la rete.

