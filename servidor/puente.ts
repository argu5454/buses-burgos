// Puente de solo lectura entre la app web y los datos públicos del Ayuntamiento de Burgos y las fotos de la DGT.
// Hace falta porque el navegador no puede pedirlos directamente (no dan permiso CORS). No guarda nada: solo cuenta en memoria, un minuto, cuántas veces pregunta cada conexión.
const WEB = "https://argu5454.github.io";
const MOV = "https://movilidad.aytoburgos.es", GTFS = "https://www.aytoburgos.es/GTFS/Google_transit.zip";
const BASE = MOV + "/rutas-en-directo?p_p_id=as_asac_isaenext_IsaenextWebPortlet&p_p_lifecycle=2&p_p_state=normal&p_p_mode=view&p_p_cacheability=cacheLevelPage", P = "&_as_asac_isaenext_IsaenextWebPortlet_";
const UA = { "User-Agent": "BusBurgos/2.0 (app personal)" };
const memoria = new Map<string, { t: number; v: unknown }>(), pidiendo = new Map<string, Promise<unknown>>();

/** Una respuesta sirve para todos los que pregunten en esos segundos, y dos a la vez hacen una sola petición. */
function con<T>(k: string, ms: number, f: () => Promise<T>): Promise<T> {
  const m = memoria.get(k); if (m && Date.now() - m.t < ms) return Promise.resolve(m.v as T);
  let p = pidiendo.get(k) as Promise<T> | undefined;
  if (!p) { p = f().then((v) => { if (memoria.size > 900) memoria.clear(); memoria.set(k, { t: Date.now(), v }); return v; }).finally(() => pidiendo.delete(k)); pidiendo.set(k, p); }
  return p;
}
async function json(u: string, ms = 6000): Promise<unknown> { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) { await r.body?.cancel(); throw new Error("origen " + r.status); } const t = await r.text(); if (t.length > 1 << 20) throw new Error("respuesta enorme"); return t.trim() ? JSON.parse(t) : []; }
/** De seis en seis, que es como mejor contesta el servidor municipal. */
async function lote<T>(l: T[], f: (x: T) => Promise<void>) { let i = 0; await Promise.all(Array.from({ length: Math.min(6, l.length) }, async () => { while (i < l.length) { const x = l[i++]; try { await f(x); } catch { /* lo que no contesta, no sale */ } } })); }
type Camara = { id: string; name: string; lat: number; lng: number; url: string };
const camaras = () => con("camaras", 600000, async () => ((await json(MOV + "/o/aytoburgos-movilidad-ws/trafficCameras?groupId=413443")) as Record<string, unknown>[]).filter((c) => typeof c.url === "string" && /^\/documents\/[\w\/.%?&=+-]+$/.test(c.url)).slice(0, 60).map((c) => ({ id: String(c.id), name: String(c.name), lat: Number(c.lat), lng: Number(c.lng), url: String(c.url) } as Camara)));

/** Freno por si alguien lo usa a lo loco: 150 consultas por minuto y conexión. No se guarda nada: se cuenta en memoria y se olvida. */
let minuto = 0; const cuenta = new Map<string, number>();
function demasiado(ip: string) { const m = Math.floor(Date.now() / 60000); if (m !== minuto) { minuto = m; cuenta.clear(); } const n = (cuenta.get(ip) ?? 0) + 1; cuenta.set(ip, n); return n > 150 || cuenta.size > 5000; }

Deno.serve(async (req) => {
  const cors: Record<string, string> = { "Access-Control-Allow-Origin": WEB, "Vary": "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400", "X-Content-Type-Options": "nosniff" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET") return new Response(null, { status: 405, headers: cors });
  if (req.headers.get("origin") !== WEB) return new Response(null, { status: 403, headers: cors });
  if (demasiado(req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "")) return new Response(null, { status: 429, headers: { ...cors, "Retry-After": "30" } });
  const u = new URL(req.url), q = u.searchParams.get("q"), da = (o: unknown, s = 200, c = "no-store") => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": c } });
  try {
    if (q === "horario") {
      const si = u.searchParams.get("si") ?? "", h: Record<string, string> = { ...UA }; if (/^(W\/)?"[\w.:+\/=-]{1,120}"$/.test(si)) h["If-None-Match"] = si;
      const r = await fetch(GTFS, { headers: h, signal: AbortSignal.timeout(25000) }); if (r.status === 304) return new Response(null, { status: 204, headers: cors }); if (!r.ok) throw new Error("origen " + r.status);
      return new Response(r.body, { headers: { ...cors, "Content-Type": "application/zip", "X-Marca": r.headers.get("etag") ?? "", "Access-Control-Expose-Headers": "X-Marca", "Cache-Control": "no-store" } });
    }
    if (q === "buses") { const l = [...new Set((u.searchParams.get("l") ?? "").split(",").filter((x) => /^[0-9A-Z]{1,4}$/.test(x)))].slice(0, 35), o: Record<string, unknown> = {}; await lote(l, async (x) => { o[x] = await con("b" + x, 8000, () => json(`${BASE}&p_p_resource_id=resourceVehicles${P}line=${x}${P}label=${x}`)); }); return da({ t: Date.now(), l: o }); }
    if (q === "paradas") { const l = [...new Set((u.searchParams.get("n") ?? "").split(",").filter((x) => /^\d{1,5}$/.test(x)))].slice(0, 16), o: Record<string, unknown> = {}; await lote(l, async (x) => { o[x] = await con("p" + x, 8000, async () => ({ t: Date.now(), r: await json(`${BASE}&p_p_resource_id=resourceEstimations${P}line=01${P}tipo=1${P}nodoIds=${x}%2C`, 4500) })); }); return da({ t: Date.now(), p: o }); }
    if (q === "camaras") return da(await camaras(), 200, "public, max-age=600");
    if (q === "foto") {
      // Solo de cuándo es la foto (el navegador la enseña sin pasar por aquí): una cámara parada sigue dando su última imagen.
      const id = u.searchParams.get("id") ?? ""; let d = ""; if (/^dgt\d{1,7}$/.test(id)) d = "https://etraffic.dgt.es/camarasEtraffic/" + id.slice(3) + ".jpg"; else { const c = (await camaras()).find((x) => x.id === id); if (c) d = MOV + c.url; } if (!d) return da({ error: "cámara" }, 404);
      return da(await con("f" + id, 4000, async () => { const r = await fetch(d, { headers: UA, signal: AbortSignal.timeout(6000) }); await r.body?.cancel(); if (!r.ok) throw new Error("origen " + r.status); const m = Date.parse(r.headers.get("last-modified") ?? ""); return { t: Date.now(), hecha: Number.isFinite(m) ? m : 0 }; }));
    }
    return da({ error: "consulta" }, 400);
  } catch { return da({ error: "El Ayuntamiento no contesta" }, 502); }
});
