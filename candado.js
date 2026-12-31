// Lo de quien usa la app (casa, sitios, líneas, últimos buscados) se guarda cifrado con AES-256. La llave nace en este móvil y ni la propia página puede sacarla: copiar los datos a otro sitio no sirve.
// El código de invitación se pone una vez y no se vuelve a pedir. Al abrir no se pide nada (decisión de Guillermo, 31-12-2026): protege de quien ataque desde fuera, no de quien tenga el móvil desbloqueado en la mano.
import { lee, leeBien, guarda, borra } from './almacen.js'; import { h } from './piezas.js';

const S = crypto.subtle; let dek = null, cola = Promise.resolve();
const cifra = async (k, b) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { iv, ct: await S.encrypt({ name: 'AES-GCM', iv }, k, b) }; }, descifra = (k, c) => S.decrypt({ name: 'AES-GCM', iv: c.iv }, k, c.ct);

// ---------------------------------------------------------------- pantallas
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent); let caja = null; const marco = (...x) => { caja.replaceChildren(h('div.candado', h('img', { src: 'icono-192.png', alt: '', width: 76, height: 76 }), ...x)); };
function pon() { if (!caja) { caja = h('div', { id: 'candado', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Bus Burgos' }); document.body.append(caja); } for (const e of document.body.children) if (e !== caja && e.id !== 'decir') e.inert = true; }
function quita() { caja?.remove(); caja = null; for (const e of document.body.children) e.inert = false; }
/** Código de invitación, una sola vez por móvil. */
export function alta(da, porque) {
  pon(); return new Promise(si => { const e = h('input.fecha', { type: 'text', placeholder: 'XXXX-XXXX-XXXX', maxlength: 20, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Código de invitación', enterkeyhint: 'go' }), n = h('p', porque || 'Esta app es privada. Escribe el código que te han dado: sirve una sola vez.'), b = h('button.boton.fuerte', { toca: va }, 'Entrar'); e.addEventListener('keydown', x => { if (x.key === 'Enter') va(); });
    async function va() { if (b.disabled || !e.value.trim()) return; b.disabled = true; n.className = ''; n.textContent = 'Comprobando…'; const r = await da(e.value).catch(() => 'red'); if (r === 'bien') { si(); return; } b.disabled = false; n.className = 'ambar'; n.textContent = r === 'codigo' ? 'Ese código no vale: puede estar mal escrito, usado o caducado.' : r === 'espera' ? 'Demasiados intentos. Espera un minuto.' : 'No he podido comprobarlo. Mira si tienes internet.'; }
    marco(h('h2', 'Hola'), n, e, b); });
}
const instala = () => new Promise(() => marco(h('h2', 'Ponla en tu pantalla de inicio'), h('p', 'Pulsa compartir (el cuadrado con la flecha hacia arriba; si no lo ves, está en los tres puntos) y elige «Añadir a pantalla de inicio». Ábrela desde el icono: ahí te pedirá el código, una sola vez.')));


/** Si el móvil no deja leer lo guardado, se dice: pedir otro código o empezar de cero sería perderlo. */
const atasco = () => new Promise(() => { pon(); marco(h('h2', 'No puedo leer lo guardado'), h('p', 'No se ha perdido nada. Suele arreglarse abriéndola otra vez.'), h('button.boton.fuerte', { toca: () => location.reload() }, 'Abrir otra vez')); });

/** Devuelve lo guardado. El código solo se pide si este móvil no tiene permiso todavía. */
export async function entra({ conectado, da }) {
  if (apple && !navigator.standalone) { pon(); return instala(); } navigator.storage?.persist?.().catch(() => {});
  let v = {}, c; try { if (!await conectado()) { pon(); await alta(da); } dek = await leeBien('cofre'); c = dek && await leeBien('caja'); } catch { return atasco(); }
  if (!dek) { const k = await S.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); if (await guarda('cofre', k)) dek = k; }
  if (c) try { v = JSON.parse(new TextDecoder().decode(await descifra(dek, c))); } catch { v = {}; } else { v = await lee('yo') || {}; if (dek) { await mete(v); await borra('yo'); } }
  quita(); return v;
}
/** Guarda, siempre cifrado y en orden. */
export const mete = o => { const b = new TextEncoder().encode(JSON.stringify(o)); return cola = cola.then(async () => { if (dek) await guarda('caja', await cifra(dek, b)); }).catch(() => {}); };
export const cierra = quita;
/** Tapa lo que se ve al salir de la app: así no queda en la vista de apps abiertas. */
export function tapa(si) { let t = document.querySelector('#tapa'); if (si && !t) { t = h('div', { id: 'tapa' }, h('img', { src: 'icono-192.png', alt: '', width: 88, height: 88 })); document.body.append(t); } else if (!si) t?.remove(); }
