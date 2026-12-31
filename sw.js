// Cambia la versione per forzare l'aggiornamento sui telefoni
const CACHE_NAME = 'azimut-arch-v11';

const FILE_DEL_SITO = [
  './',
  './index.html',
  './aiuto.html',
  './armadio.html',
  './armadio.js',
  './cambusa.html',
  './cambusa.js',
  './cambusa-dosi.js',
  './common.js',
  './novita.js',
  './common.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './img/curve.svg',
  './fonts/BarlowCondensed-SemiBold.woff',
  './fonts/BarlowCondensed-Bold.woff',
  './fonts/AtkinsonHyperlegible-Regular.woff',
  './fonts/AtkinsonHyperlegible-Bold.woff'
];

// Librerie esterne da tenere anche offline (i dati di Supabase li salva la pagina stessa, in common.js)
const ESTERNI = ['https://cdn.jsdelivr.net/'];

// Foto degli oggetti: ogni foto caricata ha un nome nuovo, quindi la copia salvata vale per sempre
// e resta anche tra una versione e l'altra del sito.
const FOTO = 'azimut-arch-foto';
const FOTO_URL = 'https://jmildwxjaviqkrkhjzhl.supabase.co/storage/v1/object/public/';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(FILE_DEL_SITO)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n !== CACHE_NAME && n !== FOTO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

function foto(req) {
  return caches.open(FOTO).then((cache) => cache.match(req.url).then((salvata) => salvata ||
    // Chiedo la foto in modalità cors: una risposta "opaca" occuperebbe moltissimo spazio
    fetch(req.url, { mode: 'cors', credentials: 'omit' }).then((res) => {
      if (res.ok) cache.put(req.url, res.clone());
      return res;
    }).catch(() => fetch(req))));
}

// Prima la rete (così si vede sempre l'ultima versione). Se la rete non risponde entro
// qualche secondo, o non c'è proprio, uso la copia salvata.
function primaLaRete(req) {
  return new Promise((resolve) => {
    let fatto = false;
    const usa = (res) => { if (!fatto && res) { fatto = true; resolve(res); } };
    const copia = () => caches.match(req, { ignoreSearch: true });
    const timer = setTimeout(() => copia().then(usa), 4000);
    fetch(req)
      .then((res) => {
        if (res.ok) { const c = res.clone(); caches.open(CACHE_NAME).then((cache) => cache.put(req, c)); }
        clearTimeout(timer); usa(res);
      })
      .catch(() => { clearTimeout(timer); copia().then((c) => { if (!fatto) { fatto = true; resolve(c || Response.error()); } }); });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.url.startsWith(FOTO_URL)) { event.respondWith(foto(req)); return; }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !ESTERNI.some((e) => req.url.startsWith(e))) return;
  event.respondWith(primaLaRete(req));
});
