
import React, { useState, useEffect } from 'react';
import { useWorkTask } from '../utils/workTime';
import { RequestStatus, TravelRequest } from '../types';
import { gasService } from '../services/gasService';
import { hasSavedReservation } from '../utils/changeWindow';
import { ReservationModal } from './ReservationModal';
import { formatToDDMMYYYY } from '../utils/dateUtils';
import { formatCop } from '../utils/money';
import { fareShort } from '../utils/fare';
import { TripChangeBox, tripChangeRows } from './TripChangeInfo';

interface ChangeRequestModalProps {
  request: TravelRequest;
  onClose: () => void;
  onSuccess: () => void;
}

type Step = 'initial' | 'confirmDeny' | 'parentDecision' | 'processing' | 'error';

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({ request, onClose, onSuccess }) => {
  // #A138: medición del uso (tiempo activo mientras esta pantalla está abierta).
  useWorkTask('revisar_cambio', request.requestId);
  // #A109: confirmar la reserva por partes de la original, en su propia ventana encima de esta.
  const [confirmingParent, setConfirmingParent] = useState(false);
  const [parentConfirmed, setParentConfirmed] = useState(false);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && !confirmingParent) onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, confirmingParent]);

  const [step, setStep] = useState<Step>('initial');
  const [reason, setReason] = useState('');
  const [parentAction, setParentAction] = useState<'keep' | 'anulate' | 'consult'>('keep');
  const [error, setError] = useState('');
  const isHotelOnly = request.requestMode === 'HOTEL_ONLY';
  // #A103: cambio pedido con «Cambiar mi viaje». Con el tiquete comprado, Laura ve lo que se compró
  // (datos y archivos de la original) y un mensaje listo para pedirle el cambio a la agencia.
  const info = request.tripChange && request.tripChange.v ? request.tripChange : null;
  const [parent, setParent] = useState<TravelRequest | null>(null);
  const [parentState, setParentState] = useState<'idle' | 'loading' | 'error' | 'ok'>('idle');
  const [copied, setCopied] = useState('');
  // #A109: la original se carga siempre: puede tener la reserva guardada por partes aunque el cambio diga «sin comprar».
  const loadParent = () => {
    if (!info) return;
    setParentState('loading');
    gasService.getRequestById(info.padre)
      .then(p => { setParent(p); setParentState(p ? 'ok' : 'error'); })
      .catch(() => setParentState('error'));
  };
  useEffect(() => { loadParent(); /* una vez al abrir */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const c = info?.compra;
  const parentPartial = hasSavedReservation(parent);
  const bought = !!info && (info.comprado || parentPartial || parent?.status === RequestStatus.RESERVED);
  const paidT = parent ? parent.purchasePaidTickets : c?.pagadoTiquetes;
  const paidH = parent ? parent.purchasePaidHotel : c?.pagadoHotel;
  const pnr = parent?.reservationNumber || c?.pnr || '';
  const airline = parent?.purchaseAirline || c?.aerolinea || '';
  const aviaturMsg = info
    ? `Buenos días. Solicitamos un cambio sobre la reserva ${pnr || '(sin PNR)'}${airline ? ' (' + airline + ')' : ''}, ` +
      `${request.passengers.length > 1 ? 'pasajeros' : 'pasajero'} ${request.passengers.map(p => p.name).join(', ')}, ` +
      `${isHotelOnly ? 'hospedaje en ' + request.destination : (info.campos.destination ? info.campos.destination.antes : request.destination) ? request.origin + ' – ' + (info.campos.destination ? info.campos.destination.antes : request.destination) : ''}.\n` +
      tripChangeRows(info).map(r => `- ${r[0]}: ${r[1]} → ${r[2]}`).join('\n') +
      `\nPor favor cotizar la penalidad y la diferencia de tarifa. Solicitud ${request.requestId} del Portal de Viajes Equitel.`
    : '';
  const copyMsg = () => {
    const done = () => { setCopied('Mensaje copiado.'); setTimeout(() => setCopied(''), 2500); };
    try { navigator.clipboard.writeText(aviaturMsg).then(done, () => setCopied('Selecciónelo y cópielo con Ctrl+C.')); }
    catch { setCopied('Selecciónelo y cópielo con Ctrl+C.'); }
  };
  const files = (parent?.supportData?.files || []);

  const handleStudy = async () => {
    setStep('processing');
    try {
      await gasService.processChangeDecision(request.requestId, 'study');
      onSuccess();
    } catch (e: any) {
      setError(e?.message || String(e));
      setStep('error');
    }
  };

  const handleDeny = async () => {
    if (!reason.trim()) {
      setError('Debe indicar un motivo para denegar el cambio.');
      return;
    }
    setStep('processing');
    try {
      await gasService.processChangeDecision(request.requestId, 'deny', { reason: reason.trim(), parentAction });
      onSuccess();
    } catch (e: any) {
      setError(e?.message || String(e));
      setStep('error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-amber-50">
          <div>
            <h2 className="text-lg font-bold text-amber-900 flex items-center gap-2">
              <span>🔄</span> Revisar Solicitud de Cambio
            </h2>
            <p className="text-xs text-amber-800 mt-0.5">
              {request.requestId}
              {request.relatedRequestId && (
                <> · reemplazaría a <strong>{request.relatedRequestId}</strong></>
              )}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {/* Resumen del cambio */}
          <div className="bg-gray-50 border border-gray-200 rounded-md p-4 text-sm">
            <div className="grid grid-cols-2 gap-y-2 gap-x-4">
              <div>
                <div className="text-xs uppercase text-gray-500 font-semibold">Solicitante</div>
                <div className="text-gray-900">{request.requesterEmail}</div>
              </div>
              <div>
                <div className="text-xs uppercase text-gray-500 font-semibold">
                  {isHotelOnly ? 'Ciudad de hospedaje' : 'Ruta'}
                </div>
                <div className="text-gray-900">
                  {isHotelOnly ? (
                    <>🏨 {request.destination}</>
                  ) : (
                    <>{request.origin} → {request.destination}</>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase text-gray-500 font-semibold">
                  {isHotelOnly ? 'Check-in' : 'Fecha ida'}
                </div>
                <div className="text-gray-900">{formatToDDMMYYYY(request.departureDate)}</div>
              </div>
              <div>
                <div className="text-xs uppercase text-gray-500 font-semibold">
                  {isHotelOnly ? 'Check-out' : 'Fecha regreso'}
                </div>
                <div className="text-gray-900">
                  {request.returnDate ? formatToDDMMYYYY(request.returnDate) : <span className="italic text-gray-400">—</span>}
                </div>
              </div>
            </div>
          </div>

          {/* #A103: qué cambia, motivo y lo que ya se compró */}
          {info && <TripChangeBox request={request} isAdmin />}
          {info && parentPartial && (
            <div className="bg-amber-50 border-l-4 border-amber-500 rounded-md p-3 text-sm text-amber-950 space-y-2" data-change-parent-partial>
              <p><strong>La reserva de {info.padre} se guardó por partes y no se ha confirmado.</strong> Lo que ya se compró cuenta: este cambio es de un tiquete comprado (penalidad, diferencia de tarifa y hotel) y la original no se anula.</p>
              <p className="text-xs">Antes de cotizar, confírmela con lo que se compró y lo que se pagó. Si el hotel no se alcanzó a reservar, marque «No se reservó hotel»: el hotel de las fechas nuevas va en el cambio. Al viajero no le llega correo.</p>
              <button type="button" onClick={() => setConfirmingParent(true)} className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded" data-confirm-parent-purchase>
                Confirmar lo que se compró de {info.padre}
              </button>
            </div>
          )}
          {info && parentConfirmed && !parentPartial && parent?.status === RequestStatus.RESERVED && (
            <div className="bg-green-50 border border-green-200 text-green-900 rounded-md p-3 text-sm" data-change-parent-confirmed>
              ✓ Quedó confirmada la reserva de {info.padre}. Ya puede aceptar el cambio: se cotiza como cambio de un tiquete comprado.
            </div>
          )}
          {info && bought && (
            <div className="border border-gray-200 rounded-md p-3 text-sm space-y-2 bg-gray-50" data-change-parent-purchase>
              <div className="font-bold text-gray-900">Lo que ya se compró ({info.padre})</div>
              {parentState === 'loading' && <div className="text-xs text-gray-500">Cargando la compra original…</div>}
              {parentState === 'error' && (
                <div className="text-xs text-red-700">No se pudo cargar la solicitud original. <button type="button" className="underline font-semibold" onClick={loadParent}>Reintentar</button></div>
              )}
              <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
                <dt className="text-gray-500">Reserva (PNR)</dt><dd className="font-mono font-semibold">{pnr || '—'}</dd>
                <dt className="text-gray-500">Aerolínea</dt><dd className="font-semibold">{airline || '—'}{(parent?.purchaseReturnAirline || c?.aerolineaRegreso) ? ` (regreso: ${parent?.purchaseReturnAirline || c?.aerolineaRegreso})` : ''}</dd>
                <dt className="text-gray-500">Canal</dt><dd className="font-semibold">{parent?.purchaseChannel || c?.canal || '—'}</dd>
                <dt className="text-gray-500">Tarifa</dt><dd className="font-semibold">{(parent?.fareType || c?.tarifa) ? fareShort(Number(parent?.fareType || c?.tarifa), airline) : '—'}{c?.maleta ? ', con maleta de bodega' : ''}</dd>
                {(parent?.purchaseHotelName || c?.hotel) && (<><dt className="text-gray-500">Hotel</dt><dd className="font-semibold">{parent?.purchaseHotelName || c?.hotel}</dd></>)}
                <dt className="text-gray-500">Valor pagado</dt>
                <dd className="font-semibold">
                  {typeof paidT === 'number' ? `Tiquetes $${formatCop(paidT)}` : 'Tiquetes —'}
                  {typeof paidH === 'number' ? ` · Hotel $${formatCop(paidH)}` : ''}
                  {info.comprado && !parentPartial && !info.parcial ? ` · Viaje: $${formatCop(Number(info.costoOriginal) || 0)} (${info.costoOriginalFuente === 'pagado' ? 'pagado' : 'cotizado'})` : ''}
                </dd>
                <dt className="text-gray-500">Tarjeta</dt><dd className="font-semibold">{parent?.creditCard || c?.tarjeta || '—'}</dd>
                <dt className="text-gray-500">Comprado el</dt><dd className="font-semibold">{(parent?.purchaseDate || c?.fechaCompra) ? formatToDDMMYYYY(parent?.purchaseDate || c?.fechaCompra) : '—'}</dd>
              </dl>
              {files.length > 0 && (
                <ul className="space-y-1">
                  {files.map(f => (
                    <li key={f.id || f.url} className="flex items-center justify-between gap-2 bg-white border border-gray-200 rounded px-2 py-1 text-xs">
                      <span className="min-w-0 break-all"><strong>{f.isReservation ? 'Reserva' : 'Soporte'}:</strong> {f.name}</span>
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline font-semibold shrink-0">Abrir</a>
                    </li>
                  ))}
                </ul>
              )}
              {parent?.supportData?.folderUrl && (
                <a href={parent.supportData.folderUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-xs text-blue-700 underline font-semibold">Abrir la carpeta de la solicitud original</a>
              )}
              <div>
                <div className="text-xs font-bold text-gray-700 mb-1">Mensaje para la agencia</div>
                <textarea readOnly value={aviaturMsg} rows={6} className="w-full text-xs font-mono border border-gray-300 rounded p-2 bg-white" data-aviatur-msg onFocus={e => e.currentTarget.select()} />
                <div className="flex items-center gap-2 mt-1">
                  <button type="button" onClick={copyMsg} className="px-3 py-1.5 text-xs font-bold bg-white border border-gray-300 rounded hover:bg-gray-100">Copiar mensaje</button>
                  {copied && <span className="text-xs text-green-700">{copied}</span>}
                </div>
              </div>
            </div>
          )}

          {/* Motivo del cambio */}
          {!info && request.changeReason && (
            <div className="bg-amber-50 border-l-4 border-amber-400 p-3 rounded">
              <div className="text-xs uppercase font-bold text-amber-900 mb-1">Motivo del cambio (del usuario)</div>
              <div className="text-sm text-amber-900 italic">"{request.changeReason}"</div>
            </div>
          )}

          {/* Aviso de costo extra */}
          {request.parentWasReserved && !info && (
            <div className="bg-red-50 border border-red-200 text-red-800 p-3 rounded text-sm">
              <strong>⚠️ Cambio con costo extra:</strong> la solicitud original ya estaba <strong>RESERVADA</strong>. Aceptar este cambio puede generar penalidades.
            </div>
          )}

          {/* Paso: inicial — elegir acción */}
          {step === 'initial' && (
            <div className="space-y-3 pt-2">
              <p className="text-sm text-gray-700">
                ¿Qué desea hacer con esta solicitud de cambio?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={handleStudy}
                  disabled={!!info && (parentPartial || parentState === 'loading')}
                  title={parentPartial ? 'Primero confirme lo que se compró de la original.' : undefined}
                  className="px-4 py-3 bg-green-600 hover:bg-green-700 text-white rounded-md font-bold text-sm flex flex-col items-center disabled:opacity-50 disabled:cursor-not-allowed"
                  data-change-study
                >
                  <span className="text-base">✅ {info ? 'ACEPTAR Y COTIZAR' : 'PASAR A ESTUDIO'}</span>
                  <span className="text-xs font-normal mt-1 opacity-90">{info ? (parentPartial ? 'Primero confirme lo que se compró' : bought ? 'Cargar las opciones del cambio' : 'Cotizar como solicitud nueva') : 'Aceptar y comenzar a gestionar'}</span>
                </button>
                <button
                  onClick={() => { setError(''); setStep('confirmDeny'); }}
                  className="px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-md font-bold text-sm flex flex-col items-center"
                >
                  <span className="text-base">❌ DENEGAR CAMBIO</span>
                  <span className="text-xs font-normal mt-1 opacity-90">Rechazar e indicar motivo</span>
                </button>
              </div>
              <p className="text-xs text-gray-500 italic pt-2">
                Nota: mientras esta solicitud de cambio está pendiente, los recordatorios de la solicitud original quedan pausados automáticamente.
              </p>
            </div>
          )}

          {/* Paso: confirmar denegación con motivo */}
          {step === 'confirmDeny' && (
            <div className="space-y-3 pt-2 border-t border-gray-200">
              <h3 className="text-sm font-bold text-red-700">Confirmar denegación</h3>
              <p className="text-xs text-gray-600">
                El cambio será rechazado y el solicitante recibirá un correo con el motivo que usted indique.
              </p>
              <label className="block">
                <span className="text-xs font-bold text-gray-700 uppercase">Motivo de la denegación *</span>
                <textarea
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  rows={3}
                  placeholder="Ej: No es viable; la solicitud original ya fue facturada; los tiempos no permiten gestionar el cambio..."
                  className="mt-1 block w-full text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-brand-red focus:border-brand-red"
                />
              </label>
              {error && <div className="text-xs text-red-600">{error}</div>}
              <div className="flex justify-between gap-2 pt-2">
                <button
                  onClick={() => { setError(''); setStep('initial'); }}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  ← Volver
                </button>
                <button
                  onClick={() => {
                    if (!reason.trim()) { setError('Debe indicar un motivo.'); return; }
                    setError('');
                    setStep('parentDecision');
                  }}
                  className="px-4 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-md"
                >
                  Continuar →
                </button>
              </div>
            </div>
          )}

          {/* Paso: decisión sobre la solicitud original */}
          {step === 'parentDecision' && (
            <div className="space-y-3 pt-2 border-t border-gray-200">
              <h3 className="text-sm font-bold text-gray-900">
                ¿Qué hacer con la solicitud original {request.relatedRequestId ? <code className="text-xs bg-gray-100 px-1">{request.relatedRequestId}</code> : ''}?
              </h3>
              <p className="text-xs text-gray-600">
                Al denegar el cambio, la solicitud original todavía existe. Elija si mantenerla activa (continuará su proceso normal) o anularla también.
              </p>
              <div className="space-y-2">
                <label className="flex items-start gap-3 p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
                  <input
                    type="radio"
                    name="parentAction"
                    value="keep"
                    checked={parentAction === 'keep'}
                    onChange={() => setParentAction('keep')}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-gray-900">Mantener activa la solicitud original</div>
                    <div className="text-xs text-gray-500">Los recordatorios y el flujo normal se reanudan. Use esta opción si el usuario aún necesita viajar según la solicitud inicial.</div>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
                  <input
                    type="radio"
                    name="parentAction"
                    value="anulate"
                    checked={parentAction === 'anulate'}
                    onChange={() => setParentAction('anulate')}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-gray-900">Anular también la solicitud original</div>
                    <div className="text-xs text-gray-500">El usuario recibirá un correo de anulación. Use esta opción si ni el cambio ni la original son viables.</div>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
                  <input
                    type="radio"
                    name="parentAction"
                    value="consult"
                    checked={parentAction === 'consult'}
                    onChange={() => setParentAction('consult')}
                    className="mt-1"
                  />
                  <div>
                    <div className="text-sm font-semibold text-gray-900">Consultar al usuario antes de decidir</div>
                    <div className="text-xs text-gray-500">Se le enviará un correo al solicitante con el motivo de la denegación y dos botones: <strong>Continuar</strong> o <strong>Anular</strong>. Mientras responde, la solicitud original queda pausada (sin recordatorios).</div>
                  </div>
                </label>
              </div>
              {error && <div className="text-xs text-red-600">{error}</div>}
              <div className="flex justify-between gap-2 pt-2">
                <button
                  onClick={() => { setError(''); setStep('confirmDeny'); }}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  ← Volver
                </button>
                <button
                  onClick={handleDeny}
                  className="px-4 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-md"
                >
                  Confirmar denegación
                </button>
              </div>
            </div>
          )}

          {/* Estado: procesando */}
          {step === 'processing' && (
            <div className="flex flex-col items-center justify-center py-8">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-brand-red mb-3"></div>
              <div className="text-sm text-gray-600">Procesando...</div>
            </div>
          )}

          {/* Estado: error */}
          {step === 'error' && (
            <div className="space-y-3 pt-2 border-t border-gray-200">
              <div className="bg-red-50 border border-red-200 text-red-800 p-3 rounded text-sm">
                <strong>Error:</strong> {error}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  Cerrar
                </button>
                <button
                  onClick={() => { setError(''); setStep('initial'); }}
                  className="px-4 py-2 text-sm font-medium text-white bg-gray-700 hover:bg-gray-800 rounded-md"
                >
                  Reintentar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {confirmingParent && parent && (
        <ReservationModal
          request={parent}
          forTripChange={request.requestId}
          onClose={() => setConfirmingParent(false)}
          onSuccess={() => { setConfirmingParent(false); setParentConfirmed(true); loadParent(); }}
        />
      )}
    </div>
  );
};
