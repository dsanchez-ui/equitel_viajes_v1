import React, { useEffect, useMemo, useState } from 'react';
import { InvoiceRegister, InvoiceToRegister } from '../types';
import { gasService } from '../services/gasService';
import { readInvoicePdf, InvoiceReading } from '../utils/invoiceReader';
import { normalizeInvoice, parseInvoicePesos } from '../utils/invoice';
import { formatCop } from '../utils/money';
import { todayIsoLocal } from '../utils/birthdate';
import { useWorkTask } from '../utils/workTime';
import { DateInput } from './DateInput';

/**
 * #A143 — «Validar valores»: lee las facturas subidas a «Soportes» y el área de compras las registra.
 *
 * Por cada PDF sin registrar: la app lo lee (utils/invoiceReader.ts) y muestra lo leído, con cada concepto por separado
 * (decisión de David, 4-dic). Todo se puede corregir. Nada se guarda hasta «Registrar» (regla 7: una persona confirma).
 * Lo que no se pudo leer (otro proveedor, escaneado) queda para escribirlo aquí mismo. El servidor valida de nuevo.
 */

type Fields = { number: string; date: string; value: string; iva: string; taxes: string; fee: string; feeIva: string; total: string };

interface Row {
  fileId: string;
  name: string;
  state: 'leyendo' | 'listo' | 'error';
  reading: InvoiceReading | null;
  message: string;
  fields: Fields;
  include: boolean;
}

const EMPTY: Fields = { number: '', date: '', value: '', iva: '', taxes: '', fee: '', feeIva: '', total: '' };

function fieldsFrom(r: InvoiceReading): Fields {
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

const MONEY_FIELDS: { key: keyof Fields; label: string; hint?: string }[] = [
  { key: 'value', label: 'Valor', hint: 'Tarifa de la aerolínea o valor del hotel' },
  { key: 'iva', label: 'IVA' },
  { key: 'taxes', label: 'Tasas e impuestos', hint: 'Tasa aeroportuaria y otros' },
  { key: 'fee', label: 'Cargo de Aviatur' },
  { key: 'feeIva', label: 'IVA del cargo' },
  { key: 'total', label: 'Total de la factura' }
];

interface Props {
  requestId: string;
  onClose: (registered: boolean) => void;
}

export const InvoiceValidationModal: React.FC<Props> = ({ requestId, onClose }) => {
  useWorkTask('registrar_facturas', requestId);
  const [register, setRegister] = useState<InvoiceRegister | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [done, setDone] = useState<{ n: number; number: string; total: number }[] | null>(null);
  const today = todayIsoLocal();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const reg = await gasService.getInvoiceRegister(requestId);
        if (!alive) return;
        setRegister(reg);
        const pending = reg.files.filter(f => f.registeredSlot === null && (/pdf/i.test(f.mimeType) || /\.pdf$/i.test(f.name)));
        setRows(pending.map(f => ({ fileId: f.id, name: f.name, state: 'leyendo', reading: null, message: '', fields: { ...EMPTY }, include: false })));
        for (const f of pending) {
          let next: Partial<Row>;
          try {
            const bytes = await gasService.getInvoicePdf(requestId, f.id);
            const r = await readInvoicePdf(bytes);
            next = { state: 'listo', reading: r, fields: fieldsFrom(r), include: r.ok, message: r.ok ? '' : (r.reason || '') };
          } catch (e) {
            next = { state: 'error', message: 'No se pudo abrir el PDF (' + (e instanceof Error ? e.message : String(e)) + '). Puede escribir las cifras.', include: false };
          }
          if (!alive) return;
          setRows(prev => prev.map(row => (row.fileId === f.id ? { ...row, ...next } : row)));
        }
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { alive = false; };
  }, [requestId]);

  const setField = (fileId: string, key: keyof Fields, value: string) => {
    setRows(prev => prev.map(r => (r.fileId === fileId ? { ...r, fields: { ...r.fields, [key]: value } } : r)));
  };
  const setInclude = (fileId: string, include: boolean) => {
    setRows(prev => prev.map(r => (r.fileId === fileId ? { ...r, include } : r)));
  };

  const checks = useMemo(() => rows.map(r => normalizeInvoice(r.fields, today)), [rows, today]);
  const included = rows.filter(r => r.include);
  const freeSlots = register ? register.slots.filter(s => !s.filled).map(s => s.n) : [];
  const slotFor = (fileId: string): number | null => {
    const k = included.findIndex(r => r.fileId === fileId);
    return k > -1 && k < freeSlots.length ? freeSlots[k] : null;
  };
  const invalid = rows.some((r, i) => r.include && !checks[i].ok);
  const stillReading = rows.some(r => r.state === 'leyendo');
  const tooMany = included.length > freeSlots.length;
  const canSave = !!register && register.canRegister && included.length > 0 && !invalid && !tooMany && !stillReading && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      const payload: InvoiceToRegister[] = included.map(r => ({
        fileId: r.fileId,
        ...r.fields,
        read: r.reading && r.reading.total !== null
          ? { number: r.reading.number, date: r.reading.date, value: r.reading.value, iva: r.reading.iva, taxes: r.reading.taxes, fee: r.reading.fee, feeIva: r.reading.feeIva, total: r.reading.total }
          : null
      }));
      const res = await gasService.registerInvoices(requestId, payload);
      setDone(res.registered);
      setRegister(res.register);
    } catch (e) {
      setSaveError((e instanceof Error ? e.message : String(e)).replace(/^(Error:\s*)+/, ''));
    } finally {
      setSaving(false);
    }
  };

  const filled = register ? register.slots.filter(s => s.filled) : [];

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto" role="dialog" aria-modal="true" data-invoice-validation>
      <div className="flex items-start justify-center min-h-screen p-4">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75" onClick={() => !saving && onClose(!!done)}></div>
        <div className="relative bg-white rounded-lg shadow-xl w-full max-w-4xl p-5 sm:p-6 my-6">
          <button onClick={() => !saving && onClose(!!done)} className="absolute top-3 right-4 text-gray-400 hover:text-gray-600 text-2xl font-bold">✕</button>
          <h3 className="text-lg font-semibold text-gray-900">Validar valores de las facturas · {requestId}</h3>
          <p className="mt-1 text-sm text-gray-600">
            La plataforma leyó cada PDF. Revise las cifras, corrija lo que haga falta y toque <strong>Registrar</strong>: nada se guarda antes.
            Cada concepto va en su columna de la hoja; la de siempre («IVA y demás») queda como el total menos el valor.
          </p>

          {loadError && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{loadError}</div>}
          {!register && !loadError && <div className="mt-6 text-center text-gray-500 text-sm">Buscando las facturas…</div>}

          {register && !register.canRegister && (
            <div className="mt-4 p-3 rounded bg-amber-50 border border-amber-200 text-sm text-amber-800">{register.reason}</div>
          )}

          {register && filled.length > 0 && (
            <div className="mt-4 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded p-3" data-invoice-registered>
              <div className="font-semibold text-gray-700 mb-1">Ya registradas</div>
              {filled.map(s => (
                <div key={s.n}>Factura {s.n}: {s.number || 'sin número'} · ${formatCop(s.total)}</div>
              ))}
            </div>
          )}

          {done && (
            <div className="mt-4 p-3 rounded bg-green-50 border border-green-200 text-sm text-green-800" data-invoice-done>
              ✓ Quedaron registradas: {done.map(d => 'factura ' + d.n + ' (' + d.number + ', $' + formatCop(d.total) + ')').join(' · ')}.
            </div>
          )}

          {register && !done && rows.length === 0 && (
            <div className="mt-6 text-center text-gray-500 text-sm">No hay PDF de facturas sin registrar en esta solicitud.</div>
          )}

          {!done && rows.map((r, i) => {
            const check = checks[i];
            const slot = slotFor(r.fileId);
            const other = parseInvoicePesos(r.fields.total) !== null && parseInvoicePesos(r.fields.value) !== null
              ? (parseInvoicePesos(r.fields.total) as number) - (parseInvoicePesos(r.fields.value) as number) : null;
            return (
              <div key={r.fileId} className={`mt-4 border rounded-lg p-4 ${r.include ? 'border-blue-300 bg-blue-50/30' : 'border-gray-200'}`} data-invoice-row={r.fileId}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-medium text-gray-800 truncate max-w-[60%]" title={r.name}>📄 {r.name}</div>
                  <div className="flex items-center gap-3 text-xs">
                    {r.state === 'leyendo' && <span className="text-gray-500">Leyendo…</span>}
                    {r.state === 'listo' && r.reading?.ok && <span className="text-green-700 font-semibold">✓ Leída</span>}
                    {r.state !== 'leyendo' && !r.reading?.ok && <span className="text-amber-700 font-semibold">Escribir o revisar</span>}
                    <label className="inline-flex items-center gap-1 font-semibold text-gray-700">
                      <input type="checkbox" checked={r.include} disabled={r.state === 'leyendo' || saving} onChange={e => setInclude(r.fileId, e.target.checked)} data-invoice-include={r.fileId} />
                      Registrar{r.include && slot ? ' como factura ' + slot : ''}
                    </label>
                  </div>
                </div>
                {r.message && <p className="mt-2 text-xs text-amber-800">{r.message}</p>}
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="text-xs text-gray-600">Número de factura
                    <input className="mt-1 w-full border rounded px-2 py-1 text-sm" value={r.fields.number} onChange={e => setField(r.fileId, 'number', e.target.value)} disabled={saving} data-invoice-field="number" />
                  </label>
                  <div className="text-xs text-gray-600">Fecha
                    <DateInput value={r.fields.date} onChange={iso => setField(r.fileId, 'date', iso)} disabled={saving} className="mt-1 w-full border rounded px-2 py-1 text-sm" />
                  </div>
                  {MONEY_FIELDS.map(m => (
                    <label key={m.key} className="text-xs text-gray-600" title={m.hint}>{m.label}
                      <input inputMode="numeric" className="mt-1 w-full border rounded px-2 py-1 text-sm text-right" value={r.fields[m.key]}
                        onChange={e => setField(r.fileId, m.key, e.target.value)} disabled={saving} data-invoice-field={m.key} />
                    </label>
                  ))}
                </div>
                <div className="mt-2 text-xs text-gray-500">
                  IVA y demás (columna de siempre): {other !== null && other >= 0 ? '$' + formatCop(other) : '—'}
                </div>
                {r.include && !check.ok && <p className="mt-2 text-xs text-red-600" data-invoice-error>{check.error}</p>}
              </div>
            );
          })}

          {tooMany && <p className="mt-4 text-sm text-red-600">Solo quedan {freeSlots.length} espacios de factura libres en esta solicitud.</p>}
          {saveError && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700" data-invoice-save-error>{saveError}</div>}

          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={() => onClose(!!done)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 bg-white text-sm text-gray-700 hover:bg-gray-50">
              {done ? 'Cerrar' : 'Cancelar'}
            </button>
            {!done && (
              <button type="button" onClick={save} disabled={!canSave} data-invoice-save
                className="px-4 py-2 rounded bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Registrando…' : 'Registrar ' + included.length + ' factura' + (included.length === 1 ? '' : 's')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
