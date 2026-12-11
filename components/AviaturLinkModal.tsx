import React, { useEffect, useMemo, useState } from 'react';
import { AviaturInbox, AviaturInboxFile, InvoiceRegister, InvoiceToLink, TravelRequest } from '../types';
import { gasService } from '../services/gasService';
import { normalizeInvoice } from '../utils/invoice';
import { formatCop } from '../utils/money';
import { todayIsoLocal } from '../utils/birthdate';
import { useWorkTask } from '../utils/workTime';
import { InboxItem, readInboxFile, rejectCandidate, proposeFor, toMatchRequests } from '../utils/aviaturInbox';
import { InvoiceFields, EMPTY_INVOICE_FIELDS, invoiceFieldsFrom, readSnapshot, InvoiceFieldsEditor } from './InvoiceFieldsEditor';

/**
 * #A144 — Facturas de la carpeta de Aviatur para una solicitud.
 *
 * Muestra las facturas que la plataforma cree que son de la solicitud (por la reserva: segura; por la cédula y las fechas:
 * probable, hay que confirmarla) con el enlace al PDF, lo que leyó y los campos para corregir. «No es de esta solicitud» la
 * quita; «Agregar otra de la carpeta» trae cualquiera de las que faltan por registrar. «Asociar y registrar» copia el PDF a los
 * soportes de la solicitud y registra las cifras (el servidor valida todo de nuevo). Nada se guarda antes (regla 7).
 */

interface Row {
  file: AviaturInboxFile;
  state: 'leyendo' | 'listo';
  item: InboxItem | null;
  /** 'reserva' | 'cedula' | 'manual' */
  via: string;
  detail: string;
  fields: InvoiceFields;
  include: boolean;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dmy = (iso?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${Number(m[3])}-${MESES[Number(m[2]) - 1]}-${m[1]}` : '';
};
const city = (s?: string) => String(s || '').split(',')[0].trim();

function rowFrom(item: InboxItem, via: string, detail: string): Row {
  const ok = !!item.reading?.ok;
  return {
    file: item.file, state: 'listo', item, via, detail,
    fields: item.reading ? invoiceFieldsFrom(item.reading) : { ...EMPTY_INVOICE_FIELDS },
    // Por la reserva y bien leída: marcada. Por la cédula y las fechas: el área de compras la tiene que marcar.
    include: ok && via === 'reserva',
  };
}

interface Props {
  request: TravelRequest;
  /** Las que la bandeja propone para esta solicitud. */
  initial: InboxItem[];
  /** La bandeja (para «Agregar otra»); si no viene, la ventana la pide. */
  inbox: AviaturInbox | null;
  allRequests: TravelRequest[];
  onClose: (changed: boolean) => void;
  onViewRequest?: (req: TravelRequest) => void;
}

export const AviaturLinkModal: React.FC<Props> = ({ request, initial, inbox: inboxProp, allRequests, onClose, onViewRequest }) => {
  useWorkTask('asociar_facturas', request.requestId);
  const [register, setRegister] = useState<InvoiceRegister | null>(null);
  const [inbox, setInbox] = useState<AviaturInbox | null>(inboxProp);
  const [rows, setRows] = useState<Row[]>(() => initial.map((it) => rowFrom(it, it.match.via, it.match.detail)));
  const [picker, setPicker] = useState(initial.length === 0);
  const [query, setQuery] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [done, setDone] = useState<{ n: number; number: string; total: number }[] | null>(null);
  const today = todayIsoLocal();
  const mreq = useMemo(() => toMatchRequests(allRequests.length ? allRequests : [request]), [allRequests, request]);

  useEffect(() => {
    let alive = true;
    gasService.getInvoiceRegister(request.requestId).then((r) => { if (alive) setRegister(r); })
      .catch((e) => { if (alive) setLoadError(e instanceof Error ? e.message : String(e)); });
    if (!inboxProp) {
      gasService.getAviaturInbox().then((x) => { if (alive) setInbox(x); })
        .catch((e) => { if (alive) setLoadError(e instanceof Error ? e.message : String(e)); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.requestId]);

  const setField = (id: string, key: keyof InvoiceFields, value: string) =>
    setRows((prev) => prev.map((r) => (r.file.id === id ? { ...r, fields: { ...r.fields, [key]: value } } : r)));
  const setInclude = (id: string, include: boolean) => setRows((prev) => prev.map((r) => (r.file.id === id ? { ...r, include } : r)));
  const removeRow = (r: Row) => {
    if (r.via !== 'manual') rejectCandidate(r.file.id, request.requestId);
    setRows((prev) => prev.filter((x) => x.file.id !== r.file.id));
  };

  const addFromFolder = async (file: AviaturInboxFile) => {
    if (rows.some((r) => r.file.id === file.id)) return;
    setRows((prev) => [...prev, { file, state: 'leyendo', item: null, via: 'manual', detail: 'Agregada por el área de compras', fields: { ...EMPTY_INVOICE_FIELDS }, include: false }]);
    const read = await readInboxFile(file);
    const match = proposeFor(read, mreq, file.id);
    const mine = match.candidates.length === 1 && match.candidates[0] === request.requestId;
    const item: InboxItem = { file, reading: read.reading, refs: read.refs, error: read.error, match };
    setRows((prev) => prev.map((r) => (r.file.id === file.id ? {
      ...rowFrom(item, mine ? match.via : 'manual', mine ? match.detail : (match.candidates.length ? 'La plataforma la proponía para ' + match.candidates.join(' o ') : 'Agregada por el área de compras')),
      include: !!read.reading?.ok,
    } : r)));
  };

  const checks = useMemo(() => rows.map((r) => normalizeInvoice(r.fields, today)), [rows, today]);
  const included = rows.filter((r) => r.include);
  const freeSlots = register ? register.slots.filter((s) => !s.filled).map((s) => s.n) : [];
  const slotFor = (id: string): number | null => {
    const k = included.findIndex((r) => r.file.id === id);
    return k > -1 && k < freeSlots.length ? freeSlots[k] : null;
  };
  const invalid = rows.some((r, i) => r.include && !checks[i].ok);
  const stillReading = rows.some((r) => r.state === 'leyendo');
  const tooMany = included.length > freeSlots.length;
  const canSave = !!register && register.canRegister && included.length > 0 && !invalid && !tooMany && !stillReading && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      const payload: InvoiceToLink[] = included.map((r) => ({
        folderFileId: r.file.id, ...r.fields, read: readSnapshot(r.item?.reading || null),
        match: { via: r.via, detail: r.detail },
      }));
      const res = await gasService.linkAviaturInvoices(request.requestId, payload);
      setDone(res.registered);
      setRegister(res.register);
    } catch (e) {
      setSaveError((e instanceof Error ? e.message : String(e)).replace(/^(Error:\s*)+/, ''));
    } finally {
      setSaving(false);
    }
  };

  const filled = register ? register.slots.filter((s) => s.filled) : [];
  const pax = (request.passengers || []).map((p) => p.name).filter(Boolean);
  const pickable = (inbox?.files || []).filter((f) => !rows.some((r) => r.file.id === f.id))
    .filter((f) => !query.trim() || (f.name + ' ' + (f.place || '')).toLowerCase().includes(query.trim().toLowerCase()));

  const badge = (r: Row) => {
    if (r.via === 'reserva') return <span className="text-[11px] font-semibold text-green-800 bg-green-50 border border-green-200 rounded px-1.5 py-0.5" data-link-via="reserva">✓ {r.detail}</span>;
    if (r.via === 'cedula') return <span className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5" data-link-via="cedula">{r.detail}: confirme que es de esta solicitud</span>;
    return <span className="text-[11px] font-semibold text-gray-700 bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5" data-link-via="manual">{r.detail}</span>;
  };

  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto" role="dialog" aria-modal="true" data-aviatur-link>
      <div className="flex items-start justify-center min-h-screen p-4">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75" onClick={() => !saving && onClose(!!done)}></div>
        <div className="relative bg-white rounded-lg shadow-xl w-full max-w-4xl p-5 sm:p-6 my-6">
          <button onClick={() => !saving && onClose(!!done)} className="absolute top-3 right-4 text-gray-400 hover:text-gray-600 text-2xl font-bold">✕</button>
          <h3 className="text-lg font-semibold text-gray-900">Facturas de la carpeta de Aviatur · {request.requestId}</h3>
          <p className="mt-1 text-sm text-gray-600">
            Abra cada factura, confirme que es de esta solicitud y revise las cifras. Al tocar <strong>Asociar y registrar</strong>, el PDF se copia
            a los soportes de la solicitud y las cifras quedan en la hoja: nada se guarda antes. La carpeta de Aviatur no se toca.
          </p>

          <div className="mt-4 bg-gray-50 border border-gray-200 rounded p-3 text-xs text-gray-700 grid sm:grid-cols-2 gap-x-6 gap-y-1" data-link-request>
            <div><span className="text-gray-500">Pasajero{pax.length === 1 ? '' : 's'}:</span> <strong>{pax.join(', ') || '—'}</strong></div>
            <div><span className="text-gray-500">Estado:</span> {request.status}</div>
            <div><span className="text-gray-500">Ruta:</span> {request.requestMode === 'HOTEL_ONLY' ? `🏨 ${city(request.destination)}` : `${city(request.origin)} → ${city(request.destination)}`}</div>
            <div><span className="text-gray-500">Fechas:</span> {dmy(request.departureDate)}{request.returnDate ? ' al ' + dmy(request.returnDate) : ''}</div>
            <div><span className="text-gray-500">No. reserva:</span> {request.reservationNumber || '—'}</div>
            <div><span className="text-gray-500">Cotizado:</span> {request.totalCost ? '$' + formatCop(request.totalCost) : '—'}{request.requiresHotel && request.hotelName ? ' · hotel ' + request.hotelName : ''}</div>
            {onViewRequest && (
              <div className="sm:col-span-2"><button type="button" onClick={() => onViewRequest(request)} className="text-brand-red font-semibold hover:underline">Ver la solicitud completa</button></div>
            )}
          </div>

          {loadError && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{loadError}</div>}
          {register && !register.canRegister && (
            <div className="mt-4 p-3 rounded bg-amber-50 border border-amber-200 text-sm text-amber-800">{register.reason}</div>
          )}
          {register && filled.length > 0 && (
            <div className="mt-4 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded p-3">
              <div className="font-semibold text-gray-700 mb-1">Ya registradas</div>
              {filled.map((s) => <div key={s.n}>Factura {s.n}: {s.number || 'sin número'} · ${formatCop(s.total)}</div>)}
            </div>
          )}
          {done && (
            <div className="mt-4 p-3 rounded bg-green-50 border border-green-200 text-sm text-green-800" data-link-done>
              ✓ Quedaron en {request.requestId}: {done.map((d) => 'factura ' + d.n + ' (' + d.number + ', $' + formatCop(d.total) + ')').join(' · ')}. El PDF quedó en sus soportes.
            </div>
          )}

          {!done && rows.length === 0 && !picker && (
            <div className="mt-6 text-center text-gray-500 text-sm">No quedan facturas propuestas para esta solicitud.</div>
          )}

          {!done && rows.map((r, i) => {
            const check = checks[i];
            const slot = slotFor(r.file.id);
            const reading = r.item?.reading || null;
            const refs = r.item?.refs || null;
            const message = r.item?.error ? 'No se pudo abrir el PDF (' + r.item.error + '). Puede escribir las cifras.' : (reading && !reading.ok ? reading.reason || '' : '');
            return (
              <div key={r.file.id} className={`mt-4 border rounded-lg p-4 ${r.include ? 'border-blue-300 bg-blue-50/30' : 'border-gray-200'}`} data-link-row={r.file.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-gray-800 truncate" title={r.file.name}>
                      📄 {r.file.name}
                      <a href={r.file.url} target="_blank" rel="noopener noreferrer" className="ml-2 text-xs font-semibold text-blue-600 hover:underline" data-link-open={r.file.id}>Abrir el PDF ↗</a>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      {r.file.place ? r.file.place + ' · ' : ''}
                      {refs && refs.passengers.length ? 'Pasajero: ' + refs.passengers.join(', ') : ''}
                      {refs && refs.stayFrom ? ' · estadía ' + dmy(refs.stayFrom) + ' al ' + dmy(refs.stayTo) : ''}
                    </div>
                    <div className="mt-1">{r.state === 'leyendo' ? <span className="text-xs text-gray-500">Leyendo…</span> : badge(r)}</div>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {r.state === 'listo' && reading?.ok && <span className="text-green-700 font-semibold">✓ Leída</span>}
                    {r.state === 'listo' && !reading?.ok && <span className="text-amber-700 font-semibold">Escribir o revisar</span>}
                    <label className="inline-flex items-center gap-1 font-semibold text-gray-700">
                      <input type="checkbox" checked={r.include} disabled={r.state === 'leyendo' || saving} onChange={(e) => setInclude(r.file.id, e.target.checked)} data-link-include={r.file.id} />
                      Es de esta solicitud: registrar{r.include && slot ? ' como factura ' + slot : ''}
                    </label>
                    <button type="button" onClick={() => removeRow(r)} disabled={saving} className="text-red-600 hover:text-red-800 underline" data-link-remove={r.file.id}>
                      {r.via === 'manual' ? 'Quitar' : 'No es de esta solicitud'}
                    </button>
                  </div>
                </div>
                {message && <p className="mt-2 text-xs text-amber-800">{message}</p>}
                <InvoiceFieldsEditor fields={r.fields} onChange={(k, v) => setField(r.file.id, k, v)} disabled={saving || r.state === 'leyendo'} />
                {r.include && !check.ok && <p className="mt-2 text-xs text-red-600" data-link-error>{check.error}</p>}
              </div>
            );
          })}

          {!done && (
            <div className="mt-4">
              {!picker ? (
                <button type="button" onClick={() => setPicker(true)} className="text-sm font-semibold text-indigo-700 hover:underline" data-link-picker-open>
                  ＋ Agregar otra factura de la carpeta
                </button>
              ) : (
                <div className="border border-indigo-200 rounded-lg p-3 bg-indigo-50/40" data-link-picker>
                  <div className="flex flex-wrap items-center gap-2 justify-between">
                    <div className="text-sm font-semibold text-gray-800">Facturas de la carpeta que faltan por registrar</div>
                    <div className="flex items-center gap-3 text-xs">
                      {inbox?.folderUrl && <a href={inbox.folderUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 font-semibold hover:underline">Abrir la carpeta ↗</a>}
                      <button type="button" onClick={() => setPicker(false)} className="text-gray-600 underline">Ocultar</button>
                    </div>
                  </div>
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por número, empresa o día…"
                    className="mt-2 w-full border rounded px-2 py-1 text-sm" data-link-picker-search />
                  {!inbox && !loadError && <p className="mt-2 text-xs text-gray-500">Buscando en la carpeta…</p>}
                  {inbox && !inbox.enabled && <p className="mt-2 text-xs text-amber-800">{inbox.reason}</p>}
                  {inbox && inbox.enabled && pickable.length === 0 && <p className="mt-2 text-xs text-gray-500">No hay más facturas sin registrar en la carpeta.</p>}
                  <ul className="mt-2 max-h-56 overflow-y-auto divide-y divide-indigo-100 bg-white border border-indigo-100 rounded">
                    {pickable.map((f) => (
                      <li key={f.id} className="flex items-center justify-between gap-2 px-2 py-1.5 text-xs">
                        <span className="truncate"><strong>{f.name}</strong> <span className="text-gray-500">· {f.place || ''} · {dmy(f.created)}</span></span>
                        <span className="flex items-center gap-2 flex-shrink-0">
                          <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">Abrir ↗</a>
                          <button type="button" onClick={() => addFromFolder(f)} className="px-2 py-0.5 rounded border border-indigo-300 bg-white font-semibold text-indigo-700 hover:bg-indigo-50" data-link-add={f.id}>Agregar</button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-gray-500">¿La tiene en su computador y no está en la carpeta? Súbala en «Soportes» como siempre y use «Validar valores».</p>
                </div>
              )}
            </div>
          )}

          {tooMany && <p className="mt-4 text-sm text-red-600">Solo quedan {freeSlots.length} espacios de factura libres en esta solicitud.</p>}
          {saveError && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700" data-link-save-error>{saveError}</div>}

          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={() => onClose(!!done)} disabled={saving} className="px-4 py-2 rounded border border-gray-300 bg-white text-sm text-gray-700 hover:bg-gray-50">
              {done ? 'Cerrar' : 'Cancelar'}
            </button>
            {!done && (
              <button type="button" onClick={save} disabled={!canSave} data-link-save
                className="px-4 py-2 rounded bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                {saving ? 'Asociando…' : 'Asociar y registrar ' + included.length + ' factura' + (included.length === 1 ? '' : 's')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
