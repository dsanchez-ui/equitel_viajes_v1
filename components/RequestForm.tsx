
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { TravelRequest, Passenger, RequestStatus, CostCenterMaster, Integrant, CityMaster, PassportStatus, BirthdateStatus, PolicyApprovalInfo, OtherUnitChargesInfo } from '../types';
import { COMPANIES, MAX_PASSENGERS } from '../constants';
import { gasService } from '../services/gasService';
import { formatToYYYYMMDD, formatToDDMMYYYY, parseDate } from '../utils/dateUtils';
import { CityCombobox } from './CityCombobox';
import { BudgetUsageBar, invalidateBudgetCache } from './BudgetUsageBar';
import { PassportUploadModal } from './PassportUploadModal';
import { WorkOrderPrompt } from './WorkOrderPrompt';
import { validateWorkOrder, WORK_ORDER_PLACEHOLDER } from '../utils/workOrder';
import { validateBirthdate, todayIsoLocal } from '../utils/birthdate';
import { noteStopped } from '../utils/workTime';
import { validateOptionalPhone } from '../utils/phone';
import { normalizeDocId, docIdHasLetters, validateOptionalPassport, passengerDocType, docTypeLabel } from '../utils/document';
import { planCharge, responsibleFor, matchUnit, unitKey, isRealUnit } from '../utils/otherUnit';
// #A96: import ESTÁTICO a propósito. Antes se cargaba bajo demanda (import()) y cada
// publicación le cambiaba el nombre al archivo: quien tenía la app abierta desde antes
// no podía enviar la solicitud ("Failed to fetch dynamically imported module").
// tools/check-single-bundle.cjs falla si vuelve a aparecer un import() en la app.
import { generateTravelRequestEmail } from '../utils/EmailGenerator';
import { DateInput } from './DateInput';
import { TimeInput } from './TimeInput';

interface RequestFormProps {
  userEmail: string;
  integrantes: Integrant[];
  /** #A100: notice = texto para el solicitante cuando su solicitud quedó en espera del CFO. */
  onSuccess: (notice?: string) => void;
  onCancel: () => void;
  // Modification Props
  isModification?: boolean;
  initialData?: TravelRequest;
}

type TripType = 'ROUND_TRIP' | 'ONE_WAY';
type RequestMode = 'FLIGHT' | 'HOTEL_ONLY';

// =====================================================================
// MULTIDESTINO (viaje por tramos) — caso Simón García / Yurani 2026-07-28
// =====================================================================
// El toggle "Viaje multidestino" permite agregar tramos extra al itinerario.
// Cada tramo es SOLO-IDA y al enviar se crea UNA solicitud estándar por
// tramo (secuencial), enlazadas por una nota [MULTIDESTINO] en observaciones.
// El backend NO cambia: cada solicitud vive su ciclo normal por separado.
// =====================================================================

interface ExtraTramo {
  origin: string;
  destination: string;
  departureDate: string; // YYYY-MM-DD (formato del input date)
  departureTimePreference: string;
  requiresHotel: boolean;
  hotelName: string;
  nights: number;
}

// 4 tramos extra = 5 solicitudes por envío. Deja margen bajo el rate limit
// del backend (10 creaciones/día por solicitante).
const MAX_EXTRA_TRAMOS = 4;

// Matemática de política de anticipación extraída del effect original
// (comportamiento idéntico): umbral 30 días internacional / 8 nacional.
// Pura para poder evaluarla POR TRAMO además del estado global.
const computePolicyViolation = (dateYYYYMMDD: string | undefined, isIntl: boolean): boolean => {
  if (!dateYYYYMMDD) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const depDate = parseDate(dateYYYYMMDD);
  depDate.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((depDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays < (isIntl ? 30 : 8);
};

interface TramoFieldsProps {
  index: number; // índice dentro de extraTramos (número visible = index + 2)
  tramo: ExtraTramo;
  totalLegs: number;
  cities: CityMaster[];
  isCitiesLoading: boolean;
  minDate: string;
  intl: boolean | null;
  suggestedNights: number;
  disabled: boolean;
  onUpdate: (index: number, field: keyof ExtraTramo, value: string | boolean | number) => void;
  onRemove: (index: number) => void;
}

// Bloque de campos de un tramo extra — espejo del itinerario del tramo 1
// (CityCombobox + fecha + hora) más un sub-bloque compacto de hotel.
const TramoFields: React.FC<TramoFieldsProps> = ({
  index, tramo, totalLegs, cities, isCitiesLoading, minDate, intl,
  suggestedNights, disabled, onUpdate, onRemove
}) => {
  const legNumber = index + 2;
  return (
    <div className="mt-4 border border-purple-200 rounded-lg p-4 bg-purple-50/40">
      <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="bg-purple-100 text-purple-800 text-xs font-bold px-2 py-0.5 rounded">Tramo {legNumber} de {totalLegs}</span>
          {intl === true && (
            <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-200">Internacional 🌍</span>
          )}
        </div>
        <button type="button" onClick={() => onRemove(index)} disabled={disabled} className="text-red-500 text-xs font-bold hover:text-red-700 disabled:opacity-50">
          ✕ Quitar tramo
        </button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium text-gray-700">Ciudad Origen *</label>
          <CityCombobox
            name={`tramoOrigin${index}`}
            value={tramo.origin}
            cities={cities}
            isLoading={isCitiesLoading}
            onChange={(_n, v) => onUpdate(index, 'origin', v)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Ciudad Destino *</label>
          <CityCombobox
            name={`tramoDest${index}`}
            value={tramo.destination}
            cities={cities}
            isLoading={isCitiesLoading}
            onChange={(_n, v) => onUpdate(index, 'destination', v)}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Fecha Salida *</label>
          <DateInput required min={minDate}
            className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
            value={tramo.departureDate}
            onChange={(v) => onUpdate(index, 'departureDate', v)}
            disabled={disabled}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Hora Requerida de Vuelo (Pref.)</label>
          <TimeInput
            className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
            value={tramo.departureTimePreference}
            onChange={(v) => onUpdate(index, 'departureTimePreference', v)}
            disabled={disabled}
            ariaLabel="Hora requerida de vuelo del tramo"
          />
        </div>
      </div>
      <div className="mt-4">
        <div className="flex items-center gap-3 mb-2">
          <input id={`tramoHotel${index}`} type="checkbox" className="focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded"
            checked={tramo.requiresHotel} disabled={disabled}
            onChange={(e) => onUpdate(index, 'requiresHotel', e.target.checked)} />
          <label htmlFor={`tramoHotel${index}`} className="text-sm font-medium text-gray-700">
            ¿Requiere Hospedaje en el Tramo {legNumber}?
            {tramo.destination && (
              <span className="text-blue-700 font-semibold"> (hospedaje en {tramo.destination.split(',')[0].trim()})</span>
            )}
          </label>
        </div>
        {tramo.requiresHotel && (
          <div className="bg-blue-50 p-4 rounded-md border border-blue-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Nombre del Hotel (Preferencia) *</label>
              <input type="text" required
                className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 uppercase text-gray-900"
                value={tramo.hotelName} disabled={disabled}
                onChange={(e) => onUpdate(index, 'hotelName', e.target.value.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9\s,]/g, ''))} />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Número de Noches *</label>
              <input type="number" min={1} required
                className="mt-1 block w-32 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                value={tramo.nights || ''} disabled={disabled}
                onChange={(e) => onUpdate(index, 'nights', parseInt(e.target.value) || 0)} />
              {suggestedNights > 0 && (
                <p className="text-[11px] text-gray-500 mt-1 italic">Sugerencia: {suggestedNights} noche{suggestedNights > 1 ? 's' : ''} (hasta el siguiente tramo).</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const RequestForm: React.FC<RequestFormProps> = ({
  userEmail,
  integrantes,
  onSuccess,
  onCancel,
  isModification = false,
  initialData
}) => {
  const [loading, setLoading] = useState(false);
  // Mensaje bajo el campo de Orden de Trabajo. Se llena al salir del campo para
  // que el usuario corrija en el momento y no al final, con un alert.
  const [workOrderError, setWorkOrderError] = useState<string | null>(null);

  // Initialize State
  const [passengers, setPassengers] = useState<Passenger[]>(
    initialData ? initialData.passengers.map(p => ({ ...p })) : [{ name: '', idNumber: '', email: '' }]
  );

  // Request mode: FLIGHT (viaje normal) or HOTEL_ONLY (solo hospedaje)
  const [requestMode, setRequestMode] = useState<RequestMode>(
    initialData?.requestMode === 'HOTEL_ONLY' ? 'HOTEL_ONLY' : 'FLIGHT'
  );
  const isHotelOnly = requestMode === 'HOTEL_ONLY';

  const [tripType, setTripType] = useState<TripType>(
    initialData ? (initialData.returnDate ? 'ROUND_TRIP' : 'ONE_WAY') : 'ROUND_TRIP'
  );

  // Hotel-only always requires hotel; for flights it's a toggle
  const [requiresHotel, setRequiresHotel] = useState(initialData ? initialData.requiresHotel : false);
  // Maleta de bodega (#A95): la pide el manual COM-P-02. Solo vuelos; el área de compras la tiene en cuenta al elegir la tarifa.
  const [checkedBaggage, setCheckedBaggage] = useState<boolean>(initialData?.checkedBaggage === true);
  const [manualNights, setManualNights] = useState<boolean>(false);
  const [numberOfNights, setNumberOfNights] = useState<number>(initialData ? (initialData.nights || 0) : 0);

  // New International Logic
  const [isInternational, setIsInternational] = useState<boolean>(initialData ? !!initialData.isInternational : false);
  const [policyViolation, setPolicyViolation] = useState<boolean>(false);
  // #A100: aprobación del CFO por incumplir la política de anticipación. null =
  // el servidor no la maneja (backend anterior): el formulario sigue como antes.
  const [policyApproval, setPolicyApproval] = useState<PolicyApprovalInfo | null>(null);
  const [policyJustification, setPolicyJustification] = useState<string>('');
  // #A139: sin OT, preguntar al enviar. Solo si el servidor guarda la constancia (`workOrderPrompt` del arranque).
  const [workOrderPromptOn, setWorkOrderPromptOn] = useState<boolean>(false);
  const [otPromptOpen, setOtPromptOpen] = useState<boolean>(false);
  // Quien crea confirmó que el viaje no se le cobra a ningún cliente (vale para este envío y sus reintentos).
  const [noOtDeclared, setNoOtDeclared] = useState<boolean>(false);
  // Al cerrar la pregunta se vuelve a enviar en el render siguiente, con el estado ya al día.
  const [otResubmitTick, setOtResubmitTick] = useState<number>(0);

  // ===== MULTIDESTINO state =====
  const [multiDestino, setMultiDestino] = useState<boolean>(false);
  const [extraTramos, setExtraTramos] = useState<ExtraTramo[]>([]);
  // Bookkeeping de creación por tramos (fallo parcial / reintento):
  //  - createdLegIds: índice de tramo → SOL-xxxxxx ya creado (se salta al reintentar)
  //  - pendingSubmissionRef: snapshot CONGELADO de {payload, emailHtml} por tramo,
  //    construido una sola vez en el primer envío — la numeración e itinerario
  //    de la nota no pueden divergir entre reintentos.
  const [createdLegIds, setCreatedLegIds] = useState<Record<number, string>>({});
  const [submitProgress, setSubmitProgress] = useState<{ current: number; total: number } | null>(null);
  const [submitError, setSubmitError] = useState<{ legIndex: number; message: string; maybeCreated: boolean } | null>(null);
  const pendingSubmissionRef = useRef<{ payload: Partial<TravelRequest>; emailHtml: string }[] | null>(null);
  const isLocked = Object.keys(createdLegIds).length > 0;

  // Master Data State
  const [masterData, setMasterData] = useState<CostCenterMaster[]>([]);
  const [availableBusinessUnits, setAvailableBusinessUnits] = useState<string[]>([]);
  const [filteredCostCenters, setFilteredCostCenters] = useState<CostCenterMaster[]>([]);
  // #A133: centros de costos de otra unidad. null = servidor anterior: el formulario sigue como antes.
  const [otherUnitInfo, setOtherUnitInfo] = useState<OtherUnitChargesInfo | null>(null);
  const ouOn = !!otherUnitInfo;

  // Cities Data
  const [cities, setCities] = useState<CityMaster[]>([]);
  const [isCitiesLoading, setIsCitiesLoading] = useState(false);

  // MULTIDESTINO: resuelve si un par origen/destino es internacional según la
  // lista de ciudades (misma regla del effect AUTO-INTERNATIONAL: cualquiera
  // de las dos ciudades fuera de COLOMBIA). Retorna null si alguna ciudad aún
  // no está resuelta (usuario tipeando) — el caller la excluye sin flicker.
  const legIntl = (origin: string, destination: string): boolean | null => {
    const o = cities.find(c => `${c.city}, ${c.country}` === origin);
    const d = cities.find(c => `${c.city}, ${c.country}` === destination);
    if (!o || !d) return null;
    return o.country !== 'COLOMBIA' || d.country !== 'COLOMBIA';
  };

  // Sites (sedes) loaded dynamically from MISC sheet
  const [sites, setSites] = useState<string[]>([]);
  const [isSitesLoading, setIsSitesLoading] = useState<boolean>(true);

  const [variousCCList, setVariousCCList] = useState<string[]>(
    initialData?.variousCostCenters ? initialData.variousCostCenters.split(',').map(s => s.split(' - ')[0].trim()) : []
  );
  const [variousCCInput, setVariousCCInput] = useState<string>('');

  // Modification Reason State
  const [changeReason, setChangeReason] = useState('');

  // Co-approver rules from backend
  const [coApproverRules, setCoApproverRules] = useState<{ principalEmail: string, coApproverName: string, coApproverEmail: string, condition: string }[]>([]);
  // Executive emails (CEO + Director CDS) — needed to detect special cases
  const [executiveEmails, setExecutiveEmails] = useState<{ ceoEmail: string, directorEmail: string }>({ ceoEmail: '', directorEmail: '' });

  useEffect(() => {
    // Etapa 2.3: bootstrap consolidado — una sola llamada al backend en lugar
    // de 5 fetches paralelos (3 aquí + 2 en el segundo useEffect que abajo
    // queda colapsado en este). Si falla persistentemente (tras retry interno
    // de _bootstrapFetch), alertamos en lugar de dejar dropdowns vacíos sin
    // explicación.
    const loadFormBootstrap = async () => {
      try {
        setIsCitiesLoading(true);
        const data = await gasService.getFormBootstrap();
        setCoApproverRules(data.coApproverRules || []);
        setExecutiveEmails(data.executiveEmails || { ceoEmail: '', directorEmail: '' });
        setSites(Array.isArray(data.sites) ? data.sites : []);
        setMasterData(data.costCenters || []);
        setCities(data.cities || []);
        setPolicyApproval(data.policyApproval && data.policyApproval.enabled ? data.policyApproval : null);
        setOtherUnitInfo(data.otherUnitCharges && Array.isArray(data.otherUnitCharges.units) ? data.otherUnitCharges : null);
        setWorkOrderPromptOn(data.workOrderPrompt === true);

        const uniqueUnits = Array.from(new Set((data.costCenters || []).map(item => item.businessUnit)))
          .filter(u => isRealUnit(u)) // ni NA ni «-» (la fila VARIOS de «CDS vs UDEN»), #A133
          .sort();
        setAvailableBusinessUnits(uniqueUnits);

        // Pre-filter if modification
        const initialUnit = initialData?.businessUnit;
        if (initialUnit) {
          const filtered = (data.costCenters || []).filter(item => unitKey(item.businessUnit) === unitKey(initialUnit));
          const variosOption = { code: 'VARIOS', name: 'Múltiples Centros de Costo', businessUnit: initialUnit };
          setFilteredCostCenters([...filtered, variosOption]);
        }
      } catch (err: any) {
        console.error('Error cargando datos iniciales del formulario:', err);
        alert(
          'No se pudieron cargar los datos iniciales del formulario.\n\n' +
          'Recargue la página (Ctrl+Shift+R). Si el problema persiste, ' +
          'contacte al administrador del aplicativo.'
        );
      } finally {
        setIsSitesLoading(false);
        setIsCitiesLoading(false);
      }
    };
    loadFormBootstrap();
  }, []);

  // The effective requester email — for modifications it's the original requester,
  // otherwise it's the currently logged-in user.
  const effectiveRequesterEmail = (isModification && initialData?.requesterEmail) ? initialData.requesterEmail : userEmail;

  // Resolve full approver chain preview, with awareness of CEO/CDS deduplication rules.
  // Returns one entry per unique person, with one or more "roles" they cover.
  // Special cases:
  // - If the requester IS the CEO → single self-approval entry, no other approvers shown.
  // - If the requester IS the CDS → same.
  // - If the area approver IS the CEO/CDS → that person gets BOTH "Área" and "Ejecutivo" labels (single email).
  const approverPreview = useMemo(() => {
    const requesterLower = String(effectiveRequesterEmail || '').toLowerCase().trim();
    const ceoLower = (executiveEmails.ceoEmail || '').toLowerCase().trim();
    const cdsLower = (executiveEmails.directorEmail || '').toLowerCase().trim();
    const requesterIsCeo = !!ceoLower && requesterLower === ceoLower;
    const requesterIsCds = !!cdsLower && requesterLower === cdsLower;

    type Entry = { name: string; email: string; roles: string[]; note?: string };

    // Special case 1: requester is CEO → only the CEO needs to approve
    if (requesterIsCeo) {
      return [{
        name: 'Tú mismo (CEO)',
        email: ceoLower,
        roles: ['Aprobación única'],
        note: 'Como CEO, tu sola aprobación basta para esta solicitud — no se notifica a nadie más.'
      }] as Entry[];
    }

    // Special case 2: requester is CDS → only the CDS needs to approve
    if (requesterIsCds) {
      return [{
        name: 'Tú mismo (Director CDS)',
        email: cdsLower,
        roles: ['Aprobación única'],
        note: 'Como Director CDS, tu sola aprobación basta para esta solicitud — no se notifica a nadie más.'
      }] as Entry[];
    }

    // Standard case: dedupe by email so a person who is BOTH area approver AND
    // CEO/CDS only appears once with a combined role label.
    const map = new Map<string, Entry>();

    // 1. Area approver(s) from the first passenger's integrant lookup
    if (passengers.length > 0 && passengers[0].idNumber) {
      const p1 = integrantes.find(i => normalizeDocId(i.idNumber) === normalizeDocId(passengers[0].idNumber));
      if (p1 && p1.approverEmail) {
        const lower = p1.approverEmail.toLowerCase().trim();
        if (lower && !map.has(lower)) {
          map.set(lower, { name: p1.approverName || lower, email: lower, roles: ['Área'] });
        }

        // Co-approvers from REGLAS_COAPROBADOR (international only)
        if (isInternational) {
          const matches = coApproverRules.filter(r =>
            r.principalEmail === lower && r.condition === 'INTERNACIONAL'
          );
          matches.forEach(rule => {
            const coLower = rule.coApproverEmail.toLowerCase().trim();
            if (coLower && !map.has(coLower)) {
              map.set(coLower, { name: rule.coApproverName, email: coLower, roles: ['Área (co-aprobador)'] });
            }
          });
        }
      }
    }

    // 2. Executive approvers (CEO + CDS) only if international
    if (isInternational) {
      if (ceoLower) {
        if (map.has(ceoLower)) {
          // CEO is also area approver — append role to existing entry, single email
          const existing = map.get(ceoLower)!;
          existing.roles.push('Ejecutivo (CEO)');
          existing.note = 'Cubre área y aprobación ejecutiva con un solo click.';
        } else {
          map.set(ceoLower, { name: 'CEO', email: ceoLower, roles: ['Ejecutivo (CEO)'] });
        }
      }
      if (cdsLower) {
        if (map.has(cdsLower)) {
          const existing = map.get(cdsLower)!;
          existing.roles.push('Ejecutivo (Director CDS)');
          existing.note = 'Cubre área y aprobación ejecutiva con un solo click.';
        } else {
          map.set(cdsLower, { name: 'Director CDS', email: cdsLower, roles: ['Ejecutivo (Director CDS)'] });
        }
      }
    }

    return Array.from(map.values());
  }, [passengers, integrantes, isInternational, coApproverRules, executiveEmails, effectiveRequesterEmail]);

  const [formData, setFormData] = useState<Partial<TravelRequest>>({
    company: initialData?.company || '',
    businessUnit: initialData?.businessUnit || '',
    site: initialData?.site || '',
    costCenter: initialData?.costCenter || '',
    origin: initialData?.origin || '',
    destination: initialData?.destination || '',
    departureDate: formatToYYYYMMDD(initialData?.departureDate) || '',
    returnDate: formatToYYYYMMDD(initialData?.returnDate) || '',
    departureTimePreference: initialData?.departureTimePreference || '',
    returnTimePreference: initialData?.returnTimePreference || '',
    workOrder: initialData?.workOrder || '',
    hotelName: initialData?.hotelName || '',
    comments: initialData?.comments || '',
  });

  // Etapa 2.3: el useEffect previo de "Load Master Data on Mount" se fusionó
  // con el de bootstrap (arriba) — costCenters y cities ahora vienen en
  // getFormBootstrap junto con rules, executives y sites. Una sola llamada.

  // Filter Cost Centers when Business Unit Changes
  useEffect(() => {
    if (formData.businessUnit) {
      // #A133: por la clave de la unidad (la hoja trae espacios raros, p. ej. «ADM AUDITORIA»).
      const filtered = masterData.filter(item => unitKey(item.businessUnit) === unitKey(formData.businessUnit));
      const variosOption: CostCenterMaster = { code: 'VARIOS', name: 'Múltiples Centros de Costo', businessUnit: formData.businessUnit };
      setFilteredCostCenters([...filtered, variosOption]);
    } else {
      setFilteredCostCenters([]);
    }
  }, [formData.businessUnit, masterData]);

  // #A133: la unidad de negocio y el centro de costos de arriba son a los que se carga el viaje (la unidad que paga,
  // como siempre, con la barra de su presupuesto). La unidad del viajero es la del primer pasajero, que también
  // decide su aprobador: la de USUARIOS o, si no la tiene, la que se le pregunta una sola vez en su bloque (se
  // guarda en USUARIOS al crear la solicitud y después no se cambia). Si son distintas, el viaje se carga a otra
  // unidad y la aprueba también su responsable. El servidor vuelve a decidir todo al crear la solicitud.
  const firstPassenger = useMemo(
    () => (passengers[0]?.idNumber ? integrantes.find(i => normalizeDocId(i.idNumber) === normalizeDocId(passengers[0].idNumber)) : undefined),
    [passengers, integrantes]
  );
  const registeredUnit = ouOn && firstPassenger?.businessUnit ? matchUnit(firstPassenger.businessUnit, availableBusinessUnits) : '';
  const [declaredUnit, setDeclaredUnit] = useState('');
  const askUnit = ouOn && !!firstPassenger && !registeredUnit;
  const travelerUnit = registeredUnit || (askUnit ? declaredUnit : '');
  const chargePlan = useMemo(
    () => (ouOn ? planCharge(formData.costCenter, formData.businessUnit, travelerUnit, masterData) : { chargedUnit: formData.businessUnit || '', cross: false }),
    [ouOn, formData.costCenter, formData.businessUnit, travelerUnit, masterData]
  );
  // Con un centro de costos elegido manda su dueña; sin él, la unidad elegida.
  const chargingUnit = formData.costCenter ? chargePlan.chargedUnit : (formData.businessUnit || '');
  const crossUnit = ouOn && !!travelerUnit && !!chargingUnit && unitKey(travelerUnit) !== unitKey(chargingUnit);
  const chargedApprovers = crossUnit ? responsibleFor(chargingUnit, otherUnitInfo?.units || []) : '';
  // Una unidad sin responsable no recibe viajes de otras unidades (el servidor tampoco la deja crear).
  const crossBlocked = crossUnit && !chargedApprovers;
  // Lo que se respondió es de esa persona: si cambia el primer pasajero, se vuelve a preguntar.
  useEffect(() => { setDeclaredUnit(''); }, [passengers[0]?.idNumber]);
  // El aviso sale junto a la unidad que paga y junto al primer pasajero: se ve llene el formulario en el orden que lo llene.
  const renderOtherUnitNotice = (where: string) => {
    if (!crossUnit) return null;
    return crossBlocked ? (
      <div data-other-unit={where} className="mt-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900" role="alert">
        <p className="font-bold">⛔ {chargingUnit} no recibe viajes de otras unidades</p>
        <p className="mt-1 leading-relaxed">
          El primer pasajero es de <strong>{travelerUnit}</strong>. {chargingUnit} todavía no tiene registrado quién aprueba los viajes
          que le cargan otras unidades: elija la unidad y el centro de costos del viajero, o pídale al área de compras que registre al responsable.
        </p>
      </div>
    ) : (
      <div data-other-unit={where} className="mt-2 rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-xs text-violet-900" role="alert">
        <p className="font-bold">🏷️ El viaje se carga a otra unidad</p>
        <p className="mt-1 leading-relaxed">
          Se carga a <strong>{chargingUnit}</strong> y el primer pasajero es de <strong>{travelerUnit}</strong>. El costo cuenta en el
          presupuesto de {chargingUnit} y, además del aprobador de siempre, la solicitud la aprueba <strong>{chargedApprovers}</strong>.
        </p>
      </div>
    );
  };
  // La cadena de aprobación que se muestra: la de siempre y, con un centro de costos de otra unidad, su responsable.
  const approverPreviewShown = useMemo(() => (
    crossUnit && chargedApprovers
      ? [...approverPreview, { name: chargedApprovers, email: '', roles: [`Unidad que paga el viaje · ${chargingUnit}`] }]
      : approverPreview
  ), [approverPreview, crossUnit, chargedApprovers, chargingUnit]);

  // Handle Trip Type Change
  useEffect(() => {
    if (tripType === 'ONE_WAY') {
      setManualNights(true);
      setFormData(prev => ({ ...prev, returnDate: '', returnTimePreference: '' }));
    } else {
      setManualNights(false);
    }
  }, [tripType]);

  // Handle Request Mode Change (HOTEL_ONLY)
  useEffect(() => {
    if (isHotelOnly) {
      // Hotel-only: always requires hotel, clear flight-specific fields, no origin
      setRequiresHotel(true);
      setManualNights(false);
      setFormData(prev => ({
        ...prev,
        origin: '',
        departureTimePreference: '',
        returnTimePreference: ''
      }));
    }
  }, [isHotelOnly]);

  // AUTO-INTERNATIONAL LOGIC
  useEffect(() => {
    if (multiDestino && !isHotelOnly) {
      // MULTIDESTINO: internacional si CUALQUIER tramo lo es. Esto activa el
      // panel de pasaportes, co-aprobadores y el gating del submit para TODO
      // el itinerario. El payload de cada tramo usa su propio valor (legIntl)
      // al momento del envío — este estado es solo para la UI compartida.
      const legs = [
        { o: formData.origin || '', d: formData.destination || '' },
        ...extraTramos.map(t => ({ o: t.origin, d: t.destination }))
      ];
      const known = legs.map(l => legIntl(l.o, l.d)).filter(v => v !== null) as boolean[];
      if (known.length > 0) setIsInternational(known.some(Boolean));
      return;
    }
    if (isHotelOnly) {
      // Hotel-only: internacional si la ciudad del hospedaje NO es colombiana
      const destCity = cities.find(c => `${c.city}, ${c.country}` === formData.destination);
      if (destCity) {
        setIsInternational(destCity.country !== 'COLOMBIA');
      }
    } else {
      // Viaje normal: internacional si cualquiera de las dos ciudades NO es colombiana
      const originCity = cities.find(c => `${c.city}, ${c.country}` === formData.origin);
      const destCity = cities.find(c => `${c.city}, ${c.country}` === formData.destination);
      if (originCity && destCity) {
        const autoIsInternational = originCity.country !== 'COLOMBIA' || destCity.country !== 'COLOMBIA';
        setIsInternational(autoIsInternational);
      }
    }
  }, [formData.origin, formData.destination, cities, isHotelOnly, multiDestino, extraTramos]);

  // POLICY VALIDATION LOGIC
  // FIX (#A4): usar parseDate en vez de `new Date(YYYY-MM-DD)`. El string ISO
  // sin hora se parseaba como UTC, produciendo desfase de 1 día al borde del
  // día calendario en GMT-5. parseDate interpreta la fecha en zona local,
  // consistente con el resto del código y con lo que ve el usuario.
  useEffect(() => {
    // Matemática extraída a computePolicyViolation (comportamiento idéntico)
    // para poder reutilizarla POR TRAMO en modo multidestino.
    setPolicyViolation(computePolicyViolation(formData.departureDate, isInternational));
  }, [formData.departureDate, isInternational]);

  // MULTIDESTINO: violación de política evaluada POR TRAMO con la
  // internacionalidad PROPIA de cada tramo (no la global "any leg" — sin esto,
  // un tramo 3 internacional violando 30 días no mostraría banner si el tramo 1
  // es nacional y cumple). Índice 0 = tramo 1 (formData).
  const legPolicyViolations = useMemo(() => {
    if (!multiDestino) return [] as boolean[];
    const legs = [
      { origin: formData.origin || '', destination: formData.destination || '', date: formData.departureDate },
      ...extraTramos.map(t => ({ origin: t.origin, destination: t.destination, date: t.departureDate }))
    ];
    return legs.map(l => computePolicyViolation(l.date, legIntl(l.origin, l.destination) === true));
  }, [multiDestino, formData.origin, formData.destination, formData.departureDate, extraTramos, cities]);

  // #A100: ¿esta solicitud (o algún tramo) se sale de la política de anticipación?
  // Solo si el servidor lo anuncia, no es un cambio y quien la crea no es del área de compras.
  const anyPolicyViolation = multiDestino ? legPolicyViolations.some(Boolean) : policyViolation;
  // #A136: con una OT bien escrita el viaje lo paga el cliente y no espera (lo decide
  // el servidor; aquí solo cambia el texto del aviso, de «necesita» a «puede
  // necesitar»). Misma compuerta que valida el campo: utils/workOrder.ts.
  // Si el servidor no manda `workOrderExempt` (Code.gs anterior), esto queda en false
  // y el formulario se comporta exactamente como antes.
  const workOrderExempts = useMemo(() => {
    if (!policyApproval?.workOrderExempt) return false;
    const c = validateWorkOrder(formData.workOrder);
    return c.ok && !!c.value;
  }, [policyApproval?.workOrderExempt, formData.workOrder]);
  // El recuadro ámbar y la justificación obligatoria salen igual en los dos casos:
  // lo único que cambia es si la solicitud queda o no en espera.
  const policyWarns = !!policyApproval?.appliesToUser && !isModification && anyPolicyViolation;
  const policyHoldApplies = policyWarns && !workOrderExempts;
  const policyApproverLabel = policyApproval?.approverName || 'el CFO';
  const policyHoldNotice = (ids: string[]) =>
    (ids.length > 1
      ? `Su viaje multidestino quedó creado (solicitudes ${ids.join(', ')}), pero en espera: al menos un tramo se pidió con menos anticipación de la que pide la política de viajes. ` +
        `Todos los tramos esperan juntos la aprobación de ${policyApproverLabel}: una sola decisión aplica a todo el viaje. `
      : `Su solicitud ${ids[0] || ''} quedó creada, pero en espera: se pidió con menos anticipación de la que pide la política de viajes, así que primero debe aprobarla ${policyApproverLabel}. `) +
    `El área de compras empieza a gestionarla cuando se apruebe. Le llegará un correo con la decisión; ` +
    `si nadie la aprueba en ${policyApproval?.expiryDays || 7} días o antes de la fecha del viaje, queda denegada. Si es urgente, comuníquese con ${policyApproverLabel}.`;

  // PASSPORT VALIDATION (solo internacionales). Cuando es internacional y los
  // pasajeros tienen cédula completa, consulta al backend el estado del
  // pasaporte de cada uno y guarda el resultado indexado por cédula. Con
  // debounce 300ms para no bombardear el backend mientras el usuario tipea.
  const [passportStatuses, setPassportStatuses] = useState<Record<string, PassportStatus>>({});
  const [passportLoading, setPassportLoading] = useState<boolean>(false);
  const [passportError, setPassportError] = useState<string | null>(null);
  const [passportModal, setPassportModal] = useState<{ cedula: string; nombre: string; isReplace: boolean } | null>(null);

  // Documentos únicos NORMALIZADOS — debe coincidir con `_sanitizeCedula_` del
  // backend para que las keys del mapa `passportStatuses` matcheen. Si esto no se
  // normalizara, una cédula "1.234.567" enviada con puntos resultaría en lookup
  // contra "1234567" y el panel mostraría siempre "falta pasaporte". Desde #A141
  // un pasaporte conserva sus letras (en mayúsculas); una cédula queda igual.
  const sanitizeCedulaClient = (raw: string): string => normalizeDocId(raw);
  const passengerCedulas = useMemo(() => {
    const set: Record<string, boolean> = {};
    const out: string[] = [];
    passengers.forEach(p => {
      const c = sanitizeCedulaClient(p.idNumber);
      if (c && !set[c]) { set[c] = true; out.push(c); }
    });
    return out;
  }, [passengers]);

  useEffect(() => {
    if (!isInternational) {
      setPassportStatuses({});
      setPassportError(null);
      return;
    }
    if (passengerCedulas.length === 0) {
      setPassportStatuses({});
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setPassportLoading(true);
      setPassportError(null);
      try {
        const statuses = await gasService.getPassportStatus(passengerCedulas);
        if (cancelled) return;
        const map: Record<string, PassportStatus> = {};
        statuses.forEach(s => { map[s.cedula] = s; });
        setPassportStatuses(map);
      } catch (e: any) {
        if (cancelled) return;
        setPassportError(e?.message || 'No se pudo verificar el estado de pasaportes.');
      } finally {
        if (!cancelled) setPassportLoading(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isInternational, passengerCedulas]);

  // Pasajeros (en orden) que tienen cédula pero les falta pasaporte.
  // La cédula se sanitiza para hacer lookup contra `passportStatuses` (que
  // tiene keys sanitizadas a solo dígitos por consistencia con el backend).
  // En el mensaje al usuario mostramos la cédula tal cual la digitó.
  const missingPassportPassengers = useMemo(() => {
    if (!isInternational) return [] as { idx: number; cedula: string; cedulaDisplay: string; nombre: string }[];
    return passengers
      .map((p, idx) => ({
        idx,
        cedula: sanitizeCedulaClient(p.idNumber),
        cedulaDisplay: (p.idNumber || '').trim(),
        nombre: (p.name || '').trim()
      }))
      .filter(x => x.cedula.length > 0)
      .filter(x => !passportStatuses[x.cedula]?.hasPassport);
  }, [isInternational, passengers, passportStatuses]);

  const handlePassportUploadSuccess = (status: PassportStatus) => {
    setPassportStatuses(prev => ({ ...prev, [status.cedula]: status }));
    setPassportModal(null);
  };

  // FECHA DE NACIMIENTO (reunión 2026-09-10): obligatoria en solicitudes de VUELO
  // para los pasajeros que aún no la tienen. Registrados → se guarda una vez en
  // USUARIOS; externos → se guarda solo en esta solicitud. El backend solo
  // informa SI falta (nunca devuelve fechas) y repite la validación.
  const [birthdateStatuses, setBirthdateStatuses] = useState<Record<string, BirthdateStatus>>({});
  const [birthdateLoading, setBirthdateLoading] = useState<boolean>(false);
  // Si la consulta falla (red o servidor) NO se bloquea la solicitud: se pide la
  // fecha a todos los pasajeros y el backend ignora la de quien ya la tiene.
  const [birthdateFetchFailed, setBirthdateFetchFailed] = useState<boolean>(false);
  const [passengerBirthdates, setPassengerBirthdates] = useState<Record<string, string>>({});
  // CELULAR (#A75): OPCIONAL, en vuelos Y en solo hospedaje (sirve para avisar
  // cambios o novedades). Se ofrece a los pasajeros sin celular registrado; si se
  // escribe, debe ser válido. Registrado → una vez en USUARIOS; externo → solo en
  // esta solicitud.
  const [passengerPhones, setPassengerPhones] = useState<Record<string, string>>({});

  // También corre en solo hospedaje: ahí no se pide la fecha, pero sí se ofrece
  // el celular (#A75).
  useEffect(() => {
    if (passengerCedulas.length === 0) {
      setBirthdateStatuses({});
      setBirthdateFetchFailed(false);
      setBirthdateLoading(false);
      return;
    }
    let cancelled = false;
    setBirthdateLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const statuses = await gasService.getBirthdateStatus(passengerCedulas);
        if (cancelled) return;
        const map: Record<string, BirthdateStatus> = {};
        statuses.forEach(s => { map[s.cedula] = s; });
        setBirthdateStatuses(map);
        setBirthdateFetchFailed(false);
      } catch (e) {
        if (cancelled) return;
        console.warn('No se pudo verificar la fecha de nacimiento de los pasajeros:', e);
        setBirthdateFetchFailed(true);
      } finally {
        if (!cancelled) setBirthdateLoading(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [passengerCedulas]);

  // ¿Hay que pedirle la fecha a este pasajero? null = todavía se está consultando.
  const birthdateNeeded = (cedulaKey: string): boolean | null => {
    if (isHotelOnly || !cedulaKey) return false;
    if (birthdateFetchFailed) return true;
    const s = birthdateStatuses[cedulaKey];
    if (!s) return birthdateLoading ? null : true;
    return !(s.registered && s.hasBirthdate);
  };

  // ¿Se le ofrece el celular (opcional)? null = consultando. Solo si el backend
  // informa `hasPhone`: uno anterior no lo guardaría. Si la consulta falla no se
  // ofrece (no es vital y no se sabe si ya lo tiene).
  const phoneOffered = (cedulaKey: string): boolean | null => {
    if (!cedulaKey || birthdateFetchFailed) return false;
    const s = birthdateStatuses[cedulaKey];
    if (!s) return birthdateLoading ? null : false;
    if (s.hasPhone === undefined) return false;
    return !(s.registered && s.hasPhone);
  };

  // NÚMERO DE PASAPORTE (#A141): OPCIONAL, solo en viajes internacionales (vuelos), a quien
  // viaja con cédula y aún no lo tiene guardado. Registrado → una vez en USUARIOS; externo →
  // solo en esta solicitud. Solo lo ve el área de compras. Se ofrece solo si el servidor
  // informa `hasPassportNumber` (uno anterior no lo guardaría).
  const [passengerPassports, setPassengerPassports] = useState<Record<string, string>>({});
  const passportNumberOffered = (p: Passenger, key: string): boolean => {
    if (!isInternational || isHotelOnly || !key || birthdateFetchFailed) return false;
    if (passengerDocType(p) === 'PASAPORTE') return false;
    const s = birthdateStatuses[key];
    if (!s || s.hasPassportNumber === undefined || s.docType === 'PASAPORTE') return false;
    return !(s.registered && s.hasPassportNumber);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    let finalValue = value;

    // Force Uppercase for Origin, Destination AND Hotel Name
    if (name === 'origin' || name === 'destination' || name === 'hotelName') {
      // Allow letters, numbers, spaces, and commas for city/country
      finalValue = value.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9\s,]/g, "");
    }

    if (name === 'businessUnit') {
      setFormData(prev => ({ ...prev, [name]: finalValue, costCenter: '' }));
      setVariousCCList([]);
    } else {
      setFormData(prev => ({ ...prev, [name]: finalValue }));
    }
  };

  const handleCityChange = (fieldName: string, value: string) => {
    setFormData(prev => ({ ...prev, [fieldName]: value }));
  };

  const handlePassengerChange = (index: number, field: keyof Passenger, value: string) => {
    let finalValue = value;
    if (field === 'name') {
      finalValue = value.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z\s]/g, "");
    } else if (field === 'idNumber') {
      // #A141: cédula (solo números) o pasaporte (letras y números), en mayúsculas.
      finalValue = normalizeDocId(value);
    }

    const newPassengers = [...passengers];
    newPassengers[index] = { ...newPassengers[index], [field]: finalValue };

    if (field === 'idNumber') {
      if (!finalValue) {
        newPassengers[index].name = '';
        newPassengers[index].email = '';
        delete newPassengers[index].idType;
      } else {
        const found = integrantes.find(i => normalizeDocId(i.idNumber) === finalValue);
        if (found) {
          // Match en directorio: sobrescribe con datos oficiales (el usuario
          // eligió a esa persona, el directorio es la fuente de verdad).
          newPassengers[index].name = found.name;
          newPassengers[index].email = found.email;
          // #A141: el tipo de documento lo dice el directorio (el servidor también lo toma de USUARIOS).
          if (found.idType === 'PASAPORTE') newPassengers[index].idType = 'PASAPORTE';
          else delete newPassengers[index].idType;
        } else if (docIdHasLetters(finalValue)) {
          // #A141: un documento con letras solo puede ser un pasaporte. Uno solo con números
          // conserva lo que se marcó en la casilla «Es un pasaporte».
          newPassengers[index].idType = 'PASAPORTE';
        } else if (docIdHasLetters(passengers[index]?.idNumber) || integrantes.some(i => normalizeDocId(i.idNumber) === normalizeDocId(passengers[index]?.idNumber))) {
          // Se borraron las letras, o venía de una persona del directorio: la casilla arranca sin marcar.
          delete newPassengers[index].idType;
        }
        if (!found && index === 0) {
          // Pasajero 1 DEBE venir del directorio (determina el aprobador de área).
          // Si la cédula no matchea, se limpia para forzar corrección + Phase C
          // bloquea submit con banner rojo.
          newPassengers[index].name = '';
          newPassengers[index].email = '';
        }
        // Pasajeros 2-5 sin match: preservar lo que el usuario ya tecleó
        // manualmente (nombre + correo). #A21 — evita perder input del usuario
        // al corregir dígitos de la cédula de un externo. Los inputs siguen
        // editables (allowManual=true) para que continúe tecleando si quiere.
      }
    }
    setPassengers(newPassengers);
  };

  const addPassenger = () => {
    if (passengers.length < MAX_PASSENGERS) {
      setPassengers([...passengers, { name: '', idNumber: '', email: '' }]);
    }
  };

  const removePassenger = (index: number) => {
    if (passengers.length <= 1) return;
    const p = passengers[index];
    // #A34: confirmar antes de borrar para evitar pérdida accidental de datos
    // tecleados (nombre + cédula). Solo pregunta si hay algo escrito — si la
    // fila está vacía, borra sin fricción.
    const hasData = (p.name && p.name.trim()) || (p.idNumber && p.idNumber.trim());
    if (hasData) {
      const label = p.name && p.name.trim() ? p.name.trim() : ('pasajero ' + (index + 1));
      if (!window.confirm(`¿Eliminar a ${label} de la solicitud?`)) return;
    }
    setPassengers(passengers.filter((_, i) => i !== index));
  };

  const handleAddVariousCC = () => {
    if (!variousCCInput.trim()) return;
    const input = variousCCInput.trim();

    // Attempt to find a match in the allowed cost centers for the business unit
    // We try original input and unpadded version if input starts with '0'
    let match = filteredCostCenters.find(c => c.code === input);

    if (!match && input.startsWith('0')) {
      const unpadded = input.replace(/^0+/, '');
      match = filteredCostCenters.find(c => c.code === unpadded);
    }

    if (!match) {
      alert(`El centro de costos '${input}' no es válido para la unidad de negocio '${formData.businessUnit}'`);
      return;
    }

    // Always store the code as it exists in the database
    const codeToStore = match.code;

    if (!variousCCList.includes(codeToStore)) {
      setVariousCCList([...variousCCList, codeToStore]);
    }
    setVariousCCInput('');
  };

  const handleRemoveVariousCC = (codeToRemove: string) => {
    setVariousCCList(variousCCList.filter(c => c !== codeToRemove));
  };

  useEffect(() => {
    // Auto-calcular noches: hotel-only siempre (check-in/check-out), round-trip cuando no es manual
    const shouldAutoCalc = (isHotelOnly || (requiresHotel && tripType === 'ROUND_TRIP' && !manualNights));
    if (shouldAutoCalc && formData.departureDate && formData.returnDate) {
      const d1 = new Date(formData.departureDate);
      const d2 = new Date(formData.returnDate);
      const diffDays = Math.ceil(Math.abs(d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
      setNumberOfNights(diffDays > 0 ? diffDays : 0);
    }
  }, [requiresHotel, tripType, manualNights, formData.departureDate, formData.returnDate, isHotelOnly]);

  const isPassengerInDb = (idNumber: string) => { const k = normalizeDocId(idNumber); return !!k && integrantes.some(i => normalizeDocId(i.idNumber) === k); };

  // El primer pasajero DEBE estar en el directorio: de él se deriva el
  // aprobador de área. Si no existe, el backend queda con approverEmail='Por
  // Definir' y la solicitud nunca puede avanzar. Bloqueamos el submit.
  const firstPassengerValid = passengers.length > 0
    && !!passengers[0].idNumber
    && isPassengerInDb(passengers[0].idNumber);

  // =====================================================================
  // MULTIDESTINO — handlers, resolvers compartidos y loop de creación
  // =====================================================================

  // Sugerencia de noches para el tramo `legIndex` (0 = tramo 1): días hasta
  // la fecha de salida del SIGUIENTE tramo (llega 11/08, sigue 13/08 → 2).
  const suggestedNightsForLeg = (legIndex: number): number => {
    const dates = [formData.departureDate || '', ...extraTramos.map(t => t.departureDate)];
    const curr = dates[legIndex];
    const next = dates[legIndex + 1];
    if (!curr || !next) return 0;
    const d1 = parseDate(curr); d1.setHours(0, 0, 0, 0);
    const d2 = parseDate(next); d2.setHours(0, 0, 0, 0);
    const diff = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  };

  const blankTramo = (origin: string): ExtraTramo => ({
    origin, destination: '', departureDate: '', departureTimePreference: '',
    requiresHotel: false, hotelName: '', nights: 0
  });

  const handleMultiDestinoToggle = (on: boolean) => {
    if (loading || isLocked) return;
    // Higiene: cualquier snapshot/error de un intento previo fallido (0 tramos
    // creados) queda obsoleto al cambiar el modo.
    pendingSubmissionRef.current = null;
    setSubmitError(null);
    setMultiDestino(on);
    if (on) {
      // Cada tramo es solo-ida; el effect de tripType limpia returnDate y
      // activa noches manuales para el tramo 1.
      setTripType('ONE_WAY');
      setExtraTramos([blankTramo(formData.destination || '')]);
    } else {
      setExtraTramos([]);
    }
  };

  const addTramo = () => {
    if (loading || isLocked || extraTramos.length >= MAX_EXTRA_TRAMOS) return;
    const prevDest = extraTramos.length > 0
      ? extraTramos[extraTramos.length - 1].destination
      : (formData.destination || '');
    setExtraTramos(prev => [...prev, blankTramo(prevDest)]);
  };

  const removeTramo = (index: number) => {
    if (loading || isLocked) return;
    const next = extraTramos.filter((_, i) => i !== index);
    setExtraTramos(next);
    if (next.length === 0) setMultiDestino(false);
  };

  const updateTramo = (index: number, field: keyof ExtraTramo, value: string | boolean | number) => {
    // Sugerencia de noches calculada FUERA del updater (los updaters deben ser puros).
    let nightsSuggestion = 0;
    if (field === 'requiresHotel' && value === true) {
      nightsSuggestion = suggestedNightsForLeg(index + 1); // extraTramos[index] = tramo global index+1
    }
    setExtraTramos(prev => prev.map((t, i) => {
      if (i !== index) return t;
      const updated = { ...t, [field]: value } as ExtraTramo;
      if (field === 'requiresHotel' && value === true && (!t.nights || t.nights <= 0) && nightsSuggestion > 0) {
        updated.nights = nightsSuggestion;
      }
      return updated;
    }));
  };

  // Resolvers compartidos del submit — extraídos del cuerpo original de
  // handleSubmit (comportamiento idéntico) para reutilizarlos en el camino
  // multidestino sin duplicar lógica.
  const getVariousCCFormatted = () => {
    if (formData.costCenter !== 'VARIOS' || variousCCList.length === 0) return undefined;
    return variousCCList.map(code => {
      const ccObj = masterData.find(cc => cc.code === code);
      return ccObj ? `${code} - ${ccObj.name}` : code;
    }).join(', ');
  };

  const resolveSharedSubmitFields = () => {
    let costCenterName = '';
    if (formData.costCenter === 'VARIOS') {
      costCenterName = 'Múltiples Centros de Costo';
    } else {
      const ccObj = masterData.find(cc => cc.code === formData.costCenter);
      costCenterName = ccObj ? ccObj.name : '';
    }
    let approverName = 'Por Definir';
    let approverEmail = 'Por Definir';
    if (passengers.length > 0 && passengers[0].idNumber) {
      const p1 = integrantes.find(i => normalizeDocId(i.idNumber) === normalizeDocId(passengers[0].idNumber));
      if (p1) {
        approverName = p1.approverName;
        approverEmail = p1.approverEmail;
      }
    }
    return { costCenterName, approverName, approverEmail };
  };

  // Vista normalizada de TODOS los tramos (0 = tramo 1 desde formData).
  const buildMultiLegs = () => ([
    {
      origin: formData.origin || '',
      destination: formData.destination || '',
      departureDate: formData.departureDate || '',
      departureTimePreference: formData.departureTimePreference || '',
      requiresHotel,
      hotelName: formData.hotelName || '',
      nights: numberOfNights
    },
    ...extraTramos.map(t => ({ ...t }))
  ]);

  // "MEDELLIN→PANAMA (11/08) | PANAMA→MIAMI (13/08) | ..." — single-line a
  // propósito: la vista de detalle no preserva saltos de línea.
  const buildItinerarySummary = (legs: ReturnType<typeof buildMultiLegs>) => {
    const shortCity = (v: string) => (v || '').split(',')[0].trim();
    const shortDate = (d: string) => {
      const p = (d || '').split('-'); // YYYY-MM-DD
      return p.length === 3 ? `${p[2]}/${p[1]}` : (d || '');
    };
    return legs.map(l => `${shortCity(l.origin)}→${shortCity(l.destination)} (${shortDate(l.departureDate)})`).join(' | ');
  };

  // Loop secuencial de creación desde el snapshot congelado. Salta tramos ya
  // creados (reintento), reporta progreso y se detiene en el primer fallo
  // dejando el form abierto/bloqueado para reintentar solo los pendientes.
  const runMultiDestinoLoop = async () => {
    const items = pendingSubmissionRef.current;
    if (!items || items.length === 0) return;
    setLoading(true);
    setSubmitError(null);
    try {
      const created: Record<number, string> = { ...createdLegIds };
      for (let i = 0; i < items.length; i++) {
        if (created[i]) continue;
        setSubmitProgress({ current: i + 1, total: items.length });
        try {
          const id = await gasService.createRequest(items[i].payload, items[i].emailHtml);
          // Guard: un ID falsy (respuesta vacía del backend) NO puede quedar en
          // el bookkeeping — el skip del reintento (`if (created[i])`) lo vería
          // como pendiente y re-crearía un tramo que SÍ existe en el servidor.
          if (!id) {
            throw new Error('El servidor no retornó el ID de la solicitud creada.');
          }
          created[i] = id;
          setCreatedLegIds({ ...created });
        } catch (err: any) {
          const msg = String(err?.message || err);
          setSubmitError({
            legIndex: i,
            message: msg,
            // Timeout / error de red / respuesta vacía: la solicitud PUDO
            // crearse en el servidor aunque el cliente no recibiera respuesta.
            maybeCreated: /tard[oó] demasiado|conectar|failed to fetch|network|no retornó el id/i.test(msg)
          });
          if (Object.keys(created).length > 0) {
            invalidateBudgetCache();
          } else {
            // NADA se creó: descartar el snapshot para que el próximo envío
            // revalide y reconstruya desde el estado actual del formulario.
            // Sin esto, el form queda editable (isLocked=false) pero un nuevo
            // submit replayaría el snapshot viejo saltándose validaciones.
            pendingSubmissionRef.current = null;
          }
          return;
        }
      }
      // Éxito total
      // #A136: la justificación viaja también cuando la solicitud NO espera (tiene OT),
      // así que el aviso de espera se decide por `policyGroupHold`, no por su presencia.
      const heldIds = items.map((it, i) => (it.payload.policyGroupHold === true ? created[i] : '')).filter(Boolean);
      pendingSubmissionRef.current = null;
      setCreatedLegIds({});
      invalidateBudgetCache();
      onSuccess(heldIds.length ? policyHoldNotice(heldIds) : undefined);
    } finally {
      setLoading(false);
      setSubmitProgress(null);
    }
  };

  const handleDiscardPending = () => {
    const createdCount = Object.keys(createdLegIds).length;
    const pendingCount = (pendingSubmissionRef.current?.length || 0) - createdCount;
    if (!window.confirm(
      `Se crearon ${createdCount} tramo(s) y quedaría(n) ${pendingCount} sin crear.\n\n` +
      `¿Desea terminar aquí? Los tramos ya creados son solicitudes válidas que seguirán su proceso normal; ` +
      `los pendientes puede crearlos después como solicitudes individuales.`
    )) return;
    pendingSubmissionRef.current = null;
    setCreatedLegIds({});
    setSubmitError(null);
    onSuccess();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return; // anti doble-submit (belt & braces sobre disabled)

    // REINTENTO multidestino: el snapshot ya fue validado y construido en el
    // primer envío; solo se crean los tramos pendientes. No se revalida (el
    // form está bloqueado — nada pudo cambiar).
    if (multiDestino && pendingSubmissionRef.current) {
      await runMultiDestinoLoop();
      return;
    }

    // STRICT CITY VALIDATION
    const validCityOptions = cities.map(c => `${c.city}, ${c.country}`);
    const isDestValid = validCityOptions.includes(formData.destination || '');

    // Origin solo se valida para vuelos (hotel-only no tiene origin)
    if (!isHotelOnly) {
      const isOriginValid = validCityOptions.includes(formData.origin || '');
      if (!isOriginValid) {
        noteStopped('ciudad'); // #A138: dato que el formulario no dejó pasar
        alert(`La ciudad de origen "${formData.origin}" no es válida. Debe seleccionarla de la lista.`);
        return;
      }
    }
    if (!isDestValid) {
      noteStopped('ciudad'); // #A138: dato que el formulario no dejó pasar
      alert(isHotelOnly
        ? `La ciudad del hospedaje "${formData.destination}" no es válida. Debe seleccionarla de la lista.`
        : `La ciudad de destino "${formData.destination}" no es válida. Debe seleccionarla de la lista.`
      );
      return;
    }
    // MULTIDESTINO: ciudades de cada tramo extra también contra la lista
    if (multiDestino) {
      for (let i = 0; i < extraTramos.length; i++) {
        const t = extraTramos[i];
        const n = i + 2;
        if (!validCityOptions.includes(t.origin)) {
          noteStopped('ciudad'); // #A138: dato que el formulario no dejó pasar
          alert(`Tramo ${n}: la ciudad de origen "${t.origin}" no es válida. Debe seleccionarla de la lista.`);
          return;
        }
        if (!validCityOptions.includes(t.destination)) {
          noteStopped('ciudad'); // #A138: dato que el formulario no dejó pasar
          alert(`Tramo ${n}: la ciudad de destino "${t.destination}" no es válida. Debe seleccionarla de la lista.`);
          return;
        }
      }
    }

    // #A133: una unidad sin responsable no recibe viajes de otras unidades (el servidor tampoco la deja crear).
    if (crossBlocked) {
      noteStopped('otra_unidad'); // #A138: dato que el formulario no dejó pasar
      alert(`${chargingUnit} todavía no tiene registrado quién aprueba los viajes que le cargan otras unidades. ` +
        `Elija la unidad y el centro de costos del primer pasajero (${travelerUnit}) o pídale al área de compras que registre al responsable.`);
      return;
    }
    if (formData.costCenter === 'VARIOS' && variousCCList.length === 0) {
      alert('Debe agregar al menos un centro de costos en la lista de VARIOS.');
      return;
    }

    // ORDEN DE TRABAJO: formato obligatorio si se registra una (el campo sigue
    // siendo opcional). Se valida aquí y no solo en el onBlur porque se puede
    // enviar el formulario sin haber salido nunca del campo.
    // El valor normalizado se inyecta en los payloads más abajo — no se puede
    // confiar en setFormData, que no se refleja dentro de este mismo handler.
    const workOrderCheck = validateWorkOrder(formData.workOrder);
    if (!workOrderCheck.ok) {
      setWorkOrderError(workOrderCheck.error || null);
      noteStopped('ot'); // #A138: dato que el formulario no dejó pasar
      alert(workOrderCheck.error);
      return;
    }
    setWorkOrderError(null);
    const normalizedWorkOrder = workOrderCheck.value;
    // GUARD: primer pasajero obligatoriamente en directorio (define el aprobador).
    if (!firstPassengerValid) {
      alert(
        'El primer pasajero debe estar registrado en el directorio de usuarios.\n\n' +
        'Su cédula determina quién aprobará la solicitud. Si la persona que va a viajar ' +
        'no aparece en el directorio, contacte al área de compras o al administrador del ' +
        'aplicativo para que la registre antes de continuar.'
      );
      return;
    }
    // GUARD: solicitudes internacionales requieren pasaporte de TODOS los pasajeros
    // con cédula. Es una validación de UX — el backend la repite por defense-in-depth.
    if (isInternational) {
      if (passportLoading) {
        alert('Estamos verificando el estado de los pasaportes. Espere un momento.');
        return;
      }
      if (passportError) {
        alert('No se pudo verificar el estado de los pasaportes: ' + passportError + '\n\nRecargue la página e intente de nuevo.');
        return;
      }
      if (missingPassportPassengers.length > 0) {
        const lista = missingPassportPassengers
          .map(x => `${x.nombre || '(sin nombre)'} — CC ${x.cedulaDisplay || x.cedula}`)
          .join('\n');
        noteStopped('pasaporte'); // #A138: dato que el formulario no dejó pasar
        alert('Faltan pasaportes por cargar antes de enviar la solicitud:\n\n' + lista);
        return;
      }
    }
    // GUARD: fecha de nacimiento de los pasajeros en solicitudes de vuelo. El
    // backend repite la validación. `birthdatesPayload` lleva solo a los pasajeros
    // a los que les faltaba.
    const birthdatesPayload: Record<string, string> = {};
    // Celulares opcionales que se escribieron (#A75), ya normalizados.
    const phonesPayload: Record<string, string> = {};
    if (!isHotelOnly) {
      if (birthdateLoading) {
        alert('Estamos verificando las fechas de nacimiento de los pasajeros. Espere un momento.');
        return;
      }
      const todayIso = todayIsoLocal();
      const birthProblems: string[] = [];
      const seenBirth: Record<string, boolean> = {};
      passengers.forEach((p, idx) => {
        const key = sanitizeCedulaClient(p.idNumber);
        if (!key || seenBirth[key]) return;
        seenBirth[key] = true;
        if (birthdateNeeded(key) !== true) return;
        const check = validateBirthdate(passengerBirthdates[key], todayIso);
        if (check.ok) birthdatesPayload[key] = check.value;
        else birthProblems.push(`${(p.name || '').trim() || `Pasajero ${idx + 1}`} — ${docTypeLabel(passengerDocType(p))} ${key}: ${check.error}`);
      });
      if (birthProblems.length > 0) {
        noteStopped('nacimiento'); // #A138: dato que el formulario no dejó pasar
        alert('Falta la fecha de nacimiento de algunos pasajeros (la exigen las aerolíneas para emitir el tiquete):\n\n' + birthProblems.join('\n'));
        return;
      }
    }
    // GUARD: celular OPCIONAL (#A75), en vuelos y en solo hospedaje. Vacío no
    // bloquea; uno escrito debe ser válido. Solo cuenta a los pasajeros a los que
    // se les ofreció el campo.
    const phoneProblems: string[] = [];
    const seenPhone: Record<string, boolean> = {};
    passengers.forEach((p, idx) => {
      const key = sanitizeCedulaClient(p.idNumber);
      if (!key || seenPhone[key]) return;
      seenPhone[key] = true;
      if (phoneOffered(key) !== true) return;
      const check = validateOptionalPhone(passengerPhones[key]);
      if (!check.ok) phoneProblems.push(`${(p.name || '').trim() || `Pasajero ${idx + 1}`} — ${docTypeLabel(passengerDocType(p))} ${key}: ${check.error}`);
      else if (check.value) phonesPayload[key] = check.value;
    });
    if (phoneProblems.length > 0) {
      noteStopped('celular'); // #A138: dato que el formulario no dejó pasar
      alert('Revise el celular de algunos pasajeros. Es opcional: puede corregirlo o dejarlo vacío.\n\n' + phoneProblems.join('\n'));
      return;
    }
    // GUARD (#A141): el pasaporte de un pasajero externo que viaja con él (el documento) debe
    // ser válido; el número de pasaporte OPCIONAL de quien tiene cédula, si se escribe, también.
    const passportsPayload: Record<string, string> = {};
    const passportProblems: string[] = [];
    const seenPassport: Record<string, boolean> = {};
    passengers.forEach((p, idx) => {
      const key = sanitizeCedulaClient(p.idNumber);
      if (!key || seenPassport[key]) return;
      seenPassport[key] = true;
      const who = `${(p.name || '').trim() || `Pasajero ${idx + 1}`} — ${docTypeLabel(passengerDocType(p))} ${key}`;
      if (passengerDocType(p) === 'PASAPORTE') {
        if (!isPassengerInDb(p.idNumber)) {
          const docCheck = validateOptionalPassport(key);
          if (!docCheck.ok) passportProblems.push(`${who}: ${docCheck.error}`);
        }
        return;
      }
      if (!passportNumberOffered(p, key)) return;
      const check = validateOptionalPassport(passengerPassports[key]);
      if (!check.ok) passportProblems.push(`${who}: ${check.error} Es opcional: puede corregirlo o dejarlo vacío.`);
      else if (check.value) passportsPayload[key] = check.value;
    });
    if (passportProblems.length > 0) {
      noteStopped('pasaporte'); // #A138: dato que el formulario no dejó pasar
      alert('Revise el número de pasaporte de algunos pasajeros:\n\n' + passportProblems.join('\n'));
      return;
    }
    // Fecha de retorno obligatoria para round-trip y hotel-only (check-out)
    if ((isHotelOnly || tripType === 'ROUND_TRIP') && !formData.returnDate) {
      noteStopped('fechas'); // #A138: dato que el formulario no dejó pasar
      alert(isHotelOnly ? 'La fecha de check-out es obligatoria.' : 'Para vuelos de ida y regreso, la fecha de retorno es obligatoria.');
      return;
    }
    if ((isHotelOnly || tripType === 'ROUND_TRIP') && formData.departureDate && formData.returnDate) {
      if (new Date(formData.returnDate) < new Date(formData.departureDate)) {
        noteStopped('fechas'); // #A138: dato que el formulario no dejó pasar
        alert(isHotelOnly ? 'La fecha de check-out no puede ser anterior a la de check-in.' : 'La fecha de regreso no puede ser anterior a la fecha de ida.');
        return;
      }
    }
    // MULTIDESTINO: fecha obligatoria por tramo y orden cronológico
    // (comparación segura de strings YYYY-MM-DD).
    if (multiDestino) {
      let prevDate = formData.departureDate || '';
      for (let i = 0; i < extraTramos.length; i++) {
        const t = extraTramos[i];
        const n = i + 2;
        if (!t.departureDate) {
          noteStopped('fechas'); // #A138: dato que el formulario no dejó pasar
          alert(`Tramo ${n}: la fecha de salida es obligatoria.`);
          return;
        }
        if (prevDate && t.departureDate < prevDate) {
          noteStopped('fechas'); // #A138: dato que el formulario no dejó pasar
          alert(`Tramo ${n}: la fecha de salida no puede ser anterior a la del tramo ${n - 1}.`);
          return;
        }
        prevDate = t.departureDate;
      }
    }
    if (requiresHotel || isHotelOnly) {
      if (numberOfNights <= 0) {
        alert('El número de noches de hospedaje debe ser mayor a 0.');
        return;
      }

      if (tripType === 'ROUND_TRIP' && formData.departureDate && formData.returnDate) {
        const d1 = new Date(formData.departureDate); d1.setHours(0, 0, 0, 0);
        const d2 = new Date(formData.returnDate); d2.setHours(0, 0, 0, 0);
        const tripDays = Math.ceil((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        if (numberOfNights > tripDays) {
          alert(`El número de noches (${numberOfNights}) no puede ser mayor a los días del viaje (${tripDays} días).`);
          return;
        }
      } else if (tripType === 'ONE_WAY') {
        if (numberOfNights > 100) {
          alert('Para viajes de solo ida, el máximo permitido de hospedaje es 100 noches.');
          return;
        }
      }
    }
    // MULTIDESTINO: hotel por tramo + clamp de observaciones (backend máx 2000)
    if (multiDestino) {
      for (let i = 0; i < extraTramos.length; i++) {
        const t = extraTramos[i];
        const n = i + 2;
        if (t.requiresHotel) {
          if (!t.hotelName.trim()) {
            alert(`Tramo ${n}: indique el nombre del hotel.`);
            return;
          }
          if (!t.nights || t.nights <= 0) {
            alert(`Tramo ${n}: el número de noches de hospedaje debe ser mayor a 0.`);
            return;
          }
          if (t.nights > 100) {
            alert(`Tramo ${n}: el máximo permitido de hospedaje es 100 noches.`);
            return;
          }
        }
      }
      // La nota automática viaja en observaciones; el backend rechaza >2000
      // chars. Validar AQUÍ evita que el tramo 1 se cree y un tramo posterior
      // falle a mitad del loop por la misma causa.
      const _legs = buildMultiLegs();
      const _note = `[MULTIDESTINO] Tramo ${_legs.length}/${_legs.length} · Itinerario: ${buildItinerarySummary(_legs)}`;
      const _totalLen = _note.length + 1 + (formData.comments || '').length;
      if (_totalLen > 2000) {
        alert(
          `Las observaciones son demasiado largas para el modo multidestino: la nota automática del itinerario ` +
          `más sus observaciones suman ${_totalLen} caracteres (máximo 2000). ` +
          `Recorte sus observaciones en al menos ${_totalLen - 2000} caracteres.`
        );
        return;
      }
    }
    if (isModification && !changeReason.trim()) {
      alert('Por favor describa el motivo del cambio en la sección final.');
      return;
    }

    // #A100: fuera de plazo → la justificación es obligatoria (espere o no, #A136).
    if (policyWarns) {
      const j = policyJustification.replace(/\s+/g, ' ').trim();
      const min = policyApproval?.justificationMin || 10;
      const max = policyApproval?.justificationMax || 500;
      if (j.length < min || j.length > max) {
        alert(j.length < min
          ? `Escriba por qué no se pudo pedir el viaje con la anticipación de la política (mínimo ${min} caracteres).`
          : `La justificación es demasiado larga (máximo ${max} caracteres).`);
        return;
      }
    }

    // #A139: sin OT, no se envía por descuido. Va al final, cuando todo lo demás ya pasó: así la
    // pregunta no sale para luego toparse con otro error. Los cambios de viaje no preguntan (traen la
    // OT de la original).
    const otNoWorkOrderKey = workOrderPromptOn && !isModification;
    if (otNoWorkOrderKey && !normalizedWorkOrder && !noOtDeclared) {
      setOtPromptOpen(true);
      return;
    }
    // Clave presente = el servidor exige la constancia si no hay OT (patrón de #A70).
    const noWorkOrderDeclaredPayload = otNoWorkOrderKey ? (!normalizedWorkOrder && noOtDeclared) : undefined;

    // ===== MULTIDESTINO: construir snapshot congelado y ejecutar el loop =====
    if (multiDestino) {
      // ANTI DOBLE-SUBMIT: setLoading SÍNCRONO antes del primer await (un
      // await abre una ventana donde un segundo click construiría
      // un segundo snapshot y lanzaría un loop concurrente → duplicados).
      // Mismo patrón de garantía que el camino single-leg.
      setLoading(true);
      try {
        const { costCenterName, approverName, approverEmail } = resolveSharedSubmitFields();
        const legs = buildMultiLegs();
        const itinerary = buildItinerarySummary(legs);
        const variousCostCenters = getVariousCCFormatted();
        // #A100: llave que enlaza los tramos del viaje (una por envío; los reintentos usan el mismo snapshot).
        const groupKey = 'MD-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        const groupJustification = policyJustification.replace(/\s+/g, ' ').trim();
        pendingSubmissionRef.current = legs.map((leg, i) => {
          const note = `[MULTIDESTINO] Tramo ${i + 1}/${legs.length} · Itinerario: ${itinerary}`;
          const legPayload: Partial<TravelRequest> = {
            ...formData,
            // #A133: la unidad que paga (la dueña del centro de costos), la del viajero y, si se le preguntó, la que registró.
            ...(ouOn ? { businessUnit: chargePlan.chargedUnit, travelerUnit, ...(askUnit ? { passengerUnit: declaredUnit } : {}) } : {}),
            workOrder: normalizedWorkOrder,
            noWorkOrderDeclared: noWorkOrderDeclaredPayload, // #A139
            requestMode: 'FLIGHT' as const,
            origin: leg.origin,
            destination: leg.destination,
            departureDate: formatToDDMMYYYY(leg.departureDate),
            returnDate: '',
            departureTimePreference: leg.departureTimePreference,
            returnTimePreference: '',
            isInternational: legIntl(leg.origin, leg.destination) === true,
            policyViolation: legPolicyViolations[i] === true,
            // #A100: si un tramo no cumple, TODO el viaje espera al CFO (una sola decisión):
            // todos los tramos llevan la justificación y la marca del grupo.
            policyJustification: policyWarns ? groupJustification : undefined,
            multiGroupKey: groupKey,
            multiGroupIndex: i + 1,
            multiGroupTotal: legs.length,
            policyGroupHold: policyHoldApplies,
            costCenterName,
            approverName,
            approverEmail,
            requesterEmail: userEmail,
            passengers,
            passengerBirthdates: birthdatesPayload,
            passengerPhones: phonesPayload,
            // #A141: números de pasaporte opcionales que se escribieron (la clave presente = formulario nuevo).
            passengerPassports: passportsPayload,
            checkedBaggage,
            requiresHotel: leg.requiresHotel,
            hotelName: leg.requiresHotel ? leg.hotelName : '',
            nights: leg.requiresHotel ? leg.nights : 0,
            status: RequestStatus.PENDING_OPTIONS,
            variousCostCenters,
            comments: note + '\n' + (formData.comments || ''),
            timestamp: new Date().toISOString()
          };
          return { payload: legPayload, emailHtml: generateTravelRequestEmail(legPayload, false) };
        });
      } catch (error) {
        pendingSubmissionRef.current = null;
        setLoading(false);
        alert('Error preparando los tramos: ' + error);
        return;
      }
      await runMultiDestinoLoop();
      return;
    }

    setLoading(true);
    let createdId = '';

    try {
      // Resolución compartida (extraída a helpers de componente para reuso con
      // el camino multidestino — comportamiento idéntico al inline original).
      const { costCenterName, approverName, approverEmail } = resolveSharedSubmitFields();

      const payload: Partial<TravelRequest> = {
        ...formData,
        // #A133: la unidad que paga (la dueña del centro de costos), la del viajero y, si se le preguntó, la que registró.
        ...(ouOn ? { businessUnit: chargePlan.chargedUnit, travelerUnit, ...(askUnit ? { passengerUnit: declaredUnit } : {}) } : {}),
        workOrder: normalizedWorkOrder,
        noWorkOrderDeclared: noWorkOrderDeclaredPayload, // #A139
        requestMode: requestMode,
        departureDate: formatToDDMMYYYY(formData.departureDate),
        isInternational,
        policyViolation,
        // #A100: que la clave venga le dice al servidor que el formulario ya pide la justificación.
        // #A136: también viaja cuando la solicitud no espera (tiene OT): se guarda igual.
        policyJustification: policyWarns ? policyJustification.replace(/\s+/g, ' ').trim() : undefined,
        costCenterName,
        approverName,
        approverEmail,
        origin: isHotelOnly ? '' : formData.origin,
        // Hotel-only: returnDate = check-out (PRESERVAR). Solo ida: returnDate vacío.
        returnDate: (!isHotelOnly && tripType === 'ONE_WAY') ? '' : formatToDDMMYYYY(formData.returnDate),
        returnTimePreference: (isHotelOnly || tripType === 'ONE_WAY') ? '' : formData.returnTimePreference,
        departureTimePreference: isHotelOnly ? '' : formData.departureTimePreference,
        requesterEmail: isModification && initialData?.requesterEmail ? initialData.requesterEmail : userEmail,
        passengers,
        // Solo en vuelos: su presencia le indica al backend que el formulario ya
        // pide la fecha de nacimiento.
        passengerBirthdates: isHotelOnly ? undefined : birthdatesPayload,
        // Celulares opcionales (#A75), también en solo hospedaje: solo los que se escribieron.
        passengerPhones: phonesPayload,
        // #A141: números de pasaporte opcionales que se escribieron (viajes internacionales).
        passengerPassports: passportsPayload,
        // #A95: solo vuelos; que la clave venga le dice al servidor que el formulario ya la pregunta.
        checkedBaggage: isHotelOnly ? undefined : checkedBaggage,
        requiresHotel: isHotelOnly ? true : requiresHotel,
        nights: (isHotelOnly || requiresHotel) ? numberOfNights : 0,
        status: isModification ? RequestStatus.PENDING_CHANGE_APPROVAL : RequestStatus.PENDING_OPTIONS,
        variousCostCenters: getVariousCCFormatted(),
        timestamp: new Date().toISOString()
      };

      // GENERATE HTML TEMPLATE CLIENT-SIDE
      // If modification, calculate details for the banner
      if (isModification && initialData) {
        payload.parentWasReserved = initialData.status === RequestStatus.RESERVED;
        payload.parentTimestamp = initialData.timestamp;
      }

      // El generador del correo va en el bundle principal (#A96): nada se descarga al enviar.
      const emailHtml = generateTravelRequestEmail({
        ...payload,
        relatedRequestId: isModification && initialData ? initialData.requestId : undefined,
        changeReason: changeReason,
        parentWasReserved: payload.parentWasReserved,
        parentTimestamp: payload.parentTimestamp
      }, isModification);

      if (isModification && initialData) {
        const newChangeId = await gasService.requestModification(initialData.requestId, payload, changeReason, emailHtml);
        // #A63: confirmación explícita con el ID. Antes el formulario se cerraba
        // en silencio y algunos usuarios reenviaban creyendo que no había
        // funcionado, generando dos solicitudes de cambio sobre la misma
        // solicitud (caso SOL-000470/471).
        alert(
          'Solicitud de cambio creada' + (newChangeId ? ': ' + newChangeId : '') + '.\n\n' +
          'El área de compras la revisará y te avisará por correo. ' +
          'Mientras tanto NO envíes otra solicitud de cambio para este viaje: ' +
          'si necesitas corregir algo, contacta al área de compras.'
        );
      } else {
        createdId = await gasService.createRequest(payload, emailHtml);
      }

      // Invalidar cache de consumo presupuestal: el ejecutado de la unidad
      // acaba de cambiar y queremos que la próxima apertura del formulario
      // muestre el % actualizado, no el stale del cache de sesión.
      invalidateBudgetCache();

      onSuccess(!isModification && policyHoldApplies ? policyHoldNotice(createdId ? [createdId] : []) : undefined);
    } catch (error) {
      // El backend envuelve el mensaje ("Error: <texto>") y gasService lo
      // re-lanza como Error, así que concatenar aquí producía "Error: Error: …".
      // Se limpian los prefijos para que el usuario lea el mensaje tal cual —
      // importa sobre todo en el bloqueo de cambios duplicados (#A63).
      const msg = (error instanceof Error ? error.message : String(error))
        .replace(/^(Error:\s*)+/i, '')
        .trim();
      alert(msg || 'Ocurrió un error al enviar la solicitud. Intenta de nuevo.');
    } finally {
      setLoading(false);
    }
  };

  // #A139: al cerrar la pregunta por la OT («Agregar y enviar» o «Enviar sin OT») se vuelve a enviar.
  // Va en un efecto, no en el clic: setFormData no se refleja dentro del mismo manejador, y aquí
  // handleSubmit ya es el del render nuevo, con la OT escrita o la confirmación puesta.
  useEffect(() => {
    if (!otResubmitTick) return;
    handleSubmit({ preventDefault: () => { /* sin evento real */ } } as unknown as React.FormEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otResubmitTick]);

  return (
    <div className="bg-white shadow-lg rounded-lg overflow-hidden">

      {/* HEADER WITH CONTEXT BANNER */}
      <div className="bg-gray-50 border-b border-gray-200">
        <div className="px-6 py-4">
          <h2 className="text-lg font-medium text-gray-900">
            {isModification ? 'Solicitar Modificación de Viaje' : 'Nueva Solicitud de Viaje'}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {isModification ? 'Actualice los datos necesarios. Se generará una nueva solicitud vinculada a la original.' : 'Diligencie todos los campos obligatorios.'}
          </p>
        </div>

        {isModification && initialData && (
          <div className="bg-yellow-50 px-6 py-2 border-t border-yellow-200 flex items-center gap-2">
            <span className="text-lg">⚠️</span>
            <div className="text-sm text-yellow-800">
              <span className="font-bold">Estás modificando la solicitud <span className="underline">{initialData.requestId}</span>.</span>
              {initialData.status === RequestStatus.RESERVED && (
                <div className="text-red-600 font-bold mt-1">
                  ¡ATENCIÓN! La solicitud original ya tiene tiquetes comprados. Este cambio generará costos extra.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-6 space-y-8">

        {/* MULTIDESTINO: con tramos ya creados (reintento pendiente), el form
            queda bloqueado — el snapshot está congelado y editar mentiría. */}
        <fieldset disabled={isLocked} className="space-y-8 border-0 p-0 m-0 min-w-0">

        {/* Section 1: General Info */}
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-gray-700">Empresa *</label>
              <select name="company" required className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.company} onChange={handleInputChange}>
                <option value="">Seleccione...</option>
                {COMPANIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Sede *</label>
              <select name="site" required className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.site} onChange={handleInputChange} disabled={isSitesLoading}>
                <option value="">{isSitesLoading ? 'Cargando...' : 'Seleccione...'}</option>
                {sites.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          {/* Recordatorio pedido en la reunión Tiquetes/Aviatur (2026-09-10): el
              viaje se carga al centro de costos elegido aquí, y el aprobador de
              área sale de USUARIOS, por el primer pasajero. Desde #A133, con un
              centro de costos de otra unidad aprueba también su responsable. */}
          <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-bold">⚠️ Verifique la unidad de negocio y el centro de costos.</span>{' '}
            {ouOn ? (
              <>
                El costo del viaje se cargará exactamente a los que seleccione aquí y contará en el presupuesto de esa unidad.
                El aprobador es el que tiene asignado el primer pasajero; si la unidad no es la del primer pasajero, la solicitud
                la aprueba también el responsable de la unidad que paga.
              </>
            ) : (
              <>
                El costo del viaje se cargará exactamente a los que seleccione aquí. El aprobador no cambia por
                esta elección: es el que tiene asignado en el sistema el primer pasajero.
              </>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700">Unidad de Negocio *</label>
                <select name="businessUnit" required className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.businessUnit} onChange={handleInputChange} disabled={availableBusinessUnits.length === 0}>
                  <option value="">{availableBusinessUnits.length === 0 ? 'Cargando...' : 'Seleccione...'}</option>
                  {/* #A133: la del primer pasajero se marca, para que se note si se elige otra. */}
                  {availableBusinessUnits.map(u => <option key={u} value={u}>{u}{travelerUnit && unitKey(u) === unitKey(travelerUnit) ? ' · unidad del viajero' : ''}</option>)}
                </select>
                <BudgetUsageBar empresa={formData.company} unidad={ouOn ? chargingUnit : formData.businessUnit} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">Orden de Trabajo (Opcional)</label>
                <input
                  type="text"
                  name="workOrder"
                  placeholder={WORK_ORDER_PLACEHOLDER}
                  className={`mt-1 block w-full bg-white rounded-md shadow-sm sm:text-sm border p-2 text-gray-900 ${workOrderError
                    ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                    : 'border-gray-300 focus:border-brand-red focus:ring-brand-red'}`}
                  value={formData.workOrder}
                  onChange={(e) => { setWorkOrderError(null); handleInputChange(e); }}
                  onBlur={(e) => {
                    // Al salir del campo se normaliza lo que se pueda (mayúsculas,
                    // separadores, prefijo faltante) y se avisa si no es una OT.
                    const check = validateWorkOrder(e.target.value);
                    setWorkOrderError(check.ok ? null : check.error || null);
                    if (check.ok && check.value !== formData.workOrder) {
                      setFormData(prev => ({ ...prev, workOrder: check.value }));
                    }
                  }}
                />
                {workOrderError ? (
                  <p className="text-[11px] text-red-600 mt-1">{workOrderError}</p>
                ) : (
                  <p className="text-[10px] text-gray-500 mt-1 italic">
                    Formato: <span className="font-mono">{WORK_ORDER_PLACEHOLDER}</span> — prefijo OT, 2 letras de empresa,
                    3 de ciudad y el número. Si registra una OT, el costo se carga a la orden y no afecta el presupuesto
                    de la unidad. Si el viaje no tiene OT, deje el campo vacío.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-medium text-gray-700">Centro de Costos *</label>
                <select name="costCenter" required className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.costCenter} onChange={handleInputChange} disabled={!formData.businessUnit || filteredCostCenters.length === 0}>
                  <option value="">{!formData.businessUnit ? 'Seleccione Unidad Primero' : 'Seleccione...'}</option>
                  {filteredCostCenters.map(c => (
                    <option key={c.code} value={c.code}>{c.code === 'VARIOS' ? 'VARIOS' : `${c.code} - ${c.name || ''}`}</option>
                  ))}
                </select>
                {/* #A133: la unidad que paga no es la del primer pasajero */}
                {renderOtherUnitNotice('arriba')}
                {formData.costCenter === 'VARIOS' && (
                  <div className="mt-3 bg-gray-50 p-3 rounded-md border border-gray-200">
                    <div className="flex gap-2 mb-2">
                      <input
                        type="text"
                        className="flex-1 rounded-md border-gray-300 shadow-sm border p-1 bg-white text-gray-900"
                        placeholder="Ej: 0101"
                        value={variousCCInput}
                        onChange={(e) => setVariousCCInput(e.target.value)}
                        onKeyDown={(e) => {
                          // FIX (#A11): Enter dentro de <form> dispara submit por default.
                          // Aquí queremos que Enter agregue el CC, no envíe el formulario.
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddVariousCC();
                          }
                        }}
                      />
                      <button type="button" onClick={handleAddVariousCC} className="bg-brand-red text-white text-xs px-3 py-1 rounded font-bold">Agregar</button>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {variousCCList.map((cc, idx) => {
                        const ccObj = filteredCostCenters.find(c => c.code === cc);
                        return (
                          <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 border border-gray-300">
                            {cc}{ccObj ? ` - ${ccObj.name}` : ''}
                            <button type="button" onClick={() => handleRemoveVariousCC(cc)} className="ml-1 text-gray-500 hover:text-red-500 font-bold">✕</button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <hr />

        {/* Section 2: Passengers */}
        <div>
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-md font-medium text-gray-900">Pasajeros ({passengers.length})</h3>
            {passengers.length < MAX_PASSENGERS && (
              <button type="button" onClick={addPassenger} className="text-sm text-brand-red font-semibold hover:text-red-700">+ Agregar Pasajero</button>
            )}
          </div>
          <div className="space-y-4">
            {passengers.map((p, idx) => {
              const inDb = isPassengerInDb(p.idNumber);
              // Pasajeros 2-5 pueden ser externos: si la cédula no está en el
              // directorio, habilitamos inputs manuales para nombre + correo.
              const allowManual = idx > 0 && p.idNumber && !inDb;
              // Pasajero 1 bloqueante: si tiene cédula pero no matchea el
              // directorio, muestra error rojo (define el aprobador de área).
              const firstPassengerMissing = idx === 0 && p.idNumber && !inDb;
              // Fecha de nacimiento: solo en vuelos y cuando le falta al pasajero.
              const birthKey = sanitizeCedulaClient(p.idNumber);
              const birthNeed = firstPassengerMissing ? false : birthdateNeeded(birthKey);
              const showBirthdate = birthNeed === true;
              // Consultando por primera vez para esta cédula.
              const birthChecking = birthNeed === null;
              // Ya tiene fecha: se confirma sin mostrarla (el backend no la envía).
              const birthOnFile = birthNeed === false && !isHotelOnly && !!birthKey && !!birthdateStatuses[birthKey]?.hasBirthdate;
              const birthValue = passengerBirthdates[birthKey] || '';
              const birthCheck = birthValue ? validateBirthdate(birthValue, todayIsoLocal()) : null;
              const birthRegistered = !!birthdateStatuses[birthKey]?.registered;
              // Celular (opcional, #A75). El error se muestra cuando ya hay 10+
              // dígitos, para no marcar el número mientras se escribe.
              const showPhone = !firstPassengerMissing && phoneOffered(birthKey) === true;
              const phoneValue = passengerPhones[birthKey] || '';
              const phoneCheck = phoneValue ? validateOptionalPhone(phoneValue) : null;
              const phoneShowError = !!phoneCheck && !phoneCheck.ok && phoneValue.replace(/\D/g, '').length >= 10;
              // #A141: tipo de documento y número de pasaporte opcional (internacional, con cédula).
              const docType = passengerDocType(p);
              const showPassportNumber = !firstPassengerMissing && passportNumberOffered(p, birthKey);
              const passportValue = passengerPassports[birthKey] || '';
              const passportCheck = passportValue ? validateOptionalPassport(passportValue) : null;
              const passportShowError = !!passportCheck && !passportCheck.ok && normalizeDocId(passportValue).length >= 5;
              // Externo con pasaporte: su documento debe ser un pasaporte válido (se avisa desde 5 caracteres).
              const externalPassportCheck = allowManual && docType === 'PASAPORTE' && birthKey.length >= 5 ? validateOptionalPassport(birthKey) : null;
              return (
              <div key={idx} className="flex flex-col gap-3 bg-gray-50 p-4 rounded-md">
                <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
                  <div className="flex-1 w-full sm:w-auto">
                    <label className="block text-xs font-medium text-gray-500">Cédula o pasaporte *</label>
                    <input type="text" required autoComplete="off" maxLength={30} data-doc-input={idx} className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900 uppercase" value={p.idNumber} onChange={(e) => handlePassengerChange(idx, 'idNumber', e.target.value)} />
                    {inDb && docType === 'PASAPORTE' && (
                      <p className="text-[11px] text-gray-500 mt-1" data-doc-registered-passport>🛂 Registrado con pasaporte (no tiene cédula colombiana).</p>
                    )}
                  </div>
                  <div className="flex-1 w-full sm:w-auto">
                    <label className="block text-xs font-medium text-gray-500">Nombre *</label>
                    <input type="text" required readOnly={inDb} className={`mt-1 block w-full rounded-md border-gray-300 shadow-sm sm:text-sm border p-2 text-gray-900 ${inDb ? 'bg-gray-200 cursor-not-allowed' : 'bg-white'}`} value={p.name} onChange={(e) => handlePassengerChange(idx, 'name', e.target.value)} />
                  </div>
                  {passengers.length > 1 && (
                    <button type="button" onClick={() => removePassenger(idx)} className="text-red-500 p-2 hover:bg-red-50 rounded">🗑️</button>
                  )}
                </div>
                {allowManual && (
                  <div className="flex flex-col sm:flex-row gap-4">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-gray-500">
                        Correo del pasajero {idx + 1} (opcional)
                      </label>
                      <input
                        type="email"
                        className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                        value={p.email}
                        onChange={(e) => handlePassengerChange(idx, 'email', e.target.value.toLowerCase().trim())}
                        placeholder="externo@ejemplo.com"
                      />
                      <p className="text-[11px] text-amber-700 mt-1">
                        Este documento no está en el directorio. Escriba manualmente el nombre y correo (si aplica) del pasajero externo.
                      </p>
                    </div>
                    <div className="flex-1">
                      {/* #A141: un documento con letras ya es un pasaporte; uno solo con números puede serlo. */}
                      {docIdHasLetters(p.idNumber) ? (
                        <p className="text-[11px] text-gray-600 mt-5" data-doc-external-passport>
                          🛂 Se registra como <strong>pasaporte</strong> (tiene letras: ninguna cédula colombiana las tiene).
                        </p>
                      ) : (
                        <label className="flex items-start gap-2 mt-5 text-xs text-gray-700 cursor-pointer">
                          <input
                            type="checkbox"
                            data-doc-passport-check={idx}
                            className="mt-0.5"
                            checked={docType === 'PASAPORTE'}
                            onChange={(e) => {
                              const next = [...passengers];
                              next[idx] = { ...next[idx] };
                              if (e.target.checked) next[idx].idType = 'PASAPORTE';
                              else delete next[idx].idType;
                              setPassengers(next);
                            }}
                          />
                          <span>Es un <strong>pasaporte</strong>: el pasajero no tiene cédula colombiana.</span>
                        </label>
                      )}
                      {externalPassportCheck && !externalPassportCheck.ok && (
                        <p className="text-[11px] text-red-600 mt-1">{externalPassportCheck.error}</p>
                      )}
                    </div>
                  </div>
                )}
                {/* #A133: la unidad de negocio del primer pasajero: decide su aprobador y si el viaje se carga a otra unidad. */}
                {idx === 0 && ouOn && firstPassenger && (registeredUnit ? (
                  <div data-unit-onfile className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-700">
                    <span className="font-bold">🏢 Unidad de negocio: {registeredUnit}</span>
                    <span className="text-gray-500"> — la registrada en la plataforma. Si no es la suya, avísele al área de compras.</span>
                  </div>
                ) : (
                  <div className="rounded-md border border-sky-200 bg-sky-50 p-3">
                    <label className="block text-xs font-medium text-sky-900">
                      🏢 ¿A qué unidad de negocio pertenece {(p.name || '').trim() || 'el primer pasajero'}? *
                    </label>
                    <select
                      required
                      data-unit-for-first
                      className="mt-1 block w-full sm:w-80 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                      value={declaredUnit}
                      onChange={(e) => setDeclaredUnit(e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      {availableBusinessUnits.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                    <p className="text-[11px] text-sky-800 mt-1 leading-relaxed">
                      La unidad donde trabaja, aunque este viaje lo pague otra. Se guarda una sola vez en su perfil y no se vuelve a
                      preguntar; si se equivoca, el área de compras la corrige.
                    </p>
                  </div>
                ))}
                {idx === 0 && renderOtherUnitNotice('pasajero')}
                {birthChecking && (
                  <div data-birthdate-checking={birthKey} className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-600 animate-pulse">
                    Verificando fecha de nacimiento de <strong>{(p.name || '').trim() || `pasajero ${idx + 1}`}</strong>…
                  </div>
                )}
                {birthOnFile && (
                  <div data-birthdate-onfile={birthKey} className="bg-green-50 border border-green-200 rounded px-3 py-2 text-xs text-green-800">
                    <span className="font-bold">✓ Fecha de nacimiento registrada</span>
                    <span className="text-green-700"> — no es necesario ingresarla.</span>
                  </div>
                )}
                {showBirthdate && (
                  <div className="rounded-md border border-sky-200 bg-sky-50 p-3">
                    <label className="block text-xs font-medium text-sky-900">
                      🎂 Fecha de nacimiento de {(p.name || '').trim() || `el pasajero ${idx + 1}`} *
                    </label>
                    <DateInput
                      required
                      max={todayIsoLocal()}
                      dataAttrs={{ 'data-birthdate-for': birthKey }}
                      wrapperClassName="w-full sm:w-56"
                      className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                      value={birthValue}
                      onChange={(v) => setPassengerBirthdates(prev => ({ ...prev, [birthKey]: v }))}
                    />
                    {birthCheck && !birthCheck.ok && (
                      <p className="text-[11px] text-red-600 mt-1">{birthCheck.error}</p>
                    )}
                    <p className="text-[11px] text-sky-800 mt-1 leading-relaxed">
                      La exigen las aerolíneas y agencias de viaje para emitir el tiquete.{' '}
                      {birthdateFetchFailed
                        ? 'No pudimos verificar si ya está registrada; ingrésela para continuar.'
                        : birthRegistered
                          ? 'Se guarda una sola vez en su perfil y no se volverá a pedir.'
                          : 'Como este pasajero no está registrado en el sistema, se guarda solo en esta solicitud.'}
                    </p>
                  </div>
                )}
                {showPhone && (
                  <div className="rounded-md border border-gray-200 bg-white p-3">
                    <label className="block text-xs font-medium text-gray-700">
                      📱 Celular de {(p.name || '').trim() || `el pasajero ${idx + 1}`}{' '}
                      <span className="font-normal text-gray-500">(opcional)</span>
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      maxLength={20}
                      placeholder="300 123 4567"
                      data-phone-for={birthKey}
                      className="mt-1 block w-full sm:w-56 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                      value={phoneValue}
                      onChange={(e) => {
                        const v = e.target.value;
                        setPassengerPhones(prev => ({ ...prev, [birthKey]: v }));
                      }}
                    />
                    {phoneShowError && phoneCheck && (
                      <p className="text-[11px] text-red-600 mt-1">{phoneCheck.error}</p>
                    )}
                    <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                      Para que el área de compras pueda contactar al pasajero si surge algo con el tiquete.{' '}
                      {birthRegistered
                        ? 'Se guarda una sola vez en su perfil.'
                        : 'Como este pasajero no está registrado en el sistema, se guarda solo en esta solicitud.'}
                    </p>
                  </div>
                )}
                {showPassportNumber && (
                  <div className="rounded-md border border-gray-200 bg-white p-3">
                    <label className="block text-xs font-medium text-gray-700">
                      🛂 Número de pasaporte de {(p.name || '').trim() || `el pasajero ${idx + 1}`}{' '}
                      <span className="font-normal text-gray-500">(opcional)</span>
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      maxLength={30}
                      placeholder="AB123456"
                      data-passport-for={birthKey}
                      className="mt-1 block w-full sm:w-56 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900 uppercase"
                      value={passportValue}
                      onChange={(e) => {
                        const v = normalizeDocId(e.target.value);
                        setPassengerPassports(prev => ({ ...prev, [birthKey]: v }));
                      }}
                    />
                    {passportShowError && passportCheck && (
                      <p className="text-[11px] text-red-600 mt-1">{passportCheck.error}</p>
                    )}
                    <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                      Así el área de compras no tiene que pedírselo para comprar el tiquete. Solo lo ve el área de compras.{' '}
                      {birthRegistered
                        ? 'Se guarda una sola vez en su perfil.'
                        : 'Como este pasajero no está registrado en el sistema, se guarda solo en esta solicitud.'}
                    </p>
                  </div>
                )}
                {firstPassengerMissing && integrantes.length > 0 && (
                  <div className="rounded-md border border-red-300 bg-red-50 p-3">
                    <p className="text-xs text-red-800 font-semibold">
                      ⚠️ Cédula o pasaporte no encontrado en el directorio.
                    </p>
                    <p className="text-[11px] text-red-700 mt-1 leading-relaxed">
                      El primer pasajero debe estar registrado — de su ficha se toma el aprobador
                      que autorizará la solicitud. Verifique el número; si la persona no está
                      registrada, contacte al área de compras o al administrador del aplicativo
                      para que la agreguen antes de continuar.
                    </p>
                  </div>
                )}
                {firstPassengerMissing && integrantes.length === 0 && (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
                    <p className="text-xs text-amber-900 font-semibold">
                      ⚠️ No se pudo cargar el directorio de usuarios.
                    </p>
                    <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                      No estamos pudiendo validar la cédula contra el directorio en este momento
                      (posible problema temporal de red o del servidor). Por favor recargue la
                      página con <strong>Ctrl + Shift + R</strong> o cierre la pestaña y vuelva
                      a iniciar sesión. Si el problema persiste, contacte al administrador
                      del aplicativo — no se debe a un problema con su cédula.
                    </p>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </div>

        {/* PASAPORTES — solo internacional. Aparece tras la sección de pasajeros y
            antes del itinerario. Bloquea el submit si alguna cédula está sin pasaporte. */}
        {isInternational && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-md font-bold text-blue-900 uppercase tracking-wide">📘 Pasaportes (Internacional)</h3>
              {passportLoading && (
                <span className="text-[11px] text-blue-700 animate-pulse">Verificando…</span>
              )}
            </div>
            <p className="text-xs text-blue-800 leading-relaxed">
              Las solicitudes internacionales exigen pasaporte de TODOS los pasajeros.
              Si la persona ya cargó su pasaporte en una solicitud anterior, lo detectamos automáticamente y no hace falta volver a cargarlo.
            </p>
            {passportError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded">
                {passportError}
              </div>
            )}
            <div className="space-y-2">
              {passengers.map((p, idx) => {
                const cedulaDisplay = (p.idNumber || '').trim();
                const cedulaKey = sanitizeCedulaClient(p.idNumber);
                const nombre = (p.name || '').trim();
                if (!cedulaKey) {
                  return (
                    <div key={`pass-${idx}`} className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-500">
                      Pasajero {idx + 1}: complete la cédula o el pasaporte primero para verificar el pasaporte.
                    </div>
                  );
                }
                const status = passportStatuses[cedulaKey];
                const isReady = !!status?.hasPassport;
                const isWaiting = passportLoading && !status;
                if (isWaiting) {
                  return (
                    <div key={`pass-${idx}`} className="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs text-gray-600 animate-pulse">
                      Verificando pasaporte de <strong>{nombre || `pasajero ${idx + 1}`}</strong>…
                    </div>
                  );
                }
                if (isReady) {
                  const fechaTxt = status?.uploadedAt
                    ? formatToDDMMYYYY(status.uploadedAt.split('T')[0])
                    : '—';
                  return (
                    <div key={`pass-${idx}`} className="bg-green-50 border border-green-200 rounded px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs text-green-800">
                        <span className="font-bold">✓ {nombre || `pasajero ${idx + 1}`}</span>
                        <span className="text-green-700"> — {docTypeLabel(passengerDocType(p))} {cedulaDisplay} — pasaporte cargado el {fechaTxt}</span>
                        {status?.source === 'DRIVE' && (
                          <span className="ml-2 text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded">Encontrado en cargas previas</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {status?.fileUrl && (
                          <a
                            href={status.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="bg-green-700 text-white text-[11px] uppercase font-bold px-3 py-1 rounded hover:bg-green-800"
                          >
                            Ver
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setPassportModal({ cedula: cedulaKey, nombre, isReplace: true })}
                          className="text-[11px] uppercase font-bold text-blue-700 underline hover:text-blue-900"
                        >
                          Reemplazar
                        </button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div key={`pass-${idx}`} className="bg-red-50 border border-red-300 rounded px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs text-red-800">
                      <span className="font-bold">✗ {nombre || `pasajero ${idx + 1}`}</span>
                      <span className="text-red-700"> — {docTypeLabel(passengerDocType(p))} {cedulaDisplay} — falta cargar pasaporte</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPassportModal({ cedula: cedulaKey, nombre, isReplace: false })}
                      className="bg-brand-red text-white text-[11px] uppercase font-bold px-3 py-1 rounded hover:bg-red-700"
                    >
                      Cargar pasaporte
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <hr />

        {/* Section 3: Mode + Itinerary */}
        <div>
          <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
            <h3 className="text-md font-medium text-gray-900">{isHotelOnly ? 'Hospedaje' : 'Itinerario'}</h3>
            <div className="flex items-center gap-4 flex-wrap">
              {/* MULTIDESTINO toggle — solo en creación de vuelos */}
              {!isModification && !isHotelOnly && (
                <label className={`flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-bold transition ${multiDestino ? 'bg-purple-50 border-purple-300 text-purple-800' : 'bg-white border-gray-300 text-gray-600'} ${(loading || isLocked) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 text-purple-600 border-gray-300 rounded focus:ring-purple-500"
                    checked={multiDestino}
                    disabled={loading || isLocked}
                    onChange={(e) => handleMultiDestinoToggle(e.target.checked)}
                  />
                  🧭 Viaje multidestino
                </label>
              )}
              {/* International badge (auto) */}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isInternational"
                  checked={isInternational}
                  readOnly
                  disabled
                  className="focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded bg-gray-100 cursor-not-allowed"
                />
                <label htmlFor="isInternational" className="text-sm font-bold text-blue-900">¿Internacional? (Auto)</label>
              </div>
              <div className="h-6 w-px bg-gray-300"></div>
              {/* MODE PILLS: 3 opciones. Con multidestino activo, cambiar de modo
                  corrompería el estado por-tramo → se bloquean (menos "Solo Ida",
                  que es el modo forzado de cada tramo). */}
              <div className="flex bg-gray-200 p-1 rounded-lg">
                <button type="button" onClick={() => { setRequestMode('FLIGHT'); setTripType('ROUND_TRIP'); }}
                  disabled={multiDestino || isLocked}
                  title={multiDestino ? 'Desactive multidestino para cambiar de modo' : undefined}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition disabled:opacity-40 disabled:cursor-not-allowed ${requestMode === 'FLIGHT' && tripType === 'ROUND_TRIP' ? 'bg-white shadow text-brand-red' : 'text-gray-500'}`}>
                  ✈️ Ida y Regreso
                </button>
                <button type="button" onClick={() => { setRequestMode('FLIGHT'); setTripType('ONE_WAY'); }}
                  disabled={isLocked}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition disabled:opacity-40 disabled:cursor-not-allowed ${requestMode === 'FLIGHT' && tripType === 'ONE_WAY' ? 'bg-white shadow text-brand-red' : 'text-gray-500'}`}>
                  ✈️ Solo Ida
                </button>
                <button type="button" onClick={() => setRequestMode('HOTEL_ONLY')}
                  disabled={multiDestino || isLocked}
                  title={multiDestino ? 'Desactive multidestino para cambiar de modo' : undefined}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition disabled:opacity-40 disabled:cursor-not-allowed ${isHotelOnly ? 'bg-white shadow text-brand-red' : 'text-gray-500'}`}>
                  🏨 Solo Hospedaje
                </button>
              </div>
            </div>
          </div>

          {/* En multidestino, el bloque del Tramo 1 (ciudades + fecha + hospedaje)
              va en la misma caja morada que los tramos extra. */}
          <div className={multiDestino ? 'border border-purple-200 rounded-lg p-4 bg-purple-50/40' : ''}>
          {multiDestino && (
            <div className="mb-2 flex items-center gap-2">
              <span className="bg-purple-100 text-purple-800 text-xs font-bold px-2 py-0.5 rounded">Tramo 1 de {extraTramos.length + 1}</span>
              {legIntl(formData.origin || '', formData.destination || '') === true && (
                <span className="bg-blue-100 text-blue-800 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-200">Internacional 🌍</span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Ciudad Origen — solo para vuelos */}
            {!isHotelOnly && (
              <div>
                <label className="block text-sm font-medium text-gray-700">Ciudad Origen *</label>
                <CityCombobox
                  name="origin"
                  value={formData.origin || ''}
                  cities={cities}
                  isLoading={isCitiesLoading}
                  onChange={handleCityChange}
                />
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700">{isHotelOnly ? 'Ciudad del Hospedaje *' : 'Ciudad Destino *'}</label>
              <CityCombobox
                name="destination"
                value={formData.destination || ''}
                cities={cities}
                isLoading={isCitiesLoading}
                onChange={handleCityChange}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">{isHotelOnly ? 'Fecha Check-in *' : 'Fecha Ida *'}</label>
              <DateInput name="departureDate" required min={todayIsoLocal()} className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.departureDate} onChange={(v) => setFormData(prev => ({ ...prev, departureDate: v }))} />
            </div>
            {/* Hora vuelo ida — solo para vuelos */}
            {!isHotelOnly && (
              <div>
                <label className="block text-sm font-medium text-gray-700">Hora Requerida de Vuelo - Ida (Pref.)</label>
                <TimeInput name="departureTimePreference" className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.departureTimePreference} onChange={(v) => setFormData(prev => ({ ...prev, departureTimePreference: v }))} ariaLabel="Hora requerida de vuelo de ida" />
              </div>
            )}
            {/* Fecha Check-out / Vuelta — hotel-only o round-trip */}
            {(isHotelOnly || tripType === 'ROUND_TRIP') && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700">{isHotelOnly ? 'Fecha Check-out *' : 'Fecha Vuelta *'}</label>
                  <DateInput
                    name="returnDate"
                    required
                    disabled={!formData.departureDate}
                    min={formData.departureDate || todayIsoLocal()}
                    className={`mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900 ${!formData.departureDate ? 'bg-gray-100 cursor-not-allowed' : 'bg-white animate-pulse-subtle'}`}
                    value={formData.returnDate}
                    onChange={(v) => setFormData(prev => ({ ...prev, returnDate: v }))}
                  />
                </div>
                {/* Hora vuelo vuelta — solo para vuelos round-trip, NO para hotel-only */}
                {!isHotelOnly && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Hora Requerida de Vuelo - Vuelta (Pref.)</label>
                    <TimeInput name="returnTimePreference" className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.returnTimePreference} onChange={(v) => setFormData(prev => ({ ...prev, returnTimePreference: v }))} ariaLabel="Hora requerida de vuelo de vuelta" />
                  </div>
                )}
              </>
            )}
          </div>

          {/* MULTIDESTINO: hospedaje del Tramo 1 dentro de su bloque, con la
              misma estructura que los tramos extra. */}
          {multiDestino && (
            <div className="mt-4">
              <div className="flex items-center gap-3 mb-2">
                <input id="hotelTramo1" type="checkbox" className="focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded"
                  checked={requiresHotel} disabled={loading || isLocked}
                  onChange={(e) => {
                    setRequiresHotel(e.target.checked);
                    if (e.target.checked && (!numberOfNights || numberOfNights <= 0)) {
                      const s = suggestedNightsForLeg(0);
                      if (s > 0) setNumberOfNights(s);
                    }
                  }} />
                <label htmlFor="hotelTramo1" className="text-sm font-medium text-gray-700">
                  ¿Requiere Hospedaje en el Tramo 1?
                  {formData.destination && (
                    <span className="text-blue-700 font-semibold"> (hospedaje en {formData.destination.split(',')[0].trim()})</span>
                  )}
                </label>
              </div>
              {requiresHotel && (
                <div className="bg-blue-50 p-4 rounded-md border border-blue-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Nombre del Hotel (Preferencia) *</label>
                    <input type="text" name="hotelName" required
                      className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 uppercase text-gray-900"
                      value={formData.hotelName} disabled={loading || isLocked}
                      onChange={handleInputChange} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Número de Noches *</label>
                    <input type="number" min={1} required
                      className="mt-1 block w-32 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900"
                      value={numberOfNights || ''} disabled={loading || isLocked}
                      onChange={(e) => setNumberOfNights(parseInt(e.target.value) || 0)} />
                    {suggestedNightsForLeg(0) > 0 && (
                      <p className="text-[11px] text-gray-500 mt-1 italic">Sugerencia: {suggestedNightsForLeg(0)} noche{suggestedNightsForLeg(0) > 1 ? 's' : ''} (hasta el siguiente tramo).</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>

          {/* MULTIDESTINO: tramos extra — cada tramo trae su propio hospedaje. */}
          {multiDestino && extraTramos.map((t, i) => (
            <TramoFields
              key={`tramo-${i}`}
              index={i}
              tramo={t}
              totalLegs={extraTramos.length + 1}
              cities={cities}
              isCitiesLoading={isCitiesLoading}
              minDate={(i === 0 ? formData.departureDate : extraTramos[i - 1].departureDate) || formData.departureDate || todayIsoLocal()}
              intl={legIntl(t.origin, t.destination)}
              suggestedNights={suggestedNightsForLeg(i + 1)}
              disabled={loading || isLocked}
              onUpdate={updateTramo}
              onRemove={removeTramo}
            />
          ))}
          {multiDestino && extraTramos.length < MAX_EXTRA_TRAMOS && (
            <button type="button" onClick={addTramo} disabled={loading || isLocked}
              className="mt-3 text-sm text-purple-700 font-semibold hover:text-purple-900 disabled:opacity-50">
              + Agregar tramo
            </button>
          )}
        </div>

        {/* Maleta de bodega (#A95): la pide el manual COM-P-02. Solo vuelos, una vez por solicitud. */}
        {!isHotelOnly && (
          <div className="flex items-start gap-3 bg-gray-50 border border-gray-200 rounded-md p-3" data-checked-baggage-field>
            <input id="checkedBaggage" type="checkbox" className="mt-0.5 focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded"
              checked={checkedBaggage} disabled={loading || isLocked} onChange={(e) => setCheckedBaggage(e.target.checked)} />
            <label htmlFor="checkedBaggage" className="text-sm text-gray-700">
              <span className="font-medium">¿Lleva maleta de bodega?</span>
              <span className="block text-xs text-gray-500">Márquela si algún pasajero necesita despachar equipaje, además de la maleta de mano. El área de compras la tiene en cuenta al elegir la tarifa.</span>
              {/* #A103: prevención (decisión de Yurani, 19-oct): pedirla después cuesta el cambio. */}
              <span className="block text-xs text-amber-800 mt-0.5" data-baggage-later-hint>Si cree que la va a necesitar, márquela ahora: agregarla después cuesta el cambio y la diferencia de tarifa.</span>
            </label>
          </div>
        )}

        {/* Section 4: Hotel — siempre visible y forzado para hotel-only, toggle para vuelos.
            En multidestino NO se renderiza: el hospedaje del Tramo 1 vive dentro de su bloque. */}
        {!multiDestino && (<>
        <hr />

        <div>
          {!isHotelOnly && (
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center h-5">
                <input id="hotel" type="checkbox" className="focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded" checked={requiresHotel} onChange={(e) => setRequiresHotel(e.target.checked)} />
              </div>
              <div className="text-sm"><label htmlFor="hotel" className="font-medium text-gray-700">¿Requiere Hospedaje?</label></div>
            </div>
          )}
          {isHotelOnly && (
            <h3 className="text-md font-medium text-gray-900 mb-4">Detalles del Hospedaje</h3>
          )}
          {(requiresHotel || isHotelOnly) && (
            <div className="bg-blue-50 p-4 rounded-md border border-blue-100 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">{isHotelOnly ? 'Nombre del Hotel *' : 'Nombre del Hotel (Preferencia) *'}</label>
                <input type="text" name="hotelName" required className="mt-1 block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 uppercase text-gray-900" value={formData.hotelName} onChange={handleInputChange} />
              </div>
              <div className="bg-white p-3 rounded border border-gray-200">
                {/* Para hotel-only: noches se calculan automáticamente desde check-in/check-out.
                    Para vuelos round-trip: opción de noches diferentes al vuelo.
                    Para solo ida: noches manuales. */}
                {!isHotelOnly && tripType === 'ROUND_TRIP' && (
                  <div className="flex items-center gap-2 mb-2">
                    <input id="manualNights" type="checkbox" className="focus:ring-brand-red h-4 w-4 text-brand-red border-gray-300 rounded" checked={manualNights} onChange={(e) => setManualNights(e.target.checked)} />
                    <label htmlFor="manualNights" className="text-xs text-gray-700 font-bold">¿Fechas de hospedaje diferentes al vuelo?</label>
                  </div>
                )}
                {(isHotelOnly || (!manualNights && (tripType === 'ROUND_TRIP' || isHotelOnly))) ? (
                  <div><span className="text-sm text-gray-600">Noches calculadas: </span><span className="font-bold text-gray-900 text-lg">{numberOfNights}</span></div>
                ) : (manualNights || tripType === 'ONE_WAY') ? (
                  <div>
                    <label className="block text-sm font-medium text-gray-700">Número de Noches *</label>
                    <input type="number" min="1" required className="mt-1 block w-32 bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={numberOfNights} onChange={(e) => setNumberOfNights(parseInt(e.target.value) || 0)} />
                  </div>
                ) : (
                  <div><span className="text-sm text-gray-600">Noches calculadas: </span><span className="font-bold text-gray-900 text-lg">{numberOfNights}</span></div>
                )}
              </div>
            </div>
          )}
        </div>
        </>)}

        <hr />

        {/* Section 5: Observations */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Motivo del Viaje / Observaciones (Describa el propósito para el aprobador)</label>
          <textarea name="comments" rows={3} className="block w-full bg-white rounded-md border-gray-300 shadow-sm focus:border-brand-red focus:ring-brand-red sm:text-sm border p-2 text-gray-900" value={formData.comments} onChange={handleInputChange} />
        </div>

        {/* Section 6: MODIFICATION REASON (Only if isModification) */}
        {isModification && (
          <div className="bg-blue-50 p-6 rounded-md border border-blue-200 mt-6">
            <h4 className="text-sm font-bold text-blue-800 uppercase mb-4 border-b border-blue-200 pb-2">Motivo del Cambio (Obligatorio)</h4>
            <div className="mb-4">
              <label className="block text-xs text-gray-600 mb-1">Escriba qué desea cambiar y por qué</label>
              <textarea className="w-full p-2 border rounded text-sm bg-white text-gray-900" rows={3} value={changeReason} onChange={(e) => setChangeReason(e.target.value)} required />
            </div>
          </div>
        )}

        </fieldset>

        {/* ACTIONS & ALERTS */}
        <div className="pt-4 space-y-4">

          {approverPreviewShown.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-md p-3">
              <p className="text-xs font-semibold text-blue-700 uppercase mb-2">Cadena de aprobación estimada</p>
              <div className="space-y-2">
                {approverPreviewShown.map((a, i) => {
                  const isExecutive = a.roles.some(r => r.startsWith('Ejecutivo') || r === 'Aprobación única');
                  return (
                    <div key={i} className={`flex flex-col gap-1 px-3 py-2 rounded ${isExecutive ? 'bg-amber-50 border border-amber-200' : 'bg-white border border-blue-100'}`}>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-gray-900">{a.name}</span>
                        <div className="flex flex-wrap gap-1">
                          {a.roles.map((r, j) => (
                            <span key={j} className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${r.startsWith('Ejecutivo') || r === 'Aprobación única' ? 'bg-amber-200 text-amber-900' : 'bg-blue-200 text-blue-900'}`}>
                              {r}
                            </span>
                          ))}
                        </div>
                      </div>
                      {a.note && <p className="text-[11px] text-gray-500 italic">{a.note}</p>}
                    </div>
                  );
                })}
              </div>
              {!isInternational && approverPreview.length > 0 && approverPreview[0].roles[0] !== 'Aprobación única' && (
                <p className="text-xs text-blue-500 mt-2">* Aprobadores ejecutivos (CEO, Director CDS) podrían requerirse si el costo final supera $1.200.000 COP</p>
              )}
            </div>
          )}

          {/* #A100: fuera de plazo → aprobación de la excepción; justificación obligatoria.
              #A136: el mismo recuadro cuando el viaje lo paga el cliente, con «puede
              necesitar» en vez de «necesita»: esas no esperan, pero se piden igual y
              quedan marcadas fuera de política. */}
          {policyWarns && (
            <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-md space-y-2">
              <p className="text-sm text-amber-900 font-bold">
                ⏳ Esta solicitud {policyHoldApplies ? 'necesita' : 'puede necesitar'} la aprobación de {policyApproverLabel}
              </p>
              <p className="text-xs text-amber-900 leading-relaxed">
                {multiDestino
                  ? <>Tramos fuera de plazo: <strong>{legPolicyViolations.map((v, i) => v ? `Tramo ${i + 1}` : null).filter(Boolean).join(', ')}</strong>.{' '}
                      <strong>Todo el viaje ({extraTramos.length + 1} tramos) {policyHoldApplies ? 'queda en espera' : 'va junto'}</strong>: si un tramo no se puede hacer, los demás tampoco,
                      así que una sola aprobación cubre todos los tramos{policyHoldApplies ? ' (y si se rechaza o vence, se deniegan todos)' : ''}. </>
                  : null}
                La política de viajes pide al menos <strong>{policyApproval?.minDaysNational || 8} días</strong> de anticipación para viajes nacionales
                y <strong>{policyApproval?.minDaysInternational || 30}</strong> para internacionales.{' '}
                {policyHoldApplies
                  ? <>La solicitud se va a crear, pero el área de compras <strong>no la gestiona hasta que {policyApproverLabel} la apruebe</strong>. Le llegará un correo con la decisión;
                      si nadie la aprueba en {policyApproval?.expiryDays || 7} días o antes de la fecha del viaje, queda denegada.
                      Las aprobaciones se revisan en horario laboral.</>
                  : <>La solicitud se va a crear y <strong>puede requerir la aprobación de {policyApproverLabel}</strong> antes de que se compre.
                      En cualquier caso queda <strong>marcada fuera de política</strong> y cuenta en el informe mensual de cumplimiento.</>}
              </p>
              <label className="block text-xs font-bold text-amber-900" htmlFor="policyJustification">
                ¿Por qué no se pudo pedir con más anticipación? <span className="text-red-600">*</span>
              </label>
              <textarea
                id="policyJustification"
                value={policyJustification}
                onChange={(e) => setPolicyJustification(e.target.value)}
                maxLength={policyApproval?.justificationMax || 500}
                rows={3}
                placeholder="Ej.: El cliente confirmó la visita técnica ayer para este jueves."
                className="w-full border border-amber-300 rounded-md p-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 bg-white"
              />
              <p className="text-[11px] text-amber-800">
                {policyHoldApplies
                  ? <>La leerá {policyApproverLabel} antes de decidir</>
                  : <>Queda guardada con la solicitud y la lee {policyApproverLabel} si la revisa</>}
                {' · '}{policyJustification.replace(/\s+/g, ' ').trim().length}/{policyApproval?.justificationMax || 500} caracteres (mínimo {policyApproval?.justificationMin || 10}).
              </p>
            </div>
          )}

          {!policyWarns && (multiDestino ? legPolicyViolations.some(Boolean) : policyViolation) && (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded-r-md animate-pulse">
              <div className="flex">
                <div className="flex-shrink-0">
                  <span className="text-yellow-400 text-xl">⚠️</span>
                </div>
                <div className="ml-3">
                  <p className="text-sm text-yellow-700 font-bold">
                    Solicitud Fuera de Política de Anticipación
                  </p>
                  {multiDestino ? (
                    <p className="text-xs text-yellow-600 mt-1">
                      Tramos fuera de política: {legPolicyViolations.map((v, i) => v ? `Tramo ${i + 1}` : null).filter(Boolean).join(', ')}.
                      {' '}Los viajes internacionales requieren 30 días de anticipación; los nacionales, 8.
                      <br />Esas solicitudes requerirán aprobaciones adicionales.
                    </p>
                  ) : (
                    <p className="text-xs text-yellow-600 mt-1">
                      {isInternational
                        ? "Los viajes internacionales requieren al menos 30 días de anticipación."
                        : "Los viajes nacionales requieren al menos 8 días de anticipación."
                      }
                      <br />Esta solicitud requerirá aprobaciones adicionales.
                    </p>
                  )}
                  {/* #A100: lo que crea el área de compras (p. ej. registrar un viaje ya comprado) no queda en espera. */}
                  {policyApproval && !policyApproval.appliesToUser && !isModification && (
                    <p className="text-xs text-yellow-700 mt-1">
                      Como la crea el área de compras, no queda en espera de {policyApproverLabel}: queda marcada fuera de política y cuenta en el informe de cumplimiento.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MULTIDESTINO: aviso informativo de qué va a pasar al enviar */}
          {multiDestino && !submitError && !isLocked && (
            <div className="bg-purple-50 border border-purple-200 rounded-md p-3 text-xs text-purple-800 leading-relaxed">
              <strong>🧭 Multidestino:</strong> al enviar se crearán <strong>{extraTramos.length + 1} solicitudes</strong> (una por
              tramo), enlazadas entre sí en las observaciones. Cada tramo seguirá su proceso normal de opciones, aprobación y
              reserva por separado.
            </div>
          )}

          {/* MULTIDESTINO: fallo (parcial o total) — tramos creados + tramo fallido + guía */}
          {submitError && (
            <div className="bg-red-50 border border-red-300 rounded-md p-4 text-sm space-y-2">
              <p className="font-bold text-red-800">
                {isLocked ? '⚠️ Creación parcial del multidestino' : '⚠️ No se pudieron crear las solicitudes'}
              </p>
              {Object.keys(createdLegIds).length > 0 && (
                <p className="text-xs text-red-700">
                  Tramos ya creados: {Object.entries(createdLegIds)
                    .sort(([a], [b]) => Number(a) - Number(b))
                    .map(([i, id]) => `Tramo ${Number(i) + 1} → ${id}`)
                    .join(' · ')}
                </p>
              )}
              <p className="text-xs text-red-700">Falló el tramo {submitError.legIndex + 1}: {submitError.message}</p>
              {submitError.maybeCreated && (
                <p className="text-xs font-bold text-red-800">
                  ⚠️ Este tramo PUDO haberse creado a pesar del error. Verifique en "Mis Solicitudes" (en otra pestaña)
                  antes de reintentar, para evitar duplicados.
                </p>
              )}
              {isLocked ? (
                <p className="text-[11px] text-red-600">
                  Use <strong>"Reintentar tramos pendientes"</strong> para crear solo los que faltan, o
                  <strong> "Descartar tramos pendientes"</strong> para terminar aquí — los ya creados son solicitudes válidas.
                </p>
              ) : (
                <p className="text-[11px] text-red-600">
                  No se creó ninguna solicitud. Corrija lo necesario y vuelva a enviar.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3">
            {isLocked && !loading && (
              <button type="button" onClick={handleDiscardPending} className="px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50">
                Descartar tramos pendientes
              </button>
            )}
            <button type="button" onClick={onCancel} className="px-4 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50" disabled={loading || isLocked}
              title={isLocked ? 'Hay tramos creados: use "Reintentar" o "Descartar tramos pendientes".' : undefined}>
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-brand-red hover:bg-red-700 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={loading || !firstPassengerValid || (isInternational && (passportLoading || missingPassportPassengers.length > 0))}
              title={
                !firstPassengerValid
                  ? 'El primer pasajero debe estar registrado en el directorio antes de enviar.'
                  : (isInternational && missingPassportPassengers.length > 0)
                    ? 'Faltan pasaportes por cargar para los pasajeros internacionales.'
                    : (isInternational && passportLoading)
                      ? 'Verificando pasaportes…'
                      : undefined
              }
            >
              {loading
                ? (submitProgress ? `Creando tramo ${submitProgress.current}/${submitProgress.total}…` : 'Procesando...')
                : isLocked
                  ? 'Reintentar tramos pendientes'
                  : (isModification
                    ? 'Confirmar Cambio'
                    : (multiDestino ? `Crear ${extraTramos.length + 1} Solicitudes` : 'Crear Solicitud'))}
            </button>
          </div>
        </div>

      </form>

      {/* #A139: sin OT al enviar → escribirla o confirmar que no se le cobra a ningún cliente */}
      <WorkOrderPrompt
        open={otPromptOpen}
        onUseWorkOrder={(ot) => {
          noteStopped('ot_falta'); // #A138: la OT que faltaba y se agregó (error evitado)
          setFormData(prev => ({ ...prev, workOrder: ot }));
          setWorkOrderError(null);
          setOtPromptOpen(false);
          setOtResubmitTick(t => t + 1);
        }}
        onDeclareNoWorkOrder={() => {
          setNoOtDeclared(true);
          setOtPromptOpen(false);
          setOtResubmitTick(t => t + 1);
        }}
        onBack={() => setOtPromptOpen(false)}
      />

      {passportModal && (
        <PassportUploadModal
          cedula={passportModal.cedula}
          nombre={passportModal.nombre}
          isReplace={passportModal.isReplace}
          onClose={() => setPassportModal(null)}
          onSuccess={handlePassportUploadSuccess}
        />
      )}
    </div>
  );
};
