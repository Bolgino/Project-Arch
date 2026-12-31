// =====================================================================
// Azimut.Arch · Armadio
// Negozio con zaino, richieste "Serve!", gestione admin (inventario,
// ordine al Centro Forniture, carico, kit, movimenti, statistiche).
// =====================================================================

const CATEGORIE = { LC: 'L/C', EG: 'E/G', RS: 'R/S', Capi: 'Capi', Generale: 'Generale' };
const ORDINE_CAT = ['LC', 'EG', 'RS', 'Capi', 'Generale'];

const state = {
    oggetti: [], mappa: new Map(),
    kit: [], compPerKit: new Map(),
    richieste: [], ordini: [],
    richiesta: store.get('richiesta', []),
    conta: store.get('conta', null),
    soglie: store.get('soglie', null),                 // { filtro, testo, valori: { [id]: { soglia, riordina } } } (bozza nel telefono)
    maiAperti: false,                                  // nell'ordine, la sezione degli oggetti che nessuno prende è aperta
    movimenti: null,                                   // caricati solo per l'admin
    zaino: store.get('zaino', []),                     // [{ tipo: 'item' | 'kit', id, qty }]
    filtro: { testo: '', categoria: 'tutte', esauriti: store.get('mostra_esauriti', false) },
    vista: 'negozio',
    tab: store.get('tab_admin', 'inventario'),
    inv: { testo: '', filtro: 'tutti' },
    carico: {},                                        // oggetto_id -> pezzi da caricare
    caricoTesto: '',
    bozza: store.get('bozza_ordine', {}),              // oggetto_id -> pezzi (modifiche alla proposta)
    statAnno: 'ultimi12',
    kitModifica: null,                                 // { id, nome, pezzi: [{ oggetto_id, qty }] }
    arrivo: null                                       // { ordine, qty: { id: n } }
};

// ---------- Utilità ----------
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const catDi = o => (CATEGORIE[o.categoria] ? o.categoria : 'Generale');
const disp = o => Number(o.quantita_disponibile) || 0;
const soglia = o => Number(o.soglia_minima) || 0;
const compDi = id => state.compPerKit.get(id) || [];
const bello = s => s.replace(/\bEG\b/g, 'E/G').replace(/\bLC\b/g, 'L/C').replace(/\bRS\b/g, 'R/S').replace(/Progressione Personale/i, 'Progressione personale');

function calcolaGruppi() {
    const primo = {};
    for (const o of state.oggetti) if (!o.nome.includes(':')) { const w = o.nome.trim().split(/\s+/)[0]; primo[w] = (primo[w] || 0) + 1; }
    for (const o of state.oggetti) {
        const n = o.nome.trim(), i = n.indexOf(':');
        if (i > 0) { o._gruppo = bello(n.slice(0, i).trim()); o._corto = n.slice(i + 1).trim(); continue; }
        const w = n.split(/\s+/)[0];
        o._gruppo = primo[w] >= 3 && n.length > w.length ? w : 'Altri distintivi';
        o._corto = bello(n);
    }
    for (const k of state.kit) {
        const conta = {};
        for (const c of compDi(k.id)) { const o = state.mappa.get(c.oggetto_id); if (o && catDi(o) !== 'Generale') conta[catDi(o)] = (conta[catDi(o)] || 0) + 1; }
        k._cat = Object.entries(conta).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Generale';
    }
}

// Pezzi già nello zaino per ogni oggetto (i kit contano i loro componenti)
function riservati() {
    const m = new Map();
    const add = (id, q) => m.set(id, (m.get(id) || 0) + q);
    for (const r of state.zaino) {
        if (r.tipo === 'item') add(r.id, r.qty);
        else for (const c of compDi(r.id)) add(c.oggetto_id, (c.quantita_necessaria || 1) * r.qty);
    }
    return m;
}
const rimasti = (o, ris) => disp(o) - (ris.get(o.id) || 0);
function kitMax(k, ris) {
    const comps = compDi(k.id);
    if (!comps.length) return 0;
    return Math.max(0, Math.min(...comps.map(c => { const o = state.mappa.get(c.oggetto_id); return o ? Math.floor(rimasti(o, ris) / (c.quantita_necessaria || 1)) : 0; })));
}
function kitMancanti(k, ris) {
    return compDi(k.id).filter(c => { const o = state.mappa.get(c.oggetto_id); return !o || rimasti(o, ris) < (c.quantita_necessaria || 1); })
        .map(c => state.mappa.get(c.oggetto_id)).filter(Boolean);
}
const qtaZaino = (tipo, id) => state.zaino.find(r => r.tipo === tipo && r.id === id)?.qty || 0;
function pezziZaino() { let n = 0; for (const v of riservati().values()) n += v; return n; }
const richiestaAperta = id => state.richieste.find(r => !r.completato && r.oggetto_id === id);
function inArrivo() {
    const m = new Map();
    for (const ord of state.ordini) if (ord.stato === 'inviato') for (const v of ord.voci || []) if (v.oggetto_id) m.set(v.oggetto_id, (m.get(v.oggetto_id) || 0) + Number(v.qty || 0));
    return m;
}

function stepper(tipo, id, q, puoPiu, etichetta) {
    return `<div class="stepper ${q > 0 ? 'attivo' : ''}" role="group" aria-label="${esc(etichetta)}">
        <button type="button" data-act="meno" data-tipo="${tipo}" data-ref="${id}" aria-label="Togli uno">${icon('meno')}</button>
        <output aria-live="polite">${q}</output>
        <button type="button" data-act="piu" data-tipo="${tipo}" data-ref="${id}" aria-label="Aggiungi uno" ${puoPiu ? '' : 'disabled'}>${icon('piu')}</button>
    </div>`;
}

// =====================================================================
// Dati
// =====================================================================
async function caricaDati() {
    ui.carica(true);
    const [o, k, c, r, ord] = await rete.leggiTutto('armadio', [
        sb.from('oggetti').select('*').order('nome'),
        sb.from('pacchetti').select('*').order('nome'),
        sb.from('componenti_pacchetto').select('*'),
        sb.from('richieste').select('*').order('created_at', { ascending: false }).limit(200),
        sb.from('ordini_forniture').select('*').order('created_at', { ascending: false }).limit(30)
    ]);
    ui.carica(false);
    if (o.error) {
        if (rete.giu(o.error) && !state.oggetti.length) {
            $('#caricamento')?.remove();
            $('#gruppi').innerHTML = `<div class="vuoto">${icon('senzarete')}<h3>Non c'è rete</h3><p>Su questo telefono non ho ancora una copia dell'armadio. Aprilo una volta con la rete: poi lo vedi anche senza.</p></div>`;
            return;
        }
        ui.toast(errMsg(o.error), 'errore'); return;
    }
    state.oggetti = o.data || [];
    state.mappa = new Map(state.oggetti.map(x => [x.id, x]));
    state.kit = k.data || [];
    state.compPerKit = new Map();
    for (const x of c.data || []) { if (!state.compPerKit.has(x.pacchetto_id)) state.compPerKit.set(x.pacchetto_id, []); state.compPerKit.get(x.pacchetto_id).push(x); }
    state.richieste = (r.data || []).filter(x => !x.tipo || x.tipo === 'armadio');
    state.ordini = ord.error ? [] : (ord.data || []);
    applicaPrelieviInCoda();
    // Toglie dallo zaino cose che non esistono più
    state.zaino = state.zaino.filter(z => z.tipo === 'item' ? state.mappa.has(z.id) : state.kit.some(x => x.id === z.id));
    salvaZaino();
    calcolaGruppi();
    $('#caricamento')?.remove();
    renderTutto();
}

function salvaZaino() { store.set('zaino', state.zaino); }

// I prelievi fatti senza rete non sono ancora sul server: li tolgo dai numeri che si vedono
function applicaPrelieviInCoda() {
    const togli = (id, q) => { const o = state.mappa.get(id); if (o) o.quantita_disponibile = Math.max(0, disp(o) - q); };
    for (const v of coda.di('prelievo')) for (const r of v.dati.righe || []) {
        if (r.tipo === 'item') togli(r.id, r.qty);
        else for (const c of compDi(r.id)) togli(c.oggetto_id, (c.quantita_necessaria || 1) * r.qty);
    }
}

function renderTutto() {
    renderSottotitolo();
    renderNegozio();
    renderRichieste();
    renderModuloRichiesta();
    renderBarra();
    if (ui.aperto('foglio-zaino')) renderZaino();
    if (state.vista === 'admin') renderAdmin();
}

function renderSottotitolo() {
    const ci = state.oggetti.filter(o => disp(o) > 0).length;
    $('#sottotitolo').textContent = state.oggetti.length ? `${ci} disponibili, ${state.oggetti.length - ci} esauriti` : 'Distintivi, specialità e kit promessa';
}

// =====================================================================
// Negozio
// =====================================================================
function corrisponde(testo, parole) { const t = norm(testo); return parole.every(p => t.includes(p)); }

function renderNegozio() {
    const ris = riservati();
    const f = state.filtro;
    const parole = norm(f.testo).split(/\s+/).filter(Boolean);
    const cerca = parole.length > 0;

    // Filtri per branca (solo quelle presenti)
    const presenti = ORDINE_CAT.filter(c => state.oggetti.some(o => catDi(o) === c));
    const contaCat = c => state.oggetti.filter(o => catDi(o) === c && disp(o) > 0).length;
    $('#chips-categorie').innerHTML = [`<button class="chip" data-act="categoria" data-cat="tutte" aria-pressed="${f.categoria === 'tutte'}">Tutti</button>`]
        .concat(presenti.map(c => `<button class="chip" data-act="categoria" data-cat="${c}" aria-pressed="${f.categoria === c}"><span class="pallino ${c}"></span>${CATEGORIE[c]} <span class="conta">${contaCat(c)}</span></button>`)).join('');
    const esauriti = state.oggetti.filter(o => disp(o) <= 0 && (f.categoria === 'tutte' || catDi(o) === f.categoria)).length;
    $('#mostra-esauriti').checked = f.esauriti;
    $('#mostra-esauriti-testo').textContent = `Mostra anche gli esauriti (${esauriti})`;

    // Kit
    const kits = state.kit.filter(k => (f.categoria === 'tutte' || k._cat === f.categoria) && (!cerca || corrisponde(k.nome + ' kit', parole)));
    $('#sez-kit').hidden = kits.length === 0;
    $('#conta-kit').textContent = kits.length;
    $('#kit-lista').innerHTML = kits.map(k => htmlKit(k, ris)).join('');

    // Distintivi raggruppati
    const visibili = state.oggetti.filter(o =>
        (f.categoria === 'tutte' || catDi(o) === f.categoria) &&
        (f.esauriti || cerca || disp(o) > 0 || qtaZaino('item', o.id) > 0) &&
        (!cerca || corrisponde(`${o.nome} ${o._gruppo} ${CATEGORIE[catDi(o)]}`, parole)));
    const gruppi = new Map();
    for (const o of visibili) { if (!gruppi.has(o._gruppo)) gruppi.set(o._gruppo, []); gruppi.get(o._gruppo).push(o); }
    const nomi = [...gruppi.keys()].sort((a, b) => (a === 'Altri distintivi') - (b === 'Altri distintivi') || a.localeCompare(b, 'it'));
    $('#gruppi').innerHTML = nomi.map(g => {
        const lista = gruppi.get(g).sort((a, b) => (disp(b) > 0) - (disp(a) > 0) || a._corto.localeCompare(b._corto, 'it'));
        return `<section class="sezione">
            <div class="sezione-testa"><h2>${esc(g)}</h2><span class="conta">${lista.length}</span></div>
            <div class="griglia">${lista.map(o => htmlScheda(o)).join('')}</div>
        </section>`;
    }).join('');
    aggiornaSchede(ris);
    $('#nessun-risultato').hidden = visibili.length > 0 || kits.length > 0;
}

function htmlScheda(o) {
    return `<article class="scheda" data-id="${o.id}">
        <div class="scheda-foto">${o.foto_url ? `<img src="${esc(o.foto_url)}" alt="" loading="lazy" decoding="async">` : icon('foto')}</div>
        <div class="scheda-corpo">
            <div class="scheda-gruppo"><span class="pallino ${catDi(o)}"></span>${CATEGORIE[catDi(o)]}</div>
            <h3 class="scheda-nome">${esc(o._corto)}</h3>
            <div class="scheda-piede"></div>
        </div>
    </article>`;
}

// Aggiorna solo numeri e bottoni delle schede (senza ridisegnare le foto)
function aggiornaSchede(ris = riservati()) {
    const arrivo = inArrivo();
    for (const el of $$('#gruppi .scheda')) {
        const o = state.mappa.get(el.dataset.id);
        if (!o) continue;
        const q = qtaZaino('item', o.id), r = rimasti(o, ris), tot = disp(o);
        el.classList.toggle('in-zaino', q > 0);
        el.classList.toggle('esaurita', tot <= 0);
        let html;
        if (tot <= 0) {
            const rich = richiestaAperta(o.id);
            html = `<div class="disp zero"><b>0</b>${arrivo.has(o.id) ? 'in arrivo' : 'esaurito'}</div>` +
                (arrivo.has(o.id) ? `<span class="etichetta accento">${icon('camion', 'ico-s')}Ordinato</span>`
                    : rich ? `<button class="btn btn-piccolo btn-largo" data-act="dettaglio" data-ref="${o.id}" type="button">${icon('spunta', 'ico-s')}Richiesto${rich.quantita ? ` (${rich.quantita})` : ''}</button>`
                    : `<button class="btn btn-piccolo btn-largo" data-act="dettaglio" data-ref="${o.id}" type="button">${icon('bandiera', 'ico-s')}Serve!</button>`);
        } else if (q > 0) {
            html = `<div class="disp ${r <= 0 ? 'zero' : ''}"><b>${r}</b>${r === 1 ? 'rimasto' : 'rimasti'}</div>` + stepper('item', o.id, q, r > 0, o.nome);
        } else {
            const basso = r <= soglia(o);
            html = `<div class="disp ${r <= 0 ? 'zero' : basso ? 'basso' : ''}"><b>${r}</b>${r === 1 ? 'disponibile' : 'disponibili'}</div>` +
                `<button class="btn btn-tenue btn-aggiungi" data-act="piu" data-tipo="item" data-ref="${o.id}" type="button" ${r > 0 ? '' : 'disabled'}>${icon('piu', 'ico-s')}Prendi</button>`;
        }
        $('.scheda-piede', el).innerHTML = html;
    }
}

function htmlKit(k, ris) {
    const comps = compDi(k.id);
    const q = qtaZaino('kit', k.id), max = kitMax(k, ris), manca = kitMancanti(k, ris);
    const nomi = comps.filter(c => state.mappa.has(c.oggetto_id))
        .map(c => ((c.quantita_necessaria || 1) > 1 ? `${c.quantita_necessaria}× ` : '') + state.mappa.get(c.oggetto_id).nome);
    let stato, azione;
    if (q > 0) { stato = max > 0 ? `<span class="etichetta ok">Ne puoi aggiungere ${max}</span>` : `<span class="etichetta">Pezzi finiti</span>`; azione = stepper('kit', k.id, q, max > 0, k.nome); }
    else if (max > 0) { stato = `<span class="etichetta ok">Pronti: ${max}</span>`; azione = `<button class="btn btn-tenue" data-act="piu" data-tipo="kit" data-ref="${k.id}" type="button">${icon('piu', 'ico-s')}Prendi il kit</button>`; }
    else {
        stato = `<span class="etichetta errore">Incompleto</span>`;
        const parziali = comps.length - manca.length;
        azione = parziali > 0 ? `<button class="btn" data-act="kit-parziale" data-ref="${k.id}" type="button">Prendi i ${parziali} pezzi che ci sono</button>` : '';
    }
    return `<article class="kit ${k._cat} ${q > 0 ? 'in-zaino' : ''}" data-kit="${k.id}">
        <div class="kit-testa"><h3>${esc(k.nome)}</h3>${stato}</div>
        <details class="kit-pezzi"><summary>${comps.length} pezzi nel kit</summary><ul>${nomi.map(n => `<li>${esc(n)}</li>`).join('')}</ul></details>
        ${q === 0 && manca.length ? `<p class="kit-manca">Manca: ${esc(manca.map(o => o.nome).join(', '))}</p>` : ''}
        ${azione}
    </article>`;
}

function aggiungi(tipo, id, delta) {
    const ris = riservati();
    if (delta > 0) {
        if (tipo === 'item') {
            const o = state.mappa.get(id);
            if (!o || rimasti(o, ris) <= 0) return ui.toast('Non ce ne sono altri', 'errore');
        } else {
            const k = state.kit.find(x => x.id === id);
            if (!k || kitMax(k, ris) <= 0) return ui.toast('Mancano pezzi per un altro kit', 'errore');
        }
        try { navigator.vibrate?.(8); } catch { /* niente vibrazione */ }
    }
    const r = state.zaino.find(x => x.tipo === tipo && x.id === id);
    if (r) { r.qty += delta; if (r.qty <= 0) state.zaino = state.zaino.filter(x => x !== r); }
    else if (delta > 0) state.zaino.push({ tipo, id, qty: delta });
    salvaZaino();
    // Il bottone toccato viene ridisegnato: rimetto il focus sul suo equivalente
    const a = document.activeElement?.dataset || {};
    const nelFoglio = !!document.activeElement?.closest('.foglio');
    aggiornaDopoZaino();
    if (a.act && a.ref) {
        const sel = `[data-act="${a.act}"][data-ref="${a.ref}"]`;
        const dove = nelFoglio ? $('#foglio-zaino') : $('#main');
        (dove?.querySelector(sel + ':not([disabled])') || dove?.querySelector(`[data-act="piu"][data-ref="${a.ref}"]`))?.focus({ preventScroll: true });
    }
}

function aggiornaDopoZaino() {
    const ris = riservati();
    if (ui.aperto('foglio-dettaglio')) renderDettaglio();
    aggiornaSchede(ris);
    for (const el of $$('#kit-lista .kit')) {
        const k = state.kit.find(x => x.id === el.dataset.kit);
        if (k) el.outerHTML = htmlKit(k, ris);
    }
    renderBarra();
    if (ui.aperto('foglio-zaino')) renderZaino();
}

function prendiPezziKit(id) {
    const ris = riservati();
    let presi = 0;
    for (const c of compDi(id)) {
        const o = state.mappa.get(c.oggetto_id), n = c.quantita_necessaria || 1;
        if (o && rimasti(o, ris) >= n) {
            const r = state.zaino.find(x => x.tipo === 'item' && x.id === o.id);
            if (r) r.qty += n; else state.zaino.push({ tipo: 'item', id: o.id, qty: n });
            ris.set(o.id, (ris.get(o.id) || 0) + n);
            presi += n;
        }
    }
    salvaZaino();
    aggiornaDopoZaino();
    ui.toast(`Nello zaino ${fmt.pezzi(presi)} del kit`);
}

// ---------- Barra e foglio dello zaino ----------
function renderBarra() {
    const pezzi = pezziZaino();
    const barra = $('#barra-zaino');
    barra.classList.toggle('nascosta', pezzi === 0 || state.vista !== 'negozio');
    $('#barra-conta').textContent = pezzi;
    const nk = state.zaino.filter(r => r.tipo === 'kit').reduce((a, r) => a + r.qty, 0);
    const ni = state.zaino.filter(r => r.tipo === 'item').reduce((a, r) => a + r.qty, 0);
    const parti = [];
    if (nk) parti.push(nk === 1 ? '1 kit' : `${nk} kit`);
    if (ni) parti.push(ni === 1 ? '1 distintivo' : `${ni} distintivi`);
    $('#barra-dettaglio').textContent = parti.join(' e ');
}

function renderZaino() {
    const ris = riservati();
    const el = $('#zaino-righe');
    if (!state.zaino.length) {
        el.innerHTML = `<div class="vuoto"><h3>Lo zaino è vuoto</h3><p>Tocca "Prendi" sui distintivi che ti servono.</p></div>`;
        $('#btn-preleva').disabled = true;
        $('#btn-preleva').textContent = 'Preleva';
        return;
    }
    const righe = state.zaino.map(r => {
        if (r.tipo === 'kit') {
            const k = state.kit.find(x => x.id === r.id);
            return `<div class="riga">${icon('pacco')}<div class="riga-testo"><div class="riga-titolo">${esc(k?.nome)}</div>
                <div class="riga-sotto">Kit da ${compDi(r.id).length} pezzi</div></div>${stepper('kit', r.id, r.qty, kitMax(k, ris) > 0, k?.nome || '')}</div>`;
        }
        const o = state.mappa.get(r.id), resto = rimasti(o, ris);
        return `<div class="riga">${o.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="">` : icon('foto')}
            <div class="riga-testo"><div class="riga-titolo">${esc(o.nome)}</div>
            <div class="riga-sotto">${resto < 0 ? `<span style="color:var(--errore)">Ne restano solo ${disp(o)}</span>` : `Ne restano ${resto}`}</div></div>
            ${stepper('item', r.id, r.qty, resto > 0, o.nome)}</div>`;
    });
    const pezzi = pezziZaino();
    el.innerHTML = `<div class="lista">${righe.join('')}</div>
        <p class="tenue piccolo" style="margin-top:10px">Escono dall'armadio ${fmt.pezzi(pezzi)} in tutto.</p>`;
    $('#btn-preleva').disabled = false;
    $('#btn-preleva').textContent = `Preleva ${fmt.pezzi(pezzi)}`;
}

async function preleva(e) {
    e.preventDefault();
    const nome = $('#zaino-nome').value.trim();
    const err = $('#zaino-errore');
    err.hidden = true;
    if (!nome) { err.textContent = 'Scrivi chi sta prelevando.'; err.hidden = false; return; }
    if (!state.zaino.length) return;
    store.set('nome', nome);
    const righe = state.zaino.map(r => ({ tipo: r.tipo, id: r.id, qty: r.qty }));
    if (!navigator.onLine) return prelevaDopo(nome, righe);
    const btn = $('#btn-preleva');
    btn.disabled = true; ui.carica(true);
    const { data, error } = await sb.rpc('preleva_armadio', { p_utente: nome, p_righe: righe });
    ui.carica(false); btn.disabled = false;
    if (error) {
        if (rete.giu(error)) return prelevaDopo(nome, righe);
        err.textContent = errMsg(error); err.hidden = false;
        await caricaDati();
        return;
    }
    const voci = data.voci || [], avvisi = data.avvisi || [];
    notificaPrelievo(nome, data);
    state.zaino = []; salvaZaino();
    ui.chiudi();
    $('#esito-corpo').innerHTML = `
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">
            <span class="etichetta ok" style="padding:8px">${icon('spunta')}</span>
            <div><h2 id="esito-titolo">Fatto, buona strada!</h2><p class="tenue">Prelievo segnato a nome di ${esc(nome)}.</p></div>
        </div>
        <div class="lista">${voci.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div></div><div class="riga-num">${v.qty}</div></div>`).join('')}</div>
        ${avvisi.length ? `<div class="avviso" style="margin-top:12px">${icon('attenzione')}<div>Stanno finendo: ${esc(avvisi.map(a => `${a.nome} (${a.rimasti})`).join(', '))}. L'admin riceve un avviso.</div></div>` : ''}`;
    ui.apri('foglio-esito');
    await caricaDati();
}

// Senza rete: il prelievo resta nel telefono e parte quando torna la connessione
async function prelevaDopo(nome, righe) {
    const elenco = righe.map(r => ({ qty: r.qty, nome: r.tipo === 'kit' ? state.kit.find(k => k.id === r.id)?.nome || 'Kit' : state.mappa.get(r.id)?.nome || '' }));
    coda.metti('prelievo', { nome, righe, elenco });
    state.zaino = []; salvaZaino();
    ui.chiudi();
    $('#esito-corpo').innerHTML = `
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">
            <span class="etichetta attenzione" style="padding:8px">${icon('senzarete')}</span>
            <div><h2 id="esito-titolo">Segnato sul telefono</h2><p class="tenue">Non c'è rete: il prelievo a nome di ${esc(nome)} parte da solo appena torna. Puoi prendere i pezzi.</p></div>
        </div>
        <div class="lista">${elenco.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div></div><div class="riga-num">${v.qty}</div></div>`).join('')}</div>`;
    ui.apri('foglio-esito');
    await caricaDati();
}

// ---------- Dettaglio oggetto: prendi o richiedi ----------
// Si apre toccando la scheda di un oggetto (o "Serve!" sugli esauriti)
let dettId = null, dettQta = 1;
function apriDettaglio(id) {
    const o = state.mappa.get(id);
    if (!o) return;
    if (dettId !== id) dettQta = Math.max(1, soglia(o) * 2 - disp(o));
    dettId = id;
    renderDettaglio();
    if (!ui.aperto('foglio-dettaglio')) ui.apri('foglio-dettaglio');
}
function renderDettaglio() {
    const o = state.mappa.get(dettId);
    if (!o) return;
    const r = rimasti(o, riservati()), tot = disp(o), q = qtaZaino('item', o.id);
    const arrivo = inArrivo().get(o.id) || 0, rich = richiestaAperta(o.id);
    $('#dett-titolo').textContent = o._corto;
    $('#dett-corpo').innerHTML = `
        <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px">
            <div class="dett-foto">${o.foto_url ? `<img src="${esc(o.foto_url)}" alt="">` : icon('foto')}</div>
            <div><div class="scheda-gruppo" style="margin-bottom:4px"><span class="pallino ${catDi(o)}"></span>${CATEGORIE[catDi(o)]}</div>
                <div style="font-weight:700;margin-bottom:6px">${esc(o.nome)}</div>
                <div class="disp ${tot <= 0 ? 'zero' : tot <= soglia(o) ? 'basso' : ''}"><b>${tot}</b>${tot === 1 ? 'nell\'armadio' : 'nell\'armadio'}</div></div>
        </div>
        ${arrivo ? `<p class="avviso info" style="margin-bottom:10px">${icon('camion')}<span>Già ordinati ${fmt.pezzi(arrivo)}: stanno arrivando.</span></p>` : ''}
        ${rich ? `<p class="avviso" style="margin-bottom:10px">${icon('bandiera')}<span>Già richiesto${rich.quantita ? `: ${fmt.pezzi(rich.quantita)}` : ''}${rich.richiedente ? `, da ${esc(rich.richiedente)}` : ''}. Se ne servono altri, aggiungili qui sotto.</span></p>` : ''}
        ${tot > 0 ? `<div class="riquadro" style="margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:10px">
            <div><b>Prendi adesso</b><div class="tenue piccolo">${r} ${r === 1 ? 'disponibile' : 'disponibili'}</div></div>
            ${q > 0 ? stepper('item', o.id, q, r > 0, o.nome)
                : `<button class="btn btn-tenue" data-act="piu" data-tipo="item" data-ref="${o.id}" type="button" ${r > 0 ? '' : 'disabled'}>${icon('piu', 'ico-s')}Nello zaino</button>`}
        </div>` : ''}
        <form class="riquadro" id="form-dettaglio">
            <b>Richiedi per il prossimo ordine</b>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0 12px">
                <span class="tenue">Quanti ne servono?</span>
                <div class="stepper attivo">
                    <button type="button" data-act="dett-qta" data-val="-1" aria-label="Togli uno">${icon('meno')}</button>
                    <output aria-live="polite">${dettQta}</output>
                    <button type="button" data-act="dett-qta" data-val="1" aria-label="Aggiungi uno">${icon('piu')}</button></div>
            </div>
            <label class="campo"><span>Chi sei</span><input id="dett-nome" maxlength="60" placeholder="Es. Akela" autocomplete="name" value="${esc(store.get('nome', '') || auth.nome || '')}" required></label>
            <button class="btn btn-primario btn-grande btn-largo" type="submit">${icon('bandiera', 'ico-s')}Richiedi ${fmt.pezzi(dettQta)}</button>
        </form>
        ${auth.admin ? `<button class="btn btn-testo btn-largo" style="margin-top:8px" data-act="modifica-oggetto" data-ref="${o.id}" type="button">${icon('matita', 'ico-s')}Modifica oggetto</button>` : ''}`;
}
async function inviaDettaglio(e) {
    e.preventDefault();
    const o = state.mappa.get(dettId), nome = $('#dett-nome').value.trim();
    if (!o || !nome) return;
    store.set('nome', nome);
    const ok = await mandaRichiesta([{ oggetto_id: o.id, qty: dettQta, nome: o.nome }], nome, '');
    if (!ok) return;
    ui.chiudi();
    if (ok !== 'dopo') ui.toast(`Richiesti ${fmt.pezzi(dettQta)}: ${o._corto}`);
}

// =====================================================================
// Richieste
// =====================================================================
// Manda una richiesta (una o più voci) e avvisa l'admin.
// Torna true se è andata, 'dopo' se è rimasta nel telefono perché manca la rete, false se c'è un errore.
async function mandaRichiesta(voci, nome, note) {
    const args = {
        p_voci: voci.map(v => v.oggetto_id ? { oggetto_id: v.oggetto_id, qty: v.qty } : { oggetto: v.nome, qty: v.qty }),
        p_richiedente: nome || null, p_note: note || null
    };
    const elenco = voci.map(v => `<li>${v.qty} × ${esc(v.nome)}${v.oggetto_id ? '' : ' <i>(non è nell\'armadio)</i>'}</li>`).join('');
    const email = {
        oggetto: voci.length === 1 ? `Armadio: richiesti ${v0(voci)}` : `Armadio: richiesta di ${voci.length} oggetti`,
        html: `<p><b>${esc(nome || 'Qualcuno')}</b> ha chiesto:</p><ul>${elenco}</ul>${note ? `<p>Note: ${esc(note)}</p>` : ''}`
    };
    const dopo = () => {
        coda.metti('richiesta', { args, ...email, elenco: voci.map(v => ({ nome: v.nome, qty: v.qty })) });
        ui.toast('Non c\'è rete: la richiesta parte da sola quando torna');
        renderRichieste();
        return 'dopo';
    };
    if (!navigator.onLine) return dopo();
    ui.carica(true);
    const { error } = await sb.rpc('richiedi_armadio', args);
    ui.carica(false);
    if (error) { if (rete.giu(error)) return dopo(); ui.toast(errMsg(error), 'errore'); return false; }
    notifica(email.oggetto, email.html);
    await ricaricaRichieste();
    return true;
}
const v0 = voci => `${voci[0].qty} × ${voci[0].nome}`;

async function ricaricaRichieste() {
    const { data } = await sb.from('richieste').select('*').order('created_at', { ascending: false }).limit(200);
    state.richieste = (data || []).filter(x => !x.tipo || x.tipo === 'armadio');
    renderRichieste();
    renderModuloRichiesta();
    aggiornaSchede();
    if (ui.aperto('foglio-dettaglio')) renderDettaglio();
    if (state.vista === 'admin' && state.tab === 'ordine') renderAdmin();
}

function renderRichieste() {
    const aperte = state.richieste.filter(r => !r.completato);
    const chiuse = state.richieste.filter(r => r.completato).slice(0, 10);
    const b = $('#bollino-richieste');
    b.hidden = aperte.length === 0; b.textContent = aperte.length;
    $('#conta-richieste').textContent = aperte.length || '';
    const riga = (r, aperta) => {
        const o = r.oggetto_id ? state.mappa.get(r.oggetto_id) : null;
        const chi = r.richiedente ? `Chiesto da ${esc(r.richiedente)}, ${fmt.quando(r.created_at)}` : `Chiesto ${fmt.quando(r.created_at)}`;
        return `<div class="riga ${aperta ? '' : 'fatta'}">
            ${o?.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="">` : icon('bandiera')}
            <div class="riga-testo"><div class="riga-titolo">${r.quantita ? `${r.quantita} × ` : ''}${esc(r.oggetto)}</div>
                <div class="riga-sotto">${chi}${o ? '' : ' · non è nell\'armadio'}</div>
                ${r.note ? `<div class="riga-sotto">${esc(r.note)}</div>` : ''}</div>
            ${auth.admin ? `<div class="riga-azioni">
                ${aperta ? `<button class="btn btn-icona btn-tenue" data-act="richiesta-fatta" data-ref="${r.id}" aria-label="Segna come preso" type="button">${icon('spunta')}</button>` : ''}
                <button class="btn btn-icona" data-act="richiesta-elimina" data-ref="${r.id}" aria-label="Elimina richiesta" type="button">${icon('cestino')}</button></div>` : ''}
        </div>`;
    };
    const inCoda = coda.di('richiesta');
    const htmlCoda = inCoda.length ? `<div class="lista" style="margin-bottom:12px"><div class="lista-titolo">${icon('senzarete', 'ico-s')} Partono quando torna la rete</div>
        ${inCoda.map(v => `<div class="riga in-coda"><div class="riga-testo"><div class="riga-titolo">${esc((v.dati.elenco || []).map(x => `${x.qty} × ${x.nome}`).join(', '))}</div>
            <div class="riga-sotto">${v.dati.args.p_richiedente ? `Chiesto da ${esc(v.dati.args.p_richiedente)}, ` : ''}${fmt.quando(v.quando)}</div></div></div>`).join('')}</div>` : '';
    $('#richieste-aperte').innerHTML = htmlCoda + (aperte.length ? `<div class="lista">${aperte.map(r => riga(r, true)).join('')}</div>`
        : inCoda.length ? '' : `<div class="vuoto"><h3>Non manca niente</h3><p>Quando qualcuno chiede qualcosa, compare qui.</p></div>`);
    $('#richieste-chiuse').innerHTML = chiuse.length ? `<div class="lista">${chiuse.map(r => riga(r, false)).join('')}</div>` : `<p class="tenue">Ancora niente.</p>`;
}

// ---------- Modulo "Cosa serve?": cerca, scegli la quantità, invia ----------
// state.richiesta: [{ chiave, oggetto_id | null, nome, qty }]
const STEPPER_RICH = (chiave, q, nome) => `<div class="stepper attivo" role="group" aria-label="${esc(nome)}">
    <button type="button" data-act="rich-qta" data-ref="${esc(chiave)}" data-val="-1" aria-label="Togli uno">${icon(q > 1 ? 'meno' : 'cestino')}</button>
    <output aria-live="polite">${q}</output>
    <button type="button" data-act="rich-qta" data-ref="${esc(chiave)}" data-val="1" aria-label="Aggiungi uno">${icon('piu')}</button></div>`;
const voceRichiesta = chiave => state.richiesta.find(v => v.chiave === chiave);

// Una riga della ricerca: se è già nella richiesta mostra subito la quantità al suo posto
function rigaRich(chiave, titolo, sotto, foto, extra = '') {
    const v = voceRichiesta(chiave);
    return `<div class="riga riga-rich ${v ? 'in-richiesta' : ''}" data-chiave="${esc(chiave)}">
        ${foto}
        <div class="riga-testo"><div class="riga-titolo">${titolo}</div><div class="riga-sotto">${sotto}</div>
            ${v ? `<div class="aggiunto">${icon('spunta', 'ico-s')}Nella tua richiesta</div>` : ''}</div>
        ${v ? STEPPER_RICH(chiave, v.qty, v.nome) : `<button class="btn btn-tenue btn-piccolo" type="button" ${extra}>${icon('piu', 'ico-s')}Aggiungi</button>`}
    </div>`;
}
function rigaRichOggetto(o) {
    const rich = richiestaAperta(o.id), tot = disp(o);
    const sotto = [`<span class="${tot <= soglia(o) ? 'testo-basso' : ''}">${tot} nell'armadio</span>`];
    if (rich) sotto.push(`già chiesti${rich.quantita ? ' ' + rich.quantita : ''}`);
    const foto = o.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="">` : `<span class="mini mini-vuota"><span class="pallino ${catDi(o)}"></span></span>`;
    return rigaRich(o.id, esc(o.nome), sotto.join(' · '), foto, `data-act="rich-aggiungi" data-ref="${o.id}"`);
}

function renderModuloRichiesta() {
    const testo = $('#rich-cerca').value.trim();
    const parole = norm(testo).split(/\s+/).filter(Boolean);
    let html = '';
    if (parole.length) {
        const trovati = state.oggetti.filter(o => corrisponde(o.nome, parole)).slice(0, 12);
        const chiaveLibera = 'testo:' + norm(testo);
        html = `<div class="lista-titolo">${trovati.length ? `Trovati ${trovati.length}${trovati.length === 12 ? '+' : ''}` : 'Non c\'è nell\'armadio'}</div>
            <div class="lista">${trovati.map(rigaRichOggetto).join('')}
            ${testo.length >= 2 ? rigaRich(chiaveLibera, `«${esc(testo)}»`, trovati.length ? 'Non è nessuno di questi? Chiedilo come oggetto nuovo' : 'Chiedilo come oggetto nuovo',
                `<span class="mini mini-vuota">${icon('matita', 'ico-s')}</span>`, 'data-act="rich-libero"') : ''}</div>`;
    } else {
        // Senza ricerca: prima quello che hai già messo, poi i suggerimenti
        const mie = state.richiesta.map(v => v.oggetto_id && state.mappa.get(v.oggetto_id)
            ? rigaRichOggetto(state.mappa.get(v.oggetto_id))
            : rigaRich(v.chiave, `«${esc(v.nome)}»`, 'Oggetto nuovo', `<span class="mini mini-vuota">${icon('matita', 'ico-s')}</span>`));
        const finendo = state.oggetti.filter(o => !voceRichiesta(o.id) && o.riordina !== false && disp(o) <= soglia(o) && !richiestaAperta(o.id) && !inArrivo().has(o.id))
            .sort((a, b) => disp(a) - disp(b)).slice(0, 6);
        if (mie.length) html += `<div class="lista-titolo">Nella tua richiesta</div><div class="lista">${mie.join('')}</div>`;
        if (finendo.length) html += `<div class="lista-titolo" style="margin-top:14px">Stanno finendo: ti servono?</div><div class="lista">${finendo.map(rigaRichOggetto).join('')}</div>`;
    }
    $('#rich-risultati').innerHTML = html ? `<div class="sezione" style="margin-top:14px">${html}</div>` : '';
    renderBarraRichiesta();
    if (ui.aperto('foglio-richiesta')) renderFoglioRichiesta();
}

function renderBarraRichiesta() {
    const n = state.richiesta.length, pezzi = state.richiesta.reduce((a, v) => a + v.qty, 0);
    $('#barra-richiesta').classList.toggle('nascosta', !n || state.vista !== 'richieste');
    $('#barra-rich-conta').textContent = pezzi;
    $('#barra-rich-dettaglio').textContent = n === 1 ? `1 oggetto, ${fmt.pezzi(pezzi)}` : `${n} oggetti, ${fmt.pezzi(pezzi)}`;
}

function renderFoglioRichiesta() {
    const el = $('#richiesta-righe');
    if (!state.richiesta.length) {
        el.innerHTML = `<div class="vuoto"><h3>La richiesta è vuota</h3><p>Cerca un oggetto e tocca "Aggiungi".</p></div>`;
        $('#rich-invia').disabled = true; $('#rich-invia').textContent = 'Invia richiesta';
        return;
    }
    el.innerHTML = `<div class="lista">${state.richiesta.map(v => `<div class="riga">
        <div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div>${v.oggetto_id ? '' : '<div class="riga-sotto">Oggetto nuovo</div>'}</div>
        ${STEPPER_RICH(v.chiave, v.qty, v.nome)}</div>`).join('')}</div>`;
    const pezzi = state.richiesta.reduce((a, v) => a + v.qty, 0);
    $('#rich-invia').disabled = false;
    $('#rich-invia').textContent = `Invia richiesta (${fmt.pezzi(pezzi)})`;
}

function aggiungiARichiesta(voce) {
    if (!voceRichiesta(voce.chiave)) state.richiesta.push(voce);
    store.set('richiesta', state.richiesta);
    renderModuloRichiesta();
    // Un lampo sulla riga appena aggiunta, così si vede che è entrata
    const riga = $(`#rich-risultati .riga-rich[data-chiave="${CSS.escape(voce.chiave)}"]`);
    if (riga) { riga.classList.add('appena'); setTimeout(() => riga.classList.remove('appena'), 900); }
}

async function inviaRichiesta(e) {
    e.preventDefault();
    if (!state.richiesta.length) return;
    const nome = $('#rich-nome').value.trim(), note = $('#rich-note').value.trim();
    if (!nome) { $('#rich-nome').focus(); return; }
    store.set('nome', nome);
    const voci = state.richiesta.slice();
    const esito = await mandaRichiesta(voci, nome, note);
    if (!esito) return;
    state.richiesta = []; store.set('richiesta', []);
    $('#rich-note').value = ''; $('#rich-cerca').value = '';
    renderModuloRichiesta();
    ui.chiudi();
    $('#esito-corpo').innerHTML = `
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:12px">
            <span class="etichetta ok" style="padding:8px">${icon('spunta')}</span>
            <div><h2 id="esito-titolo">${esito === 'dopo' ? 'Richiesta pronta' : 'Richiesta inviata'}</h2><p class="tenue">${esito === 'dopo'
                ? 'Non c\'è rete: parte da sola appena torna. Poi l\'admin la mette nel prossimo ordine.'
                : 'L\'admin la mette nel prossimo ordine. La trovi in "Già richiesti".'}</p></div>
        </div>
        <div class="lista">${voci.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div></div><div class="riga-num">${v.qty}</div></div>`).join('')}</div>`;
    ui.apri('foglio-esito');
}

// =====================================================================
// Navigazione
// =====================================================================
function nav(vista) {
    if (vista === 'admin' && !auth.capo) vista = 'negozio';
    state.vista = vista;
    for (const v of ['negozio', 'richieste', 'admin']) $('#vista-' + v).hidden = v !== vista;
    $$('.nav-voce').forEach(b => b.dataset.vista === vista ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    try { history.replaceState(history.state, '', vista === 'negozio' ? location.pathname : '#' + vista); } catch { /* ignora */ }
    renderBarra();
    renderBarraRichiesta();
    renderBarraConta();
    renderBarraSoglie();
    if (vista === 'admin') renderAdmin();
    window.scrollTo({ top: 0 });
}

// =====================================================================
// Gestione (admin)
// =====================================================================
async function caricaMovimenti(forza = false) {
    if (state.movimenti && !forza) return;
    const [{ data, error }] = await rete.leggiTutto('armadio_movimenti', [sb.from('movimenti_armadio').select('*').order('created_at', { ascending: false }).limit(2000)]);
    if (error) { ui.toast(errMsg(error), 'errore'); state.movimenti = []; return; }
    state.movimenti = data || [];
}

async function renderAdmin() {
    if (!auth.admin) state.tab = 'carico';
    $$('#tabs-admin .tab').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === state.tab));
    const corpo = $('#admin-corpo');
    if (['inventario', 'ordine', 'movimenti', 'statistiche'].includes(state.tab) && !state.movimenti) {
        corpo.innerHTML = `<div class="scheletro" style="height:300px"></div>`;
        await caricaMovimenti();
    }
    ({ inventario: renderInventario, ordine: renderOrdine, carico: renderCarico, kit: renderKitAdmin,
       movimenti: renderMovimenti, statistiche: renderStatistiche })[state.tab]?.(corpo);
}

// ---------- Inventario ----------
function renderInventario(corpo) {
    if (state.conta) return renderConta(corpo);
    if (state.soglie) return renderSoglie(corpo);
    const f = state.inv;
    const consumo = consumoUltimoAnno();
    const maiPresi = state.oggetti.filter(o => o.riordina !== false && disp(o) <= soglia(o) && !consumo.get(o.id)).length;
    const sotto = state.oggetti.filter(o => disp(o) > 0 && disp(o) <= soglia(o)).length;
    const zero = state.oggetti.filter(o => disp(o) <= 0).length;
    const noRiord = state.oggetti.filter(o => o.riordina === false).length;
    corpo.innerHTML = `
        <div style="display:flex;gap:8px;margin-bottom:4px">
            <div class="cerca" style="flex:1">${icon('cerca')}<input class="input" type="search" id="inv-cerca" placeholder="Cerca" value="${esc(f.testo)}"></div>
            <button class="btn btn-primario" data-act="nuovo-oggetto" type="button">${icon('piu', 'ico-s')}Nuovo</button>
        </div>
        <button class="riquadro conta-invito" data-act="conta-inizia" type="button">
            ${icon('spunta')}<span><b>Fai l'inventario</b><span class="tenue piccolo" style="display:block">Davanti all'armadio: conti i pezzi, scrivi quanti sono e salvi tutte le correzioni insieme.</span></span>${icon('avanti')}
        </button>
        <button class="riquadro conta-invito" data-act="soglie-inizia" type="button">
            ${icon('grafico')}<span><b>Sistema le soglie</b><span class="tenue piccolo" style="display:block">Per ogni oggetto: sotto quanti pezzi va nell'ordine e se riordinarlo. Ti consiglio i numeri da quanto si è preso.${maiPresi ? ` <b>${maiPresi}</b> oggetti sotto soglia non li prende nessuno.` : ''}</span></span>${icon('avanti')}
        </button>
        <div class="chips" style="margin-bottom:12px">
            ${[['tutti', `Tutti ${state.oggetti.length}`], ['sotto', `Sotto soglia ${sotto}`], ['zero', `Esauriti ${zero}`], ['noriordina', `Da non riordinare ${noRiord}`]]
                .map(([k, t]) => `<button class="chip" data-act="inv-filtro" data-ref="${k}" aria-pressed="${f.filtro === k}">${t}</button>`).join('')}
        </div>
        <div class="lista" id="inv-lista"></div>`;
    renderInventarioLista();
}
function renderInventarioLista() {
    const f = state.inv, parole = norm(f.testo).split(/\s+/).filter(Boolean);
    const lista = state.oggetti.filter(o => corrisponde(o.nome, parole) &&
        (f.filtro === 'tutti' || (f.filtro === 'sotto' && disp(o) > 0 && disp(o) <= soglia(o)) || (f.filtro === 'zero' && disp(o) <= 0) || (f.filtro === 'noriordina' && o.riordina === false)));
    $('#inv-lista').innerHTML = lista.length ? lista.map(o => `
        <button class="riga" data-act="modifica-oggetto" data-ref="${o.id}" type="button">
            ${o.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="" loading="lazy">` : icon('foto')}
            <span class="riga-testo"><span class="riga-titolo" style="display:block">${esc(o.nome)}</span>
            <span class="riga-sotto" style="display:block">${CATEGORIE[catDi(o)]}, avviso sotto ${soglia(o)}${o.riordina === false ? ', non riordinare' : ''}</span></span>
            <span class="riga-num" style="color:${disp(o) <= 0 ? 'var(--errore)' : disp(o) <= soglia(o) ? 'var(--attenzione)' : 'inherit'}">${disp(o)}</span>
        </button>`).join('') : `<div class="vuoto"><p>Nessun oggetto.</p></div>`;
}

// ---------- Inventario veloce ("Conta") ----------
// state.conta = { iniziata, filtro, testo, valori: { [id]: { contato, base } } }  (salvato nel telefono: si può interrompere)
const salvaConta = () => store.set('conta', state.conta);
const valoreConta = id => state.conta?.valori[id];
const differenze = () => Object.entries(state.conta?.valori || {})
    .filter(([id, v]) => state.mappa.has(id) && v.contato !== v.base)
    .map(([id, v]) => ({ o: state.mappa.get(id), ...v }));

function oggettiConta() {
    const c = state.conta, parole = norm(c.testo || '').split(/\s+/).filter(Boolean);
    return state.oggetti
        .filter(o => corrisponde(o.nome, parole))
        .filter(o => c.filtro === 'tutti' || (c.filtro === 'dacontare' && !valoreConta(o.id)) || (c.filtro === 'diversi' && valoreConta(o.id) && valoreConta(o.id).contato !== valoreConta(o.id).base))
        .sort((a, b) => ORDINE_CAT.indexOf(catDi(a)) - ORDINE_CAT.indexOf(catDi(b)) || a.nome.localeCompare(b.nome, 'it'));
}

function renderConta(corpo) {
    const c = state.conta;
    corpo.innerHTML = `
        <div class="riquadro" style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div><h2 style="margin-bottom:2px">Inventario</h2>
                    <p class="tenue piccolo">Iniziato ${fmt.quando(c.iniziata)}. Puoi chiudere e riprendere quando vuoi.</p></div>
                <button class="btn btn-testo btn-piccolo" data-act="conta-esci" type="button">Esci</button>
            </div>
            <div class="conta-progresso" aria-hidden="true"><span id="conta-barra"></span></div>
            <p class="piccolo" id="conta-stato"></p>
            <p class="tenue piccolo" style="margin-top:6px">Scrivi quanti pezzi vedi, oppure tocca <b>✓</b> se il numero è giusto. Quelli che non tocchi restano come sono.</p>
        </div>
        <div class="cerca" style="margin-bottom:8px">${icon('cerca')}<input class="input" type="search" id="conta-cerca" placeholder="Cerca" value="${esc(c.testo || '')}"></div>
        <div class="chips" style="margin-bottom:12px" id="conta-filtri"></div>
        <div id="conta-lista"></div>`;
    renderContaLista();
}

function renderContaFiltri() {
    const tot = state.oggetti.length, contati = state.oggetti.filter(o => valoreConta(o.id)).length, diff = differenze().length;
    $('#conta-filtri').innerHTML = [['tutti', `Tutti ${tot}`], ['dacontare', `Da contare ${tot - contati}`], ['diversi', `Con differenze ${diff}`]]
        .map(([k, t]) => `<button class="chip" data-act="conta-filtro" data-ref="${k}" aria-pressed="${state.conta.filtro === k}">${t}</button>`).join('');
    $('#conta-barra').style.width = `${tot ? Math.round(contati / tot * 100) : 0}%`;
    $('#conta-stato').innerHTML = `<b>${contati}</b> su ${tot} contati · <b>${diff}</b> ${diff === 1 ? 'differenza' : 'differenze'}`;
    renderBarraConta();
}

function rigaConta(o) {
    const v = valoreConta(o.id), sito = disp(o);
    const diff = v ? v.contato - v.base : 0;
    const val = v ? v.contato : '';
    return `<div class="riga conta-riga ${v ? 'contato' : ''} ${diff ? 'diversa' : ''}" data-id="${o.id}">
        ${o.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="" loading="lazy">` : `<span class="mini mini-vuota"><span class="pallino ${catDi(o)}"></span></span>`}
        <div class="riga-testo"><div class="riga-titolo">${esc(o.nome)}</div>
            <div class="riga-sotto">Sul sito ${v ? v.base : sito}${diff ? ` · <b class="conta-diff">${diff > 0 ? '+' : ''}${diff}</b>` : v ? ' · giusto' : ''}</div></div>
        <div class="conta-comandi">
            <button class="btn btn-icona btn-piccolo ${v && !diff ? 'btn-primario' : 'btn-tenue'}" data-act="conta-giusto" data-ref="${o.id}" type="button" aria-label="Il numero è giusto: ${sito}">${icon('spunta')}</button>
            <div class="stepper attivo conta-stepper">
                <button type="button" data-act="conta-piu" data-ref="${o.id}" data-val="-1" aria-label="Uno in meno">${icon('meno')}</button>
                <input type="number" inputmode="numeric" min="0" max="99999" class="conta-input" data-ref="${o.id}" value="${val}" placeholder="${sito}" aria-label="Pezzi contati di ${esc(o.nome)}">
                <button type="button" data-act="conta-piu" data-ref="${o.id}" data-val="1" aria-label="Uno in più">${icon('piu')}</button>
            </div>
        </div>
    </div>`;
}

function renderContaLista() {
    const lista = oggettiConta();
    let html = '', cat = null;
    for (const o of lista) {
        if (catDi(o) !== cat) { if (cat !== null) html += '</div>'; cat = catDi(o); html += `<div class="lista-titolo" style="margin-top:12px"><span class="pallino ${cat}"></span> ${CATEGORIE[cat]}</div><div class="lista">`; }
        html += rigaConta(o);
    }
    if (cat !== null) html += '</div>';
    $('#conta-lista').innerHTML = html || `<div class="vuoto"><p>${state.conta.filtro === 'dacontare' ? 'Hai contato tutto!' : 'Nessun oggetto.'}</p></div>`;
    renderContaFiltri();
}

// Aggiorna solo la riga toccata (così la tastiera non si chiude mentre scrivi)
function aggiornaRigaConta(id, ancheInput = true) {
    const vecchia = $(`#conta-lista .conta-riga[data-id="${id}"]`), o = state.mappa.get(id);
    if (!vecchia || !o) return renderContaFiltri();
    if (ancheInput) vecchia.outerHTML = rigaConta(o);
    else {
        const tmp = document.createElement('div'); tmp.innerHTML = rigaConta(o);
        const nuova = tmp.firstElementChild;
        vecchia.className = nuova.className;
        vecchia.querySelector('.riga-sotto').innerHTML = nuova.querySelector('.riga-sotto').innerHTML;
        const ok = vecchia.querySelector('[data-act="conta-giusto"]'); ok.className = nuova.querySelector('[data-act="conta-giusto"]').className;
    }
    renderContaFiltri();
}

function impostaConta(id, contato) {
    const o = state.mappa.get(id); if (!o) return;
    if (contato === null) delete state.conta.valori[id];
    else {
        const base = state.conta.valori[id]?.base ?? disp(o);
        state.conta.valori[id] = { contato: Math.max(0, Math.min(99999, contato)), base };
    }
    salvaConta();
}

function renderBarraConta() {
    const b = $('#barra-inventario'); if (!b) return;
    const attiva = !!state.conta && state.vista === 'admin' && state.tab === 'inventario';
    const n = attiva ? differenze().length : 0;
    b.classList.toggle('nascosta', !attiva);
    $('#barra-inv-n').textContent = n;
    $('#barra-inv-testo').innerHTML = `${n === 1 ? '1 correzione' : `${n} correzioni`}<small>${n ? 'Tocca per controllare e salvare' : 'Ancora nessuna differenza'}</small>`;
}

function apriSalvaConta() {
    const d = differenze().sort((a, b) => a.o.nome.localeCompare(b.o.nome, 'it'));
    $('#conta-righe').innerHTML = d.length ? `<div class="lista">${d.map(x => `<div class="riga">
            <div class="riga-testo"><div class="riga-titolo">${esc(x.o.nome)}</div><div class="riga-sotto">da ${x.base} a ${x.contato}</div></div>
            <div class="riga-num conta-diff">${x.contato - x.base > 0 ? '+' : ''}${x.contato - x.base}</div></div>`).join('')}</div>`
        : `<div class="vuoto"><h3>Nessuna differenza</h3><p>Tutto quello che hai contato corrisponde al sito.</p></div>`;
    $('#btn-salva-conta').textContent = d.length ? `Salva ${d.length === 1 ? '1 correzione' : `${d.length} correzioni`} e chiudi` : 'Chiudi l\'inventario';
    ui.apri('foglio-conta');
}

async function salvaConta2(e) {
    e.preventDefault();
    const d = differenze();
    if (d.length) {
        ui.carica(true);
        const { error } = await sb.rpc('conta_armadio', {
            p_voci: d.map(x => ({ oggetto_id: x.o.id, contato: x.contato, base: x.base })),
            p_nota: $('#conta-nota').value.trim() || null
        });
        ui.carica(false);
        if (error) return ui.toast(errMsg(error), 'errore');
    }
    state.conta = null; salvaConta();
    ui.chiudi();
    ui.toast(d.length ? `Inventario salvato: ${d.length === 1 ? '1 correzione' : `${d.length} correzioni`}` : 'Inventario chiuso');
    state.movimenti = null;
    await caricaDati();
}

// ---------- Soglie e riordino ----------
// La soglia è il numero di pezzi sotto cui (o al quale) l'oggetto finisce nell'ordine.
// La consiglio da quanto si è preso nell'ultimo anno: circa tre mesi di prelievi.
const consigliata = usati => usati > 0 ? Math.max(1, Math.ceil(usati / 4)) : null;
const salvaSoglie = () => store.set('soglie', state.soglie);
const sogliaDi = o => state.soglie?.valori[o.id]?.soglia ?? soglia(o);
const riordinaDi = o => state.soglie?.valori[o.id]?.riordina ?? (o.riordina !== false);
const modificheSoglie = () => state.oggetti.filter(o => state.soglie?.valori[o.id]);

function impostaSoglia(id, campo, valore) {
    const o = state.mappa.get(id); if (!o) return;
    const v = { soglia: sogliaDi(o), riordina: riordinaDi(o), [campo]: valore };
    v.soglia = Math.max(0, Math.min(999, v.soglia));
    if (v.soglia === soglia(o) && v.riordina === (o.riordina !== false)) delete state.soglie.valori[id];
    else state.soglie.valori[id] = v;
    salvaSoglie();
}

function oggettiSoglie(consumo) {
    const f = state.soglie, parole = norm(f.testo || '').split(/\s+/).filter(Boolean);
    return state.oggetti
        .filter(o => corrisponde(o.nome, parole))
        .filter(o => f.filtro === 'tutti' || (f.filtro === 'usati' && consumo.get(o.id)) || (f.filtro === 'mai' && !consumo.get(o.id))
            || (f.filtro === 'no' && !riordinaDi(o)) || (f.filtro === 'modificati' && f.valori[o.id]))
        .sort((a, b) => ORDINE_CAT.indexOf(catDi(a)) - ORDINE_CAT.indexOf(catDi(b)) || a.nome.localeCompare(b.nome, 'it'));
}

// Cosa cambiano i due tasti "in blocco"
function daConsigliare(consumo) {
    return state.oggetti.filter(o => riordinaDi(o) && consumo.get(o.id) && consigliata(consumo.get(o.id)) !== sogliaDi(o));
}
function maiPresiDaTogliere(consumo) {
    return state.oggetti.filter(o => riordinaDi(o) && !consumo.get(o.id) && !richiestaAperta(o.id));
}

function renderSoglie(corpo) {
    const c = consumoUltimoAnno();
    const nCons = daConsigliare(c).length, nMai = maiPresiDaTogliere(c).length;
    corpo.innerHTML = `
        <div class="riquadro" style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div><h2 style="margin-bottom:2px">Soglie e riordino</h2>
                    <p class="tenue piccolo">Quando un oggetto arriva alla sua soglia (o sotto) finisce nell'ordine. Ti consiglio circa tre mesi di prelievi. Niente cambia finché non salvi.</p></div>
                <button class="btn btn-testo btn-piccolo" data-act="soglie-esci" type="button">Esci</button>
            </div>
            <div class="fila-btn" style="margin-top:12px">
                <button class="btn btn-piccolo" data-act="soglie-consigli" type="button" ${nCons ? '' : 'disabled'}>Usa i consigli${nCons ? ` (${nCons})` : ''}</button>
                <button class="btn btn-piccolo" data-act="soglie-mai" type="button" ${nMai ? '' : 'disabled'}>Non riordinare i mai presi${nMai ? ` (${nMai})` : ''}</button>
            </div>
        </div>
        <div class="cerca" style="margin-bottom:8px">${icon('cerca')}<input class="input" type="search" id="soglie-cerca" placeholder="Cerca" value="${esc(state.soglie.testo || '')}"></div>
        <div class="chips" style="margin-bottom:12px" id="soglie-filtri"></div>
        <div id="soglie-lista"></div>`;
    renderSoglieLista();
}

function renderSoglieFiltri(c) {
    const f = state.soglie, n = fn => state.oggetti.filter(fn).length;
    $('#soglie-filtri').innerHTML = [
        ['tutti', `Tutti ${state.oggetti.length}`], ['usati', `Si prendono ${n(o => c.get(o.id))}`], ['mai', `Mai presi ${n(o => !c.get(o.id))}`],
        ['no', `Non si riordinano ${n(o => !riordinaDi(o))}`], ['modificati', `Modificati ${modificheSoglie().length}`]
    ].map(([k, t]) => `<button class="chip" data-act="soglie-filtro" data-ref="${k}" aria-pressed="${f.filtro === k}">${t}</button>`).join('');
}

function rigaSoglia(o, c) {
    const usati = c.get(o.id) || 0, cons = consigliata(usati), s = sogliaDi(o), r = riordinaDi(o);
    const mod = !!state.soglie.valori[o.id];
    const sotto = [usati ? `Presi ${usati} in un anno` : 'Nessuno l\'ha preso in un anno', `ne hai ${disp(o)}`];
    return `<div class="riga soglia-riga ${mod ? 'modificata' : ''} ${r ? '' : 'spenta'}" data-id="${o.id}">
        ${o.foto_url ? `<img class="mini" src="${esc(o.foto_url)}" alt="" loading="lazy">` : `<span class="mini mini-vuota"><span class="pallino ${catDi(o)}"></span></span>`}
        <div class="riga-testo"><div class="riga-titolo">${esc(o.nome)}</div>
            <div class="riga-sotto">${sotto.join(' · ')}</div>
            <div class="soglia-azioni">
                <button class="chip chip-piccolo" data-act="soglia-riordina" data-ref="${o.id}" aria-pressed="${r}" type="button">${r ? `${icon('spunta', 'ico-s')}Si riordina` : 'Non si riordina'}</button>
                ${r && cons !== null && cons !== s ? `<button class="btn btn-testo btn-piccolo soglia-consiglio" data-act="soglia-consiglio" data-ref="${o.id}" type="button">Consiglio ${cons}</button>` : ''}
            </div></div>
        <div class="soglia-comandi"><span class="soglia-etichetta">Soglia</span>
            <div class="stepper attivo">
                <button type="button" data-act="soglia-piu" data-ref="${o.id}" data-val="-1" aria-label="Soglia di ${esc(o.nome)}: uno in meno" ${s > 0 ? '' : 'disabled'}>${icon('meno')}</button>
                <output aria-live="polite">${s}</output>
                <button type="button" data-act="soglia-piu" data-ref="${o.id}" data-val="1" aria-label="Soglia di ${esc(o.nome)}: uno in più">${icon('piu')}</button>
            </div></div>
    </div>`;
}

function renderSoglieLista() {
    const c = consumoUltimoAnno(), lista = oggettiSoglie(c);
    let html = '', cat = null;
    for (const o of lista) {
        if (catDi(o) !== cat) { if (cat !== null) html += '</div>'; cat = catDi(o); html += `<div class="lista-titolo" style="margin-top:12px"><span class="pallino ${cat}"></span> ${CATEGORIE[cat]}</div><div class="lista">`; }
        html += rigaSoglia(o, c);
    }
    if (cat !== null) html += '</div>';
    $('#soglie-lista').innerHTML = html || `<div class="vuoto"><p>Nessun oggetto.</p></div>`;
    renderSoglieFiltri(c);
    renderBarraSoglie();
}

// Ridisegna solo la riga toccata (la lista resta dove sei)
function aggiornaRigaSoglia(id) {
    const vecchia = $(`#soglie-lista .soglia-riga[data-id="${id}"]`), o = state.mappa.get(id);
    if (vecchia && o) vecchia.outerHTML = rigaSoglia(o, consumoUltimoAnno());
    renderSoglieFiltri(consumoUltimoAnno());
    renderBarraSoglie();
}

function renderBarraSoglie() {
    const b = $('#barra-soglie'); if (!b) return;
    const attiva = !!state.soglie && !state.conta && state.vista === 'admin' && state.tab === 'inventario';
    const n = attiva ? modificheSoglie().length : 0;
    b.classList.toggle('nascosta', !attiva);
    $('#barra-soglie-n').textContent = n;
    $('#barra-soglie-testo').innerHTML = `${n === 1 ? '1 modifica' : `${n} modifiche`}<small>${n ? 'Tocca per salvare' : 'Ancora niente da salvare'}</small>`;
}

async function salvaSoglieTutte() {
    const m = modificheSoglie();
    if (!m.length) return ui.toast('Non hai cambiato niente');
    const descr = o => {
        const v = state.soglie.valori[o.id], parti = [];
        if (v.riordina !== (o.riordina !== false)) parti.push(v.riordina ? 'si riordina di nuovo' : 'non si riordina più');
        if (v.soglia !== soglia(o)) parti.push(`soglia da ${soglia(o)} a ${v.soglia}`);
        return `<li>${esc(o.nome)}: ${parti.join(', ')}</li>`;
    };
    const ok = await ui.chiedi({ titolo: m.length === 1 ? 'Salvare 1 modifica?' : `Salvare ${m.length} modifiche?`, ok: 'Salva',
        testo: `<ul style="margin:8px 0 0;padding-left:20px">${m.slice(0, 12).map(descr).join('')}${m.length > 12 ? `<li>e altri ${m.length - 12}</li>` : ''}</ul>` });
    if (!ok) return;
    // Un aggiornamento per ogni combinazione di soglia e riordino, non uno per oggetto
    const gruppi = new Map();
    for (const o of m) { const v = state.soglie.valori[o.id], k = `${v.soglia}|${v.riordina}`; if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(o.id); }
    ui.carica(true);
    const esiti = await Promise.all([...gruppi].map(([k, ids]) => {
        const [sg, r] = k.split('|');
        return sb.from('oggetti').update({ soglia_minima: Number(sg), riordina: r === 'true' }).in('id', ids);
    }));
    ui.carica(false);
    const errore = esiti.find(e => e.error)?.error;
    if (errore) return ui.toast(errMsg(errore), 'errore');
    state.soglie = null; salvaSoglie();
    ui.toast(m.length === 1 ? 'Salvata 1 modifica' : `Salvate ${m.length} modifiche`);
    await caricaDati();
    renderBarraSoglie();
}

let richiestaDaCollegare = null;
function apriOggetto(id, daRichiesta = null) {
    richiestaDaCollegare = daRichiesta?.id || null;
    const o = id ? state.mappa.get(id) : null;
    $('#oggetto-titolo').textContent = o ? 'Modifica oggetto' : 'Nuovo oggetto';
    $('#ogg-id').value = o?.id || '';
    $('#ogg-nome').value = o?.nome || daRichiesta?.oggetto || '';
    $('#ogg-categoria').value = o ? catDi(o) : 'EG';
    $('#ogg-qta').value = o ? disp(o) : 0;
    $('#ogg-soglia').value = o ? soglia(o) : 2;
    $('#ogg-codice').value = o?.codice_fornitore || '';
    $('#ogg-riordina').checked = o ? o.riordina !== false : true;
    $('#ogg-foto').value = '';
    $('#ogg-foto-anteprima').src = o?.foto_url || 'icon-192.png';
    $('#ogg-errore').hidden = true;
    $('#btn-elimina-oggetto').hidden = !o;
    ui.apri('foglio-oggetto');
}

async function salvaOggetto(e) {
    e.preventDefault();
    const id = $('#ogg-id').value, err = $('#ogg-errore');
    err.hidden = true;
    const vecchio = id ? state.mappa.get(id) : null;
    const dati = {
        nome: $('#ogg-nome').value.trim(),
        categoria: $('#ogg-categoria').value,
        quantita_disponibile: parseInt($('#ogg-qta').value, 10) || 0,
        soglia_minima: parseInt($('#ogg-soglia').value, 10) || 0,
        codice_fornitore: $('#ogg-codice').value.trim() || null,
        riordina: $('#ogg-riordina').checked
    };
    if (!dati.nome) { err.textContent = 'Il nome è obbligatorio.'; err.hidden = false; return; }
    ui.carica(true);
    const file = $('#ogg-foto').files[0];
    if (file) {
        const nomeFile = `${Date.now()}_${file.name.replace(/[^\w.-]/g, '')}`;
        const up = await sb.storage.from(CONFIG.bucket).upload(nomeFile, file);
        if (up.error) { ui.carica(false); err.textContent = 'Foto non caricata: ' + errMsg(up.error); err.hidden = false; return; }
        dati.foto_url = sb.storage.from(CONFIG.bucket).getPublicUrl(nomeFile).data.publicUrl;
    }
    const res = id ? await sb.from('oggetti').update(dati).eq('id', id) : await sb.from('oggetti').insert([dati]).select('id').single();
    if (!res.error && !id && richiestaDaCollegare) {
        // L'oggetto nasce da una richiesta scritta a mano: la richiesta ora punta all'oggetto e finisce nell'ordine
        await sb.from('richieste').update({ oggetto_id: res.data.id, oggetto: dati.nome }).eq('id', richiestaDaCollegare);
    }
    richiestaDaCollegare = null;
    if (!res.error && vecchio && disp(vecchio) !== dati.quantita_disponibile) {
        const delta = dati.quantita_disponibile - disp(vecchio);
        await sb.from('movimenti_armadio').insert([{ utente: 'Admin', tipo: 'rettifica', dettagli: `Correzione: ${dati.nome} da ${disp(vecchio)} a ${dati.quantita_disponibile}`,
            voci: [{ oggetto_id: id, nome: dati.nome, qty: delta }] }]);
        state.movimenti = null;
    }
    ui.carica(false);
    if (res.error) { err.textContent = errMsg(res.error); err.hidden = false; return; }
    ui.chiudi();
    ui.toast(id ? 'Oggetto salvato' : 'Oggetto aggiunto');
    await caricaDati();
}

async function eliminaOggetto() {
    const id = $('#ogg-id').value, o = state.mappa.get(id);
    if (!o) return;
    const nei = state.kit.filter(k => compDi(k.id).some(c => c.oggetto_id === id)).map(k => k.nome);
    const ok = await ui.chiedi({ titolo: `Eliminare ${o.nome}?`, pericolo: true, ok: 'Elimina',
        testo: nei.length ? `Verrà tolto anche dai kit: ${esc(nei.join(', '))}.` : 'Non si può tornare indietro.' });
    if (!ok) return;
    ui.carica(true);
    const { error } = await sb.from('oggetti').delete().eq('id', id);
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    state.zaino = state.zaino.filter(z => !(z.tipo === 'item' && z.id === id)); salvaZaino();
    ui.chiudi();
    ui.toast('Oggetto eliminato');
    await caricaDati();
}

// ---------- Ordine al Centro Forniture ----------
function consumoUltimoAnno() {
    const da = Date.now() - 365 * 86400000, m = new Map();
    for (const mv of state.movimenti || []) {
        if (mv.tipo !== 'prelievo' || mv.annullato_il || !mv.voci || new Date(mv.created_at).getTime() < da) continue;
        for (const v of mv.voci) m.set(v.oggetto_id, (m.get(v.oggetto_id) || 0) + Number(v.qty || 0));
    }
    return m;
}

function proposteOrdine() {
    const arrivo = inArrivo(), consumo = consumoUltimoAnno();
    const richiesti = new Map();
    for (const r of state.richieste) if (!r.completato && r.oggetto_id) richiesti.set(r.oggetto_id, r);
    const righe = [];
    for (const o of state.oggetti) {
        const extra = Object.prototype.hasOwnProperty.call(state.bozza, 'extra:' + o.id);
        const daProporre = o.riordina !== false && !arrivo.has(o.id) && (disp(o) <= soglia(o) || richiesti.has(o.id));
        if (!daProporre && !extra) continue;
        const usati = consumo.get(o.id) || 0;
        // Va nell'ordine da solo solo se qualcuno lo prende o lo chiede; gli altri restano in fondo a zero
        const usata = usati > 0 || richiesti.has(o.id) || extra;
        const obiettivo = Math.max(soglia(o) * 2, usati, 1);
        const chiesti = Number(richiesti.get(o.id)?.quantita || 0);
        const proposta = Math.max(1, obiettivo - disp(o), chiesti);
        const motivi = [];
        motivi.push(disp(o) <= 0 ? 'Esaurito' : `Ne restano ${disp(o)}`);
        if (richiesti.has(o.id)) { const r = richiesti.get(o.id); motivi.push(`${chiesti ? `chiesti ${chiesti}` : 'richiesto'}${r.richiedente ? ` da ${r.richiedente}` : ''}`); }
        if (usati) motivi.push(`presi ${usati} nell'ultimo anno`);
        if (extra) motivi.push('aggiunto a mano');
        const q = state.bozza[o.id] ?? (extra ? state.bozza['extra:' + o.id] : usata ? proposta : 0);
        righe.push({ o, q, motivi, usata });
    }
    return righe;
}
// Richieste aperte di cose che non sono (ancora) oggetti dell'armadio
const richiesteLibere = () => state.richieste.filter(r => !r.completato && !r.oggetto_id);
function salvaBozza() { store.set('bozza_ordine', state.bozza); }

function testoOrdine(righe) {
    const dentro = righe.filter(r => r.q > 0);
    const tot = dentro.reduce((a, r) => a + r.q, 0);
    return `Ordine materiale – Azimut.Arch\n${new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}\n\n` +
        dentro.map(r => `• ${r.q} × ${r.o.nome}${r.o.codice_fornitore ? ` (cod. ${r.o.codice_fornitore})` : ''}`).join('\n') +
        richiesteLibere().map(r => `\n• ${r.quantita || 1} × ${r.oggetto}`).join('') +
        `\n\nTotale: ${fmt.pezzi(tot + richiesteLibere().reduce((a, r) => a + (r.quantita || 1), 0))}`;
}

function renderOrdine(corpo) {
    const inviati = state.ordini.filter(o => o.stato === 'inviato');
    const righe = proposteOrdine();
    const dentro = righe.filter(r => r.q > 0);
    const liberi = richiesteLibere();
    const tot = dentro.reduce((a, r) => a + r.q, 0) + liberi.reduce((a, r) => a + (r.quantita || 1), 0);
    const usate = righe.filter(r => r.usata), mai = righe.filter(r => !r.usata);
    const perCat = new Map();
    for (const r of usate) { const c = catDi(r.o); if (!perCat.has(c)) perCat.set(c, []); perCat.get(c).push(r); }

    const htmlInviati = inviati.map(ord => {
        const pezzi = (ord.voci || []).reduce((a, v) => a + Number(v.qty || 0), 0);
        return `<div class="riquadro" style="margin-bottom:14px">
            <div class="sezione-testa"><h3>${icon('camion', 'ico-s')} Ordine in arrivo</h3><span class="conta">${fmt.pezzi(pezzi)}</span></div>
            <p class="tenue piccolo" style="margin-bottom:10px">Inviato il ${fmt.data(ord.inviato_il || ord.created_at)}</p>
            <details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:700">Vedi cosa hai ordinato</summary>
                <ul style="margin:8px 0 0;padding-left:20px">${(ord.voci || []).map(v => `<li>${v.qty} × ${esc(v.nome)}</li>`).join('')}</ul></details>
            <div class="fila-btn">
                <button class="btn btn-primario" data-act="ordine-arrivato" data-ref="${ord.id}" type="button">È arrivato</button>
                <button class="btn" data-act="ordine-annulla" data-ref="${ord.id}" type="button">Annulla ordine</button>
            </div>
        </div>`;
    }).join('');

    const gruppi = ORDINE_CAT.filter(c => perCat.has(c)).map(c => {
        const lista = perCat.get(c).sort((a, b) => a.o.nome.localeCompare(b.o.nome, 'it'));
        const n = lista.filter(r => r.q > 0).length;
        return `<div class="lista-titolo" style="display:flex;align-items:center;gap:8px"><span class="pallino ${c}"></span>
                <span style="flex:1">${CATEGORIE[c]}: ${n} di ${lista.length}</span>
                <button class="btn btn-testo btn-piccolo" data-act="ordine-gruppo" data-ref="${c}" data-val="${n > 0 ? 0 : 1}" type="button">${n > 0 ? 'Togli tutti' : 'Rimetti tutti'}</button></div>` +
            lista.map(rigaOrdine).join('');
    }).join('');
    const maiOrd = mai.slice().sort((a, b) => ORDINE_CAT.indexOf(catDi(a.o)) - ORDINE_CAT.indexOf(catDi(b.o)) || a.o.nome.localeCompare(b.o.nome, 'it'));
    const nMai = mai.filter(r => r.q > 0).length;
    const htmlMai = mai.length ? `<details class="riquadro mai-presi" id="ordine-mai" style="margin-top:14px" ${state.maiAperti ? 'open' : ''}>
            <summary><b>Sotto soglia, ma non li prende nessuno</b><span class="conta">${nMai ? `${nMai} di ${mai.length}` : mai.length}</span></summary>
            <p class="tenue piccolo" style="margin:8px 0 10px">Nell'ultimo anno nessuno li ha presi o chiesti, quindi non li metto nell'ordine. Se ne serve qualcuno, aumenta i pezzi; se non servono più, toglili dalle proposte.</p>
            <div class="fila-btn" style="margin-bottom:10px">
                <button class="btn btn-piccolo" data-act="non-riordinare-mai" type="button">Non riordinare nessuno di questi</button>
                <button class="btn btn-piccolo" data-act="vai-soglie" type="button">Sistema le soglie</button>
            </div>
            <div class="lista">${maiOrd.map(rigaOrdine).join('')}</div>
        </details>` : '';

    corpo.innerHTML = `${htmlInviati}
        <div class="sezione-testa"><h2>Prossimo ordine</h2><span class="conta">${fmt.pezzi(tot)}</span></div>
        <p class="tenue" style="margin-bottom:12px">Ho messo quello che è sotto soglia e che qualcuno ha preso nell'ultimo anno, più quello che è stato richiesto. Cambia le quantità e manda la lista al Centro Forniture.</p>
        ${usate.length ? `<div class="lista">${gruppi}</div>` : liberi.length ? '' : `<div class="vuoto"><h3>Non serve ordinare niente</h3><p>${mai.length ? 'Di quello che si prende, niente è sotto la soglia.' : 'Tutto è sopra la soglia di avviso.'}</p></div>`}
        ${htmlMai}
        ${liberi.length ? `<div class="lista" style="margin-top:12px"><div class="lista-titolo">Chiesti ma non sono nell'armadio</div>
            ${liberi.map(r => `<div class="riga">
                <div class="riga-testo"><div class="riga-titolo">${r.quantita || 1} × ${esc(r.oggetto)}</div>
                    <div class="riga-sotto">${r.richiedente ? `Chiesto da ${esc(r.richiedente)}` : 'Richiesto'}${r.note ? ` · ${esc(r.note)}` : ''}. Va nel testo dell'ordine così com'è.</div>
                    <button class="btn btn-testo btn-piccolo" style="padding:0;min-height:30px" data-act="crea-da-richiesta" data-ref="${r.id}" type="button">Crealo nell'armadio</button></div>
            </div>`).join('')}</div>` : ''}
        <div class="riquadro" style="margin-top:14px">
            <label class="campo" style="margin-bottom:8px"><span>Aggiungi altro all'ordine</span>
                <div class="cerca">${icon('cerca')}<input class="input" type="search" id="ordine-cerca" placeholder="Cerca un oggetto" autocomplete="off"></div></label>
            <div id="ordine-risultati" class="lista" hidden></div>
        </div>
        <div class="fila-btn" style="margin-top:16px">
            <button class="btn" data-act="ordine-copia" type="button" ${tot ? '' : 'disabled'}>${icon('copia', 'ico-s')}Copia testo</button>
            <button class="btn" data-act="ordine-condividi" type="button" ${tot ? '' : 'disabled'}>${icon('condividi', 'ico-s')}Condividi</button>
        </div>
        <button class="btn btn-primario btn-grande btn-largo" style="margin-top:8px" data-act="ordine-invia" type="button" ${tot ? '' : 'disabled'}>Segna come inviato</button>`;
}
function rigaOrdine(r) {
    return `<div class="riga">
        <div class="riga-testo"><div class="riga-titolo">${esc(r.o.nome)}</div><div class="riga-sotto">${esc(r.motivi.join(', '))}</div>
            <button class="btn btn-testo btn-piccolo" style="padding:0;min-height:30px" data-act="non-riordinare" data-ref="${r.o.id}" type="button">Non riordinarlo più</button></div>
        <div style="width:132px;flex:none">${stepperOrdine(r.o.id, r.q)}</div>
    </div>`;
}
function stepperOrdine(id, q) {
    return `<div class="stepper ${q > 0 ? 'attivo' : ''}">
        <button type="button" data-act="ordine-qta" data-ref="${id}" data-val="${Math.max(0, q - 1)}" aria-label="Togli uno">${icon('meno')}</button>
        <output>${q}</output>
        <button type="button" data-act="ordine-qta" data-ref="${id}" data-val="${q + 1}" aria-label="Aggiungi uno">${icon('piu')}</button></div>`;
}

async function inviaOrdine() {
    const righe = proposteOrdine().filter(r => r.q > 0);
    const liberi = richiesteLibere().length;
    if (!righe.length) return ui.toast(liberi ? 'Nell\'ordine ci sono solo oggetti nuovi: creali nell\'armadio con "Crealo nell\'armadio"' : 'Niente da ordinare', 'errore');
    const ok = await ui.chiedi({ titolo: 'Ordine inviato?', ok: 'Sì, è inviato',
        testo: `Segno come ordinati ${fmt.pezzi(righe.reduce((a, r) => a + r.q, 0))}. Quando arriva il pacco tocca "È arrivato" e li carico nell'armadio.` +
            (liberi ? ` Le richieste di oggetti che non sono nell'armadio restano aperte: quando arrivano, crea l'oggetto e segna la richiesta come fatta.` : '') });
    if (!ok) return;
    ui.carica(true);
    const { error } = await sb.from('ordini_forniture').insert([{ stato: 'inviato', inviato_il: new Date().toISOString(),
        voci: righe.map(r => ({ oggetto_id: r.o.id, nome: r.o.nome, codice: r.o.codice_fornitore || null, qty: r.q })) }]);
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    state.bozza = {}; salvaBozza();
    ui.toast('Ordine segnato come inviato');
    await caricaDati();
}

function apriArrivo(id) {
    const ord = state.ordini.find(o => String(o.id) === String(id));
    if (!ord) return;
    state.arrivo = { ordine: ord, qty: Object.fromEntries((ord.voci || []).map(v => [v.oggetto_id, Number(v.qty) || 0])) };
    renderArrivo();
    ui.apri('foglio-arrivo');
}
function renderArrivo() {
    const a = state.arrivo;
    $('#arrivo-righe').innerHTML = (a.ordine.voci || []).map(v => `<div class="riga">
        <div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div><div class="riga-sotto">Ordinati ${v.qty}</div></div>
        <div style="width:132px;flex:none"><div class="stepper ${a.qty[v.oggetto_id] > 0 ? 'attivo' : ''}">
            <button type="button" data-act="arrivo-qta" data-ref="${v.oggetto_id}" data-val="${Math.max(0, a.qty[v.oggetto_id] - 1)}" aria-label="Togli uno">${icon('meno')}</button>
            <output>${a.qty[v.oggetto_id]}</output>
            <button type="button" data-act="arrivo-qta" data-ref="${v.oggetto_id}" data-val="${a.qty[v.oggetto_id] + 1}" aria-label="Aggiungi uno">${icon('piu')}</button></div></div>
    </div>`).join('');
    const tot = Object.values(a.qty).reduce((x, y) => x + y, 0);
    $('#btn-conferma-arrivo').textContent = `Carica ${fmt.pezzi(tot)} nell'armadio`;
    $('#btn-conferma-arrivo').disabled = tot === 0;
}
async function confermaArrivo() {
    const a = state.arrivo;
    const voci = Object.entries(a.qty).filter(([, q]) => q > 0).map(([oggetto_id, qty]) => ({ oggetto_id, qty }));
    if (!voci.length) return;
    ui.carica(true);
    const { error } = await sb.rpc('carica_armadio', { p_voci: voci, p_nota: 'Ordine arrivato', p_ordine_id: a.ordine.id });
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    ui.chiudi();
    ui.toast('Ordine caricato nell\'armadio');
    state.movimenti = null;
    await caricaDati();
}

// ---------- Carico veloce ----------
function renderCarico(corpo) {
    corpo.innerHTML = `
        <p class="tenue" style="margin-bottom:12px">Hai comprato o ricevuto materiale fuori da un ordine? Segna quanti pezzi metti nell'armadio.</p>
        <div class="cerca" style="margin-bottom:12px">${icon('cerca')}<input class="input" type="search" id="carico-cerca" placeholder="Cerca" value="${esc(state.caricoTesto)}"></div>
        <div class="lista" id="carico-lista"></div>
        <button class="btn btn-primario btn-grande btn-largo" style="margin-top:14px;position:sticky;bottom:calc(var(--nav-h) + 12px + var(--safe-b))" data-act="conferma-carico" id="btn-carico" type="button"></button>`;
    renderCaricoLista();
}
function renderCaricoLista() {
    const parole = norm(state.caricoTesto).split(/\s+/).filter(Boolean);
    const lista = state.oggetti.filter(o => corrisponde(o.nome, parole) || state.carico[o.id] > 0)
        .sort((a, b) => (state.carico[b.id] > 0) - (state.carico[a.id] > 0) || (disp(a) - soglia(a)) - (disp(b) - soglia(b)) || a.nome.localeCompare(b.nome, 'it'));
    $('#carico-lista').innerHTML = lista.slice(0, 80).map(o => {
        const q = state.carico[o.id] || 0;
        return `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(o.nome)}</div><div class="riga-sotto">Ora ${disp(o)}${q ? `, dopo ${disp(o) + q}` : ''}</div></div>
            <div style="width:132px;flex:none"><div class="stepper ${q ? 'attivo' : ''}">
                <button type="button" data-act="carico-qta" data-ref="${o.id}" data-val="${Math.max(0, q - 1)}" aria-label="Togli uno">${icon('meno')}</button>
                <output>${q}</output>
                <button type="button" data-act="carico-qta" data-ref="${o.id}" data-val="${q + 1}" aria-label="Aggiungi uno">${icon('piu')}</button></div></div></div>`;
    }).join('') || `<div class="vuoto"><p>Nessun oggetto.</p></div>`;
    const tot = Object.values(state.carico).reduce((a, b) => a + b, 0);
    const b = $('#btn-carico');
    b.textContent = tot ? `Carica ${fmt.pezzi(tot)}` : 'Scegli cosa caricare';
    b.disabled = !tot;
}
async function confermaCarico() {
    const voci = Object.entries(state.carico).filter(([, q]) => q > 0).map(([oggetto_id, qty]) => ({ oggetto_id, qty }));
    if (!voci.length) return;
    ui.carica(true);
    const { error } = await sb.rpc('carica_armadio', { p_voci: voci, p_nota: 'Rifornimento' });
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    if (!auth.admin) {
        const elenco = voci.map(v => `<li>${v.qty} × ${esc(state.mappa.get(v.oggetto_id)?.nome || '?')}</li>`).join('');
        notifica(`Armadio: carico di ${auth.nome || 'un capo'}`, `<p><b>${esc(auth.nome || auth.user?.email || 'Un capo')}</b> ha caricato nell'armadio:</p><ul>${elenco}</ul>`);
    }
    state.carico = {}; state.caricoTesto = ''; state.movimenti = null;
    ui.toast(`Caricati ${fmt.pezzi(voci.reduce((a, v) => a + v.qty, 0))}`);
    await caricaDati();
}

// ---------- Kit ----------
function renderKitAdmin(corpo) {
    corpo.innerHTML = `
        <div class="sezione-testa"><h2>Kit</h2><button class="btn btn-primario" data-act="nuovo-kit" type="button">${icon('piu', 'ico-s')}Nuovo kit</button></div>
        <p class="tenue" style="margin-bottom:12px">Un kit è un gruppo di pezzi che si prendono insieme, come quelli per la promessa.</p>
        ${state.kit.length ? `<div class="lista">${state.kit.map(k => `
            <button class="riga" data-act="modifica-kit" data-ref="${k.id}" type="button">${icon('pacco')}
                <span class="riga-testo"><span class="riga-titolo" style="display:block">${esc(k.nome)}</span>
                <span class="riga-sotto" style="display:block">${compDi(k.id).length} pezzi, pronti ${kitMax(k, new Map())}</span></span>${icon('avanti')}</button>`).join('')}</div>`
            : `<div class="vuoto"><h3>Nessun kit</h3></div>`}`;
}
function apriKit(id) {
    const k = id ? state.kit.find(x => x.id === id) : null;
    state.kitModifica = { id: k?.id || null, pezzi: k ? compDi(k.id).map(c => ({ oggetto_id: c.oggetto_id, qty: c.quantita_necessaria || 1 })) : [] };
    $('#kit-titolo').textContent = k ? 'Modifica kit' : 'Nuovo kit';
    $('#kit-nome').value = k?.nome || '';
    $('#kit-cerca').value = '';
    $('#kit-risultati').hidden = true;
    $('#kit-errore').hidden = true;
    $('#btn-elimina-kit').hidden = !k;
    renderKitPezzi();
    ui.apri('foglio-kit');
}
function renderKitPezzi() {
    const p = state.kitModifica.pezzi;
    $('#kit-conta-pezzi').textContent = p.length ? fmt.pezzi(p.reduce((a, x) => a + x.qty, 0)) : '';
    $('#kit-pezzi').innerHTML = p.length ? p.map(x => {
        const o = state.mappa.get(x.oggetto_id);
        return `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(o?.nome || '?')}</div><div class="riga-sotto">Disponibili ${o ? disp(o) : 0}</div></div>
            <div style="width:132px;flex:none"><div class="stepper attivo">
                <button type="button" data-act="kit-pezzo" data-ref="${x.oggetto_id}" data-val="${x.qty - 1}" aria-label="Togli uno">${icon(x.qty > 1 ? 'meno' : 'cestino')}</button>
                <output>${x.qty}</output>
                <button type="button" data-act="kit-pezzo" data-ref="${x.oggetto_id}" data-val="${x.qty + 1}" aria-label="Aggiungi uno">${icon('piu')}</button></div></div></div>`;
    }).join('') : `<p class="tenue" style="padding:14px">Ancora nessun pezzo: cercalo qui sotto.</p>`;
}
function renderKitRisultati() {
    const parole = norm($('#kit-cerca').value).split(/\s+/).filter(Boolean);
    const box = $('#kit-risultati');
    if (!parole.length) { box.hidden = true; return; }
    const gia = new Set(state.kitModifica.pezzi.map(x => x.oggetto_id));
    const lista = state.oggetti.filter(o => !gia.has(o.id) && corrisponde(o.nome, parole)).slice(0, 8);
    box.hidden = false;
    box.innerHTML = lista.length ? lista.map(o => `<button class="riga" data-act="kit-aggiungi" data-ref="${o.id}" type="button">${icon('piu')}<span class="riga-testo">${esc(o.nome)}</span></button>`).join('')
        : `<p class="tenue" style="padding:12px 14px">Nessun oggetto con questo nome.</p>`;
}
async function salvaKit() {
    const km = state.kitModifica, nome = $('#kit-nome').value.trim(), err = $('#kit-errore');
    err.hidden = true;
    if (!nome || !km.pezzi.length) { err.textContent = 'Serve un nome e almeno un pezzo.'; err.hidden = false; return; }
    ui.carica(true);
    let id = km.id, res;
    if (id) res = await sb.from('pacchetti').update({ nome }).eq('id', id);
    else { res = await sb.from('pacchetti').insert([{ nome }]).select(); id = res.data?.[0]?.id; }
    if (!res.error && id) {
        res = await sb.from('componenti_pacchetto').delete().eq('pacchetto_id', id);
        if (!res.error) res = await sb.from('componenti_pacchetto').insert(km.pezzi.map(x => ({ pacchetto_id: id, oggetto_id: x.oggetto_id, quantita_necessaria: x.qty })));
    }
    ui.carica(false);
    if (res.error) { err.textContent = errMsg(res.error); err.hidden = false; return; }
    ui.chiudi();
    ui.toast('Kit salvato');
    await caricaDati();
}
async function eliminaKit() {
    const km = state.kitModifica, k = state.kit.find(x => x.id === km.id);
    if (!k || !await ui.chiedi({ titolo: `Eliminare il kit ${k.nome}?`, testo: 'I pezzi restano nell\'armadio.', ok: 'Elimina', pericolo: true })) return;
    ui.carica(true);
    const { error } = await sb.from('pacchetti').delete().eq('id', k.id);
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    state.zaino = state.zaino.filter(z => !(z.tipo === 'kit' && z.id === k.id)); salvaZaino();
    ui.chiudi();
    ui.toast('Kit eliminato');
    await caricaDati();
}

// ---------- Movimenti ----------
let movTesto = '';
function pezziMov(m) { return (m.voci || []).reduce((a, v) => a + Number(v.qty || 0), 0); }
function renderMovimenti(corpo) {
    corpo.innerHTML = `<div class="cerca" style="margin-bottom:12px">${icon('cerca')}<input class="input" type="search" id="mov-cerca" placeholder="Cerca per nome o distintivo" value="${esc(movTesto)}"></div>
        <div id="mov-lista"></div>`;
    renderMovimentiLista();
}
function renderMovimentiLista() {
    const parole = norm(movTesto).split(/\s+/).filter(Boolean);
    const lista = (state.movimenti || []).filter(m => corrisponde(`${m.utente} ${m.dettagli}`, parole)).slice(0, 200);
    const ico = { prelievo: 'zaino', carico: 'camion', rettifica: 'matita' };
    $('#mov-lista').innerHTML = lista.length ? `<div class="lista">${lista.map(m => {
        const n = pezziMov(m), segno = m.tipo === 'prelievo' ? '−' : m.tipo === 'carico' ? '+' : n >= 0 ? '+' : '−';
        return `<button class="riga ${m.annullato_il ? 'annullata' : ''}" data-act="apri-movimento" data-ref="${m.id}" type="button">${icon(ico[m.tipo] || 'lista')}
            <span class="riga-testo"><span class="riga-titolo" style="display:block">${esc(m.tipo === 'carico' ? 'Carico' : m.tipo === 'rettifica' ? 'Correzione' : m.utente || 'Senza nome')}</span>
            <span class="riga-sotto" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.annullato_il ? 'Annullato. ' : ''}${fmt.quando(m.created_at)}: ${esc(m.dettagli || '')}</span></span>
            <span class="riga-num">${m.voci ? segno + Math.abs(n) : ''}</span></button>`;
    }).join('')}</div>` : `<div class="vuoto"><h3>Nessun movimento</h3></div>`;
}
function apriMovimento(id) {
    const m = (state.movimenti || []).find(x => String(x.id) === String(id));
    if (!m) return;
    const annullabile = !m.annullato_il && m.voci && ((m.tipo === 'prelievo' && m.righe) || m.tipo === 'carico' || m.tipo === 'rettifica');
    $('#mov-titolo').textContent = m.tipo === 'carico' ? 'Carico' : m.tipo === 'rettifica' ? 'Correzione' : `Prelievo di ${m.utente || 'sconosciuto'}`;
    $('#mov-corpo').innerHTML = `
        <p class="tenue" style="margin-bottom:12px">${fmt.giorno(m.created_at)}, ore ${fmt.ora(m.created_at)}${m.annullato_il ? `. Annullato il ${fmt.data(m.annullato_il)}` : ''}</p>
        ${m.righe ? `<h3 style="margin-bottom:8px">Nello zaino</h3><div class="lista" style="margin-bottom:14px">${m.righe.map(r => `<div class="riga">${icon(r.tipo === 'kit' ? 'pacco' : 'zaino')}<div class="riga-testo"><div class="riga-titolo">${esc(r.nome)}</div></div><div class="riga-num">${r.qty}</div></div>`).join('')}</div>` : ''}
        ${m.voci ? `<h3 style="margin-bottom:8px">Pezzi ${m.tipo === 'carico' ? 'entrati' : m.tipo === 'rettifica' ? 'corretti' : 'usciti'}</h3><div class="lista">${m.voci.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div>${v.da !== undefined ? `<div class="riga-sotto">da ${v.da} a ${v.a}</div>` : ''}</div><div class="riga-num">${m.tipo === 'rettifica' && v.qty > 0 ? '+' : ''}${v.qty}</div></div>`).join('')}</div>`
            : `<p>${esc(m.dettagli || '')}</p>`}
        ${!annullabile && !m.annullato_il && m.tipo === 'prelievo' ? `<p class="tenue piccolo" style="margin-top:12px">Questo prelievo è stato fatto con la versione vecchia del sito: se va annullato, correggi le quantità a mano dall'inventario.</p>` : ''}`;
    $('#mov-piede').innerHTML = annullabile
        ? `<button class="btn btn-pericolo btn-grande" data-act="annulla-movimento" data-ref="${m.id}" type="button">${icon('annulla')}${m.tipo === 'carico' ? 'Annulla questo carico' : m.tipo === 'rettifica' ? 'Annulla questa correzione' : 'Annulla prelievo e rimetti i pezzi'}</button>`
        : `<button class="btn btn-grande" data-chiudi type="button">Chiudi</button>`;
    ui.apri('foglio-movimento');
}
async function annullaMovimento(id) {
    const m = state.movimenti.find(x => String(x.id) === String(id));
    const ok = await ui.chiedi({ titolo: m.tipo === 'carico' ? 'Annullare il carico?' : m.tipo === 'rettifica' ? 'Annullare la correzione?' : 'Annullare il prelievo?', ok: 'Annulla movimento', annulla: 'Lascia così', pericolo: true,
        testo: m.tipo === 'carico' ? `Tolgo dall'armadio ${fmt.pezzi(pezziMov(m))}.` : m.tipo === 'rettifica' ? 'Rimetto le quantità di prima della correzione (tenendo conto di quello che è stato preso nel frattempo).' : `Rimetto nell'armadio ${fmt.pezzi(pezziMov(m))}.` });
    if (!ok) return;
    ui.carica(true);
    const { error } = await sb.rpc('annulla_movimento_armadio', { p_id: m.id });
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    ui.chiudi();
    ui.toast('Movimento annullato');
    await caricaMovimenti(true);
    await caricaDati();
}

// ---------- Statistiche ----------
function renderStatistiche(corpo) {
    const prelievi = (state.movimenti || []).filter(m => m.tipo === 'prelievo' && !m.annullato_il && m.voci);
    const anni = [...new Set(prelievi.map(m => new Date(m.created_at).getFullYear()))].sort((a, b) => b - a);
    const sel = state.statAnno;
    const ora = new Date();
    const inPeriodo = m => {
        const d = new Date(m.created_at);
        return sel === 'ultimi12' ? d >= new Date(ora.getFullYear() - 1, ora.getMonth() + 1, 1) : d.getFullYear() === Number(sel);
    };
    const scelti = prelievi.filter(inPeriodo);
    const perOgg = new Map(), perCat = new Map(), perMese = new Array(12).fill(0);
    let pezzi = 0;
    for (const m of scelti) {
        const d = new Date(m.created_at);
        const idx = sel === 'ultimi12' ? (d.getMonth() - ora.getMonth() + 11 + 12) % 12 : d.getMonth();
        for (const v of m.voci) {
            const q = Number(v.qty || 0); pezzi += q; perMese[idx] += q;
            perOgg.set(v.oggetto_id, { nome: state.mappa.get(v.oggetto_id)?.nome || v.nome, q: (perOgg.get(v.oggetto_id)?.q || 0) + q });
            const o = state.mappa.get(v.oggetto_id), c = o ? catDi(o) : 'Generale';
            perCat.set(c, (perCat.get(c) || 0) + q);
        }
    }
    const top = [...perOgg.values()].sort((a, b) => b.q - a.q).slice(0, 12);
    const maxTop = top[0]?.q || 1, maxMese = Math.max(1, ...perMese), maxCat = Math.max(1, ...perCat.values());
    const nomiMesi = Array.from({ length: 12 }, (_, i) => {
        const m = sel === 'ultimi12' ? (ora.getMonth() + 1 + i) % 12 : i;
        return new Date(2026, m, 1).toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
    });
    const primo = prelievi.length ? prelievi[prelievi.length - 1].created_at : null;
    corpo.innerHTML = `
        <div class="chips" style="margin:0 -16px 14px">
            <button class="chip" data-act="stat-anno" data-ref="ultimi12" aria-pressed="${sel === 'ultimi12'}">Ultimi 12 mesi</button>
            ${anni.map(a => `<button class="chip" data-act="stat-anno" data-ref="${a}" aria-pressed="${String(sel) === String(a)}">${a}</button>`).join('')}
        </div>
        <div class="cifre">
            <div class="cifra"><b>${pezzi}</b><span>pezzi usciti</span></div>
            <div class="cifra"><b>${scelti.length}</b><span>prelievi</span></div>
            <div class="cifra"><b>${perOgg.size}</b><span>distintivi diversi</span></div>
        </div>
        ${pezzi ? `
        <section class="sezione riquadro"><h3 style="margin-bottom:12px">I più usati</h3>
            <div class="barre">${top.map(t => `<div class="barra"><span class="barra-nome">${esc(t.nome)}</span><span class="barra-val">${t.q}</span>
                <span class="barra-traccia"><i style="width:${(t.q / maxTop * 100).toFixed(1)}%"></i></span></div>`).join('')}</div></section>
        <section class="sezione riquadro"><h3 style="margin-bottom:12px">Mese per mese</h3>
            <div class="mesi">${perMese.map((v, i) => `<div class="mese" title="${nomiMesi[i]}: ${v}"><i style="height:${(v / maxMese * 100).toFixed(1)}%"></i><span>${nomiMesi[i]}</span></div>`).join('')}</div></section>
        <section class="sezione riquadro"><h3 style="margin-bottom:12px">Per branca</h3>
            <div class="barre">${ORDINE_CAT.filter(c => perCat.get(c)).map(c => `<div class="barra"><span class="barra-nome"><span class="pallino ${c}" style="display:inline-block;margin-right:6px"></span>${CATEGORIE[c]}</span><span class="barra-val">${perCat.get(c)}</span>
                <span class="barra-traccia"><i style="width:${(perCat.get(c) / maxCat * 100).toFixed(1)}%"></i></span></div>`).join('')}</div></section>`
        : `<div class="vuoto"><h3>Nessun prelievo in questo periodo</h3></div>`}
        ${primo ? `<p class="tenue piccolo" style="margin-top:14px">I dati partono dal ${fmt.data(primo)}. I prelievi annullati non contano.</p>` : ''}`;
}

// =====================================================================
// Eventi
// =====================================================================
function collegaEventi() {
    azioni(document.body, {
        piu: el => aggiungi(el.dataset.tipo, el.dataset.ref, 1),
        meno: el => aggiungi(el.dataset.tipo, el.dataset.ref, -1),
        'kit-parziale': el => prendiPezziKit(el.dataset.ref),
        dettaglio: el => apriDettaglio(el.dataset.ref),
        'dett-qta': el => { dettQta = Math.min(9999, Math.max(1, dettQta + Number(el.dataset.val))); renderDettaglio(); },
        'rich-aggiungi': el => { const o = state.mappa.get(el.dataset.ref); if (o) aggiungiARichiesta({ chiave: o.id, oggetto_id: o.id, nome: o.nome, qty: 1 }); },
        'rich-libero': () => { const t = $('#rich-cerca').value.trim().slice(0, 200); if (t) aggiungiARichiesta({ chiave: 'testo:' + norm(t), oggetto_id: null, nome: t, qty: 1 }); },
        'rich-qta': el => {
            const v = state.richiesta.find(x => x.chiave === el.dataset.ref); if (!v) return;
            v.qty += Number(el.dataset.val);
            if (v.qty < 1) state.richiesta = state.richiesta.filter(x => x !== v);
            v.qty = Math.min(v.qty, 9999);
            store.set('richiesta', state.richiesta); renderModuloRichiesta();
        },
        'apri-richiesta': () => {
            renderFoglioRichiesta();
            if (!$('#rich-nome').value) $('#rich-nome').value = store.get('nome', '') || auth.nome || '';
            ui.apri('foglio-richiesta');
        },
        'svuota-richiesta': async () => {
            if (!state.richiesta.length || !await ui.chiedi({ titolo: 'Svuotare la richiesta?', ok: 'Svuota', pericolo: true })) return;
            state.richiesta = []; store.set('richiesta', []); renderModuloRichiesta(); ui.chiudi();
        },
        categoria: el => { state.filtro.categoria = el.dataset.cat; renderNegozio(); },
        'apri-zaino': () => { renderZaino(); $('#zaino-nome').value = store.get('nome', ''); $('#zaino-errore').hidden = true; ui.apri('foglio-zaino'); },
        'svuota-zaino': async () => {
            if (!state.zaino.length || !await ui.chiedi({ titolo: 'Svuotare lo zaino?', ok: 'Svuota', pericolo: true })) return;
            state.zaino = []; salvaZaino(); aggiornaDopoZaino();
        },
        'vai-richieste': () => { $('#rich-cerca').value = state.filtro.testo; nav('richieste'); renderModuloRichiesta(); $('#rich-cerca').focus(); },
        'richiesta-fatta': async el => { const { error } = await sb.from('richieste').update({ completato: true }).eq('id', el.dataset.ref); if (error) ui.toast(errMsg(error), 'errore'); await ricaricaRichieste(); },
        'richiesta-elimina': async el => {
            if (!await ui.chiedi({ titolo: 'Eliminare la richiesta?', ok: 'Elimina', pericolo: true })) return;
            const { error } = await sb.from('richieste').delete().eq('id', el.dataset.ref); if (error) ui.toast(errMsg(error), 'errore'); await ricaricaRichieste();
        },
        // admin
        'inv-filtro': el => { state.inv.filtro = el.dataset.ref; renderAdmin(); },
        'conta-inizia': () => { state.conta = { iniziata: new Date().toISOString(), filtro: 'tutti', testo: '', valori: {} }; salvaConta(); renderAdmin(); },
        'conta-esci': async () => {
            const n = Object.keys(state.conta.valori).length;
            if (n && !await ui.chiedi({ titolo: 'Uscire dall\'inventario?', ok: 'Esci e butta via', annulla: 'Continua a contare', pericolo: true,
                testo: `Hai già contato ${n} oggetti. Se esci perdi i conteggi; per salvarli usa la barra in basso.` })) return;
            state.conta = null; salvaConta(); renderAdmin(); renderBarraConta();
        },
        'conta-filtro': el => { state.conta.filtro = el.dataset.ref; salvaConta(); renderContaLista(); },
        'conta-giusto': el => {
            const id = el.dataset.ref, v = valoreConta(id), o = state.mappa.get(id);
            impostaConta(id, v && v.contato === v.base ? null : (v ? v.base : disp(o)));
            aggiornaRigaConta(id);
        },
        'conta-piu': el => {
            const id = el.dataset.ref, v = valoreConta(id), o = state.mappa.get(id);
            impostaConta(id, (v ? v.contato : disp(o)) + Number(el.dataset.val));
            aggiornaRigaConta(id);
        },
        'apri-conta': () => apriSalvaConta(),
        'nuovo-oggetto': () => apriOggetto(null),
        'crea-da-richiesta': el => apriOggetto(null, state.richieste.find(r => String(r.id) === el.dataset.ref)),
        'modifica-oggetto': el => apriOggetto(el.dataset.ref),
        'elimina-oggetto': () => eliminaOggetto(),
        'ordine-qta': el => { state.bozza[el.dataset.ref] = Number(el.dataset.val); salvaBozza(); renderAdmin(); },
        'ordine-gruppo': el => {
            for (const r of proposteOrdine()) if (r.usata && catDi(r.o) === el.dataset.ref) {
                if (el.dataset.val === '0') state.bozza[r.o.id] = 0; else delete state.bozza[r.o.id];
            }
            salvaBozza(); renderAdmin();
        },
        'ordine-aggiungi': el => { state.bozza['extra:' + el.dataset.ref] = 1; salvaBozza(); renderAdmin(); },
        'non-riordinare': async el => {
            const o = state.mappa.get(el.dataset.ref);
            const { error } = await sb.from('oggetti').update({ riordina: false }).eq('id', o.id);
            if (error) return ui.toast(errMsg(error), 'errore');
            o.riordina = false; delete state.bozza['extra:' + o.id]; salvaBozza();
            ui.toast(`${o._corto}: non lo propongo più. Puoi cambiarlo dall'inventario.`);
            renderAdmin();
        },
        'non-riordinare-mai': async () => {
            const mai = proposteOrdine().filter(r => !r.usata && !(r.q > 0));
            if (!mai.length) return ui.toast('Quelli che restano li hai messi nell\'ordine', 'errore');
            if (!await ui.chiedi({ titolo: `Non riordinare ${mai.length === 1 ? '1 oggetto' : `${mai.length} oggetti`}?`, ok: 'Non riordinarli',
                testo: 'Non finiranno più tra le proposte dell\'ordine. Restano nell\'armadio e si possono prendere. Li rimetti quando vuoi da <b>Sistema le soglie</b> o dalla scheda dell\'oggetto.' +
                    (mai.length < proposteOrdine().filter(r => !r.usata).length ? ' Quelli a cui hai messo dei pezzi restano nell\'ordine.' : '') })) return;
            ui.carica(true);
            const { error } = await sb.from('oggetti').update({ riordina: false }).in('id', mai.map(r => r.o.id));
            ui.carica(false);
            if (error) return ui.toast(errMsg(error), 'errore');
            ui.toast(`${mai.length === 1 ? '1 oggetto tolto' : `${mai.length} oggetti tolti`} dalle proposte`);
            await caricaDati();
        },
        'vai-soglie': () => {
            state.tab = 'inventario'; store.set('tab_admin', state.tab);
            if (!state.conta && !state.soglie) { state.soglie = { filtro: 'mai', testo: '', valori: {} }; salvaSoglie(); }
            renderAdmin(); renderBarraConta(); window.scrollTo({ top: 0 });
        },
        'soglie-inizia': () => { state.soglie = { filtro: 'tutti', testo: '', valori: {} }; salvaSoglie(); renderAdmin(); window.scrollTo({ top: 0 }); },
        'soglie-esci': async () => {
            const n = modificheSoglie().length;
            if (n && !await ui.chiedi({ titolo: 'Uscire senza salvare?', ok: 'Esci e butta via', annulla: 'Resta', pericolo: true,
                testo: `Hai ${n === 1 ? '1 modifica' : `${n} modifiche`} non salvate. Per salvarle usa la barra in basso.` })) return;
            state.soglie = null; salvaSoglie(); renderAdmin(); renderBarraSoglie();
        },
        'soglie-filtro': el => { state.soglie.filtro = el.dataset.ref; salvaSoglie(); renderSoglieLista(); },
        'soglie-consigli': () => {
            const c = consumoUltimoAnno();
            for (const o of daConsigliare(c)) impostaSoglia(o.id, 'soglia', consigliata(c.get(o.id)));
            renderAdmin();
        },
        'soglie-mai': () => {
            for (const o of maiPresiDaTogliere(consumoUltimoAnno())) impostaSoglia(o.id, 'riordina', false);
            renderAdmin();
        },
        'soglia-piu': el => { const o = state.mappa.get(el.dataset.ref); if (!o) return; impostaSoglia(o.id, 'soglia', sogliaDi(o) + Number(el.dataset.val)); aggiornaRigaSoglia(o.id); },
        'soglia-riordina': el => { const o = state.mappa.get(el.dataset.ref); if (!o) return; impostaSoglia(o.id, 'riordina', !riordinaDi(o)); aggiornaRigaSoglia(o.id); },
        'soglia-consiglio': el => { const o = state.mappa.get(el.dataset.ref); if (!o) return; impostaSoglia(o.id, 'soglia', consigliata(consumoUltimoAnno().get(o.id))); aggiornaRigaSoglia(o.id); },
        'salva-soglie': () => salvaSoglieTutte(),
        'ordine-copia': () => copiaTesto(testoOrdine(proposteOrdine())),
        'ordine-condividi': () => condividiTesto('Ordine materiale', testoOrdine(proposteOrdine())),
        'ordine-invia': () => inviaOrdine(),
        'ordine-arrivato': el => apriArrivo(el.dataset.ref),
        'ordine-annulla': async el => {
            if (!await ui.chiedi({ titolo: 'Annullare l\'ordine?', testo: 'Gli oggetti tornano tra quelli da ordinare.', ok: 'Annulla ordine', annulla: 'Lascia così', pericolo: true })) return;
            const { error } = await sb.from('ordini_forniture').update({ stato: 'annullato' }).eq('id', el.dataset.ref);
            if (error) return ui.toast(errMsg(error), 'errore');
            await caricaDati();
        },
        'arrivo-qta': el => { state.arrivo.qty[el.dataset.ref] = Number(el.dataset.val); renderArrivo(); },
        'conferma-arrivo': () => confermaArrivo(),
        'carico-qta': el => { state.carico[el.dataset.ref] = Number(el.dataset.val); if (!state.carico[el.dataset.ref]) delete state.carico[el.dataset.ref]; renderCaricoLista(); },
        'conferma-carico': () => confermaCarico(),
        'nuovo-kit': () => apriKit(null),
        'modifica-kit': el => apriKit(el.dataset.ref),
        'kit-pezzo': el => {
            const p = state.kitModifica.pezzi, x = p.find(y => y.oggetto_id === el.dataset.ref), v = Number(el.dataset.val);
            if (v <= 0) state.kitModifica.pezzi = p.filter(y => y !== x); else x.qty = v;
            renderKitPezzi();
        },
        'kit-aggiungi': el => { state.kitModifica.pezzi.push({ oggetto_id: el.dataset.ref, qty: 1 }); $('#kit-cerca').value = ''; renderKitRisultati(); renderKitPezzi(); },
        'salva-kit': () => salvaKit(),
        'elimina-kit': () => eliminaKit(),
        'apri-movimento': el => apriMovimento(el.dataset.ref),
        'annulla-movimento': el => annullaMovimento(el.dataset.ref),
        'stat-anno': el => { state.statAnno = el.dataset.ref; renderAdmin(); }
    });

    $$('.nav-voce').forEach(b => b.addEventListener('click', () => nav(b.dataset.vista)));
    $$('#tabs-admin .tab').forEach(t => t.addEventListener('click', () => { state.tab = t.dataset.tab; store.set('tab_admin', state.tab); renderAdmin(); renderBarraConta(); renderBarraSoglie(); }));

    const cerca = $('#cerca'), pulisci = $('#cerca-pulisci');
    const filtra = debounce(() => { state.filtro.testo = cerca.value.trim(); renderNegozio(); }, 150);
    cerca.addEventListener('input', () => { pulisci.hidden = !cerca.value; filtra(); });
    pulisci.addEventListener('click', () => { cerca.value = ''; pulisci.hidden = true; state.filtro.testo = ''; renderNegozio(); cerca.focus(); });
    $('#mostra-esauriti').addEventListener('change', e => { state.filtro.esauriti = e.target.checked; store.set('mostra_esauriti', e.target.checked); renderNegozio(); });

    $('#form-preleva').addEventListener('submit', preleva);
    $('#form-richiesta').addEventListener('submit', inviaRichiesta);
    $('#rich-cerca').addEventListener('input', debounce(renderModuloRichiesta, 150));
    $('#rich-cerca').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
    document.addEventListener('submit', e => { if (e.target.id === 'form-dettaglio') inviaDettaglio(e); });
    // Tocco sulla scheda (fuori dai bottoni) → dettaglio dell'oggetto
    $('#gruppi').addEventListener('click', e => {
        if (e.target.closest('button, a, input')) return;
        const sc = e.target.closest('.scheda[data-id]');
        if (sc) apriDettaglio(sc.dataset.id);
    });
    $('#form-oggetto').addEventListener('submit', salvaOggetto);
    $('#form-conta').addEventListener('submit', salvaConta2);
    // Numero scritto a mano nell'inventario: si salva subito, senza ridisegnare la riga
    $('#admin-corpo').addEventListener('input', e => {
        if (!e.target.classList.contains('conta-input')) return;
        const t = e.target.value.trim();
        impostaConta(e.target.dataset.ref, t === '' ? null : parseInt(t, 10) || 0);
        aggiornaRigaConta(e.target.dataset.ref, false);
    });
    $('#admin-corpo').addEventListener('keydown', e => {
        // Invio → passa al numero successivo
        if (e.key !== 'Enter' || !e.target.classList.contains('conta-input')) return;
        e.preventDefault();
        const tutti = $$('#conta-lista .conta-input'), i = tutti.indexOf(e.target);
        (tutti[i + 1] || e.target).focus();
    });
    // La sezione "non li prende nessuno" dell'ordine resta aperta o chiusa quando la pagina si ridisegna
    $('#admin-corpo').addEventListener('toggle', e => { if (e.target.id === 'ordine-mai') state.maiAperti = e.target.open; }, true);
    $('#ogg-foto').addEventListener('change', e => { const f = e.target.files[0]; if (f) $('#ogg-foto-anteprima').src = URL.createObjectURL(f); });
    $('#kit-cerca').addEventListener('input', debounce(renderKitRisultati, 120));
    $('#rich-nome').value = store.get('nome', '');

    // Campi di ricerca dentro la gestione (ridisegnati a ogni cambio scheda)
    $('#admin-corpo').addEventListener('input', debounce(e => {
        if (e.target.id === 'inv-cerca') { state.inv.testo = e.target.value; renderInventarioLista(); }
        if (e.target.id === 'conta-cerca') { state.conta.testo = e.target.value; salvaConta(); renderContaLista(); }
        if (e.target.id === 'soglie-cerca') { state.soglie.testo = e.target.value; salvaSoglie(); renderSoglieLista(); }
        if (e.target.id === 'carico-cerca') { state.caricoTesto = e.target.value; renderCaricoLista(); }
        if (e.target.id === 'mov-cerca') { movTesto = e.target.value; renderMovimentiLista(); }
        if (e.target.id === 'ordine-cerca') {
            const parole = norm(e.target.value).split(/\s+/).filter(Boolean), box = $('#ordine-risultati');
            const gia = new Set(proposteOrdine().map(r => r.o.id));
            const lista = parole.length ? state.oggetti.filter(o => !gia.has(o.id) && corrisponde(o.nome, parole)).slice(0, 8) : [];
            box.hidden = !parole.length;
            box.innerHTML = lista.map(o => `<button class="riga" data-act="ordine-aggiungi" data-ref="${o.id}" type="button">${icon('piu')}<span class="riga-testo">${esc(o.nome)}</span><span class="riga-num">${disp(o)}</span></button>`).join('')
                || `<p class="tenue" style="padding:12px 14px">Niente da aggiungere con questo nome.</p>`;
        }
    }, 150));
}

function riempiIcone() {
    $$('[data-ico]').forEach(el => { el.outerHTML = icon(el.dataset.ico); });
    $$('[data-chiudi]').forEach(el => { if (!el.innerHTML.trim()) el.innerHTML = icon('chiudi'); });
    $('#cerca-pulisci').innerHTML = icon('chiudi');
}

function attivaTempoReale() {
    try {
        const ricarica = debounce(() => caricaDati(), 600);
        sb.channel('armadio')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'oggetti' }, ricarica)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'richieste' }, debounce(ricaricaRichieste, 400))
            .subscribe();
    } catch (e) { console.warn('tempo reale non attivo', e); }
}

// =====================================================================
// Avvio
// =====================================================================
(async function avvio() {
    ui.montaFogliComuni();
    riempiIcone();
    await auth.init();
    montaTestata('armadio');
    if (inManutenzione('armadio')) {
        mostraManutenzione($('#main'), 'Stiamo contando le patacche, torna più tardi.');
        $('.nav-basso').hidden = true;
        return;
    }
    $('#nav-admin').hidden = !auth.capo;
    if (auth.capo && !auth.admin) {
        // Il capo vede solo il carico: la voce in basso diventa "Carico"
        $('#nav-admin').innerHTML = icon('camion') + 'Carico';
        $$('#tabs-admin .tab').forEach(t => { t.hidden = t.dataset.tab !== 'carico'; });
        $('#tabs-admin').hidden = true;
    }
    collegaEventi();
    osservaBarraFiltri();
    const daIndirizzo = () => { const h = location.hash.slice(1); nav(['richieste', 'admin'].includes(h) ? h : 'negozio'); };
    daIndirizzo();
    window.addEventListener('hashchange', daIndirizzo);
    rete.alRitorno = () => { state.movimenti = null; return caricaDati(); };
    await caricaDati();
    attivaTempoReale();
})();
