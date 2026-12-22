// =====================================================================
// Project Arch · Cambusa: menu vecchi, "com'è andata" e dosi imparate
// Usa le funzioni di common.js e cambusa.js (state, base, calcolaSpesa, ...)
// =====================================================================

// ---------- Lettura del testo incollato ----------
const PAROLE_PASTO = [
    [/^(pranzo|pasto)\s+al\s+sacco\b|^al\s+sacco\b|^sacco\b/, 'pranzo', true],
    [/^colazion[ei]\b/, 'colazione'],
    [/^pranz[oi]\b/, 'pranzo'],
    [/^merend[ae]\b|^spuntino\b/, 'merenda'],
    [/^cen[ae]\b/, 'cena']
];
const GIORNI_SETT = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// Toglie asterischi di WhatsApp, elenchi puntati, emoji e spazi in eccesso
const pulisci = s => String(s || '')
    .replace(/[*_~`]/g, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/^[\s\-–—•·>▪◦*]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
const senzaAccenti = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function quale_pasto(testo) {
    const t = senzaAccenti(pulisci(testo));
    for (const [re, tipo, sacco] of PAROLE_PASTO) {
        const m = t.match(re);
        if (m) return { tipo, sacco: !!sacco, resto: pulisci(testo).slice(m[0].length).replace(/^[\s:\-–—.)]+/, '') };
    }
    return null;
}
function quale_giorno(testo) {
    const t = senzaAccenti(pulisci(testo));
    let m = t.match(new RegExp(`^(${GIORNI_SETT.join('|')})\\b(\\s+\\d{1,2}(\\s*(/|-|\\s)\\s*(\\d{1,2}|${MESI.join('|')}))?)?`));
    if (!m) m = t.match(/^(giorno|g\.?)\s*\d+\b|^\d+\s*[°ºo]?\s*giorno\b/);
    if (!m) m = t.match(new RegExp(`^\\d{1,2}\\s*(/|-|\\s)\\s*(\\d{1,2}|${MESI.join('|')})\\b(\\s*(/|-)\\s*\\d{2,4})?`));
    if (!m) return null;
    return { etichetta: pulisci(testo).slice(0, m[0].length), resto: pulisci(testo).slice(m[0].length).replace(/^[\s:\-–—.,)]+/, '') };
}
function piatti(testo) {
    return String(testo || '').split(/[\n,;+/•|]+/).map(pulisci).map(s => s.replace(/[.:]+$/, '').trim())
        .filter(s => s.length >= 2 && !/^[-–—x?]+$/i.test(s));
}

// TSV come lo copia Fogli Google / Excel (celle con a capo tra virgolette)
function leggiTabella(testo) {
    const righe = []; let riga = [], cella = '', i = 0, virgolette = false;
    const t = String(testo).replace(/\r\n?/g, '\n');
    while (i < t.length) {
        const c = t[i];
        if (virgolette) {
            if (c === '"' && t[i + 1] === '"') { cella += '"'; i += 2; continue; }
            if (c === '"') { virgolette = false; i++; continue; }
            cella += c; i++; continue;
        }
        if (c === '"' && cella === '') { virgolette = true; i++; continue; }
        if (c === '\t') { riga.push(cella); cella = ''; i++; continue; }
        if (c === '\n') { riga.push(cella); righe.push(riga); riga = []; cella = ''; i++; continue; }
        cella += c; i++;
    }
    riga.push(cella); righe.push(riga);
    return righe.filter(r => r.some(c => c.trim()));
}

// Restituisce [{ etichetta, pasti: [{ tipo, sacco, piatti: [] }] }]
function leggiMenuTesto(testo) {
    const giorni = [];
    const pastoDi = (g, tipo, sacco) => {
        let p = g.pasti.find(x => x.tipo === tipo);
        if (!p) { p = { tipo, sacco: false, piatti: [] }; g.pasti.push(p); }
        if (sacco) p.sacco = true;
        return p;
    };
    // Una cella può iniziare col nome del pasto ("Pranzo al sacco: panini")
    const metti = (g, tipo, sacco, cella) => {
        const dentro = quale_pasto(cella);
        if (dentro && dentro.tipo === tipo) { pastoDi(g, tipo, sacco || dentro.sacco).piatti.push(...piatti(dentro.resto)); return; }
        pastoDi(g, tipo, sacco).piatti.push(...piatti(cella));
    };
    const nuovoGiorno = etichetta => { const g = { etichetta: etichetta || `Giorno ${giorni.length + 1}`, pasti: [] }; giorni.push(g); return g; };

    if (String(testo).includes('\t')) {
        const tab = leggiTabella(testo);
        const larg = Math.max(...tab.map(r => r.length));
        // 1) Pasti nelle colonne: una riga d'intestazione con almeno 2 pasti
        const iTesta = tab.findIndex(r => r.filter(c => quale_pasto(c) && pulisci(c).split(' ').length <= 4).length >= 2);
        if (iTesta >= 0) {
            const colonne = tab[iTesta].map(c => pulisci(c).split(' ').length <= 4 ? quale_pasto(c) : null);
            for (const r of tab.slice(iTesta + 1)) {
                const etichetta = r.map((c, j) => colonne[j] ? '' : pulisci(c)).find(Boolean);
                const g = nuovoGiorno(etichetta);
                colonne.forEach((p, j) => { if (p && r[j]) metti(g, p.tipo, p.sacco, r[j]); });
                if (!g.pasti.some(p => p.piatti.length)) giorni.pop();
            }
            if (giorni.length) return giorni;
        }
        // 2) Pasti nelle righe: la prima colonna (non vuota) dice il pasto, l'intestazione i giorni
        const righePasto = tab.map(r => { const j = r.findIndex(c => c.trim()); return j >= 0 && pulisci(r[j]).split(' ').length <= 4 ? { j, p: quale_pasto(r[j]) } : null; });
        if (righePasto.filter(x => x?.p).length >= 2) {
            const prima = righePasto.findIndex(x => x?.p);
            const jPasto = righePasto[prima].j;
            const testa = tab.slice(0, prima).reverse().find(r => r.slice(jPasto + 1).some(c => c.trim())) || [];
            const cols = [];
            for (let j = jPasto + 1; j < larg; j++) if (tab.some((r, i) => righePasto[i]?.p && (r[j] || '').trim())) cols.push(j);
            const perCol = new Map(cols.map((j, n) => [j, nuovoGiorno(pulisci(testa[j] || '') || `Giorno ${n + 1}`)]));
            tab.forEach((r, i) => {
                const p = righePasto[i]?.p; if (!p) return;
                for (const j of cols) if (r[j]) metti(perCol.get(j), p.tipo, p.sacco, r[j]);
            });
            const pieni = giorni.filter(g => g.pasti.some(p => p.piatti.length));
            if (pieni.length) return pieni;
            giorni.length = 0;
        }
        // 3) Altrimenti si legge come testo, cella per cella
        testo = tab.map(r => r.filter(c => c.trim()).join('\n')).join('\n');
    }

    // Testo libero (WhatsApp, appunti)
    let g = null, p = null;
    for (const grezza of String(testo).replace(/\r\n?/g, '\n').split('\n')) {
        let riga = pulisci(grezza);
        if (!riga) continue;
        const gg = quale_giorno(riga);
        if (gg) { g = nuovoGiorno(gg.etichetta); p = null; riga = gg.resto; if (!riga) continue; }
        const pp = quale_pasto(riga);
        if (pp) {
            if (!g) g = nuovoGiorno();
            // Se il pasto c'è già in questo giorno e ha piatti, è un giorno nuovo senza intestazione
            const gia = g.pasti.find(x => x.tipo === pp.tipo);
            const indietro = p && ORDINE_PASTI.indexOf(pp.tipo) <= ORDINE_PASTI.indexOf(p.tipo) && p.piatti.length;
            if ((gia && gia.piatti.length) || indietro) g = nuovoGiorno();
            p = pastoDi(g, pp.tipo, pp.sacco);
            if (pp.resto) p.piatti.push(...piatti(pp.resto));
            continue;
        }
        if (p) p.piatti.push(...piatti(riga));
    }
    return giorni.filter(x => x.pasti.some(y => y.piatti.length));
}

// ---------- Spesa ----------
const UNITA_TESTO = [
    [/^(kg|kili|chili|chilo|kilo)$/, 'kg'], [/^(g|gr|grammi|grammo)$/, 'g'], [/^hg$/, 'hg'],
    [/^(l|lt|litri|litro)$/, 'l'], [/^ml$/, 'ml'], [/^cl$/, 'cl'],
    [/^(pz|pezzi|pezzo|n|nr)$/, 'pz'],
    [/^(conf|confezioni|confezione|pacchi|pacco|pacchetti|pacchetto|scatole|scatola|scatolette|scatoletta|bottiglie|bottiglia|vasetti|vasetto|barattoli|barattolo|buste|busta|lattine|lattina|tubetti|tubetto|brick|cartoni|cartone|vaschette|vaschetta)$/, 'conf']
];
const unitaDa = u => { const x = senzaAccenti(u).replace(/\.$/, ''); for (const [re, k] of UNITA_TESTO) if (re.test(x)) return k; return null; };
const RE_QTA = /(\d+(?:[.,]\d+)?)\s*(?:[x×]\s*(\d+(?:[.,]\d+)?)\s*)?([a-zA-Zàèéìòù.]+)?/g;

function leggiRigaSpesa(grezza) {
    let riga = pulisci(String(grezza).replace(/\t+/g, ' '));
    if (!riga || riga.length < 2) return null;
    // Cerca il numero giusto: prima quelli seguiti da un'unità, poi l'ultimo numero della riga
    const trovati = [...riga.matchAll(RE_QTA)].map(m => ({ m, u: m[3] ? unitaDa(m[3]) : null }));
    if (!trovati.length) return { nome: maiuscola(riga), qta: null, unita: null };
    const scelto = trovati.find(x => x.u) || trovati[trovati.length - 1];
    const n1 = parseFloat(scelto.m[1].replace(',', '.')), n2 = scelto.m[2] ? parseFloat(scelto.m[2].replace(',', '.')) : null;
    let unita = scelto.u || 'pz';
    let qta = n2 ? n1 * n2 : n1;
    const fine = scelto.m.index + scelto.m[0].length - (scelto.u ? 0 : (scelto.m[3] || '').length);
    const nome = (riga.slice(0, scelto.m.index) + ' ' + riga.slice(fine))
        .replace(/\s+/g, ' ').replace(/^[\s:\-–—x×=]+|[\s:\-–—x×=(]+$/g, '').replace(/^(di|d')\s*/i, '').trim();
    if (!nome) return null;
    return { nome: maiuscola(nome), qta, unita };
}
function leggiSpesaTesto(testo) {
    const righe = String(testo).includes('\t') ? leggiTabella(testo).map(r => r.filter(c => c.trim()).join(' ')) : String(testo).replace(/\r\n?/g, '\n').split('\n');
    const lette = [], scartate = [];
    for (const r of righe) {
        if (!pulisci(r)) continue;
        if (/^(spesa|lista|totale|tot\.?|reparto|prodotto|nome|quantit)/i.test(senzaAccenti(pulisci(r))) && !/\d/.test(r)) continue;
        const x = leggiRigaSpesa(r);
        if (x && (x.qta > 0 || x.qta === null)) lette.push(x); else if (pulisci(r)) scartate.push(pulisci(r));
    }
    return { lette, scartate };
}

// ---------- Abbinamenti ----------
const radice = w => w.length > 4 ? w.slice(0, -1) : w;
const radici = s => parole(s).filter(w => w.length > 2 && !['con', 'alla', 'alle', 'allo', 'agli', 'del', 'della', 'dei', 'delle', 'per', 'al'].includes(w)).map(radice);
function somiglianza(a, b) {
    const A = radici(a), B = radici(b);
    if (!A.length || !B.length) return 0;
    if (A.join(' ') === B.join(' ')) return 1;
    const comuni = A.filter(x => B.includes(x)).length;
    return comuni / Math.max(A.length, B.length);
}
function abbinaRicetta(nome, ricette = state.ricette) {
    let migliore = null, punti = 0;
    for (const r of ricette) {
        const s = somiglianza(nome, r.nome);
        if (s > punti) { punti = s; migliore = r; }
    }
    return punti >= 0.6 ? migliore : null;
}
function ingredientiNoti() {
    const m = new Map();
    for (const r of state.ricette) for (const i of r.ingredienti_ricetta || []) {
        const n = norm(i.nome_ingrediente); if (!n) continue;
        const { dim } = base(i.unita);
        if (!m.has(n)) m.set(n, { nome: maiuscola(i.nome_ingrediente.trim()), nomeNorm: n, dims: new Set() });
        m.get(n).dims.add(dim);
    }
    return m;
}
function abbinaIngrediente(nome, noti = ingredientiNoti()) {
    const n = norm(nome);
    if (noti.has(n)) return noti.get(n);
    let migliore = null, punti = 0;
    for (const x of noti.values()) {
        const s = somiglianza(nome, x.nome);
        const contiene = n.includes(x.nomeNorm) || x.nomeNorm.includes(n) ? 0.7 : 0;
        const p = Math.max(s, contiene);
        if (p > punti || (p === punti && migliore && x.nomeNorm.length > migliore.nomeNorm.length)) { punti = p; migliore = x; }
    }
    return punti >= 0.6 ? migliore : null;
}

// =====================================================================
// Quanto si è usato davvero e dosi imparate
// =====================================================================
const GIUDIZI = {
    tanto: { nome: 'Avanzato tanto', f: 0.7 },
    poco: { nome: 'Avanzato un po\'', f: 0.88 },
    giusto: { nome: 'Giusto', f: 1 },
    mancato: { nome: 'Mancato', f: 1.2 }
};
const UNITA_INPUT = { massa: ['kg', 1000], volume: ['l', 1000], pezzi: ['pezzi', 1], conf: ['conf.', 1] };
const haDati = m => (m.spesa_reale || []).length > 0 || Object.keys(m.esito || {}).length > 0;
const piattiSenzaRicetta = m => (m.giorni || []).reduce((a, g) => a + g.pasti.reduce((b, p) => b + (p.altri || []).length, 0), 0);

// Abbina una voce della spesa fatta a una riga calcolata dalle ricette
function rigaDellaSpesa(voce, righe) {
    const n = norm(voce.nome);
    return righe.find(r => r.dim === voce.dim && r.nomeNorm === n)
        || righe.filter(r => r.dim === voce.dim && (somiglianza(voce.nome, r.nome) >= 0.6 || n.includes(r.nomeNorm) || r.nomeNorm.includes(n)))
            .sort((a, b) => b.nomeNorm.length - a.nomeNorm.length)[0] || null;
}

// Per un campo: per ogni ingrediente, previsto dalle ricette e usato davvero
function datiCampo(m) {
    const { righe } = calcolaSpesa(m);
    const esito = m.esito || {};
    const comprato = new Map(), liberi = [];
    for (const v of m.spesa_reale || []) {
        const r = rigaDellaSpesa(v, righe);
        if (r) comprato.set(r.chiave, (comprato.get(r.chiave) || 0) + Number(v.qta));
        else liberi.push(v);
    }
    const out = [];
    for (const r of righe) {
        if (!(r.qta > 0)) continue;
        const c = comprato.get(r.chiave), g = GIUDIZI[esito[r.chiave]];
        let usato = null;
        if (c != null) usato = c * (g ? g.f : 1);
        else if (g) usato = r.qta * g.f;
        if (usato == null) continue;
        out.push({ chiave: r.chiave, nome: r.nome, nomeNorm: r.nomeNorm, dim: r.dim, previsto: r.qta, usato, comprato: c ?? null, giudizio: esito[r.chiave] || null,
            k: Math.min(4, Math.max(0.25, usato / r.qta)) });
    }
    return { righe: out, liberi };
}

function arrotondaDose(q, unita) {
    const { dim } = base(unita);
    if (dim === 'pezzi' || dim === 'conf') return Math.max(0.05, Math.round(q * 20) / 20);
    if (q >= 100) return Math.round(q / 5) * 5;
    if (q >= 10) return Math.round(q);
    return Math.max(0.1, Math.round(q * 10) / 10);
}

// Mette insieme tutti i campi scelti
function calcolaDosi() {
    const esclusi = new Set(store.get('dosi_esclusi', []));
    const campi = state.menu.filter(haDati);
    const usati = campi.filter(m => !esclusi.has(String(m.id)));
    const per = new Map(), liberi = new Map();
    for (const m of usati) {
        const { righe, liberi: l } = datiCampo(m);
        for (const r of righe) {
            if (!per.has(r.chiave)) per.set(r.chiave, { chiave: r.chiave, nome: r.nome, nomeNorm: r.nomeNorm, dim: r.dim, campi: [] });
            per.get(r.chiave).campi.push({ m, ...r });
        }
        for (const v of l) {
            const k = `${norm(v.nome)}|${v.dim}`;
            if (!liberi.has(k)) liberi.set(k, { nome: v.nome, dim: v.dim, qta: 0, campi: 0 });
            const x = liberi.get(k); x.qta += Number(v.qta); x.campi++;
        }
    }
    const voci = [...per.values()].map(x => {
        const k = Math.exp(x.campi.reduce((a, c) => a + Math.log(c.k), 0) / x.campi.length);
        const ricette = state.ricette.flatMap(r => (r.ingredienti_ricetta || [])
            .filter(i => norm(i.nome_ingrediente) === x.nomeNorm && base(i.unita).dim === x.dim)
            .map(i => ({ r, i, ora: Number(i.quantita_necessaria) || 0, nuova: arrotondaDose((Number(i.quantita_necessaria) || 0) * k, i.unita) })));
        return { ...x, k, ricette,
            previstoMedio: x.campi.reduce((a, c) => a + c.previsto, 0) / x.campi.length,
            usatoMedio: x.campi.reduce((a, c) => a + c.usato, 0) / x.campi.length };
    }).sort((a, b) => Math.abs(Math.log(b.k)) - Math.abs(Math.log(a.k)));
    return { campi, usati, esclusi, voci, liberi: [...liberi.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it')) };
}

const percento = k => { const p = Math.round((k - 1) * 100); return `${p > 0 ? '+' : ''}${p}%`; };
const perPersona = x => `${fmt.num(tre(x.ora / (Number(x.r.porzioni) || 1)))} ${esc(x.i.unita || '')}`;

function renderDosi() {
    const el = $('#vista-dosi');
    const d = calcolaDosi();
    const daCorreggere = d.voci.filter(v => Math.abs(v.k - 1) >= 0.08 && v.ricette.some(x => x.nuova !== x.ora));
    const giuste = d.voci.filter(v => !daCorreggere.includes(v));
    const voce = v => `<div class="riquadro dose" style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
            <div><h3 style="margin-bottom:2px">${esc(v.nome)}</h3>
                <p class="tenue piccolo">Le ricette prevedevano ${fmtQta(v.previstoMedio, v.dim)} a campo, ne avete usati ${fmtQta(v.usatoMedio, v.dim)}${v.campi.length > 1 ? ` (media di ${v.campi.length} campi)` : ` (${esc(v.campi[0].m.nome)})`}</p></div>
            <span class="dose-k ${v.k < 1 ? 'giu' : 'su'}">${percento(v.k)}</span>
        </div>
        <details style="margin-top:8px"><summary class="piccolo">Dosi per persona nelle ricette</summary>
            <div class="lista" style="margin-top:8px">${v.ricette.map(x => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(x.r.nome)}</div>
                <div class="riga-sotto">${perPersona(x)} → <b>${fmt.num(tre(x.nuova / (Number(x.r.porzioni) || 1)))} ${esc(x.i.unita || '')}</b> a persona</div></div></div>`).join('')}</div>
            <p class="tenue piccolo" style="margin-top:6px">${v.campi.map(c => `${esc(c.m.nome)}: ${percento(c.k)}${c.giudizio ? ` (${GIUDIZI[c.giudizio].nome.toLowerCase()})` : ''}`).join(' · ')}</p>
        </details>
        ${auth.admin ? `<button class="btn btn-tenue btn-piccolo" style="margin-top:10px" data-act="dose-applica" data-ref="${esc(v.chiave)}" type="button">${icon('spunta', 'ico-s')}Correggi ${v.ricette.length === 1 ? 'la ricetta' : `le ${v.ricette.length} ricette`}</button>` : ''}
    </div>`;
    el.innerHTML = `
        <button class="btn btn-testo" style="margin:-8px 0 6px -10px" data-act="vai" data-ref="menu" type="button">${icon('indietro', 'ico-s')}Menu dei campi</button>
        <h2 style="font-size:28px">Dosi imparate</h2>
        <p class="tenue" style="margin:4px 0 14px">Confronto quello che le ricette prevedevano con quello che avete davvero comprato e usato ai campi. Più campi registrate, più le dosi diventano giuste.</p>
        ${!d.campi.length ? `<div class="vuoto"><h3>Ancora niente da cui imparare</h3>
            <p>Carica un menu vecchio con la spesa fatta, oppure apri un campo finito e tocca "Com'è andata?".</p>
            <button class="btn btn-primario" data-act="vai" data-ref="importa" type="button">${icon('piu', 'ico-s')}Carica un menu vecchio</button></div>` : `
        <div class="lista-titolo">Campi da cui imparo</div>
        <div class="chips" style="margin-bottom:14px">${d.campi.map(m => `<button class="chip" data-act="dose-campo" data-ref="${m.id}" aria-pressed="${!d.esclusi.has(String(m.id))}" type="button">${esc(m.nome)}${piattiSenzaRicetta(m) ? ' ⚠' : ''}</button>`).join('')}</div>
        ${d.usati.some(piattiSenzaRicetta) ? `<p class="avviso" style="margin-bottom:14px">${icon('attenzione')}<span>I campi con ⚠ hanno piatti senza ricetta: per quelli non so quanto serviva, quindi alcuni ingredienti sembrano usati più del previsto. Collega i piatti a una ricetta dal menu del campo, oppure togli il campo qui sopra.</span></p>` : ''}
        ${daCorreggere.length ? `<div class="sezione-testa"><h2>Da correggere</h2><span class="conta">${daCorreggere.length}</span></div>
            ${auth.admin && daCorreggere.length > 1 ? `<button class="btn btn-primario btn-largo" style="margin-bottom:12px" data-act="dose-applica-tutte" type="button">Correggi tutte le ricette</button>` : ''}
            ${daCorreggere.map(voce).join('')}
            ${auth.admin ? '' : `<p class="tenue piccolo">Solo l'admin può correggere le ricette.</p>`}`
        : `<div class="vuoto" style="padding:20px"><h3>Le dosi sono giuste</h3><p>Niente da correggere con i campi scelti.</p></div>`}
        ${giuste.length ? `<details class="sezione"><summary><b>Già giuste</b> (${giuste.length})</summary><div class="lista" style="margin-top:8px">${giuste.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div><div class="riga-sotto">${percento(v.k)}</div></div></div>`).join('')}</div></details>` : ''}
        ${d.liberi.length ? `<details class="sezione"><summary><b>Comprati ma in nessuna ricetta</b> (${d.liberi.length})</summary>
            <p class="tenue piccolo" style="margin:8px 0">Se servono a un piatto, aggiungili agli ingredienti della ricetta: così entrano nella lista della spesa.</p>
            <div class="lista">${d.liberi.map(v => `<div class="riga"><div class="riga-testo"><div class="riga-titolo">${esc(v.nome)}</div><div class="riga-sotto">${fmtQta(v.qta / v.campi, v.dim)} a campo</div></div></div>`).join('')}</div></details>` : ''}`}`;
}

async function applicaDose(chiavi) {
    const d = calcolaDosi();
    const voci = d.voci.filter(v => chiavi.includes(v.chiave));
    const modifiche = voci.flatMap(v => v.ricette.filter(x => x.nuova !== x.ora));
    if (!modifiche.length) return;
    if (!await ui.chiedi({ titolo: voci.length === 1 ? `Correggere ${voci[0].nome}?` : `Correggere ${voci.length} ingredienti?`, ok: 'Correggi',
        testo: `Cambio la dose in ${modifiche.length === 1 ? '1 ricetta' : `${modifiche.length} ricette`}. Puoi sempre rimetterla a mano dalla ricetta.` })) return;
    ui.carica(true);
    const esiti = await Promise.all(modifiche.map(x => sb.from('ingredienti_ricetta').update({ quantita_necessaria: x.nuova }).eq('id', x.i.id)));
    ui.carica(false);
    const err = esiti.find(e => e.error);
    if (err) return ui.toast(errMsg(err.error), 'errore');
    ui.toast(modifiche.length === 1 ? 'Ricetta corretta' : `${modifiche.length} ricette corrette`);
    await caricaDati();
    renderDosi();
}

// ---------- "Com'è andata?" a fine campo ----------
let esitoBozza = null;
function apriEsito(id) {
    const m = state.menu.find(x => String(x.id) === String(id));
    if (!m) return;
    const { righe } = calcolaSpesa(m);
    const comprato = new Map(), extra = [];
    for (const v of m.spesa_reale || []) {
        const r = rigaDellaSpesa(v, righe);
        if (r) comprato.set(r.chiave, (comprato.get(r.chiave) || 0) + Number(v.qta));
        else extra.push(v);
    }
    esitoBozza = {
        id: m.id,
        righe: [
            ...righe.filter(r => r.qta > 0).map(r => ({ chiave: r.chiave, nome: r.nome, dim: r.dim, previsto: r.qta, comprato: comprato.get(r.chiave) ?? null, giudizio: m.esito?.[r.chiave] || null })),
            ...extra.map(v => ({ chiave: `spesa:${norm(v.nome)}|${v.dim}`, nome: v.nome, dim: v.dim, previsto: null, comprato: Number(v.qta), giudizio: m.esito?.[`spesa:${norm(v.nome)}|${v.dim}`] || null }))
        ]
    };
    renderEsito();
}
function renderEsito() {
    const m = state.menu.find(x => String(x.id) === String(esitoBozza?.id)), el = $('#vista-esito');
    if (!m) { el.innerHTML = `<div class="vuoto"><h3>Menu non trovato</h3></div>`; return; }
    const riga = r => {
        const [u, f] = UNITA_INPUT[r.dim];
        return `<div class="riga esito-riga" data-chiave="${esc(r.chiave)}">
        <div class="riga-testo" style="min-width:150px"><div class="riga-titolo">${esc(r.nome)}</div>
            <div class="riga-sotto">${r.previsto != null ? `Le ricette dicevano ${fmtQta(r.previsto, r.dim)}` : 'Non è in nessuna ricetta'}</div></div>
        <label class="esito-comprato"><span class="piccolo tenue">Comprati</span>
            <span style="display:flex;align-items:center;gap:6px"><input class="input" type="number" inputmode="decimal" min="0" step="any" data-campo="comprato" value="${r.comprato != null ? tre(r.comprato / f) : ''}" placeholder="—" aria-label="${esc(r.nome)}: quanti comprati in ${u}"><span class="piccolo">${u}</span></span></label>
        ${r.previsto != null ? `<div class="chips esito-giudizi" role="group" aria-label="${esc(r.nome)}: com'è andata">${Object.entries(GIUDIZI).map(([k, g]) =>
            `<button class="chip" type="button" data-act="esito-giudizio" data-ref="${esc(r.chiave)}" data-val="${k}" aria-pressed="${r.giudizio === k}">${g.nome}</button>`).join('')}</div>` : ''}
    </div>`;
    };
    const fatti = esitoBozza.righe.filter(r => r.giudizio || r.comprato != null).length;
    el.innerHTML = `
        <button class="btn btn-testo" style="margin:-8px 0 6px -10px" data-act="apri-menu" data-ref="${m.id}" type="button">${icon('indietro', 'ico-s')}${esc(m.nome)}</button>
        <h2 style="font-size:28px">Com'è andata?</h2>
        <p class="tenue" style="margin:4px 0 12px">Per ogni ingrediente scrivi quanto avete comprato (se lo sai) e tocca com'è andata. Non serve farli tutti: anche pochi aiutano il sito a imparare le dosi giuste.</p>
        <p class="piccolo" style="margin-bottom:10px"><b>${fatti}</b> su ${esitoBozza.righe.length} segnati</p>
        ${esitoBozza.righe.length ? `<div class="lista">${esitoBozza.righe.map(riga).join('')}</div>`
            : `<div class="vuoto"><p>Questo menu non ha ricette con ingredienti.</p></div>`}
        <button class="btn btn-primario btn-grande btn-largo" style="margin-top:16px" data-act="esito-salva" type="button">Salva</button>`;
}
function leggiEsitoDaPagina() {
    for (const el of $$('#vista-esito .esito-riga')) {
        const r = esitoBozza.righe.find(x => x.chiave === el.dataset.chiave); if (!r) continue;
        const v = el.querySelector('[data-campo="comprato"]').value.trim().replace(',', '.');
        r.comprato = v === '' ? null : Math.max(0, parseFloat(v) || 0) * UNITA_INPUT[r.dim][1];
    }
}
async function salvaEsito() {
    leggiEsitoDaPagina();
    const esito = {}, spesa = [];
    for (const r of esitoBozza.righe) {
        if (r.giudizio) esito[r.chiave] = r.giudizio;
        if (r.comprato != null && r.comprato > 0) spesa.push({ nome: r.nome, qta: tre(r.comprato), dim: r.dim });
    }
    ui.carica(true);
    const { error } = await sb.from('menu_campi').update({ esito, spesa_reale: spesa, aggiornato_il: new Date().toISOString() }).eq('id', esitoBozza.id);
    ui.carica(false);
    if (error) return ui.toast(errMsg(error), 'errore');
    ui.toast('Salvato: il sito impara anche da questo campo');
    await caricaDati();
    nav('dosi');
}

// ---------- Caricare un menu vecchio ----------
let imp = null;
function renderImporta() {
    const el = $('#vista-importa');
    if (!el.dataset.pronta) {
        el.dataset.pronta = '1';
        const oggi = new Date(); oggi.setFullYear(oggi.getFullYear() - 1);
        el.innerHTML = `
        <button class="btn btn-testo" style="margin:-8px 0 6px -10px" data-act="vai" data-ref="menu" type="button">${icon('indietro', 'ico-s')}Menu dei campi</button>
        <h2 style="font-size:28px">Carica un menu vecchio</h2>
        <p class="tenue" style="margin:4px 0 14px">Incolla il menu e la spesa di un campo passato: il sito li legge, tu controlli, e da lì impara le dosi giuste.</p>
        <form class="riquadro" id="form-importa" style="margin-bottom:14px">
            <h3 style="margin-bottom:10px">1. Il campo</h3>
            <label class="campo"><span>Nome</span><input id="imp-nome" maxlength="80" required placeholder="Es. Campo estivo 2025"></label>
            <div style="display:flex;gap:10px">
                <label class="campo" style="flex:1"><span>Primo giorno</span><input id="imp-data" type="date" required value="${fmt.isoGiorno(oggi)}"></label>
                <label class="campo" style="width:120px"><span>Persone</span><input id="imp-persone" type="number" inputmode="numeric" min="1" max="1000" required placeholder="30"></label>
            </div>
            <h3 style="margin:6px 0 4px">2. Il menu</h3>
            <p class="tenue piccolo" style="margin-bottom:8px">Da Fogli Google o Excel: seleziona la tabella del menu, copia e incolla qui. Da WhatsApp: copia il messaggio. Basta che ci siano i giorni e le parole colazione, pranzo, merenda, cena.</p>
            <textarea class="input" id="imp-menu" rows="7" placeholder="Sabato&#10;Pranzo: pasta al pomodoro, insalata&#10;Cena: polenta e spezzatino&#10;Domenica&#10;Colazione: latte e biscotti&#10;…"></textarea>
            <h3 style="margin:14px 0 4px">3. La spesa fatta (se ce l'hai)</h3>
            <p class="tenue piccolo" style="margin-bottom:8px">Una cosa per riga con la quantità: «Pasta 8 kg», «40 uova», «Latte 12 l». Va bene anche una tabella copiata.</p>
            <textarea class="input" id="imp-spesa" rows="6" placeholder="Pasta 8 kg&#10;Uova 40&#10;Latte 12 l&#10;…"></textarea>
            <button class="btn btn-primario btn-grande btn-largo" style="margin-top:14px" type="submit">Leggi</button>
        </form>
        <div id="imp-anteprima"></div>`;
        $('#form-importa').addEventListener('submit', e => { e.preventDefault(); leggiImporta(); });
    }
}
function leggiImporta() {
    const giorni = leggiMenuTesto($('#imp-menu').value);
    const { lette, scartate } = leggiSpesaTesto($('#imp-spesa').value);
    const noti = ingredientiNoti();
    imp = {
        giorni: giorni.map(g => ({ etichetta: g.etichetta, pasti: g.pasti.sort((a, b) => ORDINE_PASTI.indexOf(a.tipo) - ORDINE_PASTI.indexOf(b.tipo))
            .map(p => ({ tipo: p.tipo, sacco: p.sacco, piatti: [...new Set(p.piatti)].map(n => ({ nome: n, ricetta: abbinaRicetta(n)?.id ?? '' })) })) })),
        spesa: lette.map(v => { const x = abbinaIngrediente(v.nome, noti); return { ...v, nome: x ? x.nome : v.nome, originale: v.nome }; }),
        scartate
    };
    renderAnteprima();
    $('#imp-anteprima').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function renderAnteprima() {
    const el = $('#imp-anteprima');
    if (!imp) { el.innerHTML = ''; return; }
    const noti = ingredientiNoti();
    const ricette = [...state.ricette].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    const opzioni = sel => `<option value="">— senza ricetta —</option>` + ricette.map(r => `<option value="${r.id}" ${String(sel) === String(r.id) ? 'selected' : ''}>${esc(r.nome)}</option>`).join('');
    const tot = imp.giorni.reduce((a, g) => a + g.pasti.reduce((b, p) => b + p.piatti.length, 0), 0);
    const ok = imp.giorni.reduce((a, g) => a + g.pasti.reduce((b, p) => b + p.piatti.filter(x => x.ricetta).length, 0), 0);
    const unitaSel = (u, i) => `<select class="input imp-unita" data-i="${i}" aria-label="Unità">${['kg', 'g', 'l', 'ml', 'pz', 'conf'].map(x => `<option ${x === (u || 'pz') ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    el.innerHTML = `
        <div class="sezione-testa"><h2>Controlla il menu</h2><span class="conta">${imp.giorni.length} ${imp.giorni.length === 1 ? 'giorno' : 'giorni'}</span></div>
        ${imp.giorni.length ? `<p class="tenue piccolo" style="margin-bottom:10px">${ok} piatti su ${tot} collegati a una ricetta. Per gli altri scegli la ricetta giusta dall'elenco, se c'è: senza ricetta il sito non sa quanto serviva.</p>
        ${imp.giorni.map((g, gi) => `<div class="giorno"><div class="giorno-testa">${esc(g.etichetta)}</div>
            ${g.pasti.map((p, pi) => `<div class="imp-pasto"><b>${PASTI[p.tipo]}${p.sacco ? ' al sacco' : ''}</b>
                ${p.piatti.map((x, xi) => `<div class="imp-piatto ${x.ricetta ? '' : 'senza'}"><span>${esc(x.nome)}</span>
                    <select class="input imp-ricetta" data-g="${gi}" data-p="${pi}" data-x="${xi}" aria-label="Ricetta per ${esc(x.nome)}">${opzioni(x.ricetta)}</select>
                    <button class="btn btn-icona btn-testo" type="button" data-act="imp-togli-piatto" data-g="${gi}" data-p="${pi}" data-x="${xi}" aria-label="Togli ${esc(x.nome)}">${icon('chiudi', 'ico-s')}</button></div>`).join('')}
            </div>`).join('')}</div>`).join('')}`
        : `<p class="avviso" style="margin-bottom:12px">${icon('attenzione')}<span>Non ho trovato pasti nel menu. Controlla che ci siano le parole colazione, pranzo, merenda o cena.</span></p>`}
        <div class="sezione-testa" style="margin-top:18px"><h2>Controlla la spesa</h2><span class="conta">${imp.spesa.length}</span></div>
        ${imp.spesa.length ? `<p class="tenue piccolo" style="margin-bottom:10px">Il nome deve essere uguale a quello degli ingredienti delle ricette: quelli in verde lo sono già.</p>
        <div class="lista">${imp.spesa.map((v, i) => `<div class="riga imp-spesa ${noti.has(norm(v.nome)) ? 'nota' : ''}">
            <input class="input imp-nome" data-i="${i}" value="${esc(v.nome)}" list="nomi-ingredienti" aria-label="Nome">
            <input class="input imp-qta" data-i="${i}" type="number" inputmode="decimal" min="0" step="any" value="${v.qta ?? ''}" placeholder="?" aria-label="Quantità">
            ${unitaSel(v.unita, i)}
            <button class="btn btn-icona btn-testo" type="button" data-act="imp-togli-spesa" data-ref="${i}" aria-label="Togli">${icon('chiudi', 'ico-s')}</button></div>`).join('')}</div>`
        : `<p class="tenue">Nessuna spesa: va bene lo stesso, ma il sito potrà imparare solo da "Com'è andata?".</p>`}
        ${imp.scartate.length ? `<p class="tenue piccolo" style="margin-top:8px">Righe che non ho capito: ${imp.scartate.map(esc).join(', ')}</p>` : ''}
        <p class="avviso errore" id="imp-errore" hidden style="margin-top:12px"></p>
        <button class="btn btn-primario btn-grande btn-largo" style="margin-top:16px" data-act="imp-salva" type="button" ${imp.giorni.length ? '' : 'disabled'}>Salva il campo</button>`;
}
function leggiAnteprimaDaPagina() {
    for (const s of $$('#imp-anteprima .imp-ricetta')) imp.giorni[s.dataset.g].pasti[s.dataset.p].piatti[s.dataset.x].ricetta = s.value;
    for (const i of $$('#imp-anteprima .imp-nome')) imp.spesa[i.dataset.i].nome = i.value.trim();
    for (const i of $$('#imp-anteprima .imp-qta')) { const v = i.value.trim().replace(',', '.'); imp.spesa[i.dataset.i].qta = v === '' ? null : parseFloat(v); }
    for (const i of $$('#imp-anteprima .imp-unita')) imp.spesa[i.dataset.i].unita = i.value;
}
async function salvaImporta() {
    leggiAnteprimaDaPagina();
    const err = $('#imp-errore'); err.hidden = true;
    const nome = $('#imp-nome').value.trim(), data = $('#imp-data').value, persone = parseInt($('#imp-persone').value, 10);
    const errore = t => { err.textContent = t; err.hidden = false; };
    if (!nome) return errore('Scrivi il nome del campo (in alto).');
    if (!data) return errore('Scegli il primo giorno del campo (in alto).');
    if (!(persone >= 1)) return errore('Scrivi quante persone eravate (in alto): serve per calcolare le dosi.');
    const primo = new Date(data + 'T00:00:00');
    const giorni = imp.giorni.map((g, i) => {
        const d = new Date(primo); d.setDate(d.getDate() + i);
        return { data: fmt.isoGiorno(d), pasti: g.pasti.map(p => ({ tipo: p.tipo, sacco: !!p.sacco,
            ricette: p.piatti.filter(x => x.ricetta).map(x => Number(x.ricetta) || x.ricetta),
            altri: p.piatti.filter(x => !x.ricetta).map(x => x.nome.slice(0, 80)) })) };
    });
    const ore = { colazione: 8, pranzo: 12, merenda: 16, cena: 19 };
    const inizio = new Date(primo); inizio.setHours(Math.max(7, (ore[giorni[0].pasti[0]?.tipo] ?? 10) - 1), 0, 0, 0);
    const fine = new Date(primo); fine.setDate(fine.getDate() + giorni.length - 1);
    const ultimo = giorni[giorni.length - 1].pasti.at(-1)?.tipo;
    fine.setHours((ore[ultimo] ?? 14) + 2, 0, 0, 0);
    const spesa = imp.spesa.filter(v => v.nome && v.qta > 0).map(v => {
        const { dim, f } = base(v.unita === 'l' ? 'lt' : v.unita);
        return { nome: maiuscola(v.nome.slice(0, 80)), qta: tre(v.qta * f), dim };
    });
    ui.carica(true);
    const { data: righe, error } = await sb.from('menu_campi').insert([{ nome: nome.slice(0, 80), inizio: inizio.toISOString(), fine: fine.toISOString(), persone,
        giorni, spesa_spuntati: [], spesa_reale: spesa, esito: {}, importato: true, aggiornato_il: new Date().toISOString() }]).select();
    ui.carica(false);
    if (error) return errore(errMsg(error));
    imp = null;
    delete $('#vista-importa').dataset.pronta;
    ui.toast('Campo salvato');
    await caricaDati();
    nav('menu-dettaglio', righe[0].id);
}

// ---------- Eventi ----------
function collegaEventiDosi() {
    azioni(document.body, {
        'dose-campo': el => {
            const s = new Set(store.get('dosi_esclusi', []));
            s.has(el.dataset.ref) ? s.delete(el.dataset.ref) : s.add(el.dataset.ref);
            store.set('dosi_esclusi', [...s]); renderDosi();
        },
        'dose-applica': el => applicaDose([el.dataset.ref]),
        'dose-applica-tutte': () => {
            const d = calcolaDosi();
            applicaDose(d.voci.filter(v => Math.abs(v.k - 1) >= 0.08).map(v => v.chiave));
        },
        'esito-apri': () => { apriEsito(state.menuId); nav('esito', state.menuId); },
        'esito-giudizio': el => {
            leggiEsitoDaPagina();
            const r = esitoBozza.righe.find(x => x.chiave === el.dataset.ref);
            if (r) r.giudizio = r.giudizio === el.dataset.val ? null : el.dataset.val;
            const y = window.scrollY; renderEsito(); window.scrollTo({ top: y });
        },
        'esito-salva': () => salvaEsito(),
        'imp-togli-piatto': el => { leggiAnteprimaDaPagina(); imp.giorni[el.dataset.g].pasti[el.dataset.p].piatti.splice(el.dataset.x, 1); renderAnteprima(); },
        'imp-togli-spesa': el => { leggiAnteprimaDaPagina(); imp.spesa.splice(el.dataset.ref, 1); renderAnteprima(); },
        'imp-salva': () => salvaImporta()
    });
    document.body.addEventListener('change', e => {
        if (e.target.classList.contains('imp-ricetta')) { e.target.closest('.imp-piatto').classList.toggle('senza', !e.target.value); }
        if (e.target.classList.contains('imp-nome')) e.target.closest('.imp-spesa').classList.toggle('nota', ingredientiNoti().has(norm(e.target.value)));
    });
}

// Per i test in Node
if (typeof module !== 'undefined') module.exports = { leggiMenuTesto, leggiSpesaTesto, leggiRigaSpesa, leggiTabella, somiglianza };
