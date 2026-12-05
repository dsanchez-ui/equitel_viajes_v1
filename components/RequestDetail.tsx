
import React, { useState, useRef, useEffect } from 'react';
import { useWorkTask } from '../utils/workTime';
import { TravelRequest, RequestStatus, Integrant, SupportFile, PassportStatus, PassengerAdminInfo, APPROVER_ROLE_LABELS } from '../types';
import { gasService } from '../services/gasService';
import { ReplacedBanner, TripChangeBox } from './TripChangeInfo';
import { ConfirmationDialog } from './ConfirmationDialog';
import { getDaysDiff, formatToDDMMYYYY, formatLongDateTime } from '../utils/dateUtils';
import { PassportUploadModal } from './PassportUploadModal';
import {
    BirthdatesLoadState, sanitizeCedula, RequestTripCorporateInfo, RequestPassengersHotelInfo, RequestComments, RequestOptionsGallery,
} from './RequestInfoSections';
import { hotelPurchaseLabel, purchaseAirlineLabel, purchaseChannelLabel } from '../utils/purchase';
import { fareBaggageLabel, fareShort } from '../utils/fare';
import { docTypeLabel, passengerDocType } from '../utils/document';
import { StageTimeline } from './StageTimeline';
import { CostEvidenceBox } from './CostEvidence';

interface RequestDetailProps {
    request: TravelRequest;
    integrantes: Integrant[];
    onClose: () => void;
    onRefresh?: () => void;
    onModify: (req: TravelRequest) => void;
    isAdmin?: boolean;
    canSkipApproval?: boolean;
    /** #A103: el servidor maneja «Cambiar mi viaje»: el botón abre el formulario corto (sin el aviso de costo, que ya trae). */
    tripChangeEnabled?: boolean;
}


type EffectiveStatus = 'APPROVED' | 'DENIED' | 'PENDING' | 'NA';

const ApprovalStatusRow = ({
    label,
    effectiveStatus,
    rawStatusString,
    naReason,
    comment
}: {
    label: string;
    effectiveStatus?: EffectiveStatus;
    rawStatusString?: string;
    naReason?: string;
    comment?: string;
}) => {
    // Extract date from the raw status string (format: "Sí_email_dd/m/yyyy hh:mm" or "Sí_email")
    const parts = rawStatusString ? rawStatusString.split('_') : [];
    const date = parts.length > 2 ? parts[2] : '';

    const renderBadge = () => {
        switch (effectiveStatus) {
            case 'APPROVED':
                return (
                    <div className="flex flex-col items-end">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-green-100 text-green-800">
                            ✅ APROBADO
                        </span>
                        {date && <span className="text-[10px] text-gray-400 mt-0.5">{date}</span>}
                    </div>
                );
            case 'DENIED':
                return (
                    <div className="flex flex-col items-end">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-red-100 text-red-800">
                            ❌ DENEGADO
                        </span>
                        {date && <span className="text-[10px] text-gray-400 mt-0.5">{date}</span>}
                    </div>
                );
            case 'NA':
                return (
                    <span
                        className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-400"
                        title={naReason || 'No aplica'}
                    >
                        🚫 NO APLICA
                    </span>
                );
            case 'PENDING':
            default:
                return (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700">
                        ⏳ PENDIENTE
                    </span>
                );
        }
    };

    return (
        <div className="flex justify-between items-start py-2 border-b border-gray-100 last:border-0 text-sm">
            <div className="flex flex-col flex-1 min-w-0 pr-3">
                <span className="text-gray-600 font-medium">{label}</span>
                {effectiveStatus === 'NA' && naReason && (
                    <span className="text-[11px] text-gray-400 italic mt-0.5">{naReason}</span>
                )}
                {comment && (
                    <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-1 mt-1 italic whitespace-pre-wrap break-words">
                        💬 "{comment}"
                    </span>
                )}
            </div>
            <div className="text-right flex-shrink-0">{renderBadge()}</div>
        </div>
    );
};

// ============================================================
// PASSPORT PANEL — solo para internacionales. Consulta canónico.
// ============================================================
interface PassportsPanelProps {
    passengers: { name: string; idNumber: string; email?: string; idType?: 'CC' | 'PASAPORTE' }[];
    requestId: string;
}

const PassportsPanel: React.FC<PassportsPanelProps> = ({ passengers, requestId }) => {
    const [statuses, setStatuses] = useState<Record<string, PassportStatus>>({});
    const [loading, setLoading] = useState<boolean>(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [modal, setModal] = useState<{ cedula: string; nombre: string; isReplace: boolean } | null>(null);

    const cedulasKey = passengers
        .map(p => sanitizeCedula(p.idNumber))
        .filter(c => c.length > 0)
        .join(',');

    useEffect(() => {
        const list = cedulasKey ? cedulasKey.split(',') : [];
        if (list.length === 0) {
            setStatuses({});
            return;
        }
        let cancelled = false;
        setLoading(true);
        setErrorMsg(null);
        // Pasamos requestId para que el backend desbloquee el fileUrl solo si
        // el actor tiene acceso a esta solicitud (es requester/pasajero/admin).
        gasService.getPassportStatus(list, requestId)
            .then(rows => {
                if (cancelled) return;
                const map: Record<string, PassportStatus> = {};
                rows.forEach(r => { map[r.cedula] = r; });
                setStatuses(map);
            })
            .catch(e => {
                if (cancelled) return;
                setErrorMsg(e?.message || 'No se pudo cargar el estado de pasaportes.');
            })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [cedulasKey, requestId]);

    const onUploadSuccess = (s: PassportStatus) => {
        setStatuses(prev => ({ ...prev, [s.cedula]: s }));
        setModal(null);
    };

    return (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3 border-b border-indigo-200 pb-2">
                <h4 className="text-xs font-bold text-indigo-800 uppercase tracking-wider">
                    📘 Pasaportes de pasajeros (Internacional)
                </h4>
                {loading && <span className="text-[11px] text-indigo-700 animate-pulse">Verificando…</span>}
            </div>
            <p className="text-[11px] text-indigo-700 italic mb-3 leading-relaxed">
                Cada pasaporte vive en su propia carpeta del Drive (en "Pasaportes Integrantes"),
                no en la carpeta de esta solicitud. Si está vencido o equivocado, cualquier
                persona vinculada a la solicitud puede subir uno nuevo desde aquí — el anterior
                queda archivado con sufijo <code>_OLD</code> en Drive (no se pierde).
            </p>
            {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 mb-3 rounded">
                    {errorMsg}
                </div>
            )}
            <div className="space-y-2">
                {passengers.map((p, idx) => {
                    const cedKey = sanitizeCedula(p.idNumber);
                    if (!cedKey) {
                        return (
                            <div key={`pp-${idx}`} className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-500">
                                {p.name || `Pasajero ${idx + 1}`} — sin documento
                            </div>
                        );
                    }
                    const status = statuses[cedKey];
                    const isReady = !!status?.hasPassport;
                    if (loading && !status) {
                        return (
                            <div key={`pp-${idx}`} className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-600 animate-pulse">
                                Verificando pasaporte de {p.name || `pasajero ${idx + 1}`}…
                            </div>
                        );
                    }
                    if (isReady) {
                        const fechaTxt = status?.uploadedAt ? formatToDDMMYYYY(status.uploadedAt.split('T')[0]) : '—';
                        return (
                            <div key={`pp-${idx}`} className="bg-white border border-indigo-100 rounded px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                                <div className="text-xs text-gray-800">
                                    <span className="font-bold">{p.name}</span>
                                    <span className="text-gray-500 font-mono"> — {docTypeLabel(passengerDocType(p))} {p.idNumber}</span>
                                    <span className="text-green-700"> · cargado el {fechaTxt}</span>
                                </div>
                                <div className="flex gap-2">
                                    {status?.fileUrl && (
                                        <a
                                            href={status.fileUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="bg-indigo-700 text-white text-[11px] uppercase font-bold px-3 py-1 rounded hover:bg-indigo-800"
                                        >
                                            Descargar
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setModal({ cedula: cedKey, nombre: p.name, isReplace: true })}
                                        className="text-[11px] uppercase font-bold text-indigo-700 underline hover:text-indigo-900"
                                    >
                                        Reemplazar
                                    </button>
                                </div>
                            </div>
                        );
                    }
                    return (
                        <div key={`pp-${idx}`} className="bg-red-50 border border-red-300 rounded px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                            <div className="text-xs text-red-800">
                                <span className="font-bold">{p.name}</span>
                                <span className="text-red-700 font-mono"> — {docTypeLabel(passengerDocType(p))} {p.idNumber} — sin pasaporte cargado</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModal({ cedula: cedKey, nombre: p.name, isReplace: false })}
                                className="bg-brand-red text-white text-[11px] uppercase font-bold px-3 py-1 rounded hover:bg-red-700"
                            >
                                Cargar pasaporte
                            </button>
                        </div>
                    );
                })}
            </div>
            {modal && (
                <PassportUploadModal
                    cedula={modal.cedula}
                    nombre={modal.nombre}
                    isReplace={modal.isReplace}
                    onClose={() => setModal(null)}
                    onSuccess={onUploadSuccess}
                />
            )}
        </div>
    );
};

export const RequestDetail = ({ request, integrantes, onClose, onRefresh, onModify, isAdmin = false, canSkipApproval = false, tripChangeEnabled = false }: RequestDetailProps) => {
  // #A138: medición del uso (tiempo activo mientras esta pantalla está abierta).
    useWorkTask(isAdmin ? 'revisar_solicitud' : (request.status === RequestStatus.PENDING_SELECTION ? 'elegir_opcion' : 'consultar_solicitud'), request.requestId);
    // Fecha de nacimiento y celular por pasajero (C2, #A74): solo administradores.
    // Con el backend actual llegan dentro de getRequestById, así que se muestran
    // al abrir el detalle sin otra llamada. Si no vienen (backend anterior, o
    // esa lectura falló en el servidor) se consultan aparte, como antes.
    const embeddedAdminInfo = isAdmin && Array.isArray(request.passengerAdminInfo) ? request.passengerAdminInfo : null;
    const [fetchedAdminInfo, setFetchedAdminInfo] = useState<PassengerAdminInfo[] | null>(null);
    const [adminInfoFetchState, setAdminInfoFetchState] = useState<BirthdatesLoadState>('idle');
    useEffect(() => {
        setFetchedAdminInfo(null);
        if (!isAdmin || !request.requestId || embeddedAdminInfo) {
            setAdminInfoFetchState('idle');
            return;
        }
        let cancelled = false;
        setAdminInfoFetchState('loading');
        gasService.getPassengerBirthdates(request.requestId)
            .then(rows => {
                if (cancelled) return;
                setFetchedAdminInfo(rows);
                setAdminInfoFetchState('ready');
            })
            .catch(() => { if (!cancelled) setAdminInfoFetchState('error'); });
        return () => { cancelled = true; };
    }, [isAdmin, request.requestId, embeddedAdminInfo]);
    const passengerInfoState: BirthdatesLoadState = embeddedAdminInfo ? 'ready' : adminInfoFetchState;
    const passengerInfoByCedula: Record<string, PassengerAdminInfo> = {};
    (embeddedAdminInfo || fetchedAdminInfo || []).forEach(r => { passengerInfoByCedula[r.cedula] = r; });

    const [loading, setLoading] = useState(false);
    const [userSelectionText, setUserSelectionText] = useState('');

    // Superadmin: saltar etapa de selección
    const [skipModalOpen, setSkipModalOpen] = useState(false);
    const [skipJustification, setSkipJustification] = useState('');
    const [skipLoading, setSkipLoading] = useState(false);
    // #A41: ref-based double-click guard. setState es async (hasta el próximo
    // render el botón no queda disabled visualmente), pero un segundo click
    // antes de ese render dispararía segunda llamada. Ref es síncrono.
    const skipSubmittingRef = useRef(false);
    // 'selection' = PENDIENTE_SELECCION → PENDIENTE_CONFIRMACION_COSTO (cualquier analista)
    // 'approval'  = PENDIENTE_APROBACION → APROBADO (solo superadmin)
    const [skipMode, setSkipMode] = useState<'selection' | 'approval'>('selection');

    // Admin: revertir PENDIENTE_CONFIRMACION_COSTO → PENDIENTE_SELECCION
    const [revertModalOpen, setRevertModalOpen] = useState(false);
    const [revertReason, setRevertReason] = useState('');
    const [revertNotify, setRevertNotify] = useState(true);
    const [revertLoading, setRevertLoading] = useState(false);
    const revertSubmittingRef = useRef(false);

    const [dialog, setDialog] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        type: 'ALERT' | 'CONFIRM' | 'SUCCESS';
        onConfirm: () => void;
        onCancel?: () => void;
    }>({
        isOpen: false,
        title: '',
        message: '',
        type: 'ALERT',
        onConfirm: () => { },
    });

    const closeDialog = () => setDialog(prev => ({ ...prev, isOpen: false }));

    // Determine Actions based on State
    const isSelectionPhase = request.status === RequestStatus.PENDING_SELECTION;
    const isCostPhase = request.status === RequestStatus.PENDING_CONFIRMACION_COSTO;
    // Allow edit if not processed/cancelled/rejected. RESERVED is now allowed but with warning.
    // Also block edits on a change request that is itself awaiting admin decision (limbo).
    const isEditable =
        request.status !== RequestStatus.PROCESSED &&
        request.status !== RequestStatus.CANCELLED &&
        request.status !== RequestStatus.REJECTED &&
        request.status !== RequestStatus.PENDING_CHANGE_APPROVAL &&
        // #A100: mientras espera al CFO no se piden cambios (se puede anular y pedir de nuevo).
        request.status !== RequestStatus.PENDING_POLICY_APPROVAL &&
        // #A103: la original «Cambiada» no se vuelve a cambiar: se cambia la solicitud que la reemplazó.
        !request.replacedBy;
    const isPolicyHold = request.status === RequestStatus.PENDING_POLICY_APPROVAL;
    // #A100: decisión del CFO guardada en la hoja ('Sí_correo_fecha' / 'No_…' / 'Vencida_…').
    const policyDecisionKind = /^s[ií]_/i.test(request.policyDecision || '') ? 'approved'
        : /^no_/i.test(request.policyDecision || '') ? 'denied'
        : /^vencida_/i.test(request.policyDecision || '') ? 'expired' : '';

    // Custom Status Display for User Peace of Mind
    const getDisplayStatus = (status: RequestStatus) => {
        if (status === RequestStatus.RESERVED) return 'TIQUETES COMPRADOS';
        if (status === RequestStatus.PENDING_POLICY_APPROVAL) return 'EN ESPERA DE APROBACIÓN POR POLÍTICA';
        return status.replace(/_/g, ' ');
    };

    const getStatusColor = (status: RequestStatus) => {
        if (status === RequestStatus.APPROVED) return 'bg-green-100 text-green-700';
        if (status === RequestStatus.RESERVED) return 'bg-blue-100 text-blue-800'; // Special color for bought
        if (status === RequestStatus.PROCESSED) return 'bg-gray-800 text-white';
        if (status === RequestStatus.PENDING_POLICY_APPROVAL) return 'bg-amber-100 text-amber-800';
        return 'bg-gray-100 text-gray-600';
    };

    // Defensa: filtrar nulls/undefined antes de iterar — un null en el array
    // (residuo de algún bug previo) crasheaba el render con "Cannot read type
    // of null" y el modal se veía en blanco. Ahora ignoramos entradas inválidas.
    const _validOptions = (request.analystOptions || []).filter((o): o is NonNullable<typeof o> => !!o && typeof o === 'object');
    // #A61: mostrar siempre en orden alfabético de letra (el array guarda orden
    // de subida, que tras ediciones puede quedar desordenado).
    const _byLetter = (a: { id?: string }, b: { id?: string }) => String(a.id || '').localeCompare(String(b.id || ''));
    const flightOptions = _validOptions.filter(o => o.type === 'FLIGHT').sort(_byLetter);
    const hotelOptions = _validOptions.filter(o => o.type === 'HOTEL').sort(_byLetter);

    // Archivos de reserva (PNRs / vouchers cargados por el analista). Pueden ser
    // varios — ej. tiquetes ida + vuelta + asistencia médica como PDFs separados.
    // El botón único usaba solo el primero (request.reservationUrl); ahora se
    // listan TODOS para que el usuario pueda recuperar cualquiera si pierde el
    // correo original.
    const _reservationFiles: SupportFile[] = (request.supportData?.files || [])
        .filter((f): f is SupportFile => !!f && f.isReservation === true && !!f.url);

    const handleUserSelectionSubmit = async () => {
        if (!userSelectionText.trim()) {
            alert("Por favor describa qué opción desea seleccionar.");
            return;
        }
        setLoading(true);
        try {
            await gasService.updateRequestStatus(request.requestId, RequestStatus.PENDING_CONFIRMACION_COSTO, {
                selectionDetails: userSelectionText
            });
            onSuccessAction("Selección enviada correctamente. El analista confirmará los costos.");
        } catch (e) {
            alert("Error: " + e);
            setLoading(false);
        }
    };

    const onSuccessAction = (msg: string) => {
        setDialog({
            isOpen: true,
            title: 'Exito',
            message: msg,
            type: 'SUCCESS',
            onConfirm: () => {
                closeDialog();
                if (onRefresh) onRefresh();
                onClose();
            }
        });
    };

    const handleSkipSubmit = async () => {
        // #A41: guard síncrono contra double-click. setState(setSkipLoading)
        // tarda en aplicar el disabled hasta el próximo render; si el usuario
        // clickea 2 veces muy rápido, el segundo click pasa. Ref lo bloquea.
        if (skipSubmittingRef.current) return;
        const trimmed = skipJustification.trim();
        if (trimmed.length < 10) {
            alert('La justificación es obligatoria y debe tener al menos 10 caracteres.');
            return;
        }
        skipSubmittingRef.current = true;
        setSkipLoading(true);
        try {
            if (skipMode === 'approval') {
                await gasService.skipApprovalStage(request.requestId, trimmed);
                setSkipModalOpen(false);
                setSkipJustification('');
                onSuccessAction('Etapa de aprobación saltada. La solicitud quedó APROBADA.');
            } else {
                await gasService.skipSelectionStage(request.requestId, trimmed);
                setSkipModalOpen(false);
                setSkipJustification('');
                onSuccessAction('Etapa de selección saltada. La solicitud avanzó a PENDIENTE DE CONFIRMACIÓN DE COSTOS.');
            }
        } catch (e: any) {
            alert('Error: ' + (e?.message || e));
            setSkipLoading(false);
        } finally {
            // Permitir reintento si hubo error; en el success path el modal
            // ya cerró así que este ref se resetea solo cuando se reabre.
            skipSubmittingRef.current = false;
        }
    };

    const handleRevertSubmit = async () => {
        if (revertSubmittingRef.current) return;
        const trimmed = revertReason.trim();
        if (trimmed.length < 10) {
            alert('La razón es obligatoria y debe tener al menos 10 caracteres.');
            return;
        }
        revertSubmittingRef.current = true;
        setRevertLoading(true);
        try {
            await gasService.revertToSelectionStage(request.requestId, trimmed, revertNotify);
            setRevertModalOpen(false);
            setRevertReason('');
            setRevertNotify(true);
            onSuccessAction(
                revertNotify
                    ? 'Solicitud revertida a PENDIENTE DE SELECCIÓN. Se reenvió el correo al usuario con las opciones cargadas.'
                    : 'Solicitud revertida a PENDIENTE DE SELECCIÓN. NO se notificó al usuario (debe avisarle por otro medio).'
            );
        } catch (e: any) {
            alert('Error: ' + (e?.message || e));
            setRevertLoading(false);
        } finally {
            revertSubmittingRef.current = false;
        }
    };

    const handleModifyClick = () => {
        // #A103: el formulario corto ya explica el costo del cambio de un tiquete comprado.
        if (tripChangeEnabled) { onModify(request); return; }
        if (request.status === RequestStatus.RESERVED) {
            setDialog({
                isOpen: true,
                title: '¡Advertencia de Costo Extra!',
                message: 'Esta solicitud ya tiene tiquetes comprados (RESERVADO).\n\nRealizar un cambio en esta etapa generará costos adicionales por penalidades y requerirá aprobaciones adicionales.\n\n¿Desea continuar?',
                type: 'CONFIRM',
                onConfirm: () => {
                    closeDialog();
                    onModify(request);
                },
                onCancel: closeDialog
            });
        } else {
            onModify(request);
        }
    };

    return (
        <>
            <ConfirmationDialog
                isOpen={dialog.isOpen}
                title={dialog.title}
                message={dialog.message}
                type={dialog.type}
                onConfirm={dialog.onConfirm}
                onCancel={dialog.onCancel}
            />

            {/* Modal de justificación para saltar etapa (selección o aprobación) */}
            {skipModalOpen && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
                        <h3 className="text-lg font-bold text-indigo-900 mb-2">
                            {skipMode === 'approval' ? '⏩ Saltar etapa de aprobación' : '⏩ Saltar etapa de selección'}
                        </h3>
                        <p className="text-sm text-gray-700 mb-3">
                            {skipMode === 'approval' ? (
                                <>La solicitud <strong>{request.requestId}</strong> pasará directamente a <strong>APROBADA</strong> sin enviar correos a los aprobadores. Úsalo solo si el viaje ya fue autorizado fuera del sistema. Queda registrado con tu correo y justificación.</>
                            ) : (
                                <>La solicitud <strong>{request.requestId}</strong> avanzará a <strong>PENDIENTE DE CONFIRMACIÓN DE COSTOS</strong> sin selección del usuario. Esta acción queda registrada con su correo y la justificación.</>
                            )}
                        </p>
                        <label className="block text-xs font-bold uppercase text-gray-600 mb-1 tracking-wide">
                            Justificación (mínimo 10 caracteres)
                        </label>
                        <textarea
                            className="w-full p-3 border border-gray-300 rounded focus:ring-2 focus:ring-indigo-500 text-gray-900"
                            rows={4}
                            placeholder="Ej: Tiquetes ya gestionados fuera del sistema el 2026-04-18 por compra urgente del área ejecutiva."
                            value={skipJustification}
                            onChange={(e) => setSkipJustification(e.target.value)}
                            disabled={skipLoading}
                        />
                        <div className="mt-1 text-xs text-gray-500">
                            {skipJustification.trim().length}/10 caracteres mínimos
                        </div>
                        <div className="mt-5 flex justify-end gap-2">
                            <button
                                onClick={() => { setSkipModalOpen(false); setSkipJustification(''); }}
                                disabled={skipLoading}
                                className="px-4 py-2 rounded border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 text-sm font-medium disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleSkipSubmit}
                                disabled={skipLoading || skipJustification.trim().length < 10}
                                className="px-4 py-2 rounded bg-indigo-600 text-white hover:bg-indigo-700 text-sm font-bold shadow disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {skipLoading ? 'Procesando...' : 'CONFIRMAR Y SALTAR'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal de revertir a PENDIENTE_SELECCION */}
            {revertModalOpen && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4">
                    <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6">
                        <h3 className="text-lg font-bold text-emerald-900 mb-2">↩️ Revertir a selección de usuario</h3>
                        <p className="text-sm text-gray-700 mb-3">
                            La solicitud <strong>{request.requestId}</strong> volverá al estado <strong>PENDIENTE DE SELECCIÓN</strong>.
                            Se borra el texto de selección actual; las opciones cargadas se conservan. Úsalo cuando avanzaste por error sin que el usuario eligiera.
                        </p>
                        <label className="block text-xs font-bold uppercase text-gray-600 mb-1 tracking-wide">
                            Razón (mínimo 10 caracteres)
                        </label>
                        <textarea
                            className="w-full p-3 border border-gray-300 rounded focus:ring-2 focus:ring-emerald-500 text-gray-900"
                            rows={3}
                            placeholder='Ej: Avancé sin querer marcando "no notificar"; el usuario sí debe seleccionar.'
                            value={revertReason}
                            onChange={(e) => setRevertReason(e.target.value)}
                            disabled={revertLoading}
                        />
                        <div className="mt-1 text-xs text-gray-500">
                            {revertReason.trim().length}/10 caracteres mínimos
                        </div>

                        <label className="mt-4 flex items-start gap-2 text-sm cursor-pointer">
                            <input
                                type="checkbox"
                                checked={revertNotify}
                                onChange={(e) => setRevertNotify(e.target.checked)}
                                disabled={revertLoading}
                                className="mt-1"
                            />
                            <span className="text-gray-700">
                                <strong>Reenviar correo al usuario</strong> con las opciones cargadas (recomendado).
                                {!revertNotify && (
                                    <span className="block text-xs text-amber-700 mt-1">
                                        ⚠️ Si lo desmarcas, el usuario NO sabrá que la solicitud volvió a su etapa. Debes avisarle manualmente.
                                    </span>
                                )}
                            </span>
                        </label>

                        <div className="mt-5 flex justify-end gap-2">
                            <button
                                onClick={() => { setRevertModalOpen(false); setRevertReason(''); setRevertNotify(true); }}
                                disabled={revertLoading}
                                className="px-4 py-2 rounded border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 text-sm font-medium disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleRevertSubmit}
                                disabled={revertLoading || revertReason.trim().length < 10}
                                className="px-4 py-2 rounded bg-emerald-600 text-white hover:bg-emerald-700 text-sm font-bold shadow disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {revertLoading ? 'Procesando...' : 'CONFIRMAR Y REVERTIR'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="fixed inset-0 z-[60] overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
                <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
                    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" onClick={onClose}></div>
                    <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>

                    <div className="relative inline-block align-bottom bg-white rounded-lg px-4 pt-5 pb-4 text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-4xl sm:w-full sm:p-6">
                        <div className="absolute top-0 right-0 pt-4 pr-4 z-10">
                            <button onClick={onClose} className="bg-white rounded-md text-gray-400 hover:text-gray-500 text-2xl font-bold leading-none px-2 focus:outline-none">✕</button>
                        </div>

                        <div className="w-full">
                            <div className="border-b border-gray-200 pb-4 mb-4">
                                <h3 className="text-xl leading-6 font-bold text-gray-900">
                                    Detalle Solicitud <span className="text-brand-red">{request.requestId}</span>
                                </h3>
                                {request.timestamp && (
                                    <div className="text-xs text-gray-500 mt-1" title="Fecha y hora de creación de la solicitud">
                                        Creada: <span className="font-medium text-gray-700">{formatLongDateTime(request.timestamp)}</span>
                                    </div>
                                )}
                                <div className={`mt-2 inline-flex px-3 py-1 text-xs font-bold rounded-full ${getStatusColor(request.status)}`}>
                                    {getDisplayStatus(request.status)}
                                </div>
                                {request.relatedRequestId && (
                                    <div className="mt-2 text-sm text-blue-600 font-medium">
                                        Vinculada a {request.relatedRequestId}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-6 max-h-[70vh] overflow-y-auto pr-2">

                                {/* #A121: semáforo de la solicitud: cuándo pasó por cada etapa, cuánto tomó y a quién le tocaba */}
                                {request.stages && <StageTimeline stages={request.stages} status={request.status} />}

                                {/* #A103: «Cambiar mi viaje»: la original cambiada y el detalle del cambio */}
                                <ReplacedBanner request={request} />
                                {request.tripChange && <TripChangeBox request={request} isAdmin={isAdmin} />}

                                {/* #A100: en espera de la aprobación del CFO por la política de anticipación */}
                                {isPolicyHold && (
                                    <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-md text-sm leading-relaxed">
                                        <strong className="block mb-1">⏳ En espera de aprobación</strong>
                                        Esta solicitud se pidió con menos anticipación de la que pide la política de viajes
                                        ({request.isInternational ? 30 : 8} días para viajes {request.isInternational ? 'internacionales' : 'nacionales'}).
                                        Antes de que el área de compras la gestione, debe aprobarla <strong>{request.policyApproverName || 'el CFO'}</strong>.
                                        Si la aprueba, le llegará un correo y sigue el proceso normal; si no la aprueba, o nadie responde en 7 días o antes de la fecha del viaje, queda denegada.
                                        {request.policyJustification && (
                                            <div className="mt-2 text-xs italic text-amber-800">Su justificación: "{request.policyJustification}"</div>
                                        )}
                                    </div>
                                )}
                                {!isPolicyHold && policyDecisionKind && (
                                    <div className={`px-4 py-2 rounded-md text-xs border ${policyDecisionKind === 'approved' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
                                        {policyDecisionKind === 'approved' && <>✅ Aprobada por excepción a la política de anticipación ({(request.policyDecision || '').split('_').slice(1).join(' · ')}).</>}
                                        {policyDecisionKind === 'denied' && <>❌ No se aprobó la excepción a la política de anticipación ({(request.policyDecision || '').split('_').slice(1).join(' · ')}).</>}
                                        {policyDecisionKind === 'expired' && <>❌ Nadie aprobó la excepción a la política de anticipación a tiempo: quedó denegada ({(request.policyDecision || '').split('_').slice(2).join(' ')}).</>}
                                        {request.policyJustification && <span className="block mt-1 italic">Justificación: "{request.policyJustification}"</span>}
                                    </div>
                                )}

                                {request.policyViolation && request.departureDate && (
                                    <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md text-sm text-center">
                                        <strong className="block mb-1">⚠️ SOLICITUD FUERA DE POLÍTICA DE ANTICIPACIÓN</strong>
                                        Esta solicitud se hizo <strong>{getDaysDiff(request.timestamp, request.departureDate)} días</strong> antes del vuelo. <br />
                                        Por ser {request.isInternational ? 'internacional' : 'nacional'}, debería haberse hecho con al menos <strong>{request.isInternational ? 30 : 8} días</strong> de anticipación.
                                    </div>
                                )}

                                {/* Banner prioritario (solo CEO/CDS): aviso que la solicitud puede haber sido gestionada por fuera del sistema */}
                                {(request.requesterIsCeo || request.requesterIsCds) && (request.status === 'PENDIENTE_SELECCION' || request.status === 'PENDIENTE_APROBACION') && (
                                    <div className="bg-blue-50 border border-blue-200 text-blue-800 px-4 py-3 rounded-md text-sm">
                                        <strong>ℹ️ Solicitante prioritario:</strong>{' '}
                                        {request.status === 'PENDIENTE_SELECCION'
                                            ? `Es posible que esta solicitud ya haya sido gestionada por el área de compras fuera del sistema. Si ya recibió los ${request.requestMode === 'HOTEL_ONLY' ? 'datos del hotel' : 'tiquetes'}, puede desestimar la selección. De lo contrario, proceda normalmente.`
                                            : 'Esta aprobación quedará registrada para trazabilidad. Si la compra ya se tramitó fuera del sistema, su aprobación confirma el proceso a posteriori.'}
                                    </div>
                                )}

                                {/* Banner INTERNACIONAL — se oculta si solicitante es CEO/CDS (su sola aprobación basta) */}
                                {request.isInternational && !request.requesterIsCeo && !request.requesterIsCds && (
                                    <div className="bg-blue-50 border border-blue-200 text-blue-800 px-4 py-3 rounded-md text-sm">
                                        <strong>🌍 VIAJE INTERNACIONAL:</strong> Requiere aprobación de Gerencia General, Gerencia de Cadena de Suministro y Aprobador de Área.
                                    </div>
                                )}

                                {/* Banner APROBACIÓN EXTRAORDINARIA — R10: solo para alto costo nacional (si es internacional, el banner INTERNACIONAL ya cubre quién aprueba) */}
                                {(request.cdsCostBase ?? (Number(request.totalCost) || 0)) > 1200000 && !request.requesterIsCeo && !request.requesterIsCds && !request.isInternational && (
                                    <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md text-sm">
                                        <strong>⚠️ APROBACIÓN EXTRAORDINARIA:</strong> {request.tripChange?.comprado ? 'El viaje con el cambio' : 'El costo total de esta solicitud'} (${Number(request.cdsCostBase ?? request.totalCost).toLocaleString('es-CO')}) excede el tope establecido ($1.200.000), por lo que requiere aprobación adicional de Dirección de Cadena de Suministro y Aprobador de Área.
                                    </div>
                                )}

                                {/* Banner PRESUPUESTO DE UNIDAD EXCEDIDO (2026-05-21) */}
                                {(request.budgetExceeded !== undefined ? request.budgetExceeded : request.requiresBudgetOverrunApproval) && (
                                    <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md text-sm">
                                        <strong>💰 PRESUPUESTO DE UNIDAD EXCEDIDO:</strong> Esta solicitud causa que la unidad de negocio <strong>{request.businessUnit}</strong> exceda su presupuesto del periodo. Requiere aprobación adicional de <strong>{request.budgetApproverName || 'el responsable de presupuesto'}</strong>.
                                    </div>
                                )}

                                {/* #A133: centro de costos de otra unidad */}
                                {request.otherUnitCharge && (
                                    <div className="bg-violet-50 border border-violet-200 text-violet-900 px-4 py-3 rounded-md text-sm">
                                        <strong>🏷️ CENTRO DE COSTOS DE OTRA UNIDAD:</strong> El viajero es de <strong>{request.travelerUnit}</strong> y el viaje se carga al centro de costos <strong>{request.costCenter}{request.costCenterName ? ` – ${request.costCenterName}` : ''}</strong>, de <strong>{request.businessUnit}</strong>: el costo cuenta en el presupuesto de esa unidad.
                                        {request.otherUnitApproverName ? <> Por eso también la aprueba <strong>{request.otherUnitApproverName}</strong>.</> : null}
                                    </div>
                                )}

                                {/* #A100: tarifa superior a la del manual → aprobación del CFO antes de comprar */}
                                {request.requiresFareApproval && (
                                    <div className="bg-orange-50 border border-orange-200 text-orange-900 px-4 py-3 rounded-md text-sm">
                                        <strong>🎫 TARIFA SUPERIOR A LA DEL MANUAL:</strong> Se confirmó la tarifa TIPO {request.fareType}{request.fareName ? ` (${request.fareName})` : ''} y el manual pide TIPO {request.fareRecommended || '—'} para este viaje. Requiere la aprobación de <strong>{request.budgetApproverName || 'el CFO'}</strong> antes de comprar.
                                    </div>
                                )}

                                <RequestTripCorporateInfo request={request} />

                                <RequestPassengersHotelInfo request={request} isAdmin={isAdmin}
                                    passengerInfoState={passengerInfoState} passengerInfoByCedula={passengerInfoByCedula} />

                                {/* --- PASSPORTS (solo internacional) ---
                                    Lee del storage canónico via getPassportStatus.
                                    El backend valida ownership por requestId y solo
                                    expone fileUrl si el actor es requester/pasajero/admin
                                    de ESTA solicitud — privacidad respetada. */}
                                {request.isInternational && (
                                  <PassportsPanel passengers={request.passengers} requestId={request.requestId} />
                                )}

                                <RequestComments request={request} />

                                {/* --- RESERVA PARCIAL (APROBADO con archivos guardados sin enviar) ---
                                    Solo admin: el usuario NO debe ver la reserva hasta que esté completa. */}
                                {isAdmin && request.status === RequestStatus.APPROVED && _reservationFiles.length > 0 && (
                                    <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 shadow-sm">
                                        <h4 className="text-sm font-bold text-orange-900 uppercase mb-2 flex items-center gap-2">
                                            <span>🗂️</span> Reserva parcial — pendiente completar
                                        </h4>
                                        <p className="text-xs text-orange-800 mb-3">
                                            Se guardaron {_reservationFiles.length} archivo(s) de reserva sin notificar al usuario. Falta completar el paquete y confirmar la reserva.
                                        </p>
                                        <div className="flex flex-col gap-2">
                                            {_reservationFiles.map((f, i) => (
                                                <a
                                                    key={f.id || i}
                                                    href={f.url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    title={f.name || `Archivo ${i + 1}`}
                                                    className="inline-flex items-center px-3 py-1.5 border border-orange-200 text-xs font-bold rounded-md text-orange-800 bg-white hover:bg-orange-100 max-w-full"
                                                >
                                                    <span className="truncate">📄 {f.name || `Archivo ${i + 1}`}</span>
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* --- RESERVATION INFO (NEW) --- */}
                                {(request.status === RequestStatus.RESERVED || request.status === RequestStatus.PROCESSED) && (
                                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 shadow-sm">
                                        <h4 className="text-sm font-bold text-blue-900 uppercase mb-3 flex items-center gap-2">
                                            <span>✈️</span> Confirmación de Reserva
                                        </h4>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                                            <div>
                                                <span className="block text-xs text-blue-500 mb-1">Número de Reserva (PNR)</span>
                                                <div className="text-xl font-mono font-bold text-gray-900 tracking-wider">
                                                    {request.reservationNumber || 'N/A'}
                                                </div>
                                            </div>
                                            <div className="md:text-right">
                                                {_reservationFiles.length === 0 ? (
                                                    <span className="text-sm text-gray-500 italic">Archivo no disponible</span>
                                                ) : _reservationFiles.length === 1 ? (
                                                    <a
                                                        href={_reservationFiles[0].url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-bold rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700"
                                                    >
                                                        📄 Descargar Tiquetes/Reserva
                                                    </a>
                                                ) : (
                                                    <div className="flex flex-col gap-2 md:items-end">
                                                        <span className="text-xs text-blue-700 font-semibold uppercase tracking-wide">
                                                            {_reservationFiles.length} archivos de reserva
                                                        </span>
                                                        {_reservationFiles.map((f, i) => (
                                                            <a
                                                                key={f.id || i}
                                                                href={f.url}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                title={f.name || `Archivo ${i + 1}`}
                                                                className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-bold rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 max-w-full"
                                                            >
                                                                <span className="truncate">📄 {f.name || `Descargar archivo ${i + 1}`}</span>
                                                            </a>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        {isAdmin && request.creditCard && (
                                            <div className="mt-3 pt-3 border-t border-blue-200">
                                                <span className="block text-xs text-blue-500 mb-1">Tarjeta de Crédito</span>
                                                <div className="text-sm font-mono font-bold text-gray-900 bg-white px-3 py-1.5 rounded border border-blue-100 inline-block">
                                                    💳 {request.creditCard}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                <RequestOptionsGallery flightOptions={flightOptions} hotelOptions={hotelOptions} />

                                {/* --- SECTION 3B: ADMIN — SALTAR SELECCIÓN --- */}
                                {isSelectionPhase && isAdmin && (
                                    <div className="bg-indigo-50 border-2 border-indigo-300 rounded-lg p-4 mt-6 shadow-sm">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="flex-1">
                                                <h4 className="text-sm font-bold text-indigo-900 mb-1">⏩ Saltar etapa de selección</h4>
                                                <p className="text-xs text-indigo-800 leading-relaxed">
                                                    Avanza la solicitud directamente a <strong>PENDIENTE DE CONFIRMACIÓN DE COSTOS</strong> sin esperar la selección del usuario.
                                                    Usar cuando el área ya gestionó la compra por fuera del sistema. Se registra en observaciones con su correo, timestamp y justificación. No se envía correo al usuario.
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => { setSkipJustification(''); setSkipMode('selection'); setSkipModalOpen(true); }}
                                                className="flex-shrink-0 bg-indigo-600 text-white px-4 py-2 rounded text-xs font-bold hover:bg-indigo-700 shadow whitespace-nowrap"
                                            >
                                                SALTAR SELECCIÓN
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* --- SECTION 3C: SALTAR APROBACIÓN (PENDIENTE_APROBACION) — solo con permiso (#A77) --- */}
                                {request.status === 'PENDIENTE_APROBACION' && canSkipApproval && (
                                    <div className="bg-amber-50 border-2 border-amber-400 rounded-lg p-4 mt-6 shadow-sm">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="flex-1">
                                                <h4 className="text-sm font-bold text-amber-900 mb-1">⏩ Saltar etapa de aprobación (permiso especial)</h4>
                                                <p className="text-xs text-amber-800 leading-relaxed">
                                                    Pasa la solicitud directamente a <strong>APROBADA</strong> sin enviar correos a CEO/CDS/área. Úsalo solo cuando el viaje ya fue autorizado por fuera del sistema (verbal, WhatsApp, correo). Queda registrada la justificación con tu correo y timestamp.
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => { setSkipJustification(''); setSkipMode('approval'); setSkipModalOpen(true); }}
                                                className="flex-shrink-0 bg-amber-600 text-white px-4 py-2 rounded text-xs font-bold hover:bg-amber-700 shadow whitespace-nowrap"
                                            >
                                                SALTAR APROBACIÓN
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* --- SECTION 4: USER SELECTION INPUT --- */}
                                {isSelectionPhase && (
                                    <div className="bg-yellow-50 p-6 rounded-lg border-2 border-yellow-200 mt-6 shadow-md">
                                        <h4 className="text-lg font-bold text-yellow-800 mb-2">✅ Realice su Selección</h4>
                                        <p className="text-sm text-yellow-700 mb-3">
                                            Revise las imágenes de arriba y escriba detalladamente cuál opción de vuelo {request.requiresHotel ? 'y hotel ' : ''}desea tomar.
                                        </p>

                                        {/* Recordatorio claro de incluir CATEGORÍA */}
                                        <div className="bg-amber-100 border border-amber-300 rounded p-3 mb-4 text-xs text-amber-900 leading-relaxed">
                                            <strong>⚠️ Importante:</strong> indique siempre la <strong>categoría</strong> que elige, no solo la letra de la opción.
                                            <ul className="mt-1 ml-4 list-disc">
                                                <li><strong>Vuelo:</strong> Económica, Economy Plus, Premium, Business...</li>
                                                {request.requiresHotel && <li><strong>Hotel:</strong> Estándar, Superior, Suite...</li>}
                                            </ul>
                                            <div className="mt-2 italic">
                                                Ej: "Opción A vuelo de ida en categoría Económica{request.returnDate ? ', Opción C vuelta en Economy Plus' : ''}{request.requiresHotel ? ', Opción B hotel habitación Estándar' : ''}."
                                            </div>
                                        </div>

                                        <label className="block text-xs font-bold uppercase text-yellow-800 mb-1 tracking-wide">
                                            Su selección (incluya categoría)
                                        </label>
                                        <textarea
                                            className="w-full p-3 border border-yellow-300 rounded focus:ring-2 focus:ring-yellow-500 text-gray-900 bg-white"
                                            rows={4}
                                            placeholder={`Ej: Opción A vuelo de ida en categoría Económica${request.returnDate ? ', Opción C vuelta Economy Plus' : ''}${request.requiresHotel ? ', Opción B hotel habitación Estándar' : ''}...`}
                                            value={userSelectionText}
                                            onChange={(e) => setUserSelectionText(e.target.value)}
                                        />
                                        <div className="mt-4 text-right">
                                            <button
                                                onClick={handleUserSelectionSubmit}
                                                disabled={loading}
                                                className="bg-yellow-600 text-white px-6 py-2 rounded font-bold hover:bg-yellow-700 shadow transition"
                                            >
                                                {loading ? 'Enviando...' : 'Confirmar Selección'}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* --- SECTION 5A: ADMIN — REVERTIR A SELECCIÓN (PENDIENTE_CONFIRMACION_COSTO) --- */}
                                {isCostPhase && isAdmin && _validOptions.length > 0 && (
                                    <div className="bg-emerald-50 border-2 border-emerald-300 rounded-lg p-4 mt-6 shadow-sm">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="flex-1">
                                                <h4 className="text-sm font-bold text-emerald-900 mb-1">↩️ Revertir a selección de usuario</h4>
                                                <p className="text-xs text-emerald-800 leading-relaxed">
                                                    Si avanzaste por error a esta etapa sin que el usuario haya seleccionado (por ejemplo desmarcando &ldquo;Enviar correo al usuario&rdquo; al cargar opciones), puedes devolver la solicitud a <strong>PENDIENTE DE SELECCIÓN</strong>. Las opciones cargadas se conservan; el texto de selección se borra. Opcionalmente reenvía el correo al usuario.
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => { setRevertReason(''); setRevertNotify(true); setRevertModalOpen(true); }}
                                                className="flex-shrink-0 bg-emerald-600 text-white px-4 py-2 rounded text-xs font-bold hover:bg-emerald-700 shadow whitespace-nowrap"
                                            >
                                                REVERTIR A SELECCIÓN
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* --- SECTION 5B: COST CONFIRMATION MESSAGE (USER ONLY) --- */}
                                {isCostPhase && !isAdmin && (
                                    <div className="bg-purple-50 p-6 rounded-lg border-2 border-purple-200 mt-6 shadow-sm">
                                        <h4 className="text-lg font-bold text-purple-900 mb-2">⏳ Confirmación de Costos</h4>
                                        <div className="bg-white p-4 rounded border border-purple-100">
                                            <p className="text-purple-800 font-medium text-sm">
                                                Hemos recibido su selección: <span className="italic">"{request.selectionDetails}"</span>
                                            </p>
                                            <div className="mt-3 text-sm text-gray-600">
                                                El área de compras está confirmando los costos finales con la agencia.
                                                <br />Una vez registrados, se enviará la solicitud a su jefe para aprobación.
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* --- DISPLAY SELECTION & COST IF PAST STAGES --- */}
                                {request.selectionDetails && !isSelectionPhase && (
                                    <div className="bg-white border border-gray-200 rounded p-4 mt-4">
                                        <h4 className="text-sm font-bold text-gray-500 uppercase border-b pb-2 mb-2">Resumen de Selección</h4>
                                        <div className="mb-2">
                                            <span className="block text-xs text-gray-400">Elección Usuario:</span>
                                            <p className="text-sm text-gray-800 italic">"{request.selectionDetails}"</p>
                                        </div>
                                        {(request.totalCost || 0) > 0 ? (
                                            <div className="grid grid-cols-3 gap-2 text-sm bg-gray-50 p-2 rounded">
                                                <div><span className="block text-xs text-gray-400">Tiquetes</span>${request.finalCostTickets?.toLocaleString('es-CO')}</div>
                                                <div><span className="block text-xs text-gray-400">Hotel</span>${request.finalCostHotel?.toLocaleString('es-CO')}</div>
                                                <div className="font-bold text-brand-red"><span className="block text-xs text-gray-400 font-normal">Total</span>${request.totalCost?.toLocaleString('es-CO')}</div>
                                            </div>
                                        ) : null}
                                        {/* #A82: aerolínea y canal de compra (solo administradores) */}
                                        {isAdmin && request.purchaseChannel && (
                                            <div className="mt-2 text-xs text-gray-600" data-purchase-summary>
                                                <span className="text-gray-400">Compra:</span>{' '}
                                                <strong>{request.purchaseAirline ? purchaseAirlineLabel(request.purchaseAirline, request.purchaseReturnAirline) + ' · ' : ''}{purchaseChannelLabel(request.purchaseChannel, request.requestMode === 'HOTEL_ONLY')}</strong>
                                            </div>
                                        )}
                                        {/* #A95: tarifa del tiquete y su equipaje según el manual. La ve también el
                                            viajero (le dice qué equipaje lleva); la recomendada y el motivo, solo los administradores. */}
                                        {request.fareType && request.requestMode !== 'HOTEL_ONLY' && (
                                            <div className="mt-1 text-xs text-gray-600" data-fare-summary>
                                                <span className="text-gray-400">Tarifa:</span>{' '}
                                                <strong>{fareShort(Number(request.fareType), request.purchaseAirline, request.purchaseReturnAirline)}</strong>
                                                <span className="text-gray-500"> ({fareBaggageLabel(Number(request.fareType), request.purchaseAirline, request.purchaseReturnAirline)})</span>
                                                {isAdmin && (request.fareJustification
                                                    ? <div className="mt-0.5" data-fare-exception>
                                                        <span className="text-gray-400">El manual recomienda TIPO {request.fareRecommended}. Motivo de esta tarifa:</span>{' '}
                                                        <em>"{request.fareJustification}"</em>
                                                      </div>
                                                    : request.fareRecommended ? <span className="text-gray-400"> · la recomendada por el manual</span> : null)}
                                            </div>
                                        )}
                                        {/* #A94: hotel reservado y su canal (solo administradores) */}
                                        {isAdmin && request.purchaseHotelChannel && (
                                            <div className="mt-1 text-xs text-gray-600" data-hotel-summary>
                                                <span className="text-gray-400">Hotel:</span>{' '}
                                                <strong>{hotelPurchaseLabel(request.purchaseHotelName || '', request.purchaseHotelChannel)}</strong>
                                            </div>
                                        )}
                                        {/* #A102: valor pagado al comprar (solo administradores) */}
                                        {isAdmin && (typeof request.purchasePaidTickets === 'number' || typeof request.purchasePaidHotel === 'number') && (
                                            <div className="mt-1 text-xs text-gray-600" data-paid-summary>
                                                <span className="text-gray-400">Valor pagado:</span>{' '}
                                                <strong>{[
                                                    typeof request.purchasePaidTickets === 'number' ? 'tiquetes $' + request.purchasePaidTickets.toLocaleString('es-CO') : '',
                                                    typeof request.purchasePaidHotel === 'number' ? 'hotel $' + request.purchasePaidHotel.toLocaleString('es-CO') : ''
                                                ].filter(Boolean).join(' · ')}</strong>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* #A128: cuándo se confirmó el costo y con qué soporte (viajero y administradores). */}
                                {request.costEvidence && (
                                    <CostEvidenceBox evidence={request.costEvidence} className="mt-3" />
                                )}

                                {/* APPROVAL STATUS SECTION (#A100: no aplica mientras espera al CFO por la política) */}
                                {!isPolicyHold && (
                                <section className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm mt-4">
                                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2 border-b border-gray-100 pb-2">
                                        Estado de Aprobaciones
                                    </h4>

                                    {/* Context banner: explain WHO needs to approve in special cases */}
                                    {request.requesterIsCeo && (
                                        <div className="mb-3 bg-blue-50 border border-blue-200 rounded-md p-2 text-xs text-blue-800">
                                            ℹ️ Como el solicitante es el <strong>CEO</strong>, su sola aprobación es suficiente. No se requiere aprobación de área ni del Director CDS.
                                        </div>
                                    )}
                                    {request.requesterIsCds && (
                                        <div className="mb-3 bg-blue-50 border border-blue-200 rounded-md p-2 text-xs text-blue-800">
                                            ℹ️ Como el solicitante es el <strong>Director CDS</strong>, su sola aprobación es suficiente. No se requiere aprobación de área ni del CEO.
                                        </div>
                                    )}
                                    {!request.requesterIsCeo && !request.requesterIsCds && (request.ceoIsAreaApprover || request.cdsIsAreaApprover) && (
                                        <div className="mb-3 bg-blue-50 border border-blue-200 rounded-md p-2 text-xs text-blue-800">
                                            ℹ️ El aprobador de área de esta solicitud es {request.ceoIsAreaApprover ? 'el CEO' : 'el Director CDS'}. Su click cubre tanto el rol de área como el ejecutivo.
                                        </div>
                                    )}

                                    <div className="flex flex-col">
                                        <ApprovalStatusRow
                                            label={`Aprobador de Área${request.approverName ? ` (${request.approverName})` : ''}`}
                                            effectiveStatus={request.effectiveApprovalArea}
                                            rawStatusString={request.approvalStatusArea}
                                            naReason={request.effectiveApprovalAreaReason}
                                            comment={request.approverComments?.find(c => c.role === 'NORMAL')?.comment}
                                        />
                                        <ApprovalStatusRow
                                            label="Gerencia General (CEO)"
                                            effectiveStatus={request.effectiveApprovalCeo}
                                            rawStatusString={request.approvalStatusCEO}
                                            naReason={request.effectiveApprovalCeoReason}
                                            comment={request.approverComments?.find(c => c.role === 'CEO')?.comment}
                                        />
                                        <ApprovalStatusRow
                                            label="Dirección Cadena Suministro"
                                            effectiveStatus={request.effectiveApprovalCds}
                                            rawStatusString={request.approvalStatusCDS}
                                            naReason={request.effectiveApprovalCdsReason}
                                            comment={request.approverComments?.find(c => c.role === 'CDS')?.comment}
                                        />
                                        {/* Solo aparece si la solicitud tiene flag de presupuesto excedido */}
                                        {request.requiresBudgetOverrunApproval && (
                                            <ApprovalStatusRow
                                                label={`${[
                                                    // #A100: presupuesto y tarifa; #A129: cambio pedido después del plazo. Un voto cubre todo.
                                                    (request.budgetExceeded || (!request.requiresFareApproval && !request.lateChangeNeedsCfo)) ? 'Presupuesto de Unidad' : '',
                                                    request.requiresFareApproval ? 'Tarifa superior al manual' : '',
                                                    request.lateChangeNeedsCfo ? 'Cambio después del plazo' : ''
                                                ].filter(Boolean).join(' · ')}${request.budgetApproverName ? ` (${request.budgetApproverName})` : ''}`}
                                                effectiveStatus={request.effectiveApprovalBudgetOverrun}
                                                rawStatusString={request.approvalStatusBudgetOverrun}
                                                naReason={request.effectiveApprovalBudgetOverrunReason}
                                                comment={request.approverComments?.find(c => c.role === 'BUDGET_OVERRUN')?.comment}
                                            />
                                        )}
                                        {/* #A133: centro de costos de otra unidad → vota también su responsable */}
                                        {request.requiresOtherUnitApproval && (
                                            <ApprovalStatusRow
                                                label={`Unidad del centro de costos · ${request.businessUnit}${request.otherUnitApproverName ? ` (${request.otherUnitApproverName})` : ''}`}
                                                effectiveStatus={request.effectiveApprovalOtherUnit}
                                                rawStatusString={request.approvalStatusOtherUnit}
                                                naReason={request.effectiveApprovalOtherUnitReason}
                                                comment={request.approverComments?.find(c => c.role === 'OTHER_UNIT')?.comment}
                                            />
                                        )}
                                    </div>

                                    {/* Comentarios cuyo rol no tiene fila visible (ej. BUDGET_OVERRUN
                                        cuando la exención por OT apagó esa fila) — no deben perderse. */}
                                    {(request.approverComments || [])
                                        .filter(c => !['NORMAL', 'CEO', 'CDS'].includes(c.role) &&
                                                     !(c.role === 'BUDGET_OVERRUN' && request.requiresBudgetOverrunApproval) &&
                                                     !(c.role === 'OTHER_UNIT' && request.requiresOtherUnitApproval))
                                        .map((c, i) => (
                                            <div key={`orphan-comment-${i}`} className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 italic whitespace-pre-wrap break-words">
                                                💬 <strong>{APPROVER_ROLE_LABELS[c.role] || c.role}:</strong> "{c.comment}"
                                            </div>
                                        ))}
                                </section>
                                )}

                            </div>
                        </div>

                        <div className="mt-5 sm:mt-6 border-t pt-4 flex justify-between items-center">
                            <div className="flex gap-2">
                                {/* MODIFY BUTTON */}
                                {isEditable && (
                                    <button
                                        type="button"
                                        className="inline-flex justify-center rounded-md border border-transparent shadow-sm px-4 py-2 bg-orange-600 text-base font-medium text-white hover:bg-orange-700 focus:outline-none sm:text-sm"
                                        onClick={handleModifyClick}
                                    >
                                        {/* #A103: el viajero ve el mismo nombre que el botón grande de su panel */}
                                        {tripChangeEnabled && !isAdmin ? '😕 Cambiar mi viaje' : 'Solicitar Cambio'}
                                    </button>
                                )}

                                {/* REPORT BUTTON — admin only, for RESERVED/PROCESSED */}
                                {isAdmin && (request.status === RequestStatus.RESERVED || request.status === RequestStatus.PROCESSED) && (
                                    <button
                                        type="button"
                                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 shadow-sm px-3 py-2 bg-indigo-50 text-xs font-bold text-indigo-700 hover:bg-indigo-100 focus:outline-none"
                                        onClick={async () => {
                                            try {
                                                setDialog({ isOpen: true, title: 'Generando...', message: 'Creando reporte PDF. Esto puede tardar unos segundos.', type: 'ALERT', onConfirm: () => {} });
                                                const pdfUrl = await gasService.generateReport(request.requestId);
                                                closeDialog();
                                                if (pdfUrl) window.open(pdfUrl, '_blank');
                                            } catch (err) {
                                                setDialog({ isOpen: true, title: 'Error', message: 'Error generando reporte: ' + err, type: 'ALERT', onConfirm: closeDialog });
                                            }
                                        }}
                                    >
                                        Generar Reporte PDF
                                    </button>
                                )}
                            </div>

                            <button
                                type="button"
                                className="inline-flex justify-center rounded-md border border-gray-300 shadow-sm px-4 py-2 bg-white text-base font-medium text-gray-700 hover:bg-gray-50 focus:outline-none sm:text-sm"
                                onClick={onClose}
                            >
                                Cerrar
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};
