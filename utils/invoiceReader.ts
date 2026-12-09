/**
 * Lectura de facturas — lo que dice una factura de Aviatur (plan de lectura de facturas, docs/plan-lectura-facturas.md).
 *
 * Toma el texto de `utils/pdfText.ts` y saca el número, la fecha, el total y cada concepto por separado, como lo decidió
 * David el 4-dic («que queden los conceptos por separado»):
 *   - valor: la tarifa de la aerolínea (suma de pasajeros) o el valor del hotel; el cargo de Aviatur NO va aquí;
 *   - iva: el IVA de la tarifa o del hotel;
 *   - taxes: tasa aeroportuaria y otros impuestos;
 *   - fee / feeIva: el cargo de Aviatur («CAT Resolución Aerocivil…») y su IVA.
 * La columna de siempre (`VALOR PAGADO A AVIATUR Y/O IVA` / `IVA FACTURA n`) es total − valor: así total = valor + esa
 * columna, como en lo que ya escribió el área de compras.
 *
 * **Nunca adivina:** si los conceptos no suman el «Total Factura», no propone nada (`ok: false`) y el área de compras escribe
 * las cifras. Lo mismo con una factura que no es de Aviatur o un PDF sin texto.
 *
 * Mismas reglas que `tools/lector-facturas/prototipo_lector.py`, medido con las facturas reales.
 */
import { pdfText } from './pdfText';

export type InvoiceLineKind = 'aereo' | 'hotel' | 'cargo';

export interface InvoiceReading {
  /** true: los conceptos suman el total y se puede proponer. */
  ok: boolean;
  /** Por qué no se propone (en palabras, para la pantalla). */
  reason?: string;
  provider: 'AVIATUR' | null;
  number: string | null;
  /** AAAA-MM-DD */
  date: string | null;
  total: number | null;
  value: number;
  iva: number;
  taxes: number;
  fee: number;
  feeIva: number;
  lines: { kind: InvoiceLineKind; base: number; usd: boolean }[];
}

const AMT = '(\\d{1,3}(?:\\.\\d{3})*,\\d{2})';
const MONTHS: Record<string, number> = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, oct: 10, nov: 11, dic: 12 };

/** «1.234.567,00» → 1234567 (pesos enteros). */
export function parsePesos(s: string): number {
  return Math.round(Number(s.replace(/\./g, '').replace(',', '.')));
}

function empty(reason: string, partial: Partial<InvoiceReading> = {}): InvoiceReading {
  return { ok: false, reason, provider: null, number: null, date: null, total: null, value: 0, iva: 0, taxes: 0, fee: 0, feeIva: 0, lines: [], ...partial };
}

/** Lo que dice una factura de Aviatur, a partir de su texto. */
export function readInvoiceText(raw: string): InvoiceReading {
  if (!raw || !raw.trim()) return empty('El PDF no trae texto (puede ser escaneado): escriba las cifras.');
  // Crystal a veces parte un número al dibujarlo: «112 .290,00». Se une antes de leer.
  const text = raw.replace(/(\d) +(?=[.,]\d)/g, '$1');
  // El formato de Aviatur: líneas «Linea No.» con «Venta a Nombre de». A veces el nombre AVIATUR no sale en el texto (va en una
  // imagen); el formato basta, porque igual solo se propone si los conceptos suman el total.
  if (text.indexOf('Linea No.') < 0 || !(/AVIATUR/.test(text) || /Venta a Nombre de/.test(text))) {
    return empty('No es una factura de Aviatur: escriba las cifras.');
  }
  const out = empty('', { provider: 'AVIATUR' });

  // El número va solo en su línea («245-153345»); se guarda sin el guion, como lo escribe el área de compras.
  const num = /^\s*(\d{3})-(\d{5,7})\s*$/m.exec(text) || /\b(245|164|199)-(\d{6})\b/.exec(text);
  out.number = num ? num[1] + num[2] : null;

  const issued = /Fecha Expedición\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (issued) {
    out.date = `${issued[3]}-${issued[2].padStart(2, '0')}-${issued[1].padStart(2, '0')}`;
  } else {
    const due = /Valor\s+(\d{1,2})([a-z]+)\.(\d{4})/.exec(text);
    if (due && MONTHS[due[2]]) out.date = `${due[3]}-${String(MONTHS[due[2]]).padStart(2, '0')}-${due[1].padStart(2, '0')}`;
  }

  const total = new RegExp('Total Factura\\s*:\\s*\\n?\\s*' + AMT).exec(text);
  out.total = total ? parsePesos(total[1]) : null;

  for (const block of text.split('Linea No.').slice(1)) {
    const b = block.split('Total Factura')[0];
    const isFee = b.indexOf('CAT Resoluci') > -1;
    let kind: InvoiceLineKind | null = null;
    for (const ln of b.split('\n')) {
      const m = new RegExp('^\\s*' + AMT + '\\s+(.*?)\\s*:\\s*(?:' + AMT + ')?\\s*$').exec(ln);
      if (!m) continue;
      const v = parsePesos(m[1]);
      const label = m[2];
      if (/^Venta a Nombre/.test(label)) continue;
      if (kind === null && /\b(Tarifa|Valor)$/.test(label)) {
        kind = isFee ? 'cargo' : (/Valor$/.test(label) ? 'hotel' : 'aereo');
        out.lines.push({ kind, base: v, usd: ln.indexOf('Tarifa US') > -1 });
        if (isFee) out.fee += v; else out.value += v;
      } else if (kind !== null && /^IVA/.test(label)) {
        if (isFee) out.feeIva += v; else out.iva += v;
      } else if (kind !== null) {
        out.taxes += v; // Tasa Aeroportuaria, Otros Impuestos y cualquier otro concepto de la línea
      }
    }
  }

  if (!out.lines.length) return { ...out, ok: false, reason: 'No se reconocieron las líneas de la factura: escriba las cifras.' };
  const sum = out.value + out.iva + out.taxes + out.fee + out.feeIva;
  if (out.total === null) {
    // Algunas facturas no traen el rótulo «Total Factura» en el texto, pero el total sí va impreso solo en su línea.
    // Se toma la suma de los conceptos únicamente si ese mismo valor aparece así: dos fuentes que coinciden, no una adivinanza.
    const alone = new RegExp('^\\s*' + AMT + '\\s*$', 'gm');
    let m: RegExpExecArray | null;
    while ((m = alone.exec(text))) { if (parsePesos(m[1]) === sum) { out.total = sum; break; } }
  }
  if (out.total === null) return { ...out, ok: false, reason: 'No se encontró el «Total Factura»: escriba las cifras.' };
  if (Math.abs(sum - out.total) > 1) {
    return { ...out, ok: false, reason: 'Los conceptos leídos no suman el total de la factura: revise y escriba las cifras.' };
  }
  if (!out.number || !out.date) return { ...out, ok: false, reason: 'No se encontró el número o la fecha de la factura: complételos.' };
  return { ...out, ok: true, reason: undefined };
}

/** Lee un PDF de factura (bytes) y dice lo que trae. */
export async function readInvoicePdf(bytes: Uint8Array): Promise<InvoiceReading> {
  let text = '';
  try {
    text = await pdfText(bytes);
  } catch {
    return empty('No se pudo leer el PDF: escriba las cifras.');
  }
  return readInvoiceText(text);
}
