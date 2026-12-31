// Lo que se guarda en el móvil. El origen (argu5454.github.io) lo comparten otras páginas de la misma cuenta: el nombre es propio y aquí no se guarda ninguna clave.
let abierta = null;
const abre = () => abierta ??= new Promise((si, no) => { const p = indexedDB.open('busburgos', 1); p.onupgradeneeded = () => p.result.createObjectStore('cosas'); p.onsuccess = () => { p.result.onversionchange = () => { p.result.close(); abierta = null; }; si(p.result); }; p.onerror = () => { abierta = null; no(p.error); }; });
const hace = async (modo, f) => { const d = await abre(); return new Promise((si, no) => { const t = d.transaction('cosas', modo), r = f(t.objectStore('cosas')); t.oncomplete = () => si(r.result); t.onerror = t.onabort = () => no(t.error); }); };
/** Si el navegador no deja guardar (modo privado, sin espacio), la app sigue y vuelve a bajar los datos la próxima vez. */
export const lee = k => hace('readonly', s => s.get(k)).catch(() => undefined);
/** Para lo que no puede faltar (el permiso de este móvil y su llave): insiste, y si no puede avisa, en vez de decir que no hay nada. El iPhone a veces tarda en dejar leer al despertar. */
export const leeBien = async k => { for (let i = 0; ; i++) try { return await hace('readonly', s => s.get(k)); } catch (e) { abierta = null; if (i > 4) throw e; await new Promise(r => setTimeout(r, 200 * (i + 1))); } };
export const guarda = (k, v) => hace('readwrite', s => s.put(v, k)).then(() => true, () => false);
export const borra = k => hace('readwrite', s => s.delete(k)).then(() => true, () => false);
