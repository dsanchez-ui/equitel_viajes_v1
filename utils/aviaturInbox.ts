/**
 * #A144 — La bandeja de la carpeta de Aviatur en el navegador: lee cada PDF una sola vez por sesión (mismo lector de #A143)
 * y propone su solicitud (utils/invoiceMatch.ts). Nada se registra aquí: el área de compras confirma en AviaturLinkModal.
 */
import { AviaturInbox, AviaturInboxFile, TravelRequest } from '../types';
import { gasService } from '../services/gasService';
import { pdfText } from './pdfText';
import { readInvoiceText, InvoiceReading } from './invoiceReader';
import { extractInvoiceRefs, matchInvoice, InvoiceRefs, InvoiceMatch, MatchRequest } from './invoiceMatch';
import { invoiceNumberKey } from './invoice';

export interface InboxItem {
  file: AviaturInboxFile;
  reading: InvoiceReading | null;
  refs: InvoiceRefs | null;
  match: InvoiceMatch;
  error?: string;
  /** Al leerla resultó tener un número ya registrado: en qué solicitud está. */
  registeredIn?: string;
}

interface Read { reading: InvoiceReading | null; refs: InvoiceRefs | null; error?: string }
const readCache = new Map<string, Read>();

/** Las solicitudes que el área de compras ya descartó para una factura («No es de esta solicitud»), en este equipo. */
const REJECTED_KEY = 'equitel.aviaturRejected.v1';
function loadRejected(): Record<string, string[]> {
  try { return JSON.parse(localStorage.getItem(REJECTED_KEY) || '{}') || {}; } catch { return {}; }
}
export function rejectCandidate(fileId: string, requestId: string): void {
  const all = loadRejected();
  all[fileId] = Array.from(new Set([...(all[fileId] || []), requestId]));
  try { localStorage.setItem(REJECTED_KEY, JSON.stringify(all)); } catch { /* sin almacenamiento: vale solo esta vez */ }
}

export function toMatchRequests(requests: TravelRequest[]): MatchRequest[] {
  return requests.map((r) => ({
    requestId: r.requestId,
    status: String(r.status),
    reservationNumber: r.reservationNumber,
    cedulas: (r.passengers || []).map((p) => String(p.idNumber || '').replace(/\D/g, '')).filter(Boolean),
    departureDate: r.departureDate,
    returnDate: r.returnDate,
    purchaseDate: r.purchaseDate,
  }));
}

/** Lee una factura de la carpeta (una vez por sesión). */
export async function readInboxFile(file: AviaturInboxFile): Promise<Read> {
  const hit = readCache.get(file.id);
  if (hit) return hit;
  let out: Read;
  try {
    const bytes = await gasService.getAviaturInvoicePdf(file.id);
    const text = await pdfText(bytes);
    out = { reading: readInvoiceText(text), refs: extractInvoiceRefs(text) };
  } catch (e) {
    out = { reading: null, refs: null, error: e instanceof Error ? e.message : String(e) };
  }
  if (!out.error) readCache.set(file.id, out);
  return out;
}

/** La propuesta para una factura ya leída, sin las solicitudes que el área de compras descartó. */
export function proposeFor(read: Read, requests: MatchRequest[], fileId: string): InvoiceMatch {
  if (!read.refs) return { via: 'ninguna', candidates: [], detail: 'No se pudo leer' };
  const rejected = new Set(loadRejected()[fileId] || []);
  const m = matchInvoice(read.refs, read.reading?.date || null, requests.filter((r) => !rejected.has(r.requestId)));
  return m;
}

/** Lee las facturas de la bandeja y propone la solicitud de cada una. */
export async function loadInboxItems(inbox: AviaturInbox, requests: TravelRequest[], onProgress?: (done: number, total: number) => void): Promise<InboxItem[]> {
  const mreq = toMatchRequests(requests);
  const items: InboxItem[] = [];
  let done = 0;
  for (const file of inbox.files) {
    const read = await readInboxFile(file);
    const key = read.reading?.number ? invoiceNumberKey(read.reading.number) : '';
    items.push({
      file, reading: read.reading, refs: read.refs, error: read.error,
      match: proposeFor(read, mreq, file.id),
      registeredIn: key && inbox.registered[key] ? inbox.registered[key] : undefined,
    });
    done++;
    if (onProgress) onProgress(done, inbox.files.length);
  }
  return items;
}

/** Para la bandeja: por solicitud (segura o probable) y las que quedan sueltas (ninguna o varias posibles). */
export function groupInbox(items: InboxItem[]): { sure: Map<string, InboxItem[]>; probable: Map<string, InboxItem[]>; loose: InboxItem[] } {
  const sure = new Map<string, InboxItem[]>();
  const probable = new Map<string, InboxItem[]>();
  const loose: InboxItem[] = [];
  const add = (m: Map<string, InboxItem[]>, k: string, it: InboxItem) => m.set(k, [...(m.get(k) || []), it]);
  for (const it of items) {
    if (it.registeredIn) continue;
    const c = it.match.candidates;
    if (c.length === 1) add(it.match.via === 'reserva' ? sure : probable, c[0], it);
    else loose.push(it);
  }
  return { sure, probable, loose };
}
