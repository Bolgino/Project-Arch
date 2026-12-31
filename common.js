// =====================================================================
// Azimut.Arch · codice comune a Portale, Armadio e Cambusa
// =====================================================================

const CONFIG = {
    url: "https://jmildwxjaviqkrkhjzhl.supabase.co",
    key: "sb_publishable_PwYQxh8l7HLR49EC_wHa7A_gppKi_FS",
    adminEmail: "marcobolge@gmail.com",
    bucket: "immagini-oggetti"
};

// Metti true per chiudere una pagina al pubblico (l'admin la vede lo stesso)
const MANUTENZIONE = { portale: false, armadio: false, cambusa: false };

const sb = supabase.createClient(CONFIG.url, CONFIG.key);

// ---------- Utilità ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// Rende sicuro il testo scritto dagli utenti prima di metterlo nella pagina
function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const store = {
    get(k, def = null) { try { const v = localStorage.getItem('arch_' + k); return v === null ? def : JSON.parse(v); } catch { return def; } },
    set(k, v) { try { localStorage.setItem('arch_' + k, JSON.stringify(v)); } catch { /* memoria piena o bloccata */ } }
};

const fmt = {
    num(n, max = 2) { return Number(n || 0).toLocaleString('it-IT', { maximumFractionDigits: max }); },
    data(d) { return d ? new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; },
    dataBreve(d) { return d ? new Date(d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : ''; },
    giorno(d) { return new Date(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }); },
    ora(d) { return new Date(d).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); },
    quando(d) {
        const t = new Date(d), ms = Date.now() - t.getTime();
        if (ms >= 0 && ms < 3600000) return 'poco fa';
        // Conta i giorni del calendario (mezzanotte), non i blocchi di 24 ore
        const mezzanotte = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const g = Math.round((mezzanotte(new Date()) - mezzanotte(t)) / 86400000);
        if (g === 0) return 'oggi alle ' + fmt.ora(t);
        if (g === 1) return 'ieri alle ' + fmt.ora(t);
        return fmt.data(t);
    },
    pezzi(n) { return n === 1 ? '1 pezzo' : `${fmt.num(n)} pezzi`; },
    isoGiorno(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
};

const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// Messaggio d'errore comprensibile
function errMsg(error) {
    if (!error) return 'Errore sconosciuto';
    const m = error.message || String(error);
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Non riesco a raggiungere il server: controlla la connessione e riprova.';
    if (error.code === '23505') return 'Era già stato segnalato.';
    if (error.code === '42501' || /row-level security/i.test(m)) return 'Non hai il permesso di farlo. Se sei admin, accedi e riprova.';
    return m;
}

// ---------- Icone ----------
const ICONE = {
    cerca: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>',
    piu: '<path d="M12 5v14M5 12h14"/>',
    meno: '<path d="M5 12h14"/>',
    chiudi: '<path d="M6 6l12 12M18 6 6 18"/>',
    zaino: '<path d="M9 7V5.5a3 3 0 0 1 6 0V7"/><rect x="4.5" y="7" width="15" height="14" rx="4"/><path d="M8.5 13h7v4h-7z"/>',
    utente: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    spunta: '<path d="M5 12.5 9.5 17 19 7"/>',
    casa: '<path d="M3 11 12 4l9 7"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
    lista: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="3"/>',
    grafico: '<path d="M4 20V11M10 20V5M16 20v-6M2 20h20"/>',
    camion: '<path d="M2 6h12v10H2zM14 9h4l3 3.5V16h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    pacco: '<path d="M21 8 12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>',
    annulla: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    condividi: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    copia: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    stampa: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
    calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    pentola: '<path d="M4 10h16v5a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM2 10h2M20 10h2"/><path d="M9 6.5c0-1.2 1.2-1.2 1.2-2.5M14 6.5c0-1.2 1.2-1.2 1.2-2.5"/>',
    libro: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5"/>',
    matita: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    cestino: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    bilancia: '<path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z"/>',
    lucchetto: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    esci: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
    attenzione: '<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    bandiera: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
    orologio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    persone: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
    avanti: '<path d="M9 5l7 7-7 7"/>',
    indietro: '<path d="M15 5l-7 7 7 7"/>',
    foto: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 16-5-5-8 8"/>',
    carrello: '<path d="M3 4h2l2.4 11h11L21 7H6"/><circle cx="9" cy="19.5" r="1.5"/><circle cx="18" cy="19.5" r="1.5"/>',
    impostazioni: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
    senzarete: '<path d="M3 3l18 18"/><path d="M10.7 5.1A15 15 0 0 1 22 8.5M2 8.5a15 15 0 0 1 4.6-2.9M15.5 9.9A10 10 0 0 1 19 12M5 12a10 10 0 0 1 3.7-2.2M8.5 15.5a5 5 0 0 1 6.2-.6"/><circle cx="12" cy="19" r="1"/>',
    sacco: '<path d="M7 8c0-3 2-5 5-5s5 2 5 5"/><path d="M5 8h14l-1.5 12a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1z"/>'
};
function icon(nome, cls = '') {
    return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONE[nome] || ''}</svg>`;
}

// ---------- Interfaccia ----------
const ui = {
    _pila: [],
    _caricamenti: 0,

    toast(msg, tipo = 'ok') {
        let box = $('.toast-box');
        if (!box) { box = document.createElement('div'); box.className = 'toast-box'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
        const t = document.createElement('div');
        t.className = `toast ${tipo}`;
        t.innerHTML = icon(tipo === 'errore' ? 'attenzione' : 'spunta') + `<span>${esc(msg)}</span>`;
        box.appendChild(t);
        while (box.children.length > 2) box.firstElementChild.remove();
        setTimeout(() => t.remove(), tipo === 'errore' ? 6000 : 3200);
    },

    // Barra di caricamento sottile in alto (non blocca la pagina)
    carica(attivo) {
        this._caricamenti = Math.max(0, this._caricamenti + (attivo ? 1 : -1));
        let b = $('.carica-barra');
        if (this._caricamenti > 0 && !b) { b = document.createElement('div'); b.className = 'carica-barra'; document.body.appendChild(b); }
        if (this._caricamenti === 0 && b) b.remove();
    },

    // Fogli dal basso: aperti uno sopra l'altro, il tasto Indietro del telefono chiude quello in cima
    _ignoraPop: 0,
    apri(id) {
        const f = document.getElementById(id);
        if (!f || this._pila.some(p => p.id === id)) return;
        let sfondo = $('#foglio-sfondo');
        if (!sfondo) {
            sfondo = document.createElement('div');
            sfondo.id = 'foglio-sfondo'; sfondo.className = 'foglio-sfondo'; sfondo.hidden = true;
            sfondo.addEventListener('click', () => ui.chiudi());
            document.body.appendChild(sfondo);
        }
        if (!this._pila.length) { try { history.pushState({ foglio: true }, ''); } catch { /* ignora */ } }
        this._pila.push({ id, focus: document.activeElement });
        sfondo.hidden = false;
        sfondo.style.zIndex = 79 + this._pila.length * 2;
        f.style.zIndex = 80 + this._pila.length * 2;
        f.hidden = false;
        requestAnimationFrame(() => { sfondo.classList.add('aperto'); f.classList.add('aperto'); });
        document.body.style.overflow = 'hidden';
        setTimeout(() => {
            const primo = f.querySelector('[autofocus], .foglio-corpo input:not([type=hidden]), .foglio-corpo textarea, .foglio-corpo select');
            if (primo && window.matchMedia('(min-width: 700px)').matches) primo.focus();
            else f.querySelector('.foglio-testa button, button')?.focus({ preventScroll: true });
        }, 60);
    },
    chiudi() {
        if (!this._pila.length) return;
        this._chiudiCima();
        if (!this._pila.length && history.state && history.state.foglio) { this._ignoraPop++; history.back(); }
    },
    _daIndietro() {
        if (this._ignoraPop > 0) { this._ignoraPop--; return; }
        if (!this._pila.length) return;
        this._chiudiCima();
        if (this._pila.length) { try { history.pushState({ foglio: true }, ''); } catch { /* ignora */ } }
    },
    _chiudiCima() {
        const cima = this._pila.pop();
        if (!cima) return;
        const f = document.getElementById(cima.id);
        if (f) { f.classList.remove('aperto'); setTimeout(() => { if (!f.classList.contains('aperto')) f.hidden = true; }, 260); f.dispatchEvent(new CustomEvent('chiuso')); }
        const sfondo = $('#foglio-sfondo');
        if (!this._pila.length) {
            if (sfondo) { sfondo.classList.remove('aperto'); setTimeout(() => { if (!this._pila.length) sfondo.hidden = true; }, 220); }
            document.body.style.overflow = '';
        } else if (sfondo) sfondo.style.zIndex = 79 + this._pila.length * 2;
        if (cima.focus && document.contains(cima.focus)) cima.focus.focus({ preventScroll: true });
    },
    aperto(id) { return this._pila.some(p => p.id === id); },

    // Conferma al posto di confirm(): restituisce true/false
    chiedi({ titolo, testo = '', ok = 'Conferma', annulla = 'Annulla', pericolo = false }) {
        return new Promise(resolve => {
            const f = $('#foglio-chiedi');
            $('#chiedi-titolo').textContent = titolo;
            $('#chiedi-testo').innerHTML = testo;
            const bOk = $('#chiedi-ok'), bNo = $('#chiedi-annulla');
            bOk.textContent = ok; bNo.textContent = annulla;
            bOk.className = 'btn btn-grande ' + (pericolo ? 'btn-pericolo pieno' : 'btn-primario');
            let risposta = false;
            const fine = () => { f.removeEventListener('chiuso', fine); resolve(risposta); };
            f.addEventListener('chiuso', fine);
            bOk.onclick = () => { risposta = true; ui.chiudi(); };
            bNo.onclick = () => ui.chiudi();
            ui.apri('foglio-chiedi');
        });
    },

    // Fogli comuni a tutte le pagine: conferma e accesso admin
    montaFogliComuni() {
        document.body.insertAdjacentHTML('beforeend', `
        <section class="foglio" id="foglio-chiedi" role="alertdialog" aria-modal="true" aria-labelledby="chiedi-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-corpo">
                <h2 id="chiedi-titolo" style="margin-bottom:8px"></h2>
                <div id="chiedi-testo" class="tenue"></div>
            </div>
            <div class="foglio-piede">
                <button id="chiedi-ok" class="btn btn-primario btn-grande"></button>
                <button id="chiedi-annulla" class="btn btn-grande"></button>
            </div>
        </section>
        <section class="foglio" id="foglio-login" role="dialog" aria-modal="true" aria-labelledby="login-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="login-titolo">Accesso capi</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <form class="foglio-corpo" id="login-form">
                <label class="campo"><span>Email</span><input type="email" id="log-mail" autocomplete="username" required></label>
                <label class="campo"><span>Password</span><input type="password" id="log-pass" autocomplete="current-password" required></label>
                <p id="login-errore" class="avviso errore" hidden></p>
                <button class="btn btn-primario btn-grande btn-largo" type="submit">Entra</button>
            </form>
        </section>`);
        $('#login-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const err = $('#login-errore'); err.hidden = true;
            const ok = await auth.login($('#log-mail').value.trim(), $('#log-pass').value);
            if (!ok) { err.textContent = 'Email o password sbagliate.'; err.hidden = false; }
        });
        account.monta();
        aiuto.monta();
        if (typeof novita !== 'undefined') novita.monta();
        rete.monta();
        document.addEventListener('click', (e) => { if (e.target.closest('[data-chiudi]')) ui.chiudi(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui._pila.length) ui.chiudi(); });
        window.addEventListener('popstate', () => ui._daIndietro());
    }
};

// Gestione click con data-act="nome" (niente onclick con stringhe dentro l'HTML)
function azioni(root, handlers) {
    root.addEventListener('click', (e) => {
        const el = e.target.closest('[data-act]');
        if (!el || !root.contains(el) || el.disabled) return;
        const fn = handlers[el.dataset.act];
        if (fn) { e.preventDefault(); fn(el, e); }
    });
}

// ---------- Accesso ----------
// ruolo: 'admin' = super admin (tutto), 'capo' = può caricare il materiale comprato, null = nessun permesso
const auth = {
    user: null,
    ruolo: null,
    nome: '',
    get admin() { return this.ruolo === 'admin'; },
    get capo() { return this.ruolo === 'admin' || this.ruolo === 'capo'; },
    async init() {
        try {
            const { data } = await sb.auth.getSession();
            this.user = data?.session?.user || null;
            if (this.user) await this.leggiRuolo();
        } catch (e) { console.warn('auth', e); }
        return this;
    },
    async leggiRuolo() {
        const { data, error } = await sb.rpc('mio_ruolo');
        if (error && rete.giu(error)) {
            // Senza rete: uso il ruolo dell'ultima volta
            const c = store.get('ruolo');
            if (c?.id === this.user.id) { this.ruolo = c.ruolo; this.nome = c.nome || ''; }
            return;
        }
        if (error) {
            // Database senza la migrazione dei capi: vale la regola vecchia
            const { data: adm } = await sb.rpc('is_admin');
            this.ruolo = adm === true || this.user?.email === CONFIG.adminEmail ? 'admin' : null;
        } else this.ruolo = data || null;
        const { data: p } = await sb.from('profili').select('nome').eq('id', this.user.id).maybeSingle();
        this.nome = p?.nome || '';
        store.set('ruolo', { id: this.user.id, ruolo: this.ruolo, nome: this.nome });
    },
    apriLogin() { ui.apri('foglio-login'); },
    apriAccount() { this.user ? account.apri() : this.apriLogin(); },
    async login(email, password) {
        ui.carica(true);
        const { error } = await sb.auth.signInWithPassword({ email, password });
        ui.carica(false);
        if (error) return false;
        location.reload();
        return true;
    },
    async logout() {
        await sb.auth.signOut();
        rete.dimentica();
        location.reload();
    }
};

// ---------- Account, password e gestione capi ----------
const NOMI_RUOLO = { admin: 'Admin', capo: 'Capo', sospeso: 'Sospeso' };

const account = {
    capi: [],
    monta() {
        document.body.insertAdjacentHTML('beforeend', `
        <section class="foglio" id="foglio-account" role="dialog" aria-modal="true" aria-labelledby="account-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="account-titolo">Il tuo account</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <div class="foglio-corpo">
                <div class="riga" style="padding:0 0 14px;border:0">${icon('utente')}
                    <div class="riga-testo"><div class="riga-titolo" id="account-nome"></div><div class="riga-sotto" id="account-sotto"></div></div></div>
                <p class="avviso info" id="account-nota" hidden></p>
                <div class="lista">
                    <button class="riga" type="button" id="account-capi" hidden>${icon('persone')}<span class="riga-testo"><span class="riga-titolo" style="display:block">Gestisci capi</span><span class="riga-sotto">Aggiungi capi e scegli cosa possono fare</span></span>${icon('avanti')}</button>
                    <button class="riga" type="button" id="account-password">${icon('lucchetto')}<span class="riga-testo"><span class="riga-titolo" style="display:block">Cambia password</span></span>${icon('avanti')}</button>
                    <button class="riga" type="button" id="account-esci">${icon('esci')}<span class="riga-testo"><span class="riga-titolo" style="display:block">Esci</span></span></button>
                </div>
            </div>
        </section>

        <section class="foglio" id="foglio-password" role="dialog" aria-modal="true" aria-labelledby="password-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="password-titolo">Cambia password</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <form class="foglio-corpo" id="form-password">
                <label class="campo"><span>Nuova password (almeno 8 caratteri)</span><input type="password" id="pw-nuova" minlength="8" autocomplete="new-password" required></label>
                <label class="campo"><span>Riscrivila</span><input type="password" id="pw-ripeti" minlength="8" autocomplete="new-password" required></label>
                <p id="pw-errore" class="avviso errore" hidden></p>
                <button class="btn btn-primario btn-grande btn-largo" type="submit">Salva password</button>
            </form>
        </section>

        <section class="foglio" id="foglio-capi" role="dialog" aria-modal="true" aria-labelledby="capi-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="capi-titolo">Capi</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <div class="foglio-corpo">
                <p class="tenue piccolo" style="margin-bottom:12px"><b>Capo</b>: può caricare nell'armadio il materiale che ha comprato. <b>Admin</b>: può fare tutto. <b>Sospeso</b>: entra ma non può fare niente.</p>
                <div id="capi-lista" class="lista"></div>
                <form class="riquadro" id="form-capo" style="margin-top:16px">
                    <h3 style="margin-bottom:10px">Aggiungi un capo</h3>
                    <label class="campo"><span>Nome (come compare nei movimenti)</span><input id="capo-nome" maxlength="60" required placeholder="Es. Akela"></label>
                    <label class="campo"><span>Email</span><input type="email" id="capo-mail" required autocomplete="off"></label>
                    <label class="campo"><span>Password provvisoria</span>
                        <div style="display:flex;gap:8px"><input class="input" id="capo-pass" minlength="8" required autocomplete="off" style="flex:1">
                        <button class="btn" type="button" id="capo-genera">Genera</button></div></label>
                    <p id="capo-errore" class="avviso errore" hidden></p>
                    <button class="btn btn-primario btn-largo" type="submit">Crea account</button>
                </form>
            </div>
        </section>

        <section class="foglio" id="foglio-capo-creato" role="dialog" aria-modal="true" aria-labelledby="creato-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-corpo">
                <h2 id="creato-titolo" style="margin-bottom:8px">Account pronto</h2>
                <p class="tenue" style="margin-bottom:10px">Manda questi dati al capo. Dopo il primo accesso può cambiare la password dal suo account.</p>
                <pre id="creato-testo" class="riquadro" style="white-space:pre-wrap;font:inherit;margin:0"></pre>
            </div>
            <div class="foglio-piede">
                <button class="btn btn-primario btn-grande" type="button" id="creato-condividi">${icon('condividi', 'ico-s')}Condividi</button>
                <button class="btn btn-grande" type="button" id="creato-copia">${icon('copia', 'ico-s')}Copia</button>
            </div>
        </section>`);

        $('#account-esci').onclick = async () => { if (await ui.chiedi({ titolo: 'Vuoi uscire?', ok: 'Esci' })) auth.logout(); };
        $('#account-password').onclick = () => { $('#form-password').reset(); $('#pw-errore').hidden = true; ui.apri('foglio-password'); };
        $('#account-capi').onclick = () => this.apriCapi();
        $('#form-password').addEventListener('submit', (e) => this.salvaPassword(e));
        $('#form-capo').addEventListener('submit', (e) => this.creaCapo(e));
        $('#capo-genera').onclick = () => { $('#capo-pass').value = this.generaPassword(); };
        $('#creato-copia').onclick = () => copiaTesto($('#creato-testo').textContent);
        $('#creato-condividi').onclick = () => condividiTesto('Accesso Azimut.Arch', $('#creato-testo').textContent);
        azioni($('#capi-lista'), {
            'capo-ruolo': el => this.cambiaRuolo(el.dataset.ref, el.dataset.val),
            'capo-password': el => this.nuovaPassword(el.dataset.ref)
        });
    },

    apri() {
        $('#account-nome').textContent = auth.nome || auth.user?.email || '';
        $('#account-sotto').textContent = `${auth.user?.email || ''}${auth.ruolo ? ' · ' + NOMI_RUOLO[auth.ruolo] : ''}`;
        const nota = $('#account-nota');
        nota.hidden = auth.capo;
        nota.textContent = 'Il tuo account per ora non ha permessi: chiedi all\'admin di attivarlo.';
        $('#account-capi').hidden = !auth.admin;
        ui.apri('foglio-account');
    },

    async salvaPassword(e) {
        e.preventDefault();
        const err = $('#pw-errore'); err.hidden = true;
        const p1 = $('#pw-nuova').value, p2 = $('#pw-ripeti').value;
        if (p1 !== p2) { err.textContent = 'Le due password non sono uguali.'; err.hidden = false; return; }
        ui.carica(true);
        const { error } = await sb.auth.updateUser({ password: p1 });
        ui.carica(false);
        if (error) { err.textContent = /same|different/i.test(error.message) ? 'È uguale a quella di prima: scegline un\'altra.' : errMsg(error); err.hidden = false; return; }
        ui.chiudi();
        ui.toast('Password cambiata');
    },

    generaPassword() {
        const c = 'abcdefghijkmnpqrstuvwxyz23456789';
        const a = new Uint32Array(10); crypto.getRandomValues(a);
        return Array.from(a, n => c[n % c.length]).join('');
    },

    async apriCapi() {
        $('#form-capo').reset(); $('#capo-errore').hidden = true;
        $('#capi-lista').innerHTML = `<div class="scheletro" style="height:120px"></div>`;
        ui.apri('foglio-capi');
        await this.caricaCapi();
    },

    async caricaCapi() {
        const { data, error } = await sb.rpc('lista_capi');
        if (error) { $('#capi-lista').innerHTML = `<p class="avviso errore" style="margin:0">${esc(errMsg(error))}</p>`; return; }
        this.capi = data || [];
        $('#capi-lista').innerHTML = this.capi.map(c => {
            const io = c.id === auth.user?.id;
            const bottone = (ruolo, testo) => `<button class="btn btn-piccolo" data-act="capo-ruolo" data-ref="${c.id}" data-val="${ruolo}" type="button">${testo}</button>`;
            const azioni = io ? '' : `<div class="fila-btn" style="margin-top:8px">
                ${c.ruolo === 'admin' ? bottone('capo', 'Rendi capo') : bottone('admin', 'Rendi admin')}
                ${c.ruolo === 'sospeso' ? bottone('capo', 'Riattiva') : bottone('sospeso', 'Sospendi')}
                <button class="btn btn-piccolo btn-testo" data-act="capo-password" data-ref="${c.id}" type="button">Nuova password</button></div>`;
            return `<div class="riga" style="align-items:flex-start">${icon(c.ruolo === 'admin' ? 'impostazioni' : 'utente')}
                <div class="riga-testo"><div class="riga-titolo">${esc(c.nome || c.email)}${io ? ' (tu)' : ''}</div>
                    <div class="riga-sotto">${esc(c.email)} · <b>${esc(NOMI_RUOLO[c.ruolo] || c.ruolo || 'Nessun ruolo')}</b>${c.ultimo_accesso ? ` · ultimo accesso ${fmt.quando(c.ultimo_accesso)}` : ' · mai entrato'}</div>
                    ${azioni}</div></div>`;
        }).join('') || `<div class="vuoto"><p>Ancora nessun capo.</p></div>`;
    },

    async cambiaRuolo(id, ruolo) {
        const c = this.capi.find(x => x.id === id);
        if (ruolo === 'admin' && !(await ui.chiedi({ titolo: `Rendere admin ${c?.nome || ''}?`, ok: 'Rendi admin',
            testo: 'Potrà fare tutto quello che fai tu: modificare l\'inventario, annullare movimenti e gestire i capi.' }))) return;
        ui.carica(true);
        const { error } = await sb.rpc('imposta_capo', { p_id: id, p_ruolo: ruolo });
        ui.carica(false);
        if (error) return ui.toast(errMsg(error), 'errore');
        ui.toast('Fatto');
        await this.caricaCapi();
    },

    // Chiama la funzione crea-capo con il token di chi è collegato
    async chiamaFunzione(corpo) {
        const { data: s } = await sb.auth.getSession();
        const res = await fetch(`${CONFIG.url}/functions/v1/crea-capo`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${s?.session?.access_token || ''}`, 'apikey': CONFIG.key, 'Content-Type': 'application/json' },
            body: JSON.stringify(corpo)
        });
        const dati = await res.json().catch(() => ({}));
        if (!res.ok || dati.error) throw new Error(dati.error || 'Errore del server');
        return dati;
    },

    testoAccesso(nome, email, password) {
        return `Ciao ${nome}! Ecco il tuo accesso ad Azimut.Arch\n\n${location.origin}${location.pathname.replace(/[^/]*$/, '')}\nEmail: ${email}\nPassword: ${password}\n\nEntra dal lucchetto in alto (o da "Accesso capi" nella pagina iniziale). Poi puoi cambiare la password dal tuo account.`;
    },

    async creaCapo(e) {
        e.preventDefault();
        const err = $('#capo-errore'); err.hidden = true;
        const nome = $('#capo-nome').value.trim(), email = $('#capo-mail').value.trim(), password = $('#capo-pass').value;
        ui.carica(true);
        try {
            await this.chiamaFunzione({ nome, email, password });
        } catch (x) {
            ui.carica(false);
            err.textContent = errMsg(x); err.hidden = false; return;
        }
        ui.carica(false);
        $('#form-capo').reset();
        await this.caricaCapi();
        $('#creato-testo').textContent = this.testoAccesso(nome, email, password);
        ui.apri('foglio-capo-creato');
    },

    async nuovaPassword(id) {
        const c = this.capi.find(x => x.id === id);
        if (!c) return;
        const password = this.generaPassword();
        if (!(await ui.chiedi({ titolo: `Nuova password per ${c.nome || c.email}?`, ok: 'Crea password',
            testo: 'Quella vecchia smette di funzionare. Poi ti do il messaggio da mandargli.' }))) return;
        ui.carica(true);
        try { await this.chiamaFunzione({ azione: 'password', id, password }); }
        catch (x) { ui.carica(false); return ui.toast(errMsg(x), 'errore'); }
        ui.carica(false);
        $('#creato-testo').textContent = this.testoAccesso(c.nome || '', c.email, password);
        ui.apri('foglio-capo-creato');
    }
};

// Bottoni in alto a destra: "?" (aiuto) e lucchetto/account
function montaTestata(pagina) {
    const b = $('#btn-account');
    if (b) {
        b.innerHTML = icon(auth.user ? 'utente' : 'lucchetto');
        b.setAttribute('aria-label', auth.user ? 'Il tuo account' : 'Accesso capi');
        b.onclick = () => auth.apriAccount();
        b.insertAdjacentHTML('beforebegin', aiuto.bottone(pagina));
    }
    if (typeof novita !== 'undefined') novita.controlla();
}

// ---------- Aiuto ----------
// Ogni pagina ha le sue sezioni; "per" dice a chi servono: tutti, capi (capi e admin), admin.
const AIUTO = {
    portale: {
        titolo: 'Azimut.Arch',
        sezioni: [
            { per: 'tutti', titolo: 'A cosa serve', voci: [
                ['Cos\'è questo sito?', 'Tiene il conto del materiale del gruppo. Nell\'<b>Armadio</b> ci sono distintivi, specialità e kit promessa; nella <b>Cambusa</b> la dispensa, le ricette e i menu dei campi.'],
                ['Devo registrarmi?', 'No. Chiunque può guardare, prendere dall\'armadio e usare la cambusa. L\'accesso serve solo ai capi che caricano il materiale comprato e all\'admin.'],
                ['E se non c\'è rete?', 'Vedi l\'armadio, le ricette e i menu com\'erano l\'ultima volta che li hai aperti con la rete. Se prendi dei pezzi, mandi una richiesta o spunti la lista della spesa, resta tutto sul telefono e parte da solo appena torna la connessione: una barra in alto ti dice cosa sta aspettando.'],
                ['Posso averlo sul telefono come un\'app?', 'Sì. Se compare il tasto <b>Installa l\'app sul telefono</b> toccalo. Altrimenti: su iPhone apri il sito con Safari, tocca Condividi e poi <b>Aggiungi alla schermata Home</b>; su Android apri il menu di Chrome (i tre puntini) e scegli <b>Installa app</b>.']
            ] },
            { per: 'capi', titolo: 'Per i capi', voci: [
                ['Come entro?', 'Tocca <b>Accesso capi</b> in fondo alla pagina iniziale, o il lucchetto in alto nell\'Armadio e nella Cambusa, e usa email e password che ti ha mandato l\'admin.'],
                ['Come cambio la password?', 'Una volta dentro tocca l\'omino in alto a destra, poi <b>Cambia password</b>.'],
                ['Ho dimenticato la password', 'Chiedi all\'admin: dalla gestione capi può farti una password nuova.']
            ] },
            { per: 'admin', titolo: 'Per l\'admin', voci: [
                ['Come aggiungo un capo?', 'Tocca l\'omino in alto (o <b>Il tuo account</b> nella pagina iniziale), poi <b>Gestisci capi</b>. Scrivi nome, email e una password provvisoria (o tocca <b>Genera</b>): alla fine ti preparo il messaggio da mandargli su WhatsApp.'],
                ['Che differenza c\'è tra capo e admin?', 'Il <b>capo</b> può solo caricare nell\'armadio il materiale che ha comprato: ogni carico finisce nei movimenti col suo nome e ti arriva un\'email. L\'<b>admin</b> può fare tutto. Un capo <b>sospeso</b> può entrare ma non fare niente.']
            ] }
        ]
    },
    armadio: {
        titolo: 'Armadio',
        sezioni: [
            { per: 'tutti', titolo: 'Prendere materiale', voci: [
                ['Come prendo dei distintivi?', 'Cerca il distintivo o tocca la branca in alto, poi <b>Prendi</b> per metterlo nello <b>zaino</b>. Quando hai finito tocca la barra verde in basso, scrivi il tuo nome e conferma: i pezzi vengono tolti dall\'armadio.'],
                ['Cosa succede se tocco un oggetto?', 'Si apre la sua scheda: vedi quanti ce ne sono, se sono già stati ordinati o richiesti, e puoi metterlo nello zaino oppure <b>richiederlo</b> per il prossimo ordine.'],
                ['Cosa sono i kit?', 'Gruppi di pezzi che si prendono insieme, come quelli della promessa. Prendendo un kit si tolgono dall\'armadio tutti i suoi pezzi.'],
                ['Ho sbagliato un prelievo', 'Avvisa l\'admin: può annullarlo e rimettere i pezzi nell\'armadio.'],
                ['Non vedo un distintivo', 'Forse è finito: accendi <b>Mostra anche gli esauriti</b> e tocca <b>Serve!</b> per dire quanti ne servono.']
            ] },
            { per: 'tutti', titolo: 'Richieste', voci: [
                ['Come chiedo del materiale?', 'Due modi. Dalla schermata principale: tocca l\'oggetto, scegli quanti ne servono e tocca <b>Richiedi</b>. Oppure vai in <b>Richieste</b>, cerca l\'oggetto e tocca <b>Aggiungi</b>: la riga diventa verde e puoi scegliere i pezzi con <b>−</b> e <b>+</b>. Puoi aggiungere tanti oggetti; quando hai finito tocca <b>Invia</b> nella barra scura in basso.'],
                ['Posso chiedere una cosa che non è finita?', 'Sì: puoi chiedere qualsiasi oggetto, anche se ce ne sono ancora. Sotto la ricerca trovi anche quelli che <b>stanno finendo</b>.'],
                ['E se l\'oggetto non è nell\'elenco?', 'Scrivilo nella ricerca e tocca <b>Chiedi «…» come oggetto nuovo</b>.'],
                ['Qualcuno l\'ha già chiesto', 'Nessun problema: i tuoi pezzi si sommano alla richiesta che c\'è già, col tuo nome accanto.'],
                ['Come so se è arrivato?', 'Quando il materiale viene caricato, la richiesta passa in <b>Arrivati di recente</b>.']
            ] },
            { per: 'capi', titolo: 'Caricare quello che hai comprato', voci: [
                ['Ho comprato dei distintivi: come li aggiungo?', 'Entra con il lucchetto in alto, poi tocca <b>Carico</b> nella barra in basso. Cerca ogni oggetto, segna con <b>+</b> quanti pezzi metti nell\'armadio e tocca <b>Carica</b>. Il carico resta nei movimenti col tuo nome.'],
                ['L\'oggetto che ho comprato non è nell\'elenco', 'Chiedilo in <b>Richieste</b> come oggetto nuovo e scrivi nelle note che l\'hai già comprato: l\'admin crea l\'oggetto e lo carica.'],
                ['Ho caricato una quantità sbagliata', 'Avvisa l\'admin: può annullare il carico dai movimenti, poi lo rifai giusto.']
            ] },
            { per: 'admin', titolo: 'Gestione', voci: [
                ['Inventario', 'Tutti gli oggetti con quantità e soglia di avviso. Tocca un oggetto per cambiare nome, foto, quantità o soglia.'],
                ['Come faccio l\'inventario?', 'In <b>Gestione → Inventario</b> tocca <b>Fai l\'inventario</b>. Davanti all\'armadio scrivi per ogni oggetto quanti pezzi vedi (o usa <b>−</b> e <b>+</b>), oppure tocca <b>✓</b> se il numero del sito è giusto. Le righe arancioni hanno una differenza. Puoi chiudere e riprendere quando vuoi: i conteggi restano nel telefono. Alla fine tocca la barra in basso e salva: tutte le correzioni finiscono in un solo movimento, che si può annullare. Se qualcuno prende dei pezzi mentre conti, il sito ne tiene conto.'],
                ['Soglie e riordino', 'In <b>Inventario</b> tocca <b>Sistema le soglie</b>. Per ogni oggetto scegli sotto quanti pezzi finisce nell\'ordine e se va riordinato. Accanto vedi quanti ne sono stati presi nell\'ultimo anno e la soglia che ti consiglio (circa tre mesi di prelievi). Con <b>Non riordinare i mai presi</b> togli dall\'ordine in un colpo tutto quello che non prende nessuno. Salvi tutto insieme dalla barra in basso.'],
                ['Ordine', 'Propone da solo cosa ordinare al Centro Forniture: quello che è sotto soglia e che qualcuno ha preso nell\'ultimo anno, più quello che è stato richiesto, con almeno i pezzi che sono stati chiesti. Gli oggetti sotto soglia che non prende nessuno restano in fondo, chiusi e a zero: se servono, aprili e aggiungili. Le richieste di oggetti che non sono nell\'armadio finiscono in fondo e nel testo dell\'ordine; con <b>Crealo nell\'armadio</b> diventano oggetti veri. Cambia le quantità, copia o condividi la lista e tocca <b>Segna come inviato</b>. Quando arriva il pacco tocca <b>È arrivato</b>.'],
                ['Kit, movimenti e statistiche', 'Nei <b>Kit</b> componi i gruppi di pezzi. Nei <b>Movimenti</b> vedi ogni prelievo e carico e puoi annullarlo. Le <b>Statistiche</b> mostrano cosa esce di più.']
            ] }
        ]
    },
    cambusa: {
        titolo: 'Cambusa',
        sezioni: [
            { per: 'tutti', titolo: 'Menu dei campi', voci: [
                ['Come preparo il menu di un campo?', 'In <b>Menu</b> tocca <b>Nuovo menu</b>, scrivi nome, date e quante persone. Poi tocca ogni pasto e scegli le ricette.'],
                ['Come faccio la lista della spesa?', 'Apri il menu: la lista della spesa somma gli ingredienti di tutte le ricette per il numero di persone, togliendo quello che c\'è già in dispensa.'],
                ['Posso partire da un campo vecchio?', 'Sì: duplica un menu vecchio e cambia solo quello che serve.']
            ] },
            { per: 'tutti', titolo: 'Dosi giuste dai campi passati', voci: [
                ['Come carico un menu vecchio?', 'In <b>Menu</b> tocca <b>Carica un menu vecchio</b>. Scrivi nome, primo giorno e quante persone eravate. Poi incolla il menu: da Fogli Google o Excel seleziona la tabella e copia, da WhatsApp copia il messaggio. Sotto incolla la spesa fatta, una cosa per riga con la quantità («Pasta 8 kg», «40 uova»). Tocca <b>Leggi</b>, controlla e tocca <b>Salva il campo</b>.'],
                ['Cosa controllo prima di salvare?', 'Che ogni piatto sia collegato alla ricetta giusta (quelli in arancione non hanno ricetta) e che i nomi della spesa siano uguali agli ingredienti delle ricette (quelli in verde lo sono già).'],
                ['Com\'è andata?', 'Dopo un campo apri il suo menu e tocca <b>Com\'è andata?</b>. Per ogni ingrediente scrivi quanto avete comprato, se lo sai, e tocca <b>Avanzato tanto</b>, <b>Avanzato un po\'</b>, <b>Giusto</b> o <b>Mancato</b>. Non serve farli tutti.'],
                ['Come impara le dosi?', 'In <b>Dosi imparate</b> il sito confronta quello che le ricette prevedevano con quello che avete usato davvero, campo per campo, e propone di quanto cambiare le dosi (es. pasta −15%). Puoi scegliere da quali campi imparare. Le ricette cambiano solo quando l\'admin tocca <b>Correggi</b>.']
            ] },
            { per: 'tutti', titolo: 'Ricette', voci: [
                ['Come aggiungo una ricetta?', 'In <b>Ricette</b> tocca <b>+</b>, scrivi gli ingredienti con le dosi e per quante persone sono. La ricetta resta in attesa finché l\'admin non la approva; intanto puoi ancora modificarla.']
            ] },
            { per: 'tutti', titolo: 'Dispensa', voci: [
                ['Ho usato della roba della dispensa', 'Tocca il prodotto, scrivi quanto ne hai usato e conferma dalla barra in basso con il tuo nome.'],
                ['Ho comprato della roba', 'Tocca <b>Rifornisci</b>, scrivi quanto aggiungi di ogni prodotto e, se serve, la nuova scadenza.'],
                ['Il prodotto che ho comprato non c\'è', 'Tocca <b>Aggiungi prodotto</b>: compare subito, l\'admin lo approva dopo.'],
                ['Le scadenze?', 'Ogni giorno il sito controlla le scadenze e avvisa l\'admin per email di quello che sta per scadere.']
            ] },
            { per: 'admin', titolo: 'Gestione', voci: [
                ['Da approvare', 'Ricette e prodotti proposti da altri: approvali, sistemali o eliminali.'],
                ['Dispensa e movimenti', 'Correggi quantità e soglie, e guarda chi ha usato o rifornito cosa.']
            ] }
        ]
    }
};

const aiuto = {
    pagina: 'portale',
    bottone(pagina) {
        this.pagina = pagina;
        const nuovo = !store.get('aiuto_visto_' + pagina, false);
        return `<button class="btn btn-icona btn-aiuto${nuovo ? ' nuovo' : ''}" type="button" data-aiuto aria-label="Aiuto: come funziona">?</button>`;
    },
    monta() {
        document.body.insertAdjacentHTML('beforeend', `
        <section class="foglio" id="foglio-aiuto" role="dialog" aria-modal="true" aria-labelledby="aiuto-titolo" hidden>
            <div class="maniglia"></div>
            <div class="foglio-testa">
                <h2 id="aiuto-titolo">Come funziona</h2>
                <button class="btn btn-icona btn-testo" data-chiudi aria-label="Chiudi">${icon('chiudi')}</button>
            </div>
            <div class="foglio-corpo" id="aiuto-corpo"></div>
            <div class="foglio-piede"><a class="btn btn-grande btn-largo" href="aiuto.html">${icon('libro', 'ico-s')}Guida completa</a>
                <button class="btn btn-testo btn-largo" type="button" data-novita>Cosa c'è di nuovo</button></div>
        </section>`);
        document.addEventListener('click', (e) => { if (e.target.closest('[data-aiuto]')) this.apri(); });
    },
    // Tutte le sezioni utili a chi guarda: chi non è entrato vede comunque come si fa a entrare
    html(pagina, tutte = false) {
        const g = AIUTO[pagina];
        const etichetta = { capi: 'Per i capi', admin: 'Solo admin' };
        return g.sezioni.filter(s => tutte || s.per === 'tutti' || (s.per === 'capi' && (auth.capo || !auth.user)) || (s.per === 'admin' && auth.admin))
            .map(s => `<section class="aiuto-sezione">
                <h3>${esc(s.titolo)}${s.per !== 'tutti' ? ` <span class="aiuto-per">${etichetta[s.per]}</span>` : ''}</h3>
                ${s.voci.map(([d, r]) => `<details class="aiuto-voce"><summary>${esc(d)}</summary><p>${r}</p></details>`).join('')}
            </section>`).join('');
    },
    apri() {
        store.set('aiuto_visto_' + this.pagina, true);
        $$('.btn-aiuto').forEach(b => b.classList.remove('nuovo'));
        $('#aiuto-titolo').textContent = 'Come funziona: ' + AIUTO[this.pagina].titolo;
        $('#aiuto-corpo').innerHTML = this.html(this.pagina);
        ui.apri('foglio-aiuto');
    }
};

// Pagina chiusa per manutenzione? (l'admin passa comunque)
function inManutenzione(pagina) {
    return MANUTENZIONE[pagina] && !auth.admin;
}
function mostraManutenzione(contenitore, testo) {
    contenitore.innerHTML = `
        <div class="manutenzione"><div>
            ${icon('impostazioni')}
            <h2>Chiuso per manutenzione</h2>
            <p class="tenue">${esc(testo)}</p>
            <button class="btn btn-testo" style="margin-top:18px" onclick="auth.apriLogin()">Accesso capi</button>
        </div></div>`;
}

// ---------- Email all'admin ----------
async function notifica(oggetto, html) {
    try {
        await fetch(`${CONFIG.url}/functions/v1/notify-admin`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${CONFIG.key}`, 'apikey': CONFIG.key, 'Content-Type': 'application/json' },
            body: JSON.stringify({ subject: oggetto, details: html, admin_email: CONFIG.adminEmail })
        });
    } catch (e) { console.warn('Email non inviata', e); }
}

// Email del prelievo (anche per quelli fatti senza rete e inviati dopo)
function notificaPrelievo(nome, data, fattoIl = null) {
    const voci = data.voci || [], avvisi = data.avvisi || [];
    notifica(`Armadio: prelievo di ${nome}`,
        `${avvisi.length ? `<h3>Stanno finendo</h3><ul>${avvisi.map(a => `<li>${esc(a.nome)}: ne restano ${a.rimasti}</li>`).join('')}</ul><hr>` : ''}` +
        `<h3>Prelievo dall'Armadio</h3><p><b>Chi:</b> ${esc(nome)}</p>` +
        (fattoIl ? `<p><b>Quando:</b> ${fmt.data(fattoIl)} alle ${fmt.ora(fattoIl)}, senza rete (inviato appena è tornata)</p>` : '') +
        `<p>${esc(data.dettagli)}</p><ul>${voci.map(v => `<li>${esc(v.nome)} × ${v.qty}</li>`).join('')}</ul>`);
}

// ---------- Senza rete ----------
// Gli ultimi dati letti restano nel telefono: senza rete la pagina mostra quelli.
// Prelievi, richieste e spunte fatti senza rete aspettano in coda e partono da soli quando torna.
const rete = {
    copia: null,            // quando sono stati letti i dati che si vedono, se vengono dal telefono
    alRitorno: null,        // la pagina ci mette la sua funzione per ricaricare i dati
    giu(error) {
        return !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|nessuna risposta/i.test(error?.message || String(error || ''));
    },
    // Una lettura che non risponde entro qualche secondo vale come "senza rete"
    conTempo(richiesta, ms = 9000) {
        return Promise.race([richiesta, new Promise(r => setTimeout(() => r({ data: null, error: { message: 'nessuna risposta dal server' } }), ms))]);
    },
    salva(pagina, dati) { store.set('dati_' + pagina, { t: new Date().toISOString(), u: auth.user?.id || null, dati }); },
    leggi(pagina) { const c = store.get('dati_' + pagina); return c && c.u === (auth.user?.id || null) ? c : null; },
    dimentica() {
        try { Object.keys(localStorage).filter(k => k.startsWith('arch_dati_') || k === 'arch_ruolo').forEach(k => localStorage.removeItem(k)); } catch { /* ignora */ }
    },
    // Legge dal server e salva una copia; se manca la rete restituisce la copia (stesso formato: [{ data, error }])
    async leggiTutto(pagina, richieste) {
        const esiti = await Promise.all(richieste.map(r => this.conTempo(r)));
        if (!esiti.some(e => e.error && this.giu(e.error))) {
            this.salva(pagina, esiti.map(e => e.error ? null : e.data));
            this.copia = null; this.barra();
            return esiti;
        }
        const c = this.leggi(pagina);
        if (!c) { this.copia = null; this.barra(); return esiti; }
        this.copia = c.t; this.barra();
        return c.dati.map(d => ({ data: d, error: null }));
    },
    monta() {
        const testata = $('.testata');
        const html = `<div class="barra-rete" id="barra-rete" role="status" hidden></div>`;
        testata ? testata.insertAdjacentHTML('afterend', html) : document.body.insertAdjacentHTML('afterbegin', html);
        window.addEventListener('offline', () => this.barra());
        window.addEventListener('online', () => this.torna());
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && coda.voci().length) this.torna(); });
        // Riprova ogni tanto: a volte il telefono dice di avere rete ma non passa niente
        setInterval(() => { if (navigator.onLine && (coda.voci().length || this.copia)) this.torna(); }, 30000);
        this.barra();
        if (coda.voci().length) setTimeout(() => this.torna(), 1500);
    },
    async torna() {
        if (!navigator.onLine) return this.barra();
        await coda.invia();
        if (this.alRitorno && (this.copia || coda._appenaInviate)) { coda._appenaInviate = 0; await this.alRitorno(); }
        this.barra();
    },
    barra() {
        const el = $('#barra-rete');
        if (!el) return;
        const n = coda.voci().length, senza = !navigator.onLine || !!this.copia;
        const parti = [];
        if (senza) parti.push(`<b>Senza rete.</b> ${this.copia ? `Vedi i dati salvati ${esc(fmt.quando(this.copia))}.` : 'Quello che vedi potrebbe non essere aggiornato.'}`);
        if (n) parti.push(`${n === 1 ? '1 cosa aspetta' : `${n} cose aspettano`} di essere ${n === 1 ? 'inviata' : 'inviate'}${senza ? ': partono da sole quando torna la rete.' : '…'}`);
        el.hidden = !parti.length;
        el.innerHTML = parti.length ? `${icon(senza ? 'senzarete' : 'orologio', 'ico-s')}<span>${parti.join(' ')}</span>` : '';
    }
};

const coda = {
    _appenaInviate: 0,
    voci() { return store.get('coda', []); },
    di(tipo) { return this.voci().filter(v => v.tipo === tipo); },
    _scrivi(l) { store.set('coda', l); rete.barra(); },
    // unica: se c'è già una voce con la stessa chiave, la sostituisce (es. l'ultima versione di un menu)
    metti(tipo, dati, unica = null) {
        const l = this.voci().filter(v => !unica || v.unica !== unica);
        l.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, tipo, dati, unica, quando: new Date().toISOString() });
        this._scrivi(l);
    },
    _inCorso: null,
    invia() {
        if (!this._inCorso) this._inCorso = this._invia().finally(() => { this._inCorso = null; });
        return this._inCorso;
    },
    async _invia() {
        let fatte = 0;
        for (const v of this.voci()) {
            if (!navigator.onLine) break;
            let esito;
            try { esito = CODA[v.tipo] ? await CODA[v.tipo](v.dati, v) : {}; } catch (e) { esito = { error: e }; }
            if (esito?.error && rete.giu(esito.error)) break;       // ancora senza rete: riprovo più tardi
            this._scrivi(this.voci().filter(x => x.id !== v.id));   // fatta, o rifiutata dal server: non la riprovo
            if (esito?.error) ui.toast(esito.avviso || errMsg(esito.error), 'errore');
            else fatte++;
        }
        if (fatte) {
            this._appenaInviate += fatte;
            ui.toast(fatte === 1 ? 'Tornata la rete: inviato quello che avevi fatto' : `Tornata la rete: inviate ${fatte} cose che avevi fatto`);
        }
        return fatte;
    }
};

// Cosa fare con ogni voce della coda quando torna la rete
const CODA = {
    async prelievo(d, v) {
        const { data, error } = await sb.rpc('preleva_armadio', { p_utente: d.nome, p_righe: d.righe });
        if (!error) { notificaPrelievo(d.nome, data, v.quando); return {}; }
        if (!rete.giu(error)) {
            // I pezzi sono già usciti dall'armadio: l'admin deve saperlo per sistemare i numeri
            notifica(`Armadio: prelievo di ${d.nome} da sistemare`,
                `<p><b>${esc(d.nome)}</b> ha preso dall'armadio senza rete (${fmt.data(v.quando)} alle ${fmt.ora(v.quando)}), ma quando è tornata la rete il prelievo non è entrato:</p>` +
                `<p><b>${esc(errMsg(error))}</b></p><ul>${(d.elenco || []).map(r => `<li>${esc(r.nome)} × ${r.qty}</li>`).join('')}</ul><p>Sistema i numeri con l'inventario.</p>`);
        }
        return { error, avviso: `Il prelievo di ${d.nome} non è entrato (${errMsg(error)}). Ho avvisato l'admin.` };
    },
    async richiesta(d) {
        const { error } = await sb.rpc('richiedi_armadio', d.args);
        if (!error) notifica(d.oggetto, d.html);
        return { error, avviso: error && `La richiesta di ${d.args.p_richiedente || 'qualcuno'} non è partita: ${errMsg(error)}` };
    },
    // Spunta della lista della spesa: la unisco a quelle degli altri, come quando c'è la rete
    async spunta(d) {
        const { data, error } = await sb.from('menu_campi').select('spesa_spuntati').eq('id', d.menu).maybeSingle();
        if (error) return { error };
        if (!data) return {};
        const s = new Set(data.spesa_spuntati || []);
        d.presa ? s.add(d.chiave) : s.delete(d.chiave);
        const r = await sb.from('menu_campi').update({ spesa_spuntati: [...s] }).eq('id', d.menu);
        return { error: r.error };
    },
    async menu(d, v) {
        const r = await sb.from('menu_campi').update({ giorni: d.giorni, persone: d.persone, aggiornato_il: v.quando }).eq('id', d.id);
        return { error: r.error, avviso: r.error && `Il menu non è stato salvato: ${errMsg(r.error)}` };
    }
};

// ---------- Condivisione ----------
async function condividiTesto(titolo, testo) {
    if (navigator.share) {
        try { await navigator.share({ title: titolo, text: testo }); return; }
        catch (e) { if (e.name === 'AbortError') return; }
    }
    window.open('https://wa.me/?text=' + encodeURIComponent(testo), '_blank', 'noopener');
}
async function copiaTesto(testo) {
    try { await navigator.clipboard.writeText(testo); ui.toast('Copiato'); }
    catch {
        const t = document.createElement('textarea'); t.value = testo; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); ui.toast('Copiato'); } catch { ui.toast('Non riesco a copiare: seleziona il testo a mano', 'errore'); }
        t.remove();
    }
}

// ---------- App installabile ----------
const pwa = {
    richiesta: null,
    init() {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
        }
        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            this.richiesta = e;
            $$('[data-installa]').forEach(b => b.hidden = false);
        });
        document.addEventListener('click', async (e) => {
            if (!e.target.closest('[data-installa]') || !this.richiesta) return;
            this.richiesta.prompt();
            await this.richiesta.userChoice;
            this.richiesta = null;
            $$('[data-installa]').forEach(b => b.hidden = true);
        });
    }
};

// Bordo sotto la barra dei filtri quando si scorre
function osservaBarraFiltri() {
    for (const barra of $$('.barra-filtri')) {
        const sentinella = document.createElement('div');
        barra.before(sentinella);
        new IntersectionObserver(([e]) => barra.classList.toggle('staccata', !e.isIntersecting)).observe(sentinella);
    }
}

pwa.init();
