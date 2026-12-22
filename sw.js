// Rede primeiro DE VERDADE: com internet sempre abre a versão mais nova publicada no GitHub.
// Sem internet (ou rede travada por mais de 8 s), abre a última versão guardada.
// A versão vem do index.html (sw.js?v=...): cada publicação nova cria um cache novo e apaga os velhos.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'sem-versao';
const CACHE = 'murilo-vance-' + VERSION;
const ASSETS = ['./index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const NAV_TIMEOUT = 8000;

self.addEventListener('install', e => {
  self.skipWaiting();
  // Guarda o que conseguir; uma falha aqui nunca impede o app de abrir.
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(a =>
    fetch(a, { cache: 'no-store' }).then(r => r.ok ? c.put(a, r) : null).catch(() => null)))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // O cache "murilo-vance-v1" vinha do sw.js antigo, que no Safari podia prender o app numa versão velha.
    const legado = keys.includes('murilo-vance-v1');
    // Só os caches deste jogo: outros sites do mesmo endereço têm os deles.
    for (const k of keys) if (k !== CACHE && k.startsWith('murilo-vance-')) await caches.delete(k);
    await self.clients.claim();
    if (legado) {
      // Uma vez só: recarrega as abas abertas para saírem da versão velha.
      for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
    }
  })());
});

// Safari recusa resposta "redirecionada" para navegação: refaz a resposta limpa.
async function limpa(r){
  if (!r.redirected) return r;
  return new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers });
}

async function navegar(req){
  // Pedido novo (não reaproveita o de navegação, que o Safari recusa com opções extras).
  // A cópia guardada é sempre a do index, então ?nc=... também abre offline.
  const rede = fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then(async r => {
    if (r.ok) { const c = await limpa(r.clone()); caches.open(CACHE).then(x => x.put('./index.html', c)).catch(() => {}); }
    return limpa(r);
  });
  const guardado = await caches.match('./index.html', { ignoreSearch: true });
  if (!guardado) return rede;
  // Com cópia guardada: espera a rede até 8 s; se travar ou falhar, abre a cópia.
  return new Promise(resolve => {
    let feito = false;
    const fim = r => { if (!feito) { feito = true; resolve(r); } };
    const t = setTimeout(() => fim(guardado), NAV_TIMEOUT);
    rede.then(r => { clearTimeout(t); fim(r.ok ? r : guardado); }).catch(() => { clearTimeout(t); fim(guardado); });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname)) { e.respondWith(navegar(req)); return; }
  if (url.pathname.endsWith('/sw.js')) return;
  e.respondWith(
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
      .then(r => { if (r.ok && !r.redirected) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)).catch(() => {}); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error()))
  );
});
