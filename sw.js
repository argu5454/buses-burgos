// Tiene la app guardada en el móvil y la pone al día sola. Cada versión se baja entera, se comprueba archivo a archivo con la huella de version.json y solo entonces sustituye a la anterior.
const MIO = 'busburgos-', PUNTERO = MIO + 'puntero', MAPA = MIO + 'mapa', BASE = new URL('./', self.location.href).href, TEJAS = 'https://tiles.openfreemap.org/';
const huella = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
const cual = async () => { const r = await (await caches.open(PUNTERO)).match(BASE + 'cual'); return r ? r.text() : ''; };
let mirando = null;
/** Devuelve la versión que queda lista. */
const mira = () => mirando ??= (async () => {
  const r = await fetch(BASE + 'version.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('sin version.json'); const d = await r.json(); if (!/^[\w.-]{1,30}$/.test(d.v) || typeof d.archivos !== 'object') throw new Error('version.json raro'); const ya = await cual(); if (ya === d.v) return ya;
  const n = await caches.open(MIO + 'v' + d.v), v = ya ? await caches.open(MIO + 'v' + ya) : null;
  await Promise.all(Object.entries(d.archivos).map(async ([f, q]) => { if (!/^[\w./-]{1,80}$/.test(f) || f.includes('..')) throw new Error('archivo raro'); let x = v && await v.match(BASE + f), b = x && await x.arrayBuffer(); if (!b || await huella(b) !== q) { x = await fetch(BASE + f + '?h=' + q.slice(0, 12), { cache: 'no-store', signal: AbortSignal.timeout(60000) }); if (!x.ok) throw new Error(f); b = await x.arrayBuffer(); if (await huella(b) !== q) throw new Error('a medias: ' + f); } await n.put(BASE + f, new Response(b, { headers: { 'Content-Type': x.headers.get('Content-Type') || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } })); }));
  await (await caches.open(PUNTERO)).put(BASE + 'cual', new Response(d.v)); for (const k of await caches.keys()) if (k.startsWith(MIO + 'v') && k !== MIO + 'v' + d.v) await caches.delete(k); return d.v;
})().finally(() => { mirando = null; });

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(mira().catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  // Restos del Bus Burgos anterior. El origen lo comparten otras páginas: solo se toca lo que es de esta dirección.
  let vieja = false; for (const k of await caches.keys()) { if (k.startsWith(MIO)) continue; const c = await caches.open(k), q = await c.keys(), m = q.filter(x => x.url.startsWith(BASE)); for (const x of m) { vieja = true; await c.delete(x); } if (m.length && m.length === q.length) await caches.delete(k); }
  await self.clients.claim(); if (vieja) for (const c of await self.clients.matchAll({ type: 'window' })) if (c.url.startsWith(BASE)) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('message', e => { if (e.origin && e.origin !== self.location.origin || !e.source || !String(e.source.url).startsWith(BASE) || !e.data || e.data.q !== 'mira' || !e.ports[0]) return; e.waitUntil(mira().then(v => e.ports[0].postMessage({ v, nueva: v !== e.data.v }), async () => e.ports[0].postMessage({ v: await cual(), mal: true }))); });

async function propio(q) { const v = await cual(), f = q.mode === 'navigate' ? BASE + 'index.html' : q.url.split('?')[0]; if (v) { const r = await (await caches.open(MIO + 'v' + v)).match(f); if (r) return r; } return fetch(q); }
let puestas = 0;
/** Los cuadros del mapa se guardan un mes: así se abre al momento y también sin internet. */
async function cuadro(q) {
  const c = await caches.open(MAPA), m = /\/(\d+\/\d+\/\d+)\.pbf$/.exec(new URL(q.url).pathname), k = m ? TEJAS + 't/' + m[1] : q.url, g = await c.match(k); if (g && m && Date.now() - +g.headers.get('X-T') < 30 * 86400000) return g;
  try { const r = await fetch(q); if (!r.ok) return g || r; const b = await r.arrayBuffer(), o = () => new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/x-protobuf', 'X-T': String(Date.now()) } }), s = o(); await c.put(k, o()).catch(() => {}); if (++puestas % 60 === 0) { const l = await c.keys(); if (l.length > 1600) for (const x of l.slice(0, 400)) await c.delete(x); } return s; } catch (e) { if (g) return g; throw e; }
}
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET') return; if (q.url.startsWith(TEJAS)) { e.respondWith(cuadro(q)); return; } if (!q.url.startsWith(BASE)) return; const f = q.url.slice(BASE.length).split('?')[0]; if (f === 'version.json' || f === 'sw.js') return;
  if (q.mode === 'navigate') { if (f && f !== 'index.html') return; e.waitUntil(mira().catch(() => {})); } e.respondWith(propio(q));
});
