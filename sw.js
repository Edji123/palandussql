/* Palandus SQL — service worker (PWA). Só trata a página do jogo e os ícones.
   NUNCA guarda: /api/ (login e dados), painel, moderador, porta, server-core. */
const V = 'palandus-v2', SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/offline'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const PRIV = /^\/(api|painel|moderador|porta|server-core|admin)(\/|$|\.)/;
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || PRIV.test(u.pathname)) return;      // rede normal
  if (r.mode === 'navigate') {   // página: rede primeiro (recebe sempre a versão nova); sem rede => última guardada
    e.respondWith(fetch(r).then(res => { if (res.ok && (u.pathname === '/' || u.pathname === '/index.html')) { const c = res.clone(); caches.open(V).then(x => x.put('/', c)); } return res; })
      .catch(() => (u.searchParams.has('app') ? caches.match('/') : Promise.resolve(null)).then(m => m || caches.match('/offline'))));
    return;
  }
  if (/^\/(icons\/|manifest\.webmanifest)/.test(u.pathname)) e.respondWith(caches.match(r).then(m => m || fetch(r)));
});
