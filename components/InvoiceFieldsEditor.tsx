import React from 'react';
import { InvoiceReading } from '../utils/invoiceReader';
import { formatCop } from '../utils/money';
import { parseInvoicePesos } from '../utils/invoice';
import { DateInput } from './DateInput';

/**
 * #A143/#A144 — Los campos de una factura (número, fecha, valor, IVA, tasas, cargo de Aviatur, su IVA y total), iguales en
 * «Validar valores» (facturas subidas a Soportes) y en «Facturas de la carpeta de Aviatur».
 */

export type InvoiceFields = { number: string; date: string; value: string; iva: string; taxes: string; fee: string; feeIva: string; total: string };

export const EMPTY_INVOICE_FIELDS: InvoiceFields = { number: '', date: '', value: '', iva: '', taxes: '', fee: '', feeIva: '', total: '' };

export function invoiceFieldsFrom(r: InvoiceReading): InvoiceFields {
  const money = (n: number | null) => (n === null || n === undefined ? '' : formatCop(n));
  const has = r.total !== null && r.lines.length > 0;
  return {
    number: r.number || '',
    date: r.date || '',
    value: has ? money(r.value) : '',
    iva: has ? money(r.iva) : '',
    taxes: has ? money(r.taxes) : '',
    fee: has ? money(r.fee) : '',
    feeIva: has ? money(r.feeIva) : '',
    total: money(r.total)
  };
}

/** Lo que propuso el lector, para la constancia (cuánto corrigió el área de compras). */
export function readSnapshot(r: InvoiceReading | null): Record<string, string | number | null> | null {
  return r && r.total !== null
    ? { number: r.number, date: r.date, value: r.value, iva: r.iva, taxes: r.taxes, fee: r.fee, feeIva: r.feeIva, total: r.total }
    : null;
}

const MONEY_FIELDS: { key: keyof InvoiceFields; label: string; hint?: string }[] = [
  { key: 'value', label: 'Valor', hint: 'Tarifa de la aerolínea o valor del hotel' },
  { key: 'iva', label: 'IVA' },
  { key: 'taxes', label: 'Tasas e impuestos', hint: 'Tasa aeroportuaria y otros' },
  { key: 'fee', label: 'Cargo de Aviatur' },
  { key: 'feeIva', label: 'IVA del cargo' },
  { key: 'total', label: 'Total de la factura' }
];

interface Props {
  fields: InvoiceFields;
  onChange: (key: keyof InvoiceFields, value: string) => void;
  disabled?: boolean;
}

export const InvoiceFieldsEditor: React.FC<Props> = ({ fields, onChange, disabled }) => {
  const total = parseInvoicePesos(fields.total);
  const value = parseInvoicePesos(fields.value);
  const other = total !== null && value !== null ? total - value : null;
  return (
    <>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
        <label className="text-xs text-gray-600">Número de factura
          <input className="mt-1 w-full border rounded px-2 py-1 text-sm" value={fields.number} onChange={e => onChange('number', e.target.value)} disabled={disabled} data-invoice-field="number" />
        </label>
        <div className="text-xs text-gray-600">Fecha
          <DateInput value={fields.date} onChange={iso => onChange('date', iso)} disabled={disabled} className="mt-1 w-full border rounded px-2 py-1 text-sm" />
        </div>
        {MONEY_FIELDS.map(m => (
          <label key={m.key} className="text-xs text-gray-600" title={m.hint}>{m.label}
            <input inputMode="numeric" className="mt-1 w-full border rounded px-2 py-1 text-sm text-right" value={fields[m.key]}
              onChange={e => onChange(m.key, e.target.value)} disabled={disabled} data-invoice-field={m.key} />
          </label>
        ))}
      </div>
      <div className="mt-2 text-xs text-gray-500">
        IVA y demás (columna de siempre): {other !== null && other >= 0 ? '$' + formatCop(other) : '—'}
      </div>
    </>
  );
};
