import React, { useState } from 'react';
import { MeasurementInfo } from '../types';

interface MeasurementNoticeModalProps {
    info: MeasurementInfo;
    /** Deja la constancia en el servidor. Si falla, lanza el error: la ventana lo muestra y deja reintentar. */
    onAcknowledge: () => Promise<void>;
    /** Seguir sin la constancia, solo después de una falla: no se mide en esta sesión y el aviso vuelve a salir. */
    onSkip: () => void;
}

const joinNames = (names: string[]): string =>
    names.length <= 1 ? (names[0] || '') : names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1];

/**
 * #A138: aviso de la medición del uso. Sale una vez a cada persona (constancia en CONSTANCIA AVISOS) y la
 * plataforma no mide nada hasta que toca «Entendido». Dice qué se mide, qué no, quién ve qué y cuánto se guarda.
 */
export const MeasurementNoticeModal: React.FC<MeasurementNoticeModalProps> = ({ info, onAcknowledge, onSkip }) => {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const viewers = info.detailViewers && info.detailViewers.length ? joinNames(info.detailViewers) : 'la dirección del área de compras';
    const months = info.retentionMonths || 13;

    const handleClick = async () => {
        if (saving) return;
        setSaving(true);
        setError('');
        try { await onAcknowledge(); }
        catch (err) { setError(err instanceof Error && err.message ? err.message : 'Error de conexión.'); }
        finally { setSaving(false); }
    };

    return (
        <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true" aria-labelledby="measurement-notice-title">
            <div className="bg-white rounded-lg shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col">
                <div className="bg-brand-red text-white rounded-t-lg px-6 py-4">
                    <h2 id="measurement-notice-title" className="text-lg sm:text-xl font-bold">Medimos cuánto tiempo ahorra la plataforma</h2>
                    <p className="text-xs sm:text-sm opacity-90 mt-1">Para los indicadores del proceso de viajes.</p>
                </div>

                <div className="px-6 py-5 overflow-y-auto text-sm text-gray-800 leading-relaxed space-y-3">
                    <ul className="list-disc pl-5 space-y-2">
                        <li>La plataforma registra <strong>cuánto tiempo se usa cada pantalla y en qué solicitud</strong>: por ejemplo, crear una solicitud, aprobarla o cargar las opciones.</li>
                        <li>Solo cuenta <strong>mientras la pestaña está a la vista y usted la está usando</strong>. Si pasa un minuto sin mover el mouse, tocar la pantalla ni escribir, deja de contar.</li>
                        <li><strong>No guarda lo que usted escribe ni lo que ve</strong>, ni nada de lo que hace fuera de la plataforma.</li>
                        <li>Los informes se presentan <strong>por nivel y rol</strong> (operativo o directivo; solicitante, aprobador o área de compras), no por persona. El detalle de cada persona solo lo ven {viewers}.</li>
                        <li>El detalle se guarda {months} meses. Tratamiento de datos según la Ley 1581 de 2012.</li>
                    </ul>
                </div>

                <div className="px-6 py-4 border-t border-gray-200 flex flex-col gap-2">
                    {error && (
                        <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-2">
                            No se pudo guardar la constancia: {error}. Intente de nuevo; si sigue fallando, puede seguir: la plataforma no medirá en esta sesión y el aviso volverá a salir.
                        </div>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                        {error && (
                            <button type="button" onClick={onSkip} className="px-4 py-2 text-sm rounded border border-gray-300 text-gray-700 hover:bg-gray-50">
                                Seguir
                            </button>
                        )}
                        <button type="button" onClick={handleClick} disabled={saving} className="px-5 py-2 text-sm font-bold rounded bg-brand-red text-white hover:opacity-90 disabled:opacity-60">
                            {saving ? 'Guardando…' : 'Entendido'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
