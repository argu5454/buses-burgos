// Lo justo de la biblioteca de Java para que el motor de ATALAK, traducido por herramientas/AJs.java, funcione aquí igual que en Android.
import { unzipSync } from './vendor/fflate.js';

// ---------------------------------------------------------------- errores
export class Throwable extends Error { getMessage() { return this.message; } }
export class Exception extends Throwable {} export class IOException extends Exception {} export class UnsupportedEncodingException extends IOException {}
export class RuntimeException extends Exception {} export class IllegalArgumentException extends RuntimeException {} export class NumberFormatException extends IllegalArgumentException {} export class IllegalStateException extends RuntimeException {}
export class IndexOutOfBoundsException extends RuntimeException {} export class StringIndexOutOfBoundsException extends IndexOutOfBoundsException {}
/** Los errores propios del navegador (algo que falta, un índice imposible) cuentan como RuntimeException. */
export const $ex = e => e instanceof Throwable ? e : new RuntimeException(String(e && e.message || e));

// ---------------------------------------------------------------- números
export const $f = Math.fround, $l = Math.trunc;
export const $i = x => x !== x ? 0 : x >= 2147483647 ? 2147483647 : x <= -2147483648 ? -2147483648 : x | 0;
const DOS32 = 4294967296, alto = a => Math.floor(a / DOS32) | 0, junta = (h, l) => h * DOS32 + (l >>> 0);
/** Enteros de 64 bits guardados en un double: exactos hasta 2^53, que es de sobra para lo que se hace con ellos. */
export const $L = { shl: (a, n) => a * 2 ** n, shr: (a, n) => Math.floor(a / 2 ** n), and: (a, b) => junta(alto(a) & alto(b), a & b), or: (a, b) => junta(alto(a) | alto(b), a | b), xor: (a, b) => junta(alto(a) ^ alto(b), a ^ b) };
export const $M = { max: (a, b) => a > b ? a : b, min: (a, b) => a < b ? a : b, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, atan: Math.atan, atan2: Math.atan2, sinh: Math.sinh, log: Math.log, pow: Math.pow, hypot: (a, b) => Math.sqrt(a * a + b * b), round: x => Math.floor(x + .5), rint: x => { const r = Math.round(x); return Math.abs(x % 1) === .5 && r % 2 !== 0 ? r - 1 : r; }, toRadians: x => x * 0.017453292519943295, toDegrees: x => x * 57.29577951308232, PI: Math.PI };
export const $N = {
  parseInt(s, b = 10) { const t = String(s); if (!(b === 16 ? /^[+-]?[0-9a-fA-F]+$/ : /^[+-]?\d+$/).test(t)) throw new NumberFormatException(t); const v = parseInt(t, b); if (v > 2147483647 || v < -2147483648) throw new NumberFormatException(t); return v; },
  parseDouble(s) { const t = String(s).trim(); if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) throw new NumberFormatException(t); return Number(t); },
  valueOf(s) { return typeof s === 'number' ? s : $N.parseDouble(s); }, compare: (a, b) => a < b ? -1 : a > b ? 1 : 0, isNaN: x => x !== x, isInfinite: x => x === Infinity || x === -Infinity };

// ---------------------------------------------------------------- textos
export const $d = x => Number.isInteger(x) ? x + '.0' : String(x), $t = x => x === null || x === undefined ? 'null' : String(x), $q = (a, b) => a === b || a !== null && typeof a === 'object' && typeof a.equals === 'function' && a.equals(b);
const regla = (r, m = 'gu') => new RegExp(r.replace(/\\p\{Cntrl\}/g, '\\p{Cc}'), m);
export const $S = {
  charAt(s, i) { if (i < 0 || i >= s.length) throw new StringIndexOutOfBoundsException(String(i)); return s.charCodeAt(i); },
  substring(s, a, b = s.length) { if (a < 0 || b > s.length || a > b) throw new StringIndexOutOfBoundsException(a + ',' + b); return s.substring(a, b); },
  trim: s => s.replace(/^[\0-\x20]+|[\0-\x20]+$/g, ''), startsWith: (s, x, p = 0) => s.startsWith(x, p), endsWith: (s, x) => s.endsWith(x), contains: (s, x) => s.includes(x), indexOf: (s, x, p = 0) => s.indexOf(x, p), toLowerCase: s => s.toLowerCase(), replace: (s, a, b) => s.split(a).join(b),
  replaceAll: (s, r, x) => s.replace(regla(r), x), matches: (s, r) => regla('^(?:' + r + ')$', 'u').test(s), split(s, r) { const l = s.split(regla(r, 'u')); while (l.length > 1 && l[l.length - 1] === '') l.pop(); return l; } };
const lector = new TextDecoder('utf-8'), escritor = new TextEncoder();
/** new String(bytes, "UTF-8") */
export const $u = (b, a, n) => typeof a === 'number' ? lector.decode(new Uint8Array(b.buffer, b.byteOffset + a, n)) : lector.decode(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
export class StringBuilder { constructor(s) { this.s = typeof s === 'string' ? s : ''; } append(x) { this.s += x; return this; } length() { return this.s.length; } toString() { return this.s; } }
export const Locale = { ROOT: null }, Normalizer = { normalize: (s, f) => s.normalize(f) };
export class Pattern { constructor(r) { this.r = r; } static compile(r) { return new Pattern(r); } matcher(s) { return new Matcher(this.r, s); } }
export class Matcher {
  constructor(r, s) { this.r = r; this.s = s; this.g = regla(r); this.m = null; } find() { this.m = this.g.exec(this.s); if (this.m && this.m[0] === '') this.g.lastIndex++; return this.m !== null; }
  group(n = 0) { const x = this.m[n]; return x === undefined ? null : x; } replaceAll(x) { return this.s.replace(regla(this.r), x); } replaceFirst(x) { return this.s.replace(regla(this.r, 'u'), x); } }

// ---------------------------------------------------------------- listas y mapas
export const $A = (n, v) => { const a = new Array(n); if (typeof v === 'function') for (let i = 0; i < n; i++) a[i] = v(); else a.fill(v); return a; };
const copia = (a, n) => { if (Array.isArray(a)) { const r = a.slice(0, n), c = typeof a[0] === 'boolean' ? false : null; while (r.length < n) r.push(c); return r; } const r = new a.constructor(n); r.set(n < a.length ? a.subarray(0, n) : a); return r; };
export const Arrays = { copyOf: copia, fill: (a, b, c, d) => d === undefined ? a.fill(b) : a.fill(d, b, c), asList: (...x) => new ArrayList(x) };
export const System = { arraycopy(a, i, b, j, n) { if (!Array.isArray(a)) b.set(a.subarray(i, i + n), j); else for (let k = 0; k < n; k++) b[j + k] = a[i + k]; }, nanoTime: () => performance.now() * 1e6, currentTimeMillis: () => Date.now() };
export class List {}
export class ArrayList extends List {
  constructor(x) { super(); this.a = x === undefined || typeof x === 'number' ? [] : [...x]; } [Symbol.iterator]() { return this.a[Symbol.iterator](); }
  size() { return this.a.length; } isEmpty() { return this.a.length === 0; } get(i) { if (!(i >= 0 && i < this.a.length)) throw new IndexOutOfBoundsException(String(i)); return this.a[i]; } set(i, x) { this.a[i] = x; }
  add(i, x) { if (arguments.length > 1) this.a.splice(i, 0, x); else this.a.push(i); return true; } addAll(l) { for (const x of l) this.a.push(x); return true; } clear() { this.a.length = 0; } contains(x) { return this.a.includes(x) || typeof x === 'object' && this.a.some(y => $q(x, y)); }
  remove(x) { const i = this.a.indexOf(x); if (i >= 0) this.a.splice(i, 1); return i >= 0; } removeAt(i) { return this.a.splice(i, 1)[0]; } removeAll(l) { const n = this.a.length; this.a = this.a.filter(x => !l.contains(x)); return n !== this.a.length; } subList(a, b) { return new ArrayList(this.a.slice(a, b)); } toArray() { return this.a.slice(); } }
export const Collections = { sort(l, c) { if (c) l.a.sort((x, y) => c.compare$2(x, y)); else l.a.sort((x, y) => x < y ? -1 : x > y ? 1 : 0); }, singletonList: x => new ArrayList([x]) };
class Entrada { constructor(k, v) { this.k = k; this.v = v; } getKey() { return this.k; } getValue() { return this.v; } }
export class HashMap {
  constructor(m) { this.m = new Map(); if (m instanceof HashMap) this.putAll(m); } get(k) { const v = this.m.get(k); return v === undefined ? null : v; } put(k, v) { const a = this.get(k); this.m.set(k, v); return a; } putAll(o) { for (const e of o.entrySet()) this.m.set(e.k, e.v); } containsKey(k) { return this.m.has(k); } remove(k) { const a = this.get(k); this.m.delete(k); return a; }
  size() { return this.m.size; } isEmpty() { return this.m.size === 0; } clear() { this.m.clear(); } keySet() { return new ArrayList(this.m.keys()); } values() { return new ArrayList(this.m.values()); } entrySet() { const r = []; for (const [k, v] of this.m) r.push(new Entrada(k, v)); return r; } }
export class LinkedHashMap extends HashMap {} 
export class HashSet { constructor(x) { this.s = new Set(x && typeof x !== 'number' ? x : []); } add(x) { const n = this.s.size; this.s.add(x); return this.s.size > n; } addAll(l) { for (const x of l) this.s.add(x); } removeAll(l) { for (const x of l) this.s.delete(x); } contains(x) { return this.s.has(x); } remove(x) { return this.s.delete(x); } isEmpty() { return this.s.size === 0; } size() { return this.s.size; } [Symbol.iterator]() { return this.s[Symbol.iterator](); } }
export class LinkedHashSet extends HashSet {}
export class TreeMap extends HashMap {
  constructor() { super(); this.o = []; } pos(k) { let a = 0, b = this.o.length; while (a < b) { const m = a + b >> 1; if (this.o[m] < k) a = m + 1; else b = m; } return a; } put(k, v) { if (!this.m.has(k)) this.o.splice(this.pos(k), 0, k); return super.put(k, v); } remove(k) { if (this.m.has(k)) this.o.splice(this.pos(k), 1); return super.remove(k); } clear() { super.clear(); this.o = []; }
  e(i) { return i >= 0 && i < this.o.length ? new Entrada(this.o[i], this.m.get(this.o[i])) : null; } lastKey() { return this.o[this.o.length - 1]; } firstKey() { return this.o[0]; } ceilingEntry(k) { return this.e(this.pos(k)); } floorEntry(k) { const p = this.pos(k); return this.o[p] === k ? this.e(p) : this.e(p - 1); }
  keySet() { return new ArrayList(this.o); } values() { return new ArrayList(this.o.map(k => this.m.get(k))); } entrySet() { return this.o.map((k, i) => this.e(i)); } }
export class BitSet { constructor() { this.b = []; } get(i) { return this.b[i] === true; } set(i, v = true) { while (this.b.length <= i) this.b.push(false); this.b[i] = v; } clear(i) { if (i === undefined) this.b = []; else if (i < this.b.length) this.b[i] = false; } nextSetBit(i) { return this.b.indexOf(true, i); } cardinality() { let n = 0; for (const x of this.b) if (x) n++; return n; } isEmpty() { return !this.b.includes(true); } }
export class PriorityQueue {
  constructor(n, c) { this.h = []; this.c = c; } isEmpty() { return this.h.length === 0; } size() { return this.h.length; }
  add(x) { const h = this.h; let i = h.length; h.push(x); while (i > 0) { const p = i - 1 >> 1; if (this.c.compare$2(h[p], x) <= 0) break; h[i] = h[p]; i = p; } h[i] = x; return true; }
  poll() { const h = this.h; if (h.length === 0) return null; const r = h[0], x = h.pop(), n = h.length; if (n > 0) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && this.c.compare$2(h[j + 1], h[j]) < 0) j++; if (this.c.compare$2(x, h[j]) <= 0) break; h[i] = h[j]; i = j; } h[i] = x; } return r; } }

// ---------------------------------------------------------------- bytes
export class ByteBuffer {
  constructor(b) { this.d = new DataView(b.buffer, b.byteOffset, b.byteLength); this.p = 0; } static wrap(b) { return new ByteBuffer(b); } position(n) { if (n === undefined) return this.p; if (n < 0 || n > this.d.byteLength) throw new IllegalArgumentException('posición'); this.p = n; return this; } remaining() { return this.d.byteLength - this.p; }
  getInt() { const v = this.d.getInt32(this.p); this.p += 4; return v; } getShort() { const v = this.d.getInt16(this.p); this.p += 2; return v; } getDouble() { const v = this.d.getFloat64(this.p); this.p += 8; return v; }
  get(t) { if (t === undefined) return this.d.getInt8(this.p++); if (t.length > this.remaining()) throw new IndexOutOfBoundsException('faltan datos'); t.set(new Int8Array(this.d.buffer, this.d.byteOffset + this.p, t.length)); this.p += t.length; return this; }
  asIntBuffer() { return { get: t => { for (let i = 0, p = this.p; i < t.length; i++, p += 4) t[i] = this.d.getInt32(p); } }; } asFloatBuffer() { return { get: t => { for (let i = 0, p = this.p; i < t.length; i++, p += 4) t[i] = this.d.getFloat32(p); } }; } }
export class ByteArrayOutputStream { constructor(n = 1024) { this.b = new Uint8Array(Math.max(64, n)); this.n = 0; this.v = new DataView(this.b.buffer); } cabe(k) { if (this.n + k <= this.b.length) return; const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); c.set(this.b); this.b = c; this.v = new DataView(c.buffer); } write(t, a = 0, n = t.length) { this.cabe(n); this.b.set(new Uint8Array(t.buffer, t.byteOffset + a, n), this.n); this.n += n; } size() { return this.n; } toByteArray() { return new Int8Array(this.b.slice(0, this.n).buffer); } }
export class DataOutputStream { constructor(o) { this.o = o; } writeByte(x) { const o = this.o; o.cabe(1); o.v.setInt8(o.n, x); o.n++; } writeInt(x) { const o = this.o; o.cabe(4); o.v.setInt32(o.n, x); o.n += 4; } writeFloat(x) { const o = this.o; o.cabe(4); o.v.setFloat32(o.n, x); o.n += 4; } writeDouble(x) { const o = this.o; o.cabe(8); o.v.setFloat64(o.n, x); o.n += 8; } writeUTF(s) { const t = escritor.encode(s); if (t.length > 65535) throw new IOException('texto largo'); const o = this.o; o.cabe(2); o.v.setUint16(o.n, t.length); o.n += 2; o.write(t); } }
/** Se le pasa el .zip entero, no un flujo. */
export class ZipInputStream { constructor(b) { let f; try { f = unzipSync(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), { filter: x => x.originalSize < 67108864 }); } catch (e) { throw new IOException('zip roto'); } this.l = Object.entries(f); this.i = -1; this.p = 0; } getNextEntry() { this.p = 0; const e = this.l[++this.i]; return e ? { getName: () => e[0] } : null; } read(t) { const b = this.l[this.i][1], n = Math.min(t.length, b.length - this.p); if (n <= 0) return -1; new Uint8Array(t.buffer, t.byteOffset).set(b.subarray(this.p, this.p + n)); this.p += n; return n; } }

// ---------------------------------------------------------------- fechas: solo la hora peninsular, esté donde esté el móvil
export const TimeZone = { getTimeZone: () => null };
const domingo = (a, m) => { const u = new Date(Date.UTC(a, m + 1, 0)); return Date.UTC(a, m, u.getUTCDate() - u.getUTCDay(), 1); }, verano = t => { const a = new Date(t).getUTCFullYear(); return t >= domingo(a, 2) && t < domingo(a, 9) ? 7200000 : 3600000; };
export class Calendar {
  constructor() { this.t = Date.now(); } static getInstance() { return new Calendar(); } getTimeInMillis() { return this.t; } setTimeInMillis(t) { this.t = t; } clone() { const c = new Calendar(); c.t = this.t; return c; } l() { return new Date(this.t + verano(this.t)); }
  pon(a, m, d, h, i, s) { const u = Date.UTC(a, m, d, h, i, s), v = u - 7200000; this.t = verano(v) === 7200000 ? v : u - 3600000; } clear() { this.pon(1970, 0, 1, 0, 0, 0); }
  get(f) { const d = this.l(); switch (f) { case 1: return d.getUTCFullYear(); case 2: return d.getUTCMonth(); case 5: return d.getUTCDate(); case 7: return d.getUTCDay() + 1; case 11: return d.getUTCHours(); case 12: return d.getUTCMinutes(); case 13: return d.getUTCSeconds(); default: throw new IllegalArgumentException('campo'); } }
  set(...x) { const d = this.l(), v = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]; if (x.length === 2) { const k = { 1: 0, 2: 1, 5: 2, 11: 3, 12: 4, 13: 5 }[x[0]]; v[k] = x[1]; } else x.forEach((y, i) => v[i] = y); this.pon(...v); }
  add(f, n) { if (f !== 5) throw new IllegalArgumentException('campo'); const d = this.l(); this.pon(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()); } }
