/**
 * #A144 — ¿A qué solicitud pertenece una factura de la carpeta de Aviatur?
 *
 * La factura trae en su texto con qué encontrarla (medido el 11-dic con las 451 facturas de la carpeta, docs/plan-lectura-facturas.md §9):
 * - tiquete: «-Reserva: JMMHN6» (el PNR; LATAM NDC «LA0356823RYTI», a veces partido «LA0356823 RYTI») y la cédula del pasajero;
 * - hotel: «Voucher : 32203898», la estadía («Entrada: 17/ 11 /2026, Salida: 19/ 11 /2026») y el pasajero con su cédula.
 * Laura escribe en «No RESERVA» el PNR y también el voucher del hotel.
 *
 * La regla, en orden:
 * 1. **Misma reserva:** un código de la factura está en «No RESERVA» de la solicitud. En la medición acertó siempre (253 de 253 con una sola
 *    solicitud; 8 con dos, la original y su cambio, que comparten el PNR).
 * 2. **Misma cédula y fechas:** la cédula de un pasajero de la factura está en la solicitud y las fechas cuadran (la estadía del hotel cae en
 *    el viaje; o, sin estadía, la factura sale cerca de la compra y del viaje). Acertó 78 de 89: **es probable, no segura**; Laura la confirma.
 * 3. **Ninguna:** Laura la asocia a mano.
 *
 * Nunca registra nada: solo propone (regla 7 del proyecto). Sin librerías.
 */

export type MatchVia = 'reserva' | 'cedula' | 'ninguna';

export interface InvoiceRefs {
  /** PNR, localizador NDC y voucher del hotel, en mayúsculas. */
  codes: string[];
  /** Cédulas de los pasajeros. */
  cedulas: string[];
  /** Nombres de los pasajeros tal como los trae la factura (para mostrar). */
  passengers: string[];
  /** Estadía del hotel (AAAA-MM-DD), si la factura es de hotel. */
  stayFrom: string | null;
  stayTo: string | null;
}

/** Lo que hace falta de cada solicitud (sale de la lista que ya tiene el panel del área de compras). */
export interface MatchRequest {
  requestId: string;
  status: string;
  reservationNumber?: string;
  cedulas: string[];
  /** AAAA-MM-DD */
  departureDate?: string;
  returnDate?: string;
  purchaseDate?: string;
}

export interface InvoiceMatch {
  via: MatchVia;
  /** Solicitudes propuestas (una casi siempre). */
  candidates: string[];
  /** En palabras: «Misma reserva JMMHN6», «Misma cédula 11439463 y fechas». */
  detail: string;
}

/** Estados en los que se busca: los de una compra hecha. PROCESADO se propone igual, pero ahí ya no se puede registrar. */
export const MATCH_STATUSES = ['RESERVADO', 'APROBADO', 'PROCESADO'];

const DAY = 86400000;

function isoOf(s: string | undefined | null): string | null {
  const v = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
const ms = (iso: string) => Date.parse(iso + 'T00:00:00Z');
const daysBetween = (a: string, b: string) => Math.round((ms(a) - ms(b)) / DAY);

/** Los códigos que Laura escribió en «No RESERVA»: PNR de 6, localizadores y vouchers (con números), de 5 o más. */
export function reservationTokens(raw: string | undefined | null): string[] {
  const toks = String(raw || '').toUpperCase().match(/[A-Z0-9]{5,}/g) || [];
  return Array.from(new Set(toks.filter((t) => !/^[A-Z]+$/.test(t) || t.length === 6)));
}

/** Lo que trae la factura para encontrar su solicitud. */
export function extractInvoiceRefs(text: string): InvoiceRefs {
  const T = String(text || '').toUpperCase();
  const codes = new Set<string>();
  for (const m of T.matchAll(/RESERVA:\s*([A-Z0-9]{5,})/g)) codes.add(m[1]);
  for (const m of T.matchAll(/RESERVA:\s*([A-Z]{2}\d{7})\s+([A-Z]{4})\b/g)) codes.add(m[1] + m[2]);
  for (const m of T.matchAll(/VOUCHER\s*:\s*(\d{5,})/g)) codes.add(m[1]);
  const cedulas = new Set<string>();
  for (const re of [/\bCC\s*\.?\s*(\d{6,10})\b/g, /\(CC\)\s*(\d{6,10})\b/g, /\bTQ:\s*(\d{6,10})\b/g]) {
    for (const m of T.matchAll(re)) cedulas.add(m[1]);
  }
  const passengers = new Set<string>();
  for (const m of String(text || '').matchAll(/Pasajero\(s\)\s*:\s*([^\n]+?)\s*(?:-\s*\(CC\)|CC\s*\.|-\s*\(ADT\)|$)/gim)) {
    const name = m[1].replace(/\s+/g, ' ').trim();
    if (name && name.length < 80) passengers.add(name);
  }
  const st = /ENTRADA:\s*(\d{1,2})\/\s*(\d{1,2})\s*\/(\d{4}),\s*SALIDA:\s*(\d{1,2})\/\s*(\d{1,2})\s*\/(\d{4})/.exec(T);
  const iso = (d: string, m: string, y: string) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return {
    codes: Array.from(codes),
    cedulas: Array.from(cedulas),
    passengers: Array.from(passengers),
    stayFrom: st ? iso(st[1], st[2], st[3]) : null,
    stayTo: st ? iso(st[4], st[5], st[6]) : null,
  };
}

/**
 * Propone la solicitud de una factura. `issued` es la fecha de la factura (AAAA-MM-DD), si se leyó.
 * Entre varias por cédula y fechas, se queda con la más cercana si es una sola; si empatan, las devuelve todas.
 */
export function matchInvoice(refs: InvoiceRefs, issued: string | null, requests: MatchRequest[]): InvoiceMatch {
  const alive = requests.filter((r) => MATCH_STATUSES.indexOf(String(r.status)) > -1);

  // 1. Misma reserva
  const codes = new Set(refs.codes.filter((c) => c !== '0'));
  if (codes.size) {
    const hits: { id: string; code: string }[] = [];
    for (const r of alive) {
      const code = reservationTokens(r.reservationNumber).find((t) => codes.has(t));
      if (code) hits.push({ id: r.requestId, code });
    }
    if (hits.length) return { via: 'reserva', candidates: hits.map((h) => h.id), detail: 'Misma reserva ' + hits[0].code };
  }

  // 2. Misma cédula y fechas
  const ceds = new Set(refs.cedulas);
  const from = refs.stayFrom;
  const iss = isoOf(issued);
  let hits: { id: string; ced: string; dist: number }[] = [];
  if (ceds.size) {
    for (const r of alive) {
      const ced = r.cedulas.find((c) => ceds.has(String(c).replace(/\D/g, '')));
      const dep = isoOf(r.departureDate);
      if (!ced || !dep) continue;
      const ret = isoOf(r.returnDate) || dep;
      const buy = isoOf(r.purchaseDate);
      if (from) {
        // La estadía empieza durante el viaje (dos días antes de la ida hasta un día después del regreso).
        if (daysBetween(from, dep) < -2 || daysBetween(from, ret) > 1) continue;
        hits.push({ id: r.requestId, ced, dist: Math.abs(daysBetween(from, dep)) });
      } else if (iss) {
        // La factura sale entre 45 días antes de la ida y 20 después del regreso, y a 20 días o menos de la compra.
        if (daysBetween(iss, dep) < -45 || daysBetween(iss, ret) > 20) continue;
        if (buy && Math.abs(daysBetween(iss, buy)) > 20) continue;
        hits.push({ id: r.requestId, ced, dist: Math.abs(daysBetween(iss, buy || dep)) });
      }
    }
  }
  if (hits.length > 1) {
    const best = Math.min(...hits.map((h) => h.dist));
    const nearest = hits.filter((h) => h.dist === best);
    if (nearest.length === 1) hits = nearest;
  }
  if (hits.length) return { via: 'cedula', candidates: hits.map((h) => h.id), detail: 'Misma cédula ' + hits[0].ced + ' y fechas' };

  return { via: 'ninguna', candidates: [], detail: 'No se encontró la solicitud' };
}
