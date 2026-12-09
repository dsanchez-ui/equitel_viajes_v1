/**
 * Lectura de facturas — la factura que se va a registrar (plan de lectura de facturas, docs/plan-lectura-facturas.md).
 *
 * Lo que propone el lector o escribe el área de compras se revisa igual aquí y en el servidor antes de guardarse:
 *   - número: el de la factura, en mayúsculas y sin espacios de sobra (1 a 40 caracteres, con al menos un número);
 *   - fecha: AAAA-MM-DD, desde 2025 y no futura;
 *   - valores en pesos enteros: «1.234.567», «1234567» o «1.234.567,00» (como los trae Aviatur); nada de «889.51»;
 *   - el valor (tarifa o valor del hotel) más el IVA, las tasas e impuestos, el cargo de Aviatur y su IVA suman el total.
 * La columna de siempre (`VALOR PAGADO A AVIATUR Y/O IVA` / `IVA FACTURA n`) es total − valor.
 *
 * ⚠️ Gemelo de `server/Code.gs`:
 *   parseInvoicePesos      ↔ _parseInvoicePesos_
 *   normalizeInvoiceNumber ↔ _normalizeInvoiceNumber_
 *   invoiceNumberKey       ↔ _invoiceNumberKey_
 *   normalizeInvoice       ↔ _normalizeInvoice_
 * `tools/check-invoice-reader.cjs` compara los dos lados: cambiar uno sin el otro hace fallar `npm run verify`.
 */

export const INVOICE_MAX_PESOS = 500000000;
export const INVOICE_MIN_DATE = '2025-01-01';

export interface InvoiceInput {
  number?: unknown;
  date?: unknown;
  value?: unknown;
  iva?: unknown;
  taxes?: unknown;
  fee?: unknown;
  feeIva?: unknown;
  total?: unknown;
}

export interface InvoiceValue {
  number: string;
  date: string;
  value: number;
  iva: number;
  taxes: number;
  fee: number;
  feeIva: number;
  total: number;
  /** total − valor: lo que va en la columna de siempre (IVA y demás). */
  other: number;
}

/** Pesos enteros, o null si no se entiende. Vacío = 0. */
export function parseInvoicePesos(raw: unknown): number | null {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') return isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  const s = String(raw).replace(/[\s$]/g, '');
  if (s === '') return 0;
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (/^\d{1,3}(\.\d{3})+$/.test(s)) return parseInt(s.replace(/\./g, ''), 10);
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) return Math.round(Number(s.replace(/\./g, '').replace(',', '.')));
  return null;
}

/** El número como se guarda: mayúsculas y un solo espacio entre partes. */
export function normalizeInvoiceNumber(raw: unknown): string {
  return String(raw === null || raw === undefined ? '' : raw).toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Para comparar números de factura (repetidos): solo letras y números. «245-153345» = «245153345». */
export function invoiceNumberKey(raw: unknown): string {
  return normalizeInvoiceNumber(raw).replace(/\.0$/, '').replace(/[^0-9A-Z]/g, '');
}

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function fmt(n: number): string {
  return '$' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** La factura lista para guardar, o el primer error en palabras. `todayIso` = hoy en Bogotá (AAAA-MM-DD). */
export function normalizeInvoice(input: InvoiceInput, todayIso: string): { ok: boolean; value?: InvoiceValue; error?: string } {
  const number = normalizeInvoiceNumber(input.number);
  if (!number) return { ok: false, error: 'Escriba el número de la factura.' };
  if (number.length > 40 || !/[0-9]/.test(number) || !invoiceNumberKey(number)) {
    return { ok: false, error: 'El número de factura "' + number + '" no es válido.' };
  }
  const date = String(input.date === null || input.date === undefined ? '' : input.date).trim();
  if (!date) return { ok: false, error: 'Escriba la fecha de la factura ' + number + '.' };
  if (!validDate(date)) return { ok: false, error: 'La fecha de la factura ' + number + ' no es válida.' };
  if (date < INVOICE_MIN_DATE || date > todayIso) {
    return { ok: false, error: 'La fecha de la factura ' + number + ' no puede ser ' + (date > todayIso ? 'futura.' : 'anterior a 2025.') };
  }
  const fields: [keyof InvoiceInput, string][] = [
    ['value', 'el valor'], ['iva', 'el IVA'], ['taxes', 'las tasas e impuestos'], ['fee', 'el cargo de Aviatur'],
    ['feeIva', 'el IVA del cargo'], ['total', 'el total']
  ];
  const v: Record<string, number> = {};
  for (const [key, name] of fields) {
    const n = parseInvoicePesos(input[key]);
    if (n === null) return { ok: false, error: 'Escriba ' + name + ' de la factura ' + number + ' en pesos, sin centavos (por ejemplo 1.234.567).' };
    if (n > INVOICE_MAX_PESOS) return { ok: false, error: 'Revise ' + name + ' de la factura ' + number + ': ' + fmt(n) + ' es demasiado.' };
    v[key] = n;
  }
  if (v.total <= 0) return { ok: false, error: 'Escriba el total de la factura ' + number + '.' };
  const sum = v.value + v.iva + v.taxes + v.fee + v.feeIva;
  if (Math.abs(sum - v.total) > 1) {
    return { ok: false, error: 'Los valores de la factura ' + number + ' suman ' + fmt(sum) + ' y el total es ' + fmt(v.total) + '.' };
  }
  return {
    ok: true,
    value: { number, date, value: v.value, iva: v.iva, taxes: v.taxes, fee: v.fee, feeIva: v.feeIva, total: v.total, other: v.total - v.value }
  };
}
