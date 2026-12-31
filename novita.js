// =====================================================================
// Azimut.Arch · Novità
// Alla prima apertura dopo un aggiornamento mostra cosa è cambiato,
// solo le cose che riguardano chi sta guardando.
//
// QUANDO PUBBLICHI UNA VERSIONE NUOVA:
//   1. cambia VERSIONE qui sotto (es. da '2.4' a '2.5')
//   2. aggiungi in cima a NOVITA un blocco con la stessa versione e la data
//   3. cambia CACHE_NAME in sw.js, così i telefoni scaricano i file nuovi
//
// "per" dice chi vede la novità: 'tutti', 'capi' (capi e admin), 'admin'.
// "dove" è la sezione: 'Sito', 'Armadio' o 'Cambusa'.
// Nel testo puoi usare <b>grassetto</b>.
// =====================================================================

const VERSIONE = '2.5';

const NOVITA = [
    { versione: '2.5', data: '2026-12-31', voci: [
        { per: 'tutti', dove: 'Sito', titolo: 'Funziona anche senza rete',
          testo: 'Se manca la connessione vedi l\'armadio, le ricette e i menu com\'erano l\'ultima volta. Se prendi dei pezzi, mandi una richiesta o spunti la lista della spesa, resta tutto sul telefono e parte da solo quando torna la rete. Una barra in alto ti dice cosa sta aspettando.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Un ordine più corto',
          testo: 'L\'<b>Ordine</b> propone solo quello che è sotto soglia e che qualcuno ha preso nell\'ultimo anno, più le richieste. Quello che non prende nessuno resta in fondo, chiuso e a zero: lo aggiungi se serve, o lo togli dalle proposte in un colpo.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Sistema le soglie',
          testo: 'In <b>Inventario</b> tocca <b>Sistema le soglie</b>: per ogni oggetto scegli sotto quanti pezzi va nell\'ordine e se riordinarlo. Accanto vedi quanti ne sono stati presi e la soglia consigliata.' }
    ] },
    { versione: '2.4', data: '2026-12-30', voci: [
        { per: 'tutti', dove: 'Sito', titolo: 'Ti diciamo cosa è cambiato',
          testo: 'Quando il sito si aggiorna, la prima volta che lo apri ti mostra le novità che ti riguardano. Le ritrovi sempre in fondo alla pagina iniziale, in <b>Novità</b>.' }
    ] },
    { versione: '2.3', data: '2026-12-22', voci: [
        { per: 'tutti', dove: 'Cambusa', titolo: 'Carica un menu vecchio',
          testo: 'In <b>Menu</b> tocca <b>Carica un menu vecchio</b> e incolla il menu e la spesa di un campo passato, da Fogli Google, Excel o WhatsApp.' },
        { per: 'tutti', dove: 'Cambusa', titolo: 'Com\'è andata?',
          testo: 'Dopo un campo apri il suo menu e tocca <b>Com\'è andata?</b>: per ogni ingrediente segni se è avanzato, se era giusto o se è mancato.' },
        { per: 'tutti', dove: 'Cambusa', titolo: 'Dosi imparate',
          testo: 'In <b>Dosi imparate</b> il sito confronta le ricette con quello che avete usato davvero nei campi e propone di quanto cambiare le dosi.' },
        { per: 'admin', dove: 'Cambusa', titolo: 'Correggi le ricette con un tocco',
          testo: 'In <b>Dosi imparate</b> tocca <b>Correggi</b> e la ricetta prende la dose proposta. Puoi scegliere da quali campi imparare.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Inventario veloce',
          testo: 'In <b>Gestione → Inventario</b> tocca <b>Fai l\'inventario</b>: conti oggetto per oggetto davanti all\'armadio, puoi interrompere e riprendere, e alla fine salvi tutto in un solo movimento.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Correzioni annullabili',
          testo: 'Anche le correzioni delle quantità ora si annullano dai <b>Movimenti</b>, e mostrano da quanto a quanto sono passate.' }
    ] },
    { versione: '2.2', data: '2026-12-13', voci: [
        { per: 'tutti', dove: 'Armadio', titolo: 'Richieste con le quantità',
          testo: 'In <b>Richieste</b> cerchi l\'oggetto, scegli quanti pezzi servono con <b>−</b> e <b>+</b> e mandi più oggetti insieme dalla barra in basso. Puoi chiedere anche cose che non sono ancora nell\'armadio.' },
        { per: 'tutti', dove: 'Armadio', titolo: 'La scheda di ogni oggetto',
          testo: 'Tocca un distintivo per vedere quanti ce ne sono, se è già ordinato o richiesto, e prenderlo o richiederlo da lì.' },
        { per: 'tutti', dove: 'Armadio', titolo: 'Le richieste si sommano',
          testo: 'Se qualcuno ha già chiesto lo stesso oggetto, i tuoi pezzi si aggiungono alla sua richiesta, con il tuo nome accanto.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Richieste nell\'email e nell\'ordine',
          testo: 'Ti arriva un\'email per ogni richiesta e ogni <b>Serve!</b>. L\'<b>Ordine</b> propone almeno i pezzi richiesti, e gli oggetti nuovi chiesti a mano li crei nell\'armadio con <b>Crealo nell\'armadio</b>.' }
    ] },
    { versione: '2.1', data: '2026-12-02', voci: [
        { per: 'tutti', dove: 'Sito', titolo: 'Il tasto ?',
          testo: 'In alto in ogni pagina c\'è il tasto <b>?</b> con le istruzioni di quella pagina. Da lì apri anche la guida completa.' },
        { per: 'capi', dove: 'Armadio', titolo: 'Carica quello che hai comprato',
          testo: 'Con il tuo account puoi mettere nell\'armadio il materiale che hai comprato: entra con il lucchetto e tocca <b>Carico</b>. Il carico resta nei movimenti con il tuo nome.' },
        { per: 'capi', dove: 'Sito', titolo: 'Cambia la tua password',
          testo: 'Tocca l\'omino in alto a destra e poi <b>Cambia password</b>.' },
        { per: 'admin', dove: 'Sito', titolo: 'Gestione dei capi',
          testo: 'Dall\'omino in alto, <b>Gestisci capi</b>: crei gli account, scegli chi è capo e chi admin, sospendi e rifai le password. Ti arriva un\'email per ogni carico fatto da un capo.' }
    ] },
    { versione: '2.0', data: '2026-10-14', voci: [
        { per: 'tutti', dove: 'Sito', titolo: 'Sito nuovo, fatto per il telefono',
          testo: 'Armadio e Cambusa rifatti da capo: tasti grandi e più leggibili. Il magazzino non c\'è più.' },
        { per: 'tutti', dove: 'Armadio', titolo: 'Lo zaino',
          testo: 'Tocca <b>Prendi</b>: i pezzi vanno nello zaino e i numeri scendono subito, anche quelli dentro i kit. Poi confermi dalla barra in basso.' },
        { per: 'tutti', dove: 'Armadio', titolo: 'Serve!',
          testo: 'Sugli oggetti finiti c\'è il tasto <b>Serve!</b> per dire che vanno ricomprati.' },
        { per: 'tutti', dove: 'Cambusa', titolo: 'Menu dei campi e lista della spesa',
          testo: 'I menu restano salvati e si duplicano da un anno all\'altro. La lista della spesa è divisa per reparto e si spunta dal telefono, anche in due.' },
        { per: 'tutti', dove: 'Cambusa', titolo: 'Ricette per pasto',
          testo: 'Ogni ricetta dice se va bene per colazione, pranzo, merenda, cena o al sacco, e nel menu ti propone quelle giuste.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Ordine al Centro Forniture',
          testo: 'La lista di cosa ordinare si prepara da sola con esauriti, sotto soglia e richiesti. Quando arriva il pacco tocchi <b>È arrivato</b> e si carica tutto.' },
        { per: 'admin', dove: 'Armadio', titolo: 'Movimenti e statistiche',
          testo: 'Ogni prelievo e carico si può annullare, e le <b>Statistiche</b> mostrano cosa esce di più.' }
    ] }
];

const novita = {
    // Livelli che chi guarda può vedere
    livelli() {
        return ['tutti', ...(auth.capo ? ['capi'] : []), ...(auth.admin ? ['admin'] : [])];
    },
    // Confronta due versioni: '2.10' viene dopo '2.9'
    cfr(a, b) {
        const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
        for (let i = 0; i < Math.max(x.length, y.length); i++) {
            const d = (x[i] || 0) - (y[i] || 0);
            if (d) return d;
        }
        return 0;
    },
    // Fino a che versione questo telefono aveva già usato il sito prima di questa funzione.
    // Si capisce dai dati che ogni versione salvava nel telefono; un telefono nuovo non vede novità.
    indovinaBase() {
        let chiavi;
        try { chiavi = Object.keys(localStorage); } catch { return VERSIONE; }
        const ha = (...prefissi) => chiavi.some(k => prefissi.some(p => k.startsWith(p)));
        if (ha('arch_conta', 'arch_dosi_esclusi')) return '2.3';
        if (ha('arch_richiesta')) return '2.2';
        if (ha('arch_aiuto_visto_')) return '2.1';
        if (ha('arch_', 'sb-')) return '2.0';
        if (ha('azimut_')) return '1.0';
        return VERSIONE;
    },
    base() {
        let b = store.get('novita_base');
        if (!b) { b = this.indovinaBase(); store.set('novita_base', b); }
        return b;
    },
    // Ultima versione già vista per ogni livello (un capo che entra dopo vede anche le novità per i capi)
    vistaPer(livello) {
        return store.get('novita_viste', {})[livello] || this.base();
    },
    segnaViste() {
        const viste = store.get('novita_viste', {});
        for (const l of this.livelli()) viste[l] = VERSIONE;
        store.set('novita_viste', viste);
    },
    gruppi(soloNuove) {
        const livelli = this.livelli();
        return NOVITA.map(g => ({
            ...g,
            voci: g.voci.filter(v => livelli.includes(v.per) && (!soloNuove || this.cfr(g.versione, this.vistaPer(v.per)) > 0))
        })).filter(g => g.voci.length);
    },

    monta() {
        document.body.insertAdjacentHTML('beforeend', `
        <section class="foglio" id="foglio-novita" role="dialog" aria-modal="true" aria-labelledby="novita-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="novita-titolo">Novità</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <div class="foglio-corpo" id="novita-corpo"></div>
            <div class="foglio-piede"><button class="btn btn-primario btn-grande" type="button" data-chiudi>Ho capito</button></div>
        </section>`);
        $('#foglio-novita').addEventListener('chiuso', () => this.segnaViste());
        document.addEventListener('click', (e) => { if (e.target.closest('[data-novita]')) { e.preventDefault(); this.apri(false); } });
    },

    // Da chiamare quando si sa chi è entrato: se c'è qualcosa di nuovo per lui, apre il foglio
    controlla() {
        const nuove = this.gruppi(true);
        if (!nuove.length) { this.segnaViste(); return; }
        setTimeout(() => { if (!ui._pila.length) this.apri(true); }, 700);
    },

    apri(soloNuove) {
        const gruppi = this.gruppi(soloNuove);
        const etichetta = { capi: 'Per i capi', admin: 'Solo admin' };
        const voce = v => `<li class="novita-voce ${esc(v.dove)}">
            <span class="novita-dove">${esc(v.dove)}</span>
            <h4>${esc(v.titolo)}${v.per !== 'tutti' ? ` <span class="aiuto-per">${etichetta[v.per]}</span>` : ''}</h4>
            <p>${v.testo}</p></li>`;
        const testa = g => `Versione ${esc(g.versione)} <span class="novita-data">${new Date(g.data + 'T12:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</span>`;
        $('#novita-titolo').textContent = soloNuove ? 'Cosa c\'è di nuovo' : 'Novità';
        $('#novita-corpo').innerHTML = `
            <p class="tenue" style="margin-bottom:14px">${soloNuove ? 'Il sito si è aggiornato dall\'ultima volta che l\'hai aperto. Ecco cosa cambia per te.' : 'Tutto quello che è cambiato nel sito, dalla versione più recente.'}</p>
            ${gruppi.map((g, i) => i === 0
                ? `<section class="novita-versione"><h3>${testa(g)}</h3><ul class="novita-lista">${g.voci.map(voce).join('')}</ul></section>`
                : `<details class="novita-versione"><summary>${testa(g)}<span class="novita-conta">${g.voci.length === 1 ? '1 novità' : `${g.voci.length} novità`}</span></summary><ul class="novita-lista">${g.voci.map(voce).join('')}</ul></details>`
            ).join('') || '<p class="tenue">Nessuna novità.</p>'}`;
        ui.apri('foglio-novita');
    }
};

// Subito, prima che le pagine salvino qualcosa nel telefono: altrimenti un telefono nuovo sembrerebbe già usato
novita.base();
