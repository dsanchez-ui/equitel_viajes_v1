
import React, { useState, useRef, useEffect } from 'react';
import { useWorkTask } from '../utils/workTime';
import { TravelRequest, SupportFile, RequestStatus, APPROVER_ROLE_LABELS } from '../types';
import { gasService } from '../services/gasService';
import { ConfirmationDialog } from './ConfirmationDialog';
import { HotelPurchaseFields, PAID_LABELS, PaidForm, PaidValueFields, PurchaseInfoFields } from './PurchaseInfoFields';
import { withParentPurchase } from './TripChangeInfo';
import { formatCop, normalizePaidValue } from '../utils/money';
import { FareFields } from './FareFields';
import { FareForm, fareFormFrom, fareRecommendation, fareShort, normalizeFare } from '../utils/fare';
import { HotelForm, PurchaseForm, checkHotelForm, checkPurchaseForm, hotelFormFrom, hotelPurchaseLabel, purchaseAirlineLabel, purchaseChannelLabel, purchaseFormFrom } from '../utils/purchase';
import { bogotaKeyFromMs } from '../utils/changeWindow';
import { DateInput } from './DateInput';

interface ReservationModalProps {
    request: TravelRequest;
    onClose: () => void;
    onSuccess: () => void;
    /** #A109: confirmar la reserva por partes de una original antes de cotizar su cambio (id del cambio). Sin correo al viajero. */
    forTripChange?: string;
}

export const ReservationModal = ({ request, onClose, onSuccess, forTripChange }: ReservationModalProps) => {
  // #A138: medición del uso (tiempo activo mientras esta pantalla está abierta).
    useWorkTask('registrar_reserva', request.requestId);
    // Modo AMEND (corrección) SOLO cuando la solicitud ya está RESERVADA. En
    // APROBADO — con o sin reserva parcial ya guardada — usamos el flujo nuevo:
    // "Guardar sin enviar" (draft, no notifica, queda APROBADO) + "Confirmar
    // reserva y enviar" (finalize → RESERVADO + correo del paquete completo).
    const isEditMode = request.status === RequestStatus.RESERVED;
    const isHotelOnly = request.requestMode === 'HOTEL_ONLY';

    const [loading, setLoading] = useState(false);

    // #A40: evita cerrar mientras hay upload/submit en curso. Sin guard, un
    // click-outside o × a mitad de executeSubmission puede dejar archivos
    // parciales en Drive sin referencia en SOPORTES (JSON).
    const handleClose = () => {
      if (loading) {
        if (!window.confirm('Hay una operación en curso. Cerrar ahora podría dejar archivos parciales. ¿Cerrar de todos modos?')) return;
      }
      onClose();
    };

    useEffect(() => {
      const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') handleClose(); };
      window.addEventListener('keydown', handler);
      return () => window.removeEventListener('keydown', handler);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loading]);

    // Prefill con lo que ya se haya guardado (incluye reservas parciales).
    // #A103: en un cambio de tiquete comprado arranca con el PNR y la tarjeta de la compra original.
    const [reservationNumber, setReservationNumber] = useState(withParentPurchase(request).reservationNumber || '');
    const [creditCard, setCreditCard] = useState(withParentPurchase(request).creditCard || '');
    const [creditCards, setCreditCards] = useState<{ value: string, label: string }[]>([]);
    const [loadingCards, setLoadingCards] = useState(true);
    // #A102: la fecha guardada (al corregir, o la de una reserva parcial); si no hay, la de hoy.
    // Antes siempre era la de hoy y corregir una reserva cambiaba la fecha de compra.
    // #A104: la de hoy en Bogotá. Con toISOString() era la de UTC: después de las 7 p. m. quedaba el día siguiente.
    const [purchaseDate, setPurchaseDate] = useState(() => request.purchaseDate || bogotaKeyFromMs(Date.now()));

    // New files selected locally (not yet uploaded)
    const [newFiles, setNewFiles] = useState<File[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Archivos de reserva ya en Drive: en RESERVADO son la reserva; en APROBADO
    // son los guardados como reserva parcial ("guardar sin enviar").
    const existingReservationFiles: SupportFile[] = (request.supportData?.files || []).filter(f => f.isReservation);
    const [filesToDelete, setFilesToDelete] = useState<Set<string>>(new Set());

    // Correction note (edit mode only)
    const [correctionNote, setCorrectionNote] = useState('');

    // #A82: aerolínea y canal con que se compró (precargados con lo previsto al
    // confirmar costos). Obligatorios al registrar la reserva; al corregirla, solo
    // si se escribe alguno.
    // #A85: aerolínea del regreso distinta, solo con regreso y si el servidor ya
    // la guarda (manda la clave purchaseReturnAirline).
    const [purchase, setPurchase] = useState<PurchaseForm>(() => purchaseFormFrom(withParentPurchase(request)));
    const [triedPurchase, setTriedPurchase] = useState(false);
    const serverHasReturnAirline = request.purchaseReturnAirline !== undefined;
    const canSplitReturn = !!request.returnDate && serverHasReturnAirline;

    // #A94 (pedido de Laura): hotel reservado y su canal, si la solicitud lleva
    // hospedaje y el servidor ya los guarda (manda la clave purchaseHotelChannel).
    // En solo hospedaje este bloque reemplaza al de compra: su canal es el del hotel.
    const showHotel = (!!request.requiresHotel || isHotelOnly) && request.purchaseHotelChannel !== undefined;
    const hotelReplacesPurchase = isHotelOnly && showHotel;
    const [initialHotel] = useState<HotelForm>(() => hotelFormFrom(request, isHotelOnly));
    const [hotel, setHotel] = useState<HotelForm>(initialHotel);
    const [triedHotel, setTriedHotel] = useState(false);
    const hotelCheck = checkHotelForm(hotel, isHotelOnly);
    const hotelChanged = JSON.stringify(hotel) !== JSON.stringify(initialHotel);

    const effectivePurchase = hotelReplacesPurchase ? { ...purchase, channel: hotel.channel } : purchase;
    const purchaseCheck = checkPurchaseForm(effectivePurchase, isHotelOnly, canSplitReturn);
    const purchaseTouched = hotelReplacesPurchase
        ? hotelChanged
        : !!(purchase.airline.trim() || purchase.channel.trim() || purchase.splitReturn);

    // #A95: tarifa del tiquete según el manual COM-P-02. Viene de lo registrado al
    // confirmar costos (o la recomendada). Obligatoria al registrar; al corregir, solo
    // si se cambió. Solo vuelos y si el servidor ya la guarda.
    const serverHasFare = !isHotelOnly && request.fareRecommended !== undefined;
    const fareRec = fareRecommendation(request);
    // Al corregir una reserva anterior a #A95 (sin tarifa registrada) no se precarga la recomendada:
    // así queda claro que no está registrada y cualquier elección cuenta como cambio.
    const [initialFare] = useState<FareForm>(() => (isEditMode && !request.fareType
        ? { option: '', justification: '' } : fareFormFrom(request, fareRec.option)));
    const [fare, setFare] = useState<FareForm>(initialFare);
    const [triedFare, setTriedFare] = useState(false);
    const fareAirline = purchaseCheck.ok ? purchaseCheck.airline : purchase.airline;
    const fareReturnAirline = purchaseCheck.ok ? purchaseCheck.returnAirline : (purchase.splitReturn ? purchase.returnAirline : '');
    const fareCheck = normalizeFare(fare.option, fare.justification, fareRec.option, fareAirline, fareReturnAirline);
    const fareChanged = JSON.stringify(fare) !== JSON.stringify(initialFare);
    // Si cambia la aerolínea de una tarifa ya registrada, su nombre (y si es excepción) puede cambiar:
    // se revisa y se guarda otra vez, como si se hubiera cambiado la tarifa.
    const fareAirlineChanged = purchaseCheck.ok && (purchaseCheck.airline !== (request.purchaseAirline || '')
        || (serverHasReturnAirline && purchaseCheck.returnAirline !== (request.purchaseReturnAirline || '')));
    const fareDirty = fareChanged || (fareAirlineChanged && !!request.fareType);

    // #A102 (David, 14-oct): valor pagado al comprar, opcional. Solo si el servidor ya lo guarda
    // (manda la clave purchasePaidTickets). Tiquetes en viajes con vuelo; hotel si se reservó.
    const serverHasPaid = request.purchasePaidTickets !== undefined;
    const showPaidTickets = serverHasPaid && !isHotelOnly;
    const showPaidHotel = serverHasPaid && showHotel && (isHotelOnly || !hotel.notBooked);
    const paidAsText = (v: number | '' | undefined) => (typeof v === 'number' ? formatCop(v) : '');
    const [paid, setPaid] = useState<PaidForm>(() => ({ tickets: paidAsText(request.purchasePaidTickets), hotel: paidAsText(request.purchasePaidHotel) }));
    const paidTicketsCheck = normalizePaidValue(paid.tickets, PAID_LABELS.tickets);
    const paidHotelCheck = normalizePaidValue(paid.hotel, PAID_LABELS.hotel);
    const paidError = (showPaidTickets && !paidTicketsCheck.ok && paidTicketsCheck.error) || (showPaidHotel && !paidHotelCheck.ok && paidHotelCheck.error) || '';
    const paidTicketsNeedsSave = showPaidTickets && paidTicketsCheck.ok && paidTicketsCheck.value !== (request.purchasePaidTickets ?? '');
    const paidHotelNeedsSave = showPaidHotel && paidHotelCheck.ok && paidHotelCheck.value !== (request.purchasePaidHotel ?? '');

    // #A102: al corregir, si solo cambió lo interno de la compra (aerolínea, canal, hotel, tarifa o valor
    // pagado) y nada de la reserva, se guarda sin «corregir la reserva»: el viajero no recibe un correo de
    // corrección por un dato que no ve. Con un servidor anterior (sin purchaseDate) se corrige como antes.
    const reservationChanged = !isEditMode || request.purchaseDate === undefined
        || reservationNumber.trim() !== String(request.reservationNumber || '').trim()
        || creditCard !== (request.creditCard || '')
        || purchaseDate !== request.purchaseDate
        || filesToDelete.size > 0 || newFiles.length > 0 || !!correctionNote.trim();

    /**
     * Guarda aerolínea, canal, hotel y tarifa si cambiaron. Con un backend anterior (que no
     * conoce la acción) sigue sin guardarlos y devuelve una nota; otro error se lanza.
     * draft: «Guardar sin enviar», donde la tarifa puede quedar para después.
     */
    const purchaseInfoToSave = (draft = false) => {
        const purchaseChanged = purchaseCheck.ok && !(purchaseCheck.airline === (request.purchaseAirline || '')
            && purchaseCheck.channel === (request.purchaseChannel || '')
            && (!serverHasReturnAirline || purchaseCheck.returnAirline === (request.purchaseReturnAirline || '')));
        const hotelNeedsSave = showHotel && hotelCheck.ok && !(hotelCheck.hotelName === (request.purchaseHotelName || '')
            && hotelCheck.hotelChannel === (request.purchaseHotelChannel || ''));
        // La tarifa se guarda si Laura la cambió, si cambió la aerolínea de una ya registrada (su nombre)
        // o, al registrar la reserva, si aún no estaba (allí es obligatoria y va en la confirmación).
        // Al corregir o en un borrador, la precargada que nadie tocó no se guarda.
        const fareNeedsSave = serverHasFare && fareCheck.ok && (fareDirty
            || (!isEditMode && !draft && !request.fareType));
        if (!purchaseChanged && !hotelNeedsSave && !fareNeedsSave && !paidTicketsNeedsSave && !paidHotelNeedsSave) return null;
        const info: { airline?: string; channel?: string; returnAirline?: string; hotelName?: string; hotelChannel?: string; fareOption?: string; fareJustification?: string; paidTickets?: string; paidHotel?: string } = {};
        if (purchaseChanged) {
            info.airline = purchaseCheck.airline;
            info.channel = purchaseCheck.channel;
            if (serverHasReturnAirline) info.returnAirline = purchaseCheck.returnAirline;
        }
        if (hotelNeedsSave) {
            info.hotelName = hotelCheck.hotelName;
            info.hotelChannel = hotelCheck.hotelChannel;
        }
        if (fareNeedsSave) {
            info.fareOption = String(fareCheck.option);
            info.fareJustification = fareCheck.justification;
        }
        // '' borra un valor guardado que Laura dejó vacío al corregir.
        if (paidTicketsNeedsSave) info.paidTickets = String(paidTicketsCheck.value);
        if (paidHotelNeedsSave) info.paidHotel = String(paidHotelCheck.value);
        return info;
    };

    const savePurchaseInfoIfNeeded = async (draft = false): Promise<string> => {
        const info = purchaseInfoToSave(draft);
        if (!info) return '';
        try {
            await gasService.setPurchaseInfo(request.requestId, info);
            return '';
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            if (/Acción desconocida/i.test(msg)) {
                return '\n\nNota: la aerolínea y el canal no se guardaron porque falta publicar la nueva versión del servidor.';
            }
            throw new Error('No se pudo guardar la compra (aerolínea, canal, hotel, tarifa o valor pagado): ' + msg);
        }
    };

    // R8: Controla si se envía el correo automático al usuario. Default: sí.
    // Solo aplica en modo NEW (en edit siempre se envía correo de corrección).
    // #A109: al confirmar lo comprado antes de un cambio, no: el viajero ya pidió otras fechas.
    const [sendUserNotification, setSendUserNotification] = useState(!forTripChange);

    const [dialog, setDialog] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        type: 'ALERT' | 'CONFIRM' | 'SUCCESS';
        onConfirm: () => void;
        onCancel?: () => void;
    }>({ isOpen: false, title: '', message: '', type: 'ALERT', onConfirm: () => { } });

    const closeDialog = () => setDialog(prev => ({ ...prev, isOpen: false }));

    useEffect(() => {
        const loadCards = async () => {
            try {
                const cards = await gasService.getCreditCards();
                setCreditCards(cards);
            } catch (e) {
                console.error('Error loading credit cards:', e);
                // Antes silenciábamos: el dropdown de tarjetas aparecía vacío y
                // el analista no podía registrar la reserva sin saber por qué.
                alert(
                    'No se pudieron cargar las tarjetas de crédito.\n\n' +
                    'Cierre este modal, recargue la página (Ctrl+Shift+R) y vuelva a intentar. ' +
                    'Si el problema persiste, contacte al administrador.'
                );
            } finally {
                setLoadingCards(false);
            }
        };
        loadCards();
    }, []);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const incoming: File[] = Array.from(e.target.files);
            setNewFiles((prev: File[]) => {
                const merged: File[] = [...prev];
                incoming.forEach((nf: File) => {
                    if (!merged.some((f: File) => f.name === nf.name && f.size === nf.size)) merged.push(nf);
                });
                const totalFiles = merged.length + existingReservationFiles.length - filesToDelete.size;
                if (totalFiles > 10) {
                    setDialog({
                        isOpen: true,
                        title: 'Demasiados archivos',
                        message: 'Máximo 10 archivos de reserva en total.',
                        type: 'ALERT',
                        onConfirm: closeDialog
                    });
                    return prev;
                }
                return merged;
            });
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const removeNewFile = (idx: number) => {
        setNewFiles(prev => prev.filter((_, i) => i !== idx));
    };

    const toggleDeleteExisting = (fileId: string) => {
        setFilesToDelete(prev => {
            const next = new Set(prev);
            if (next.has(fileId)) next.delete(fileId);
            else next.add(fileId);
            return next;
        });
    };

    const readFileAsBase64 = (f: File): Promise<string> => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = reader.result as string;
            resolve(result.split(',')[1]);
        };
        reader.onerror = () => reject(new Error('No se pudo leer ' + f.name));
        reader.readAsDataURL(f);
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reservationNumber.trim()) {
            setDialog({
                isOpen: true,
                title: 'Campo Requerido',
                message: isHotelOnly ? 'Debe ingresar el número de confirmación.' : 'Debe ingresar el número de reserva (PNR).',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        if (!creditCard) {
            setDialog({
                isOpen: true,
                title: 'Campo Requerido',
                message: 'Debe seleccionar la tarjeta de crédito.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        // #A94: el hotel, obligatorio al registrar si la solicitud lleva hospedaje
        // (o marcar «No se reservó hotel»); al corregir, solo si se cambió.
        if (showHotel) {
            setTriedHotel(true);
            if ((!isEditMode || hotelChanged) && !hotelCheck.ok) {
                setDialog({
                    isOpen: true,
                    title: 'Campo Requerido',
                    message: hotelCheck.error || 'Revise el hotel y su canal de compra.',
                    type: 'ALERT',
                    onConfirm: closeDialog
                });
                return;
            }
        }
        // #A95: la tarifa, obligatoria al registrar; al corregir, solo si se cambió.
        if (serverHasFare) {
            setTriedFare(true);
            if ((!isEditMode || fareDirty) && !fareCheck.ok) {
                setDialog({
                    isOpen: true,
                    title: 'Campo Requerido',
                    message: fareCheck.error || 'Revise la tarifa del tiquete.',
                    type: 'ALERT',
                    onConfirm: closeDialog
                });
                return;
            }
        }
        // #A102: el valor pagado es opcional, pero si se escribió debe ser un valor en pesos.
        if (paidError) {
            setDialog({
                isOpen: true,
                title: 'Revise el valor pagado',
                message: paidError,
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        // #A82: obligatorio al registrar; al corregir, solo si se escribió algo.
        setTriedPurchase(true);
        if ((!isEditMode || purchaseTouched) && !purchaseCheck.ok) {
            setDialog({
                isOpen: true,
                title: 'Campo Requerido',
                message: purchaseCheck.error || 'Revise la aerolínea y el canal de compra.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }

        // In new mode, must have at least one file
        // In edit mode, must have at least one file remaining (existing not deleted + new)
        const remainingExisting = existingReservationFiles.filter(f => !filesToDelete.has(f.id)).length;
        const totalAfter = remainingExisting + newFiles.length;
        if (totalAfter === 0) {
            setDialog({
                isOpen: true,
                title: 'Archivo Requerido',
                message: 'Debe quedar al menos un archivo de confirmación de la reserva.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }

        // R8: si se desmarcó "Enviar correo", primero exigir confirmación
        // explícita con advertencia antes de siquiera llegar al confirm normal.
        // Esto evita olvidos accidentales (la reserva queda sin notificar).
        if (!isEditMode && !sendUserNotification && !forTripChange) {
            setDialog({
                isOpen: true,
                title: '⚠️ El usuario NO recibirá correo automático',
                message: 'Desmarcaste "Enviar correo al usuario". El sistema NO le enviará el PNR ni el soporte a su correo.\n\n⚠️ Si NO ha enviado el PNR por otro medio (WhatsApp, correo manual, etc.), HÁGALO AHORA antes de registrar la reserva.\n\nLa acción quedará registrada en observaciones. ¿Continuar sin notificar al usuario?',
                type: 'CONFIRM',
                onConfirm: () => {
                    closeDialog();
                    promptFinalConfirm();
                },
                onCancel: closeDialog
            });
            return;
        }

        promptFinalConfirm();
    };

    const promptFinalConfirm = () => {
        const deleteCount = filesToDelete.size;
        const buyText = [
            purchaseCheck.ok && !hotelReplacesPurchase
                ? (purchaseCheck.airline ? purchaseAirlineLabel(purchaseCheck.airline, purchaseCheck.returnAirline) + ' · ' : '') + purchaseChannelLabel(purchaseCheck.channel, isHotelOnly)
                : '',
            serverHasFare && fareCheck.ok && (!isEditMode || fareDirty || !!request.fareType) ? 'tarifa ' + fareShort(fareCheck.option, fareAirline, fareReturnAirline) + (fareCheck.exception ? ' (no es la recomendada)' : '') : '',
            showHotel && hotelCheck.ok ? 'hotel: ' + hotelPurchaseLabel(hotelCheck.hotelName, hotelCheck.hotelChannel) : '',
            [showPaidTickets && typeof paidTicketsCheck.value === 'number' ? 'tiquetes $' + formatCop(paidTicketsCheck.value) : '',
                showPaidHotel && typeof paidHotelCheck.value === 'number' ? 'hotel $' + formatCop(paidHotelCheck.value) : '']
                .filter(Boolean).join(', ').replace(/^(.+)$/, 'valor pagado: $1')
        ].filter(Boolean).join('; ');
        if (isEditMode && !reservationChanged) {
            const pending = !!purchaseInfoToSave();
            setDialog({
                isOpen: true,
                title: pending ? 'Guardar la compra' : 'Sin cambios',
                message: pending
                    ? `Se guardará la compra${buyText ? ` (${buyText})` : ''}.\n\nNo cambió nada de la reserva (PNR, tarjeta, fecha ni archivos), así que no se enviará correo al usuario.\n\n¿Desea continuar?`
                    : 'No hay cambios para guardar.',
                type: pending ? 'CONFIRM' : 'ALERT',
                onConfirm: pending ? executeSubmission : closeDialog,
                onCancel: closeDialog
            });
            return;
        }
        const confirmMsg = isEditMode
            ? `Se actualizará la reserva a ${reservationNumber} con tarjeta ${creditCard}.`
              + (deleteCount > 0 ? `\nSe eliminarán ${deleteCount} archivo(s) de Drive.` : '')
              + (newFiles.length > 0 ? `\nSe subirán ${newFiles.length} archivo(s) nuevo(s).` : '')
              + `\nSe enviará correo de corrección al usuario.\n\n¿Desea continuar?`
            : `Se registrará la reserva ${reservationNumber} con la tarjeta ${creditCard}`
              + (buyText ? ` (compra: ${buyText})` : '')
              + `, se subirán ${newFiles.length} archivo(s)`
              + (sendUserNotification ? ' y se notificará al usuario.' : ' (SIN notificación al usuario).')
              + '\n\n¿Desea continuar?';

        setDialog({
            isOpen: true,
            title: isEditMode ? 'Confirmar Corrección' : 'Confirmar Reserva',
            message: confirmMsg,
            type: 'CONFIRM',
            onConfirm: executeSubmission,
            onCancel: closeDialog
        });
    };

    const executeSubmission = async () => {
        closeDialog();
        setLoading(true);

        try {
            const filePayloads = await Promise.all(newFiles.map(async (f) => ({
                fileData: await readFileAsBase64(f),
                fileName: f.name
            })));

            // #A82: primero aerolínea y canal (si falla, no se registra nada).
            const purchaseNote = await savePurchaseInfoIfNeeded();

            if (isEditMode && !reservationChanged) {
                // #A102: solo cambió lo interno de la compra; la reserva queda igual y no hay correo.
                setDialog({
                    isOpen: true,
                    title: 'Compra Guardada',
                    message: 'Se guardó la compra. No se envió correo al usuario.' + purchaseNote,
                    type: 'SUCCESS',
                    onConfirm: () => { closeDialog(); onSuccess(); }
                });
            } else if (isEditMode) {
                await gasService.amendReservation(
                    request.requestId,
                    reservationNumber,
                    creditCard,
                    purchaseDate,
                    Array.from(filesToDelete),
                    filePayloads,
                    correctionNote.trim() || undefined
                );
                setDialog({
                    isOpen: true,
                    title: 'Reserva Corregida',
                    message: 'La reserva ha sido actualizada y el usuario notificado.' + purchaseNote,
                    type: 'SUCCESS',
                    onConfirm: () => { closeDialog(); onSuccess(); }
                });
            } else {
                await gasService.registerReservation(
                    request.requestId,
                    reservationNumber,
                    filePayloads,
                    creditCard,
                    purchaseDate,
                    !sendUserNotification
                );
                setDialog({
                    isOpen: true,
                    title: 'Reserva Registrada',
                    message: (sendUserNotification
                        ? `La reserva ha sido guardada (${newFiles.length} archivo(s)) y el usuario notificado.`
                        : `La reserva ha sido guardada (${newFiles.length} archivo(s)). NO se envió correo automático al usuario — verifique que haya recibido la información por otro medio.`) + purchaseNote,
                    type: 'SUCCESS',
                    onConfirm: () => { closeDialog(); onSuccess(); }
                });
            }
        } catch (err) {
            setDialog({
                isOpen: true,
                title: 'Error',
                message: 'Error: ' + err,
                type: 'ALERT',
                onConfirm: closeDialog
            });
        } finally {
            setLoading(false);
        }
    };

    // --- RESERVA PARCIAL: "Guardar sin enviar" (solo modo NEW / APROBADO) ---
    const handleSaveDraft = () => {
        // #A95: la tarifa puede quedar para después, pero si se cambió debe estar bien.
        if (serverHasFare && fareDirty && !fareCheck.ok) {
            setTriedFare(true);
            setDialog({
                isOpen: true,
                title: 'Revise la tarifa',
                message: fareCheck.error || 'Revise la tarifa del tiquete.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        // #A102: el valor pagado puede faltar, pero si se escribió debe ser un valor en pesos.
        if (paidError) {
            setDialog({
                isOpen: true,
                title: 'Revise el valor pagado',
                message: paidError,
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        // #A94: el hotel puede faltar (se compra después), pero si se cambió debe estar bien.
        if (showHotel && hotelChanged && !hotelCheck.ok) {
            setTriedHotel(true);
            setDialog({
                isOpen: true,
                title: 'Revise el hotel',
                message: hotelCheck.error || 'Revise el hotel y su canal de compra.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        if (newFiles.length === 0) {
            setDialog({
                isOpen: true,
                title: 'Archivo Requerido',
                message: 'Seleccione al menos un archivo para guardar.',
                type: 'ALERT',
                onConfirm: closeDialog
            });
            return;
        }
        setDialog({
            isOpen: true,
            title: 'Guardar sin enviar',
            message:
                `Se guardarán ${newFiles.length} archivo(s) en Drive SIN notificar al usuario. ` +
                'La solicitud permanecerá en APROBADO.\n\n' +
                'Cuando tenga el paquete completo (p. ej. tiquete + hotel), use "Confirmar reserva y enviar" para notificar al usuario.\n\n¿Continuar?',
            type: 'CONFIRM',
            onConfirm: executeSaveDraft,
            onCancel: closeDialog
        });
    };

    const executeSaveDraft = async () => {
        closeDialog();
        setLoading(true);
        try {
            const filePayloads = await Promise.all(newFiles.map(async (f) => ({
                fileData: await readFileAsBase64(f),
                fileName: f.name
            })));
            const purchaseNote = await savePurchaseInfoIfNeeded(true);
            await gasService.saveReservationDraft(
                request.requestId,
                reservationNumber,
                filePayloads,
                creditCard,
                purchaseDate
            );
            setDialog({
                isOpen: true,
                title: 'Guardado sin enviar',
                message: `Se guardaron ${filePayloads.length} archivo(s). No se notificó al usuario. Puede agregar más archivos más tarde; cuando tenga todo, use "Confirmar reserva y enviar".` + purchaseNote,
                type: 'SUCCESS',
                onConfirm: () => { closeDialog(); onSuccess(); }
            });
        } catch (err) {
            setDialog({
                isOpen: true,
                title: 'Error',
                message: 'Error al guardar: ' + err,
                type: 'ALERT',
                onConfirm: closeDialog
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <ConfirmationDialog
                isOpen={dialog.isOpen}
                title={dialog.title}
                message={dialog.message}
                onConfirm={dialog.onConfirm}
                onCancel={dialog.onCancel}
                type={dialog.type}
            />

            <div className="fixed inset-0 z-[60] overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
                <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
                    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" onClick={handleClose}></div>
                    <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>

                    <div className="relative inline-block align-bottom bg-white rounded-lg px-4 pt-5 pb-4 text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full sm:p-6">
                        <div className="absolute top-0 right-0 pt-4 pr-4 z-10">
                            <button onClick={handleClose} className="bg-white rounded-md text-gray-400 hover:text-gray-500 text-2xl font-bold leading-none px-2 focus:outline-none">✕</button>
                        </div>

                        <h3 className="text-lg font-bold text-gray-900 mb-1 border-b pb-2">
                            {isEditMode ? 'Corregir Reserva' : 'Registrar Compra / Reserva'} - <span className="text-brand-red">{request.requestId}</span>
                        </h3>
                        {isEditMode && (
                            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 mb-3">
                                Está editando una reserva existente. Los cambios se aplicarán y se enviará un correo de corrección al usuario.
                            </p>
                        )}
                        {!isEditMode && forTripChange && (
                            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded p-2 mb-3 leading-relaxed" data-reservation-for-change>
                                <strong>Confirmar lo que se compró, antes del cambio {forTripChange}.</strong> Registre la reserva como quedó comprada y lo que se pagó. Si el hotel no se alcanzó a reservar, marque <strong>«No se reservó hotel»</strong>: el hotel de las fechas nuevas va en el cambio. Al viajero no le llega correo.
                            </p>
                        )}
                        {!isEditMode && !forTripChange && (
                            <p className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded p-2 mb-3 leading-relaxed">
                                <strong>Reserva por partes:</strong> use <strong>"Guardar sin enviar"</strong> para cargar el tiquete hoy y el hotel después, sin notificar al usuario (la solicitud sigue en APROBADO). Cuando tenga el paquete completo, use <strong>"Confirmar reserva y enviar"</strong> para notificarle todo junto.
                            </p>
                        )}
                        {/* COMENTARIOS DE APROBADORES: la instrucción del aprobador prima
                            sobre la selección del usuario — revisarla ANTES de comprar. */}
                        {(request.approverComments?.length ?? 0) > 0 && (
                            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 border-l-4 border-l-amber-500 rounded p-2 mb-3 leading-relaxed">
                                <strong>⚠️ Comentarios de los aprobadores — tener en cuenta antes de comprar/reservar:</strong>
                                <ul className="mt-1 space-y-1">
                                    {request.approverComments!.map((c, i) => (
                                        <li key={`appr-comment-${i}`} className="whitespace-pre-wrap break-words">
                                            <strong>{APPROVER_ROLE_LABELS[c.role] || c.role}:</strong> <span className="italic">"{c.comment}"</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-5">
                            {/* PNR */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-1">{isHotelOnly ? 'Número de Confirmación del Hotel' : 'Número de Reserva (PNR)'}</label>
                                <input
                                    type="text"
                                    value={reservationNumber}
                                    onChange={(e) => setReservationNumber(e.target.value)}
                                    className="w-full border border-gray-300 rounded p-2 text-gray-900 bg-white uppercase focus:ring-brand-red focus:border-brand-red"
                                    placeholder={isHotelOnly ? 'Ej: HC-123456' : 'Ej: BZQYX'}
                                    disabled={loading}
                                />
                            </div>

                            {/* Purchase Date */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-1">Fecha de Compra</label>
                                <DateInput
                                    value={purchaseDate}
                                    onChange={setPurchaseDate}
                                    className="w-full border border-gray-300 rounded p-2 text-gray-900 bg-white focus:ring-brand-red focus:border-brand-red"
                                    disabled={loading}
                                />
                                <p className="text-xs text-gray-400 mt-1 italic">{request.purchaseDate ? 'La fecha de compra registrada. Cámbiela solo si está mal.' : 'Por defecto: fecha de hoy.'}</p>
                            </div>

                            {/* Credit Card */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-1">Tarjeta de Crédito</label>
                                {loadingCards ? (
                                    <div className="flex items-center gap-2 text-sm text-gray-500 p-2">
                                        <div className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin"></div>
                                        Cargando tarjetas...
                                    </div>
                                ) : (
                                    <select
                                        value={creditCard}
                                        onChange={(e) => setCreditCard(e.target.value)}
                                        className="w-full border border-gray-300 rounded p-2 text-gray-900 bg-white focus:ring-brand-red focus:border-brand-red"
                                        disabled={loading}
                                    >
                                        <option value="">-- Seleccionar tarjeta --</option>
                                        {creditCards.map((card) => (
                                            <option key={card.value} value={card.value}>
                                                {card.label}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>

                            {/* #A82: aerolínea y canal con que se compró (en solo hospedaje, el bloque del hotel) */}
                            {!hotelReplacesPurchase && (
                                <PurchaseInfoFields
                                    isHotelOnly={isHotelOnly}
                                    canSplit={canSplitReturn}
                                    value={purchase}
                                    onChange={setPurchase}
                                    showErrors={triedPurchase && (!isEditMode || purchaseTouched)}
                                    title={isEditMode ? 'Compra (aerolínea y canal)' : 'Compra (aerolínea y canal) *'}
                                    hint={request.purchaseChannel
                                        ? 'Viene de lo previsto al confirmar costos. Cámbielo si se compró por otro canal.'
                                        : undefined}
                                />
                            )}

                            {/* #A95: tarifa del tiquete según el manual */}
                            {serverHasFare && (
                                <FareFields
                                    trip={request}
                                    airline={fareAirline}
                                    returnAirline={fareReturnAirline}
                                    value={fare}
                                    onChange={setFare}
                                    showErrors={triedFare && (!isEditMode || fareDirty)}
                                    title={isEditMode ? 'Tarifa comprada (manual COM-P-02)' : 'Tarifa comprada (manual COM-P-02) *'}
                                    checkedBaggage={request.checkedBaggage}
                                    cfoApproverName={request.policyApproverName}
                                    cfoStage="purchase"
                                />
                            )}

                            {/* #A94: hotel reservado y su canal de compra */}
                            {showHotel && (
                                <HotelPurchaseFields
                                    isHotelOnly={isHotelOnly}
                                    value={hotel}
                                    onChange={setHotel}
                                    showErrors={triedHotel && (!isEditMode || hotelChanged)}
                                    title={isEditMode ? 'Hotel (nombre y canal)' : 'Hotel (nombre y canal) *'}
                                    hint={!request.purchaseHotelChannel && request.hotelName
                                        ? 'Viene del hotel que pidió el viajero. Cámbielo si se reservó otro.'
                                        : undefined}
                                />
                            )}

                            {/* #A102: valor pagado al comprar (opcional) */}
                            {(showPaidTickets || showPaidHotel) && (
                                <PaidValueFields
                                    showTickets={showPaidTickets}
                                    showHotel={showPaidHotel}
                                    value={paid}
                                    onChange={setPaid}
                                    quotedTickets={request.finalCostTickets || undefined}
                                    quotedHotel={request.finalCostHotel || undefined}
                                />
                            )}

                            {/* Existing reservation files: en RESERVADO = la reserva;
                                en APROBADO = lo guardado como reserva parcial. */}
                            {existingReservationFiles.length > 0 && (
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-2">
                                        {isEditMode
                                            ? `Archivos de Reserva Actuales (${existingReservationFiles.length})`
                                            : `Ya guardado sin enviar (${existingReservationFiles.length})`}
                                    </label>
                                    <div className="space-y-2">
                                        {existingReservationFiles.map((f) => {
                                            const markedForDelete = filesToDelete.has(f.id);
                                            return (
                                                <div key={f.id} className={`flex items-center justify-between rounded p-2 border ${markedForDelete ? 'bg-red-50 border-red-300 line-through opacity-60' : 'bg-blue-50 border-blue-200'}`}>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span>{markedForDelete ? '🗑️' : '📄'}</span>
                                                        <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 hover:underline truncate" title={f.name}>
                                                            {f.name}
                                                        </a>
                                                    </div>
                                                    {isEditMode && (
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleDeleteExisting(f.id)}
                                                            disabled={loading}
                                                            className={`text-xs underline ml-2 flex-shrink-0 ${markedForDelete ? 'text-green-600 hover:text-green-800' : 'text-red-500 hover:text-red-700'}`}
                                                        >
                                                            {markedForDelete ? 'Restaurar' : 'Eliminar'}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            {/* New Files */}
                            <div>
                                <label className="block text-sm font-bold text-gray-700 mb-2">
                                    {isEditMode ? 'Subir Archivos Nuevos' : 'Archivos de Confirmación'} {newFiles.length > 0 && <span className="text-gray-500 font-normal">({newFiles.length})</span>}
                                </label>

                                {newFiles.length > 0 && (
                                    <div className="mb-3 space-y-2">
                                        {newFiles.map((f, idx) => (
                                            <div key={idx} className="flex items-center justify-between bg-green-50 border border-green-200 rounded p-2">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="text-green-700">📄</span>
                                                    <span className="text-sm text-gray-800 truncate" title={f.name}>{f.name}</span>
                                                    <span className="text-xs text-gray-400 flex-shrink-0">({(f.size / 1024).toFixed(0)} KB)</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => removeNewFile(idx)}
                                                    disabled={loading}
                                                    className="text-xs text-red-500 hover:text-red-700 underline ml-2 flex-shrink-0"
                                                >
                                                    Quitar
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <div
                                    onClick={() => !loading && fileInputRef.current?.click()}
                                    className={`border-2 border-dashed border-gray-300 rounded-lg p-4 text-center transition ${loading ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-gray-50'}`}
                                >
                                    <div className="text-gray-500">
                                        <span className="text-2xl block mb-1">📎</span>
                                        <span className="text-sm font-medium">
                                            {newFiles.length === 0 ? 'Clic para cargar PDF o imágenes' : 'Agregar más archivos'}
                                        </span>
                                        <span className="block text-xs text-gray-400 mt-1">Puedes cargar varios archivos a la vez (máx. 10 en total)</span>
                                    </div>
                                    <input
                                        type="file"
                                        ref={fileInputRef}
                                        onChange={handleFileChange}
                                        className="hidden"
                                        accept=".pdf,image/*"
                                        multiple
                                    />
                                </div>
                            </div>

                            {/* Correction Note (edit mode) */}
                            {isEditMode && (
                                <div>
                                    <label className="block text-sm font-bold text-gray-700 mb-1">Nota de Corrección (opcional)</label>
                                    <textarea
                                        value={correctionNote}
                                        onChange={(e) => setCorrectionNote(e.target.value)}
                                        rows={2}
                                        placeholder="Ej: Se corrige voucher de hotel por error en la categoría..."
                                        className="w-full border border-gray-300 rounded p-2 text-sm text-gray-900 focus:ring-brand-red focus:border-brand-red"
                                        disabled={loading}
                                    />
                                    <p className="text-xs text-gray-400 mt-1 italic">Se incluirá en el correo de corrección al usuario.</p>
                                </div>
                            )}

                            {/* Checkbox: enviar correo al usuario (solo modo nuevo) */}
                            {!isEditMode && (
                                <div className={`rounded p-3 border ${sendUserNotification ? 'bg-gray-50 border-gray-200' : 'bg-amber-50 border-amber-300'}`}>
                                    <label className="flex items-start gap-3 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={sendUserNotification}
                                            onChange={(e) => setSendUserNotification(e.target.checked)}
                                            disabled={loading}
                                            className="mt-1 w-4 h-4 accent-brand-red flex-shrink-0"
                                        />
                                        <span className="text-sm text-gray-800 flex-1">
                                            <strong>Enviar correo al usuario</strong> con el PNR y los soportes.
                                            {!sendUserNotification && (
                                                <span className="block mt-1 text-xs text-amber-800 font-medium">
                                                    ⚠️ Desmarcado: el usuario NO recibirá notificación automática. Si ya le enviaste el PNR por otro medio, continúa. De lo contrario, márcalo o envíalo manualmente.
                                                </span>
                                            )}
                                        </span>
                                    </label>
                                </div>
                            )}

                            <div className="mt-6 flex flex-wrap justify-end gap-3 border-t pt-4">
                                <button type="button" onClick={handleClose} className="px-4 py-2 border rounded text-gray-700 bg-white hover:bg-gray-50">Cancelar</button>
                                {!isEditMode && !forTripChange && (
                                    <button
                                        type="button"
                                        onClick={handleSaveDraft}
                                        disabled={loading}
                                        title="Guarda los archivos en Drive sin notificar al usuario. La solicitud sigue en APROBADO."
                                        className="px-4 py-2 rounded font-bold border border-gray-400 text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
                                    >
                                        {loading ? '...' : 'Guardar sin enviar'}
                                    </button>
                                )}
                                <button type="submit" disabled={loading} className={`px-4 py-2 text-white rounded font-bold disabled:opacity-50 ${isEditMode ? 'bg-amber-600 hover:bg-amber-700' : 'bg-brand-red hover:bg-red-700'}`}>
                                    {loading ? 'Procesando...' : (isEditMode ? 'Guardar Corrección' : forTripChange ? 'Confirmar lo que se compró' : 'Confirmar reserva y enviar')}
                                </button>
                            </div>
                        </form>

                    </div>
                </div>
            </div>
        </>
    );
};
