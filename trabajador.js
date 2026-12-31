// El motor (el mismo que el de ATALAK) en su propio hilo: horarios, calles, autobuses en directo, rutas y guía. La pantalla solo pide y pinta.
import { Geo, Horas, Teja, Horario, Calles, Rutas, Vivo, Plan, Guia, Avisos, Camaras, Fluidez, Datos, Guardado$Sitio, Plan$Foto } from './motor.js';
import { ArrayList, BitSet, HashMap, HashSet } from './java.js';
import { lee, leeBien, guarda, borra } from './almacen.js';

const NUBE = 'https://hxykqwzahqyymmvdrjev.supabase.co', AVISOS = NUBE + '/storage/v1/object/public/mapa/avisos.json', MAPA = 'https://tiles.openfreemap.org', IGN = 'https://www.cartociudad.es/geocoder/api/geocoder/';
let h = null, c = null, r = null, av = null, mio = { lineas: [], sitios: [] };
const di = (ev, d) => postMessage({ ev, d });

// ---------------------------------------------------------------- red
async function pide(u, ms, tope, mas = {}) {
  const x = await fetch(u, { signal: AbortSignal.timeout(ms), credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', redirect: 'error', ...mas });
  if (!x.ok) throw new Error('respuesta ' + x.status); if (x.status === 204) return { x, b: new ArrayBuffer(0) }; const b = await x.arrayBuffer(); if (b.byteLength > tope) throw new Error('respuesta enorme'); return { x, b };
}
const texto = b => new TextDecoder().decode(b), i8 = b => new Int8Array(b);
/** Este móvil firma cada petición con una llave que nadie puede sacar de él (ni esta página). Lo que se pide va dentro del mensaje y no en la dirección: así no queda apuntado en los registros del servidor. */
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''); let equipo = null, desfase = 0;
const conEquipo = async () => equipo ??= await lee('equipo') || null;
/** El Ayuntamiento no contesta a servidores de fuera de Europa: se pide que el puente trabaje desde París. Si allí hay una avería, desde donde toque. */
let paris = true, fallos = 0;
async function manda(id, llave, o, ms, tope) {
  for (let i = 0; ; i++) {
    const c = JSON.stringify(o), t = Date.now() + desfase, f = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, llave, new TextEncoder().encode(`${id}.${t}.${c}`))), x = await fetch(NUBE + '/functions/v1/enlace' + (paris ? '?forceFunctionRegion=eu-west-3' : ''), { method: 'POST', body: `v1.${id}.${t}.${f}\n${c}`, signal: AbortSignal.timeout(ms), credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' });
    if (x.ok) { if (x.status === 204) return { x, b: new ArrayBuffer(0) }; const b = await x.arrayBuffer(); if (b.byteLength > tope) throw new Error('respuesta enorme'); return { x, b }; }
    const e = await x.json().catch(() => ({})); if (e.error === 'hora' && i === 0 && e.hora > 1.7e12) { desfase = e.hora - Date.now(); continue; } /* el reloj del móvil va mal */ throw Object.assign(new Error('respuesta ' + x.status), { que: e.error });
  }
}
async function alPuente(o, ms, tope) { const e = await conEquipo(); if (!e) throw new Error('sin conectar'); try { const r = await manda(e.id, e.llave, o, ms, tope); fallos = 0; return r; } catch (x) { if (x.que === 'equipo') { equipo = null; await borra('equipo'); di('sinEquipo'); } else if (++fallos % 3 === 0) paris = !paris; throw x; } }
const puente = async (o, ms = 12000) => JSON.parse(texto((await alPuente(o, ms, 6 << 20)).b));

// ---------------------------------------------------------------- arranque
let calculo = null; const rutas = () => calculo ??= new Rutas().$init$2(h, c);
const ll = (x, y) => [redondo(Geo.lon$1(x)), redondo(Geo.lat$1(y))], redondo = v => Math.round(v * 1e6) / 1e6;
const linea = t => { const o = []; for (let i = 0; i + 1 < t.length; i += 2) o.push(ll(t[i], t[i + 1])); return o; };
const hex = v => '#' + (v >>> 0 & 0xffffff).toString(16).padStart(6, '0');
const hoy = () => { const n = Horas.ahora$0(); return [Horas.fecha$1(n), Horas.seg$1(n)]; };
const enCalle = () => { const [f, s] = hoy(), b = h.enServicio$2(f, s); return h.lineas.filter(l => b.get(l.i)); };

function daHorario() {
  di('horario', { lineas: h.lineas.map(l => ({ i: l.i, codigo: l.codigo, corta: Avisos.corta$1(l.codigo), nombre: l.nombre, color: hex(l.color), tinta: hex(l.tinta) })), paradas: h.paradas.map(p => ({ i: p.i, num: p.num, nombre: p.nombre, lat: p.lat, lon: p.lon, lineas: [...p.lineas] })), hasta: Horas.dia$1(Horario.cal$1(h.ultimoDia$0())), calle: enCalle().map(l => l.i) });
}
async function abre() {
  const [hb, cb, aj] = await Promise.all([lee('horario'), lee('calles'), lee('avisos')]);
  try { if (hb) { h = Horario.abrir$1(hb.b); daHorario(); } } catch { h = null; }
  try { if (cb) { c = Calles.abrir$1(cb); calculo = null; di('calles', { listo: true }); } } catch { c = null; }
  try { if (aj && h) ponAvisos(aj.t); } catch { av = null; }
  horarios(false).catch(() => { if (!h) di('fallo', 'No he podido bajar los horarios. Comprueba la conexión.'); }); if (!c) calles().catch(() => di('calles', { mal: true })); avisos().catch(() => di('avisosMal'));
}
let conHorarios = null;
/** Cada 12 h se mira si el Ayuntamiento ha publicado otros horarios; solo se bajan si han cambiado. */
function horarios(ya) {
  return conHorarios ??= (async () => {
    const v = await lee('horario'); if (!ya && h && v && Date.now() - v.t < 12 * 3600000) return false; if (!h) di('prepara', 'Bajando los horarios de los autobuses…');
    const { x, b } = await alPuente({ q: 'horario', ...(h && v && v.marca ? { si: v.marca } : {}) }, 40000, 12 << 20); let nuevo = false;
    if (x.status !== 204) { const n = Horario.leer$1(i8(b)); await guarda('horario', { b: n.guardar$0(), marca: x.headers.get('X-Marca') || '', t: Date.now() }); h = n; calculo = null; nuevo = true; if (av) av.situar$2(c, h); } else await guarda('horario', { ...v, t: Date.now() });
    daHorario(); if (nuevo && av) daAvisos(); if (!av) { const g = await lee('avisos'); if (g) try { ponAvisos(g.t); } catch { av = null; } } return nuevo;
  })().finally(() => { conHorarios = null; });
}
/** La primera vez se bajan los cuadros de la ciudad y se aprenden las calles, los sitios y los portales. Después se busca y se anda sin internet. */
let conCalles = null;
function calles() {
  return conCalles ??= (async () => {
    const m = JSON.parse(texto((await pide(MAPA + '/planet', 15000, 1 << 20)).b)), u = m.tiles && String(m.tiles[0]); if (!u || !u.startsWith(MAPA + '/') || !u.includes('{z}')) throw new Error('mapa');
    const x0 = Math.floor(Geo.absX$1(-3.8) / Geo.LADO), x1 = Math.floor(Geo.absX$1(-3.585) / Geo.LADO), y0 = Math.floor(Geo.absY$1(42.395) / Geo.LADO), y1 = Math.floor(Geo.absY$1(42.3) / Geo.LADO), l = [], ts = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) l.push([x, y]);
    let i = 0, n = 0, mal = 0; await Promise.all([1, 2, 3, 4].map(async () => { while (i < l.length && mal < 6) { const k = i++, [x, y] = l[k]; for (let v = 0; ; v++) try { ts[k] = Teja.leer$5(i8((await pide(u.replace('{z}', 14).replace('{x}', x).replace('{y}', y), 20000, 12 << 20)).b), 14, x, y, false); break; } catch { if (v === 1) { mal++; break; } } di('calles', { va: ++n / l.length }); } }));
    if (mal) throw new Error('cuadros'); const q = Calles.hacer$1(ts); await guarda('calles', q.guardar$0()); c = q; calculo = null; if (av && h) { av.situar$2(c, h); daAvisos(); } di('calles', { listo: true });
  })().finally(() => { conCalles = null; });
}

// ---------------------------------------------------------------- avisos
const sitios = () => new ArrayList(mio.sitios.map(s => new Guardado$Sitio().$init$3(String(s.nombre), +s.lat, +s.lon)));
function ponAvisos(t) { const a = Avisos.leer$1(t); a.situar$2(c, h); av = a; daAvisos(); }
async function avisos() { const t = texto((await pide(AVISOS, 15000, 1 << 20, { cache: 'no-cache' })).b); if (!h) { await guarda('avisos', { t }); return; } ponAvisos(t); guarda('avisos', { t }); }
function daAvisos() {
  const t = Math.floor(Date.now() / 1000), l = [], ls = new HashSet(mio.lineas), ss = sitios();
  for (const a of av.vivos$1(t)) l.push({ id: a.id, tipo: a.tipo, titulo: a.titulo, texto: a.texto, fuente: a.fuente, url: a.url, cuando: a.cuando$1(t), activo: a.activo$1(t), grave: a.grave, exacto: a.exacto, por: Avisos.afecta$3(a, ls, ss), lineas: [...a.lineas], suspendidas: [...a.suspendidas], sinParada: [...a.sinParada], donde: a.situado ? ll(a.x, a.y) : null, corte: [...a.corte].map(linea) });
  di('avisos', { l, hecho: av.hecho });
}

// ---------------------------------------------------------------- autobuses en directo
const vistas = new Map(), previstas = new Map(), coches = new Map();
async function pideLineas(l, viejo) {
  const f = l.filter(x => !(vistas.get(x.codigo)?.t > Date.now() - viejo)); if (!f.length) return; const o = (await puente({ q: 'buses', l: f.map(x => x.codigo) })).l;
  for (const x of f) if (o && o[x.codigo] !== undefined) { let b; try { b = [...Datos.leerBuses$3(h, x, JSON.stringify(o[x.codigo]))]; } catch { continue; } vistas.set(x.codigo, { t: Date.now(), b }); for (const q of b) { const k = x.codigo + '-' + q.id, v = coches.get(k); q.ax = v ? v.x : q.x; q.ay = v ? v.y : q.y; Datos.rumbo$3(h, q, v ?? null); coches.set(k, q); } }
}
async function pideParadas(l, viejo) {
  const f = l.filter(p => h.paradas[p].num > 0 && !(previstas.get(p)?.t > Date.now() - viejo)); if (!f.length) return; const o = (await puente({ q: 'paradas', n: f.slice(0, 16).map(p => '' + h.paradas[p].num) }, 9000)).p, a = Date.now();
  for (const p of f) { const v = o && o[h.paradas[p].num]; if (v) try { previstas.set(p, { t: a, l: [...Datos.leerLlegadas$2(h, JSON.stringify(v.r))] }); } catch { /* respuesta rara: como si no contestara */ } }
}
/** Lo que falta ahora, contando el tiempo que ha pasado desde que contestó. */
const alDia = p => { const v = previstas.get(p); if (!v || Date.now() - v.t > 40000) return null; const s = Math.floor((Date.now() - v.t) / 1000), o = new ArrayList(); for (const x of v.l) { const y = new x.constructor(); y.linea = x.linea; y.destino = x.destino; y.coche = x.coche; y.directo = true; y.seg = Math.max(0, x.seg - s); o.add(y); } return o; };
/** Por dónde va: su recorrido y la siguiente parada. */
function marcha(b, parada) {
  if (b.trazado < 0) return null; let mejor = null; const t = h.trazado[b.trazado], z = [0]; let f = 0, m = 1e18; for (let i = 0; i + 3 < t.length; i += 2) { let k = Geo.aTrozo$7(b.x, b.y, t[i], t[i + 1], t[i + 2], t[i + 3], z); if (b.conRumbo && Math.cos(Math.atan2(t[i + 3] - t[i + 1], t[i + 2] - t[i]) - b.rumbo * Math.PI / 180) < 0) k += 60 / Geo.MPU; if (k < m) { m = k; f = i / 2 + z[0]; } }
  for (const x of h.recorridos) { if (x.trazado !== b.trazado || x.linea !== b.linea || parada !== undefined && !x.paradas.includes(parada)) continue; const q = Rutas.sitios$2(h, x); if (!q) continue; let j = 0; while (j < x.paradas.length && q[2 * j] + q[2 * j + 1] < f - .02) j++; if (!mejor || x.servicio.length > mejor.x.servicio.length) mejor = { x, j }; } return mejor;
}
function faltan(l, coche, p) { const v = vistas.get(h.lineas[l].codigo); if (!v || !coche) return null; const b = v.b.find(x => x.id === coche), m = b && marcha(b, p); if (!m) return null; const i = m.x.paradas.indexOf(p, m.j); return i < 0 ? null : i - m.j + 1; }
/** Los autobuses que van ahora por ese recorrido (o por una variante con el mismo destino) y su siguiente parada. */
function enLinea(x) { const v = vistas.get(h.lineas[x.linea].codigo), o = []; if (v && Date.now() - v.t < 60000) for (const b of v.b) { const m = marcha(b); if (m && Vivo.igual$2(m.x.destino, x.destino) && m.j < m.x.paradas.length) { let en = -1; for (let j = m.j; j < m.x.paradas.length && en < 0; j++) if (x.paradas.includes(m.x.paradas[j])) en = m.x.paradas[j]; if (en >= 0) o.push({ id: b.id, en }); } } return o; }
const mudas = () => { const b = new BitSet(); for (const l of enCalle()) if (!vistas.get(l.codigo)?.b.length) b.set(l.i); return b; };
async function foto(fecha) { const [f, s] = hoy(), en = h.enServicio$2(fecha, s + (f > fecha ? 86400 : 0)), l = h.lineas.filter(x => en.get(x.i)); try { if (l.length) await pideLineas(l, 20000); } catch { /* sin directo */ } const o = new Plan$Foto(); for (const x of l) { const v = vistas.get(x.codigo); if (v && Date.now() - v.t < 45000) { o.bien.set(x.i); for (const b of v.b) o.buses.add(b); } } return o; }
async function previsiones(ps) { try { await pideParadas(ps, 20000); } catch { /* no contesta */ } const o = new HashMap(); for (const p of ps) { const l = alDia(p); if (l) o.put(p, l); } return o; }

/** El motor pregunta y espera la respuesta; aquí no se puede esperar. Así que se para, se pide lo que le falta y se repite desde el principio con las respuestas ya apuntadas. */
class Falta { constructor(q, ps) { this.q = q; this.ps = ps; } }
async function enDirecto(fecha, f) {
  const diario = [], t0 = Date.now(); let n = 0; const dado = si => { if (n < diario.length) return diario[n++]; const v = si(); diario.push(v); n++; return v; };
  const F = { ahora$0: () => dado(() => { const [d, s] = hoy(); return s + (d > fecha ? 86400 : 0); }), foto$0: () => dado(() => { throw new Falta('foto'); }), previsiones$1: ps => dado(() => { throw new Falta('paradas', [...ps]); }) };
  for (;;) { n = 0; try { return f(F); } catch (e) { if (!(e instanceof Falta)) throw e; diario.push(e.q === 'foto' ? await foto(fecha) : Date.now() - t0 > 11000 ? new HashMap() : await previsiones(e.ps)); } }
}

// ---------------------------------------------------------------- viajes
const viajes = new Map(); let nv = 0; const epoca = (f, s) => Number(Horas.epoca$2(f, s)) * 1000;
function plano(v, fecha, hasta) {
  const id = ++nv; viajes.set(id, v); if (viajes.size > 60) viajes.delete(viajes.keys().next().value); const pa = i => i < 0 ? null : { i, nombre: h.paradas[i].nombre, num: h.paradas[i].num, donde: [h.paradas[i].lon, h.paradas[i].lat] };
  const tramos = [...v.tramos].map(t => { const o = { pie: t.pie, sale: epoca(v.fecha, t.sale), llega: epoca(v.fecha, t.llega), metros: Math.round(t.metros), de: pa(t.de), a: pa(t.a), camino: [...t.camino].map(linea) }; if (t.pie) return Object.assign(o, { min: Rutas.pie$1(t.metros) }); const x = h.recorridos[t.recorrido];
    return Object.assign(o, { linea: t.linea, destino: x.destino, plan: t.plan ? epoca(v.fecha, t.plan) : 0, estado: t.estado, oficial: t.oficial, faltan: t.faltan, coche: t.coche, iguales: t.otras ? [...Rutas.iguales$2(t.otras, t)] : [t.linea], otras: t.otras ? [...t.otras].filter(y => !(y.linea === t.linea && Math.abs(y.sale - t.sale) < 30)).slice(0, 4).map(y => ({ linea: y.linea, sale: epoca(v.fecha, y.sale) })) : [], paradas: [...x.paradas].slice(t.pDe, t.pA + 1) }); });
  const pegas = av ? [...av.enViaje$2(h, v)].map(k => { const l = tramos.filter(t => !t.pie && k.linea$1(h.lineas[t.linea].codigo)).map(t => Avisos.corta$1(h.lineas[t.linea].codigo)); return { id: k.id, texto: (l.length ? 'La ' + l.join(' y la ') + (k.tipo === 'huelga' ? ' va con servicios mínimos: ' : ' puede desviarse: ') : 'Pasa por un corte: ') + k.titulo }; }) : [];
  return { id, fecha: v.fecha, hasta, sale: epoca(v.fecha, v.sale), llega: epoca(v.fecha, v.llega), buses: v.buses, dudoso: v.dudoso, elogio: v.elogio, tramos, pegas };
}
const punto = p => { const la = +p.lat, lo = +p.lon; if (!Geo.cerca$2(la, lo)) throw new Error('fuera'); return [Geo.x$1(lo), Geo.y$1(la)]; };

// ---------------------------------------------------------------- tráfico calle a calle
const cuadrosT = new Map(); let sucesosT = 0, sucesos = [], sinTrafico = 0; const NIVEL = ['fluido', 'lento', 'atasco', 'cortada'];
async function trafico({ caja: [oe, su, es, no], zoom }) {
  if (!await conEquipo()) return { estado: 'sin conectar' }; if (Date.now() - sinTrafico < 280000) return { estado: 'sin poner' }; const ve = [...Fluidez.cuadros$5(Geo.x$1(oe), Geo.y$1(no), Geo.x$1(es), Geo.y$1(su), Math.round(zoom))], k = q => q[0] + '/' + q[1] + '/' + q[2], falta = ve.filter(q => !(cuadrosT.get(k(q))?.t > Date.now() - 75000)), mira = Date.now() - sucesosT > 240000;
  if (falta.length) { const l = Fluidez.leer$1(texto((await alPuente({ q: 'trafico', z: falta[0][0], l: falta.map(q => [q[1], q[2]]) }, 12000, 6 << 20)).b)); if (l === null) { sinTrafico = Date.now(); return { estado: 'sin poner' }; } if (cuadrosT.size > 40) cuadrosT.clear(); for (const q of l) cuadrosT.set(q.z + '/' + q.cx + '/' + q.cy, { t: Date.now(), l: [...q.trozos].map(t => [NIVEL[t.nivel], linea(t.linea)]) }); }
  if (mira) try { const l = Fluidez.sucesos$3(texto((await alPuente({ q: 'sucesos' }, 12000, 1 << 20)).b), av, Math.floor(Date.now() / 1000)); sucesos = [...l].map(s => ({ id: s.id, tipo: s.tipo, titulo: s.titulo, detalle: s.detalle, grave: s.grave, donde: ll(s.x, s.y), camino: linea(s.linea) })); sucesosT = Date.now(); } catch { /* se queda con lo de antes */ }
  return { estado: 'bien', l: ve.flatMap(q => cuadrosT.get(k(q))?.l ?? []), sucesos };
}

const HACE = {
  conectado: async () => !!(equipo ??= await leeBien('equipo') || null),
  /** Da de alta este móvil con un código de un solo uso. La llave nace aquí y no se puede sacar. */
  async alta({ codigo }) {
    const k = await crypto.subtle.generateKey(EC, false, ['sign', 'verify']), publica = b64(await crypto.subtle.exportKey('spki', k.publicKey)); try { const { id } = JSON.parse(texto((await manda('alta', k.privateKey, { codigo: String(codigo).slice(0, 40), publica }, 15000, 4096)).b)); if (!/^[0-9a-f-]{36}$/.test(id)) return 'red'; const e = { id, llave: k.privateKey }; if (!await guarda('equipo', e)) return 'red'; equipo = e; horarios(false).catch(() => {}); return 'bien'; } catch (x) { return x.que === 'codigo' || x.que === 'espera' ? x.que : 'red'; }
  },
  trafico,
  async calle({ lat, lon }) { const [x, y] = punto({ lat, lon }), o = { nombre: c ? c.nombreCerca$2(x, y) : null, cerca: [] }; if (av) { const t = Math.floor(Date.now() / 1000); for (const a of av.lista) if (a.situado && a.activo$1(t) && a.lejos$2(x, y) < 150) o.cerca.push({ id: a.id, titulo: a.titulo, fuente: a.fuente }); } try { const k = Fluidez.calle$1(texto((await alPuente({ q: 'calle', lat: +(+lat).toFixed(5), lon: +(+lon).toFixed(5) }, 9000, 1 << 16)).b)); if (k) Object.assign(o, { nivel: k.nada ? '' : NIVEL[k.nivel], estado: k.nada ? '' : Fluidez.estado$1(k.nivel), cuenta: Fluidez.cuenta$1(k) }); } catch { /* sin dato */ } return o; },
  google: ({ lat, lon, zoom }) => Fluidez.google$3(+lat, +lon, Math.round(zoom)),
  abre, async refresca() { await Promise.allSettled([horarios(false), avisos(), ...(c ? [] : [calles()])]); }, async horarios() { return horarios(true); },
  yo(d) { mio = { lineas: d.lineas.filter(x => /^[0-9A-Z]{1,4}$/.test(x)), sitios: d.sitios }; if (av && h) daAvisos(); },
  /** Autobuses de esas líneas; sin líneas, todos los que circulan. */
  async buses({ solo }) {
    if (!h) return null; const l = solo && solo.length ? h.lineas.filter(x => solo.includes(x.i)) : enCalle(); if (l.length) await pideLineas(l, 7000); const o = []; for (const x of l) { const v = vistas.get(x.codigo); if (!v || Date.now() - v.t > 120000) continue; for (const b of v.b) o.push({ k: x.codigo + '-' + b.id, id: b.id, linea: x.i, donde: ll(b.x, b.y), rumbo: b.conRumbo ? b.rumbo + 90 : null }); } return { buses: o, calle: enCalle().map(x => x.i) };
  },
  async bus({ k }) {
    const b = coches.get(k); if (!b) return null; const v = vistas.get(h.lineas[b.linea].codigo); if (!v || !v.b.includes(b)) return null; const m = marcha(b), [f, s] = hoy(), o = { k, id: b.id, linea: b.linea, donde: ll(b.x, b.y), destino: m ? m.x.destino : h.porTrazado$2(b.trazado, b.linea)?.destino ?? '', recorrido: m ? m.x.i : -1, camino: b.trazado >= 0 ? linea(h.trazado[b.trazado]) : [], paradas: [] }; if (!m) return o;
    let sale = null; try { const bien = new BitSet(); bien.set(b.linea); const w = new Vivo().$init$6(h, f, s, new ArrayList(v.b), bien, null); for (const x of w.dia.rec) if (x.i === m.x.i) { const n = [...x.coche].indexOf(b.id); if (n >= 0) sale = x.sale.subarray(n * x.paradas.length, (n + 1) * x.paradas.length); } } catch { sale = null; }
    o.paradas = [...m.x.paradas].slice(m.j).map((p, i) => ({ i: p, en: sale && sale[m.j + i] >= 0 ? Math.max(0, sale[m.j + i] - s) : null })); return o;
  },
  async parada({ i, deprisa }) {
    const p = h.paradas[i]; if (!p) return null; const calle = new Set(enCalle().map(l => l.i)), l = [...p.lineas].filter(x => calle.has(x)).map(x => h.lineas[x]); await Promise.allSettled([pideParadas([i], deprisa ? 25000 : 8000), l.length ? pideLineas(l, 25000) : null]);
    const v = alDia(i), o = [...Datos.mezclar$4(h, p, v, mudas())]; return { i, vivo: v !== null, l: o.map(x => ({ linea: x.linea, destino: x.destino, seg: x.seg, directo: x.directo, coche: x.coche, faltan: x.directo ? faltan(x.linea, x.coche, i) : null })) };
  },
  async linea({ i }) {
    if (!h.lineas[i]) return null; try { await pideLineas([h.lineas[i]], 9000); } catch { /* sin directo */ }
    const [f, s] = hoy(), d = h.dia$1(f), l = h.lineas[i], por = new Map(); const mete = (x, vs, corre) => { const k = Calles.llano$1(x.destino), n = x.paradas.length, v = por.get(k) ?? { x, n: 0, horas: [], dia: [] }; if (vs.length > v.n || !v.n) { v.x = x; v.n = vs.length; } for (const q of vs) { v.horas.push(x.sale[q * n] - corre); if (!corre) v.dia.push(x.sale[q * n]); } por.set(k, v); };
    d.rec.forEach((x, k) => { if (x.linea === i) mete(x, d.viajes[k], d.corre[k]); }); const sin = por.size === 0; if (sin) for (const x of h.recorridos) if (x.linea === i) mete(x, [], 0);
    return { i, hoy: !sin, l: [...por.values()].sort((a, b) => b.n - a.n).slice(0, 4).map(v => { const t = v.horas.filter(x => x >= 0).sort((a, b) => a - b), t2 = v.dia.sort((a, b) => a - b), sig = t.filter(x => x >= s), cada = sig.length > 2 ? Math.round((sig[Math.min(4, sig.length - 1)] - sig[0]) / Math.min(4, sig.length - 1) / 60) : 0; return { destino: v.x.destino, camino: v.x.trazado >= 0 ? linea(h.trazado[v.x.trazado]) : [], paradas: [...v.x.paradas], buses: enLinea(v.x), primera: t2.length ? Horas.hhmm$1(t2[0]) : '', ultima: t2.length ? Horas.hhmm$1(t2[t2.length - 1]) : '', sig: sig.slice(0, 3).map(x => Horas.hhmm$1(x)), cada }; }) };
  },
  horas({ i, linea: l, dia }) { const [f] = hoy(), fe = Horario.suma$2(f, dia | 0), o = {}; for (const [t, x, rec] of h.salidas$4(i, fe, 0, 2000)) if (x === l) (o[h.recorridos[rec].destino] ??= []).push(Horas.hhmm$1(t)); return { dia: Horas.dia$1(Horario.cal$1(fe)), o }; },
  busca({ q }) {
    q = String(q).slice(0, 90).trim(); const o = [], l = Calles.llano$1(q); let n = 0; if (h) for (const p of h.paradas) if (q === '' + p.num || l.length > 1 && Calles.llano$1(p.nombre).includes(l)) { if (n++ >= 4) break; o.push({ tipo: 'parada', i: p.i, nombre: p.nombre, lat: p.lat, lon: p.lon, sub: 'Parada ' + p.num }); }
    if (c && l.length > 1) { const m = /^(.*?\D),?\s+(?:n[ºo.]*\s*)?(\d{1,4})\s*[a-zA-Z]?$/.exec(q); if (m) { let k = 0; for (const x of c.buscar$2(m[1], 6)) { if (x.tipo !== Calles.CALLE || k >= 3) continue; const p = c.portal$2(x, +m[2]); if (p) { o.unshift({ tipo: 'portal', nombre: x.nombre + ', ' + m[2], lat: Geo.lat$1(p[1]), lon: Geo.lon$1(p[0]), sub: 'Portal' }); k++; } } }
      for (const x of c.buscar$2(q, 12)) o.push({ tipo: x.tipo === Calles.CALLE ? 'calle' : x.tipo === Calles.PUEBLO ? 'pueblo' : 'sitio', clase: x.clase, nombre: x.nombre, lat: Geo.lat$1(x.y$0()), lon: Geo.lon$1(x.x$0()) }); } return { o, calles: c !== null };
  },
  /** Buscador oficial de direcciones (IGN). Solo cuando se pulsa el botón: es lo único que sale de lo que se escribe. */
  async portal({ q }) {
    const limpio = s => String(s).replace(/[^\p{L}\p{N},.\-/ºª]+/gu, ' ').trim().slice(0, 90), t = limpio(q), l = JSON.parse(texto((await pide(IGN + 'candidates?q=' + encodeURIComponent(t + (Calles.llano$1(t).includes('burgos') ? '' : ', Burgos')) + '&limit=10&provincia_filter=Burgos', 9000, 1 << 20, { referrerPolicy: 'no-referrer' })).b)), o = []; let n = 0;
    for (const m of Array.isArray(l) ? l : []) { let la = +m.lat || 0, lo = +m.lng || 0; const id = String(m.id ?? ''), ty = String(m.type ?? ''); if (!la && !lo && n++ < 4 && /^[\w.\-]{1,60}$/.test(id) && /^[\w\-]{1,30}$/.test(ty)) try { const e = JSON.parse(texto((await pide(IGN + 'find?q=' + encodeURIComponent(limpio(m.address)) + '&type=' + ty + '&id=' + id, 9000, 1 << 20, { referrerPolicy: 'no-referrer' })).b)); la = +e.lat || 0; lo = +e.lng || 0; } catch { continue; } if (Geo.cerca$2(la, lo)) o.push({ tipo: 'portal', nombre: Datos.bonito$1(String(m.address ?? '')), lat: la, lon: lo, sub: 'Dirección' }); } return o;
  },
  nombre({ lat, lon }) { const [x, y] = punto({ lat, lon }); return c ? c.nombreCerca$2(x, y) : null; },
  async ruta({ de, a, modo, cuando, gusto }) {
    if (!h) throw new Error('horario'); const [ax, ay] = punto(de), [bx, by] = punto(a), [f0, s0] = hoy(); let f = f0, s = s0; if (modo !== Rutas.AHORA && cuando) { const k = Horas.de$1(Math.floor(cuando / 1000)); f = Horas.fecha$1(k); s = Horas.seg$1(k); } modo |= 0; gusto |= 0;
    const veto = av ? av.veto$2(h, f) : null, vm = av ? av.veto$2(h, Horario.suma$2(f, 1)) : null, q = rutas(), va = F => Plan.completo$12(q, ax, ay, bx, by, f, s, modo, gusto, veto, vm, F), o = f === f0 ? await enDirecto(f, va) : va(null); const pegas = []; if (av) for (const k of av.lista) { const t = Number(Horas.epoca$2(f, s)); if (k.suspendidas.length && k.antes$2(t - 1800, t + 5400)) pegas.push((k.suspendidas.length > 1 ? 'Las líneas ' : 'La línea ') + k.suspendidas.map(x => Avisos.corta$1(x)).join(', ').replace(/, ([^,]*)$/, ' y $1') + (k.suspendidas.length > 1 ? ' no circulan' : ' no circula') + ' a esa hora, así que no ' + (k.suspendidas.length > 1 ? 'las' : 'la') + ' cuento: ' + k.titulo); }
    return { viajes: [...o.r.viajes].map(v => plano(v, f, a.nombre)), manana: o.manana ? [...o.manana.viajes].map(v => plano(v, f, a.nombre)) : [], andando: o.r.andando, camino: [...o.r.camino].map(linea), pie: o.r.andando >= 0 ? Rutas.pie$1(o.r.andando) : -1, sinHorario: o.r.sinHorario, hasta: Horas.dia$1(Horario.cal$1(h.ultimoDia$0())), hoy: o.hoy, vivo: o.vivo, aojo: o.aojo, pegas, t: Date.now(), dia: Horas.dia$1(Horario.cal$1(f)), hora: Horas.hhmm$1(s) };
  },
  // -------------------------------------------------------------- guía
  guia({ id }) { const v = viajes.get(id); if (!v) return null; guia = new Guia().$init$2(h, v); return estado(0); },
  paso({ d }) { if (!guia) return null; guia.mano$2(d | 0, ahoraEn(guia.v.fecha)); return estado(0); },
  mueve({ lat, lon, error }) { if (!guia) return null; let e; const t = ahoraEn(guia.v.fecha); if (lat === undefined || !Geo.cerca$2(+lat, +lon)) e = guia.hora$1(t); else e = guia.mueve$4(Geo.x$1(+lon), Geo.y$1(+lat), +error || 30, t); return estado(e); },
  /** Las horas del viaje, al día. */
  async alDia() {
    if (!guia) return null; const g = guia, v = g.v, p = g.pasos.get(g.paso), sub = g.que$0() === Guia.EN_BUS, [f] = hoy(); if (g.que$0() === Guia.LLEGADO || f !== v.fecha && f !== Horario.suma$2(v.fecha, 1)) return estado(0); const n = await enDirecto(v.fecha, F => Plan.alDia$5(rutas(), v, p.tramo, sub, F)); if (guia !== g || n === null) return estado(0); g.cambia$1(n); return { ...estado(0), viaje: plano(n, n.fecha, ''), pegas: [...n.pegas] };
  },
  suelta() { guia = null; },
  camaras: async () => { const o = [...Camaras.webs$0(), ...Camaras.dgt$0()].map(k => ({ id: k.id, nombre: k.nombre, nota: (k.nota ?? '').replaceAll(' · ', ', '), web: k.web ?? '', dir: k.dir, dgt: k.dgt, donde: ll(k.x, k.y) })); try { for (const k of await puente({ q: 'camaras' })) if (Geo.cerca$2(+k.lat, +k.lng) && /^\/documents\/[\w/.%?&=+-]+$/.test(k.url)) o.push({ id: String(k.id), nombre: String(k.name).slice(0, 90), nota: '', web: '', dir: 'https://movilidad.aytoburgos.es' + k.url, dgt: false, donde: [+k.lng, +k.lat] }); } catch { /* solo las fijas */ } return o; },
  async foto({ id, dgt }) { const o = await puente({ q: 'foto', id: String(id) }, 9000); return { hecha: +o.hecha || 0, parada: Camaras.parada$3(!!dgt, +o.hecha || 0, Date.now()), pie: Camaras.pie$3(!!dgt, +o.hecha || 0, Date.now()) }; },
};
let guia = null; const ahoraEn = f => { const [d, s] = hoy(); return s + (d > f ? 86400 : d < f ? -86400 : 0); };
function estado(e) {
  const g = guia, t = ahoraEn(g.v.fecha), b = g.bus$0(), x = g.tramo$0(); return { evento: e, aviso: e ? g.aviso$1(e) : '', paso: g.paso, total: g.pasos.size(), que: g.que$0(), quedan: g.quedan, metros: g.metros, titulo: g.titulo$1(t), detalle: g.detalle$1(t), linea: b ? b.linea : -1, coche: b ? b.coche : null, tramo: g.pasos.get(g.paso).tramo, sale: x ? epoca(g.v.fecha, x.sale) : 0, pasos: [...g.pasos].map(p => { const y = g.v.tramos.get(p.tramo); return { que: p.que, tramo: p.tramo, linea: y.linea }; }) };
}

onmessage = async m => { const { n, q, d } = m.data; try { const f = Object.hasOwn(HACE, q) ? HACE[q] : null; if (!f) throw new Error('no sé hacer ' + q); const o = await f(d ?? {}); if (n) postMessage({ n, o }); } catch (e) { if (n) postMessage({ n, mal: String(e && e.message || e) }); } };
