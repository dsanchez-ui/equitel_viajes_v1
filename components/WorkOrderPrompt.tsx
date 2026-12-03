import React, { useEffect, useRef, useState } from 'react';
import { validateWorkOrder, WORK_ORDER_PLACEHOLDER } from '../utils/workOrder';

/**
 * #A139 — Antes de enviar una solicitud sin orden de trabajo (OT), el formulario pregunta.
 *
 * Caso que lo pidió: SOL-000826 (3-dic). El viaje se le cobraba a un cliente, no se escribió la OT
 * y quedó esperando la aprobación de Alejandro, que la dio a mano y pidió que todos la pongan.
 * Decisión de David y Yurani: que no se pueda enviar sin OT por descuido. O se escribe aquí, o
 * quien crea la solicitud confirma que el viaje no se le cobra a ningún cliente; esa confirmación
 * queda en la solicitud con su nombre y la ven quien aprueba y el CFO.
 *
 * - «Volver al formulario» no borra nada: lo que se llenó se queda (para ir a conseguir el número).
 * - La casilla es una afirmación en primera persona y sobre lo que importa (que se le cobre a un
 *   cliente), no un «no tengo OT» que se marca por salir del paso.
 * - La OT se valida con la misma compuerta del campo del formulario (utils/workOrder.ts, #A66).
 */
interface Props {
  open: boolean;
  /** La OT ya normalizada (OT-<EE><CCC>-<NÚMERO>): el formulario la guarda y envía. */
  onUseWorkOrder: (workOrder: string) => void;
  /** Quien crea confirmó que el viaje no se le cobra a ningún cliente. */
  onDeclareNoWorkOrder: () => void;
  /** Cierra sin enviar; el formulario queda como estaba. */
  onBack: () => void;
}

export const WorkOrderPrompt: React.FC<Props> = ({ open, onUseWorkOrder, onDeclareNoWorkOrder, onBack }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue('');
    setError(null);
    setConfirmed(false);
    // El foco va al número: es lo que se quiere que hagan.
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onBack]);

  if (!open) return null;

  const useWorkOrder = () => {
    const check = validateWorkOrder(value);
    if (!check.ok || !check.value) {
      setError(check.ok ? `Escriba el número de la OT. Formato: ${WORK_ORDER_PLACEHOLDER}.` : (check.error || 'Revise el número de la OT.'));
      inputRef.current?.focus();
      return;
    }
    onUseWorkOrder(check.value);
  };

  return (
    <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4 bg-black/60" role="dialog" aria-modal="true" aria-labelledby="ot-prompt-title" data-ot-prompt>
      <div className="bg-white rounded-lg shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="px-6 pt-5 pb-3 border-b border-gray-200">
          <h2 id="ot-prompt-title" className="text-lg font-bold text-gray-900">¿Este viaje se le cobra a un cliente?</h2>
          <p className="text-sm text-gray-700 mt-2 leading-relaxed">
            No escribió el número de la <strong>orden de trabajo (OT)</strong>. Si el viaje es para atender a un cliente y se
            le va a cobrar, escríbalo aquí: así el costo se carga a la orden de trabajo y no al presupuesto de su unidad.
            Sin la OT, la solicitud sigue el trámite de un viaje de la empresa y <strong>podría tener retrasos</strong>.
          </p>
        </div>

        <div className="px-6 py-4 space-y-2">
          <label htmlFor="ot-prompt-input" className="block text-sm font-bold text-gray-900">Número de la OT</label>
          <div className="flex gap-2">
            <input
              id="ot-prompt-input"
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => { setValue(e.target.value); if (error) setError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); useWorkOrder(); } }}
              placeholder={WORK_ORDER_PLACEHOLDER}
              autoComplete="off"
              className={`flex-1 border rounded-md p-2 text-sm text-gray-900 focus:outline-none focus:ring-2 ${error ? 'border-red-400 focus:ring-red-300' : 'border-gray-300 focus:ring-blue-300'}`}
              aria-invalid={!!error}
              aria-describedby={error ? 'ot-prompt-error' : undefined}
              data-ot-prompt-input
            />
            <button type="button" onClick={useWorkOrder}
              className="shrink-0 bg-[#D71920] hover:bg-red-700 text-white text-sm font-bold rounded-md px-4 py-2" data-ot-prompt-use>
              Agregar y enviar
            </button>
          </div>
          {error
            ? <p id="ot-prompt-error" role="alert" className="text-xs text-red-600">{error}</p>
            : <p className="text-xs text-gray-500">Si todavía no tiene el número, pídaselo a quien coordina el servicio y vuelva: lo que llenó no se pierde.</p>}
        </div>

        <div className="px-6 pb-4">
          <div className="flex items-center gap-3 text-xs text-gray-400 uppercase tracking-wide my-1">
            <span className="flex-1 border-t border-gray-200" />o<span className="flex-1 border-t border-gray-200" />
          </div>
          <label className="flex items-start gap-2 mt-2 text-sm text-gray-800 cursor-pointer">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 h-4 w-4" data-ot-prompt-confirm />
            <span>Confirmo que este viaje <strong>no se le cobra a ningún cliente</strong> y que no tiene orden de trabajo.</span>
          </label>
          <p className="text-xs text-gray-500 mt-1 ml-6">Queda registrado con su nombre en la solicitud, y lo ven quien la aprueba y el área de compras.</p>
          <button type="button" disabled={!confirmed} onClick={onDeclareNoWorkOrder}
            className="mt-3 ml-6 text-sm font-bold rounded-md px-4 py-2 border border-gray-400 text-gray-800 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed" data-ot-prompt-declare>
            Enviar sin OT
          </button>
        </div>

        <div className="px-6 py-3 border-t border-gray-200 bg-gray-50 rounded-b-lg flex justify-end">
          <button type="button" onClick={onBack} className="text-sm text-gray-700 hover:text-gray-900 underline" data-ot-prompt-back>
            Volver al formulario
          </button>
        </div>
      </div>
    </div>
  );
};
