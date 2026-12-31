// El candado. Lo que dice algo de quien usa la app (casa, sitios, líneas, últimos buscados) se guarda cifrado con AES-256 y la llave solo sale de su código o de su cara.
//  · Con código: PBKDF2 (600.000 vueltas) y, encima, una llave que vive en este móvil y que ni la propia página puede leer: copiar los datos a otro sitio no sirve para probar códigos.
//  · Con Face ID: la llave la da el iPhone (extensión PRF de las llaves de acceso) solo después de reconocer la cara.
import { lee, guarda, borra } from './almacen.js'; import { h, icono } from './piezas.js';

const VUELTAS = 600000, LARGO = 6, azar = n => crypto.getRandomValues(new Uint8Array(n)), bytes = s => new TextEncoder().encode(s), S = crypto.subtle;
let dek = null, reg = null, cola = Promise.resolve();
const aes = b => S.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']), cifra = async (k, b) => { const iv = azar(12); return { iv, ct: await S.encrypt({ name: 'AES-GCM', iv }, k, b) }; }, descifra = (k, c) => S.decrypt({ name: 'AES-GCM', iv: c.iv }, k, c.ct);
const deriva = async (m, sal, que) => { const k = await S.importKey('raw', m, 'HKDF', false, ['deriveKey']); return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: bytes('busburgos ' + que) }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); };
async function delPin(pin, sal, vueltas, llave) { const k = await S.importKey('raw', bytes(pin), 'PBKDF2', false, ['deriveBits']), b = await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, k, 256); return deriva(await S.sign('HMAC', llave, b), sal, 'pin'); }

/** Estrena el candado (o cambia el código). cruda: la llave de los datos, si ya había. */
async function estrena(pin, cruda) {
  let llave = await lee('llave'); if (!llave) { llave = await S.generateKey({ name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']); if (!await guarda('llave', llave)) throw new Error('no deja guardar'); }
  const d = cruda || azar(32), sal = azar(16), r = { ...(reg || {}), v: 1, sal, vueltas: VUELTAS, pin: await cifra(await delPin(pin, sal, VUELTAS, llave), d), fallos: 0, hasta: 0, minutos: reg?.minutos ?? 5 }; if (!await guarda('candado', r)) throw new Error('no deja guardar'); reg = r; dek = await aes(d); d.fill(0);
}
const espera = f => f < 5 ? 0 : [30, 60, 300, 900][Math.min(3, f - 5)] * 1000 || 3600000;
/** Devuelve la llave de los datos en crudo, o null si el código no es. Los intentos se cuentan antes de mirar. */
async function conPin(pin) { const llave = await lee('llave'); reg.fallos++; reg.hasta = Date.now() + (reg.fallos >= 9 ? 3600000 : espera(reg.fallos)); await guarda('candado', reg); let d; try { d = new Uint8Array(await descifra(await delPin(pin, reg.sal, reg.vueltas, llave), reg.pin)); } catch { return null; } reg.fallos = 0; reg.hasta = 0; await guarda('candado', reg); return d; }

// ---------------------------------------------------------------- Face ID
const hayCara = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
async function prf(id, sal) { const c = await navigator.credentials.get({ publicKey: { challenge: azar(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: sal } } } } }), r = c?.getClientExtensionResults().prf?.results?.first; if (!r) throw new Error('sin prf'); return new Uint8Array(r); }
async function ponCara(cruda) {
  const sal = azar(32), c = await navigator.credentials.create({ publicKey: { challenge: azar(32), rp: { name: 'Bus Burgos', id: location.hostname }, user: { id: azar(16), name: 'Bus Burgos', displayName: 'Bus Burgos' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }, timeout: 60000, extensions: { prf: { eval: { first: sal } } } } }), e = c.getClientExtensionResults().prf;
  if (!e || !e.enabled && !e.results) throw new Error('sin prf'); const id = new Uint8Array(c.rawId), m = e.results?.first ? new Uint8Array(e.results.first) : await prf(id, sal); reg.cara = { id, sal, ...await cifra(await deriva(m, sal, 'cara'), cruda) }; if (!await guarda('candado', reg)) throw new Error('no deja guardar');
}
const conCara = async () => aes(await descifra(await deriva(await prf(reg.cara.id, reg.cara.sal), reg.cara.sal, 'cara'), reg.cara));

// ---------------------------------------------------------------- pantallas
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent); export const CARA = apple ? 'Face ID' : 'la huella'; let caja = null; const marco = (...x) => { caja.replaceChildren(h('div.candado', h('img', { src: 'icono-192.png', alt: '', width: 76, height: 76 }), ...x)); };
function pon() { if (!caja) { caja = h('div', { id: 'candado', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Bus Burgos, cerrada' }); document.body.append(caja); } for (const e of document.body.children) if (e !== caja && e.id !== 'decir') e.inert = true; }
function quita() { caja?.remove(); caja = null; for (const e of document.body.children) e.inert = false; }
/** Teclado propio: el del iPhone no llega a ver el código ni ofrece guardarlo. */
function teclado(titulo, texto, { abajo, cara } = {}) {
  let n = '', quieto = false; const puntos = h('div.puntos', { role: 'status', 'aria-label': 'Sin escribir' }, Array.from({ length: LARGO }, () => h('i'))), nota = h('p', texto), t = h('h2', titulo); let da; const pinta = () => { [...puntos.children].forEach((e, i) => e.classList.toggle('si', i < n.length)); puntos.setAttribute('aria-label', n.length + ' de ' + LARGO); };
  const toca = async c => { if (quieto) return; if (c === 'x') n = n.slice(0, -1); else if (n.length < LARGO) n += c; pinta(); if (n.length === LARGO) { quieto = true; puntos.dataset.va = ''; const v = n; await new Promise(r => setTimeout(r, 90)); n = ''; const m = await da(v); delete puntos.dataset.va; if (m) { nota.textContent = m; nota.className = 'ambar'; puntos.classList.remove('no'); void puntos.offsetWidth; puntos.classList.add('no'); navigator.vibrate?.(80); } pinta(); quieto = false; } };
  const tecla = (c, x, d) => h('button.tecla', { toca: () => toca(c), 'aria-label': d || c }, x || c); marco(t, nota, puntos, h('div.teclas', ...'123456789'.split('').map(c => tecla(c)), cara ? h('button.tecla.lisa', { toca: cara, 'aria-label': 'Abrir con ' + CARA }, icono('cara', { tam: 30 })) : h('i'), tecla('0'), h('button.tecla.lisa', { toca: () => toca('x'), 'aria-label': 'Borrar' }, icono('atras', { tam: 26 }))), abajo);
  const fisico = e => { if (!caja?.contains(puntos)) { removeEventListener('keydown', fisico); return; } if (/^\d$/.test(e.key)) toca(e.key); else if (e.key === 'Backspace') toca('x'); }; addEventListener('keydown', fisico); return { al: f => { da = f; }, dice: (a, b) => { t.textContent = a; nota.textContent = b; nota.className = ''; } };
}
const cuanto = ms => ms > 90000 ? Math.ceil(ms / 60000) + ' minutos' : Math.ceil(ms / 1000) + ' segundos', facil = p => /^(\d)\1+$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p);

function pideNuevo(cruda, titulo = 'Elige tu código') {
  return new Promise(si => { let uno = ''; const t = teclado(titulo, 'Seis números para que solo tú puedas abrirla.'); t.al(async p => { if (!uno) { if (facil(p)) return 'Ese se adivina enseguida. Prueba con otro.'; uno = p; t.dice('Repítelo', 'Otra vez el mismo código.'); return ''; } if (p !== uno) { uno = ''; t.dice(titulo, ''); return 'No coinciden. Empieza otra vez.'; } try { await estrena(p, cruda ? Uint8Array.from(cruda) : null); } catch { uno = ''; return 'Este navegador no deja guardar. ¿Estás en una ventana privada?'; } si(p); return ''; }); });
}
async function ofreceCara(pin) {
  if (!await hayCara()) return; await new Promise(si => { const n = h('p', apple ? 'El iPhone te reconoce y la app se abre. El código sigue valiendo.' : 'El móvil te reconoce y la app se abre. El código sigue valiendo.'), b = h('button.boton.fuerte', { toca: async () => { b.disabled = true; try { const d = await conPin(pin); await ponCara(d); d.fill(0); si(); } catch (e) { b.disabled = false; n.className = 'ambar'; n.textContent = e?.name === 'NotAllowedError' ? 'No se ha completado. Prueba otra vez o sigue solo con el código.' : 'Este móvil no lo permite. Sigue solo con el código.'; } } }, 'Usar ' + CARA); marco(h('h2', '¿Abrirla también con ' + CARA + '?'), n, b, h('button.boton.suave', { toca: si }, 'Solo con el código')); });
}
/** Código de invitación, una sola vez por móvil. */
export function alta(da, porque) {
  pon(); return new Promise(si => { const e = h('input.fecha', { type: 'text', placeholder: 'XXXX-XXXX-XXXX', maxlength: 20, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Código de invitación', enterkeyhint: 'go' }), n = h('p', porque || 'Esta app es privada. Escribe el código que te han dado: sirve una sola vez.'), b = h('button.boton.fuerte', { toca: va }, 'Entrar'); e.addEventListener('keydown', x => { if (x.key === 'Enter') va(); });
    async function va() { if (b.disabled || !e.value.trim()) return; b.disabled = true; n.className = ''; n.textContent = 'Comprobando…'; const r = await da(e.value).catch(() => 'red'); if (r === 'bien') { si(); return; } b.disabled = false; n.className = 'ambar'; n.textContent = r === 'codigo' ? 'Ese código no vale: puede estar mal escrito, usado o caducado.' : r === 'espera' ? 'Demasiados intentos. Espera un minuto.' : 'No he podido comprobarlo. Mira si tienes internet.'; }
    marco(h('h2', 'Hola'), n, e, b); });
}
const instala = () => new Promise(() => marco(h('h2', 'Ponla en tu pantalla de inicio'), h('p', 'Pulsa compartir (el cuadrado con la flecha hacia arriba; si no lo ves, está en los tres puntos) y elige «Añadir a pantalla de inicio». Ábrela desde el icono: ahí te pedirá el código.')));

/** Abre el candado y devuelve lo guardado. Si es la primera vez, lo estrena. */
export async function entra({ conectado, da }) {
  pon(); if (apple && !navigator.standalone) return instala(); reg = await lee('candado') || null; if (reg && !await lee('llave')) reg = null; navigator.storage?.persist?.().catch(() => {});
  if (!reg) { if (!await conectado()) await alta(da); return nuevo(); }
  for (;;) {
    const r = await new Promise(si => {
      const cara = async () => { try { dek = await conCara(); if (reg.fallos) { reg.fallos = 0; reg.hasta = 0; guarda('candado', reg); } si('bien'); } catch { /* cancelado o llave borrada: queda el código */ } };
      const t = teclado('Hola otra vez', reg.cara ? 'Con ' + CARA + ' o con tu código.' : 'Escribe tu código.', { cara: reg.cara ? cara : null, abajo: h('button.olvido', { toca: () => marco(h('h2', '¿No recuerdas el código?'), h('p', 'Nadie puede recuperarlo, tampoco quien hizo la app. Puedes empezar de cero: se borran tus sitios, tus líneas y tus paradas guardadas.'), h('button.boton.fuerte', { toca: () => si('cero') }, 'Borrar y empezar de cero'), h('button.boton.suave', { toca: () => si('otra') }, 'Volver')) }, 'No recuerdo el código') });
      t.al(async p => { const f = reg.hasta - Date.now(); if (f > 0) return 'Demasiados intentos. Espera ' + cuanto(f) + '.'; const d = await conPin(p); if (!d) return reg.hasta > Date.now() ? 'No es ese. Espera ' + cuanto(reg.hasta - Date.now()) + '.' : 'No es ese. Prueba otra vez.'; dek = await aes(d); d.fill(0); si('bien'); return ''; }); if (reg.cara) cara();
    });
    if (r === 'cero') { for (const k of ['caja', 'candado', 'llave', 'yo']) await borra(k); reg = null; return nuevo(); }
    if (r === 'bien') { let v = {}; try { const c = await lee('caja'); if (!c) { v = await lee('yo') || {}; await mete(v); await borra('yo'); } else v = JSON.parse(new TextDecoder().decode(await descifra(dek, c))); } catch { v = {}; } if (!await conectado()) await alta(da, 'Hace falta un código nuevo para que este móvil pueda ver los autobuses.'); quita(); return v; }
  }
}
async function nuevo() { const p = await pideNuevo(); await ofreceCara(p); const v = await lee('yo') || {}; await mete(v); await borra('yo'); quita(); return v; }
/** Guarda, siempre cifrado y en orden. */
export const mete = o => { const b = bytes(JSON.stringify(o)); return cola = cola.then(async () => { if (dek) await guarda('caja', await cifra(dek, b)); }).catch(() => {}); };
export const cierra = quita, minutos = () => reg?.minutos ?? 5, ponMinutos = n => { reg.minutos = n; return guarda('candado', reg); }, conCaraPuesta = () => !!reg?.cara, puedeCara = hayCara, quitaCara = () => { delete reg.cara; return guarda('candado', reg); };
/** Para cambiar el código o poner Face ID hay que decir antes el de ahora. */
export async function cambia(que) {
  pon(); await cola; const bien = await new Promise(si => { let pin; const t = teclado('Tu código de ahora', 'Para comprobar que eres tú.', { abajo: h('button.olvido', { toca: () => si(false) }, 'Cancelar') }); t.al(async p => { const f = reg.hasta - Date.now(); if (f > 0) return 'Demasiados intentos. Espera ' + cuanto(f) + '.'; const d = await conPin(p); if (!d) return 'No es ese.'; pin = p; if (que === 'pin') { await pideNuevo(d, 'Tu código nuevo'); d.fill(0); si(true); } else { d.fill(0); await ofreceCara(pin); si(true); } return ''; }); }); quita(); return bien;
}
/** Tapa lo que se ve al salir de la app: así no queda en la vista de apps abiertas. */
export function tapa(si) { let t = document.querySelector('#tapa'); if (si && !t) { t = h('div', { id: 'tapa' }, h('img', { src: 'icono-192.png', alt: '', width: 88, height: 88 })); document.body.append(t); } else if (!si) t?.remove(); }
