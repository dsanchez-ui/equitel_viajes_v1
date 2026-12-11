
import { ApiResponse, TravelRequest, CostCenterMaster, SupportData, Integrant, Option, CityMaster, MetricsFilters, MetricsResponse, PurchaseStats, PurchaseStatsFilters, InvoiceReview, InvoiceRegister, InvoiceToRegister, AviaturInbox, InvoiceToLink, PassportStatus, BirthdateStatus, PassengerAdminInfo, PolicyApprovalInfo, PolicyNotice, MeasurementInfo, PolicyHeldResponse, MyApprovalsResponse, ApprovalDecisionResult, TripChangeConfig, TripChangeRequestChanges, ChangeControl, OtherUnitChargesInfo } from '../types';
import { API_BASE_URL } from '../constants';
import type { WorkEntry, WorkSendResult } from '../utils/workTime';

// Global handler so the App can react when the backend reports an expired session.
type SessionExpiredHandler = () => void;
let sessionExpiredHandler: SessionExpiredHandler | null = null;
export function setOnSessionExpired(handler: SessionExpiredHandler | null) {
  sessionExpiredHandler = handler;
}

// --- HEALTH MONITORING -------------------------------------------------------
// Detecta SOLO transport errors (fetch falló, HTTP 5xx, respuesta HTML en vez
// de JSON). NO cuenta errores lógicos del backend ({success:false, error:...})
// porque esos son respuestas válidas. Cuando hay N fallos de transporte
// consecutivos, notifica al listener (App.tsx) que muestra el banner.
type HealthStatus = 'ok' | 'down';
type HealthHandler = (status: HealthStatus) => void;
let healthHandler: HealthHandler | null = null;
let consecutiveTransportFailures = 0;
let reportedHealth: HealthStatus = 'ok';
const TRANSPORT_FAILURE_THRESHOLD = 3; // 3 fallos seguidos ≈ >10s de caída

export function setOnHealthChange(handler: HealthHandler | null) {
  healthHandler = handler;
}

function _notifyTransport(ok: boolean) {
  if (ok) {
    consecutiveTransportFailures = 0;
    if (reportedHealth === 'down') {
      reportedHealth = 'ok';
      if (healthHandler) { try { healthHandler('ok'); } catch (_) { /* noop */ } }
    }
  } else {
    consecutiveTransportFailures++;
    if (consecutiveTransportFailures >= TRANSPORT_FAILURE_THRESHOLD && reportedHealth === 'ok') {
      reportedHealth = 'down';
      if (healthHandler) { try { healthHandler('down'); } catch (_) { /* noop */ } }
    }
  }
}

class GasService {
  private _userEmail: string = '';
  private _sessionToken: string = '';

  setUserEmail(email: string) {
    this._userEmail = email.toLowerCase().trim();
  }

  setSessionToken(token: string) {
    this._sessionToken = token || '';
  }

  getSessionToken(): string {
    return this._sessionToken;
  }

  clearSession() {
    this._sessionToken = '';
    this._userEmail = '';
  }

  /**
   * Universal Bridge using HTTP FETCH.
   *
   * Timeout global vía AbortController. Sin esto, un network stall
   * (servidor colgado, conexión limbo, GAS atorado) deja el fetch sin
   * resolver → callers como handleViewRequest con spinner blocking quedan
   * eternos hasta F5.
   *
   * 45s (subido desde 30s): las ejecuciones reales de GAS (Ejecuciones del
   * proyecto) muestran doPost de 4-7s con picos legítimos de 17-28s bajo
   * cold-start/concurrencia. Con el timeout en 30s, esos picos se abortaban
   * del lado del cliente aunque el servidor sí completaba — y 3 abortos
   * seguidos disparaban el banner de "falla de conectividad". 45s da margen
   * sobre el pico observado sin dejar la UI colgada indefinidamente.
   */
  private async runGas(action: string, payload: any = null): Promise<ApiResponse<any>> {
    if (!API_BASE_URL || API_BASE_URL.includes('REPLACE')) {
      console.warn("API URL not configured in constants.ts");
      return { success: false, error: "API URL no configurada." };
    }

    const FETCH_TIMEOUT_MS = 45000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(API_BASE_URL, {
        method: 'POST',
        mode: 'cors',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action,
          payload: {
            ...payload,
            userEmail: payload?.userEmail || this._userEmail,
            sessionToken: payload?.sessionToken || this._sessionToken
          }
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status} ${response.statusText}`);
      }

      const textResult = await response.text();

      if (!textResult) {
        return { success: true, data: null };
      }

      let result;
      try {
        result = JSON.parse(textResult);
      } catch (e) {
        if (textResult.trim().startsWith('<')) {
          throw new Error("El servidor devolvió HTML en lugar de JSON (Posible error de script o acceso).");
        }
        console.error("Invalid JSON response:", textResult);
        throw new Error("El servidor devolvió una respuesta inválida.");
      }

      // If the backend reports an expired/invalid session, notify the app shell.
      if (result && result.success === false && result.code === 'SESSION_EXPIRED') {
        this.clearSession();
        if (sessionExpiredHandler) {
          try { sessionExpiredHandler(); } catch (_) { /* noop */ }
        }
      }

      // Transport OK: llegamos hasta aquí con JSON parseado. Aunque el backend
      // haya devuelto {success:false}, eso es lógica, no caída de conectividad.
      _notifyTransport(true);
      return result;

    } catch (error: any) {
      // AbortError ocurre cuando el timeout disparó. Tratarlo como network
      // error con mensaje específico.
      const isTimeout = error?.name === 'AbortError';
      let msg = error.message || 'Error de conexión';
      const isNetworkError = msg.includes('Failed to fetch') || msg.includes('NetworkError') || isTimeout;

      if ((action === 'getCurrentUser' || action === 'getIntegrantesData') && isNetworkError) {
        console.warn(`[API Info] Connection check failed for ${action}: Server unreachable or offline.`);
      } else {
        console.error(`[API Error] ${action}${isTimeout ? ' [TIMEOUT]' : ''}:`, error);
      }

      if (isTimeout) {
        msg = 'El servidor tardó demasiado en responder (más de 45s). Reintenta o recarga la página.';
      } else if (isNetworkError) {
        msg = 'No se pudo conectar con el servidor. Verifique su conexión o la URL del script.';
      }
      // Transport fail: fetch lanzó, HTTP !ok, HTML en vez de JSON, etc.
      // Estos son los casos que cuentan para el health banner.
      _notifyTransport(false);
      return { success: false, error: msg };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async getCurrentUser(): Promise<string> {
    const response = await this.runGas('getCurrentUser');
    return response.data || '';
  }

  async getMyRequests(userEmail: string): Promise<TravelRequest[]> {
    const response = await this.runGas('getMyRequests', { userEmail });
    return response.data || [];
  }

  async getAllRequests(userEmail: string): Promise<TravelRequest[]> {
    const response = await this.runGas('getAllRequests', { userEmail });
    return response.data || [];
  }

  // Lite endpoints (Etapa 1.2): retornan solicitudes sin parsear el array
  // de OPCIONES (analystOptions = []). Usar para listas/polling. El detalle
  // hidrata con getRequestById.
  //
  // BUGFIX: estos endpoints LANZAN si el backend responde con error (timeout,
  // network, 5xx). Antes retornaban `[]` silenciosamente, lo que causaba que
  // el dashboard mostrara "0 solicitudes" cuando la realidad era una falla
  // transient. Ahora el caller (fetchRequests) puede distinguir
  // "verdaderamente no hay" vs "falló el fetch" y reaccionar distinto.
  // Excepción: SESSION_EXPIRED no lanza — el handler global ya disparó re-login.
  async getMyRequestsLite(userEmail: string): Promise<TravelRequest[]> {
    const response = await this.runGas('getMyRequestsLite', { userEmail });
    if (!response || response.success === false) {
      if (response && response.code === 'SESSION_EXPIRED') return [];
      throw new Error(response?.error || 'No se pudieron cargar las solicitudes.');
    }
    return response.data || [];
  }

  async getAllRequestsLite(userEmail: string): Promise<TravelRequest[]> {
    const response = await this.runGas('getAllRequestsLite', { userEmail });
    if (!response || response.success === false) {
      if (response && response.code === 'SESSION_EXPIRED') return [];
      throw new Error(response?.error || 'No se pudieron cargar las solicitudes.');
    }
    return response.data || [];
  }

  /**
   * Trae el objeto completo de una solicitud (con analystOptions).
   * Usado para hidratar el detalle tras abrirse desde la lista lite.
   *
   * Retry: si el primer intento falla por error transient (network, cold
   * start GAS, 500 transient), espera 1.5s y reintenta una vez. Si ambos
   * fallan, retorna null y el caller decide qué mostrar — preferible que
   * "no se hidrató" a "pantalla blanca". `SESSION_EXPIRED` no se reintenta:
   * runGas ya disparó el handler global de re-login.
   */
  async getRequestById(requestId: string): Promise<TravelRequest | null> {
    if (!requestId) return null;
    const _attempt = async (): Promise<TravelRequest | null> => {
      const response = await this.runGas('getRequestById', { requestId });
      if (!response || response.success === false) {
        // Distinguir errores que NO se deben reintentar.
        if (response && response.code === 'SESSION_EXPIRED') return null;
        throw new Error(response?.error || 'getRequestById failed');
      }
      return (response.data as TravelRequest | null) || null;
    };
    try {
      return await _attempt();
    } catch (e) {
      console.warn('getRequestById primer intento falló, reintentando en 1.5s:', e);
      await new Promise(r => setTimeout(r, 1500));
      try {
        return await _attempt();
      } catch (e2) {
        console.warn('getRequestById segundo intento también falló:', e2);
        return null;
      }
    }
  }

  async createRequest(request: Partial<TravelRequest>, emailHtml?: string): Promise<string> {
    const response = await this.runGas('createRequest', { ...request, emailHtml });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  async updateRequestStatus(id: string, status: string, payload?: any): Promise<void> {
    const response = await this.runGas('updateRequest', { id, status, payload });
    if (!response.success) throw new Error(response.error);
  }

  /**
   * Helper para los fetches "bootstrap" (datos de referencia que la app
   * necesita para funcionar: directorio, ciudades, centros de costo, reglas,
   * etc.). Antes silenciábamos fallos con `response.data || []`, lo que
   * causaba UI rota e invisible (ej. dropdowns vacíos sin explicación,
   * "cédula no encontrada" para todo el mundo si el directorio fallaba).
   *
   * Política nueva:
   *   - Un reintento con 800 ms para sobrevivir cold starts de GAS y
   *     hipos transient de red (los más frecuentes).
   *   - Si ambos intentos fallan, lanzamos error para que el caller
   *     decida: alertar al usuario, re-login, reintentar manualmente.
   *   - Sesión expirada NO se reintenta (runGas ya disparó el handler).
   *
   * @param action            Nombre de la acción en el backend.
   * @param humanName         Nombre legible para el mensaje de error.
   * @param payload           Payload opcional de la acción.
   * @param expectArray       Si true, valida que `data` sea array.
   */
  private async _bootstrapFetch<T>(
    action: string,
    humanName: string,
    payload: any = null,
    expectArray: boolean = true
  ): Promise<T> {
    let response = await this.runGas(action, payload);
    if (!response || response.success === false) {
      if (response && response.code === 'SESSION_EXPIRED') {
        throw new Error(response.error || 'Sesión expirada.');
      }
      await new Promise(r => setTimeout(r, 800));
      response = await this.runGas(action, payload);
    }
    if (!response || response.success === false) {
      throw new Error(response?.error || `No se pudo cargar ${humanName}.`);
    }
    if (expectArray) {
      if (!Array.isArray(response.data)) {
        throw new Error(`Respuesta inesperada del servidor al cargar ${humanName}.`);
      }
    } else if (response.data === undefined || response.data === null) {
      throw new Error(`Respuesta inesperada del servidor al cargar ${humanName}.`);
    }
    return response.data as T;
  }

  async getCostCenterData(): Promise<CostCenterMaster[]> {
    return this._bootstrapFetch<CostCenterMaster[]>('getCostCenterData', 'los centros de costo');
  }

  async getIntegrantesData(): Promise<Integrant[]> {
    return this._bootstrapFetch<Integrant[]>('getIntegrantesData', 'el directorio de usuarios');
  }

  async getCitiesList(): Promise<CityMaster[]> {
    return this._bootstrapFetch<CityMaster[]>('getCitiesList', 'el listado de ciudades');
  }

  async getCoApproverRules(): Promise<{ principalEmail: string, coApproverName: string, coApproverEmail: string, condition: string }[]> {
    return this._bootstrapFetch<{ principalEmail: string, coApproverName: string, coApproverEmail: string, condition: string }[]>('getCoApproverRules', 'las reglas de co-aprobación');
  }

  async getExecutiveEmails(): Promise<{ ceoEmail: string, directorEmail: string }> {
    return this._bootstrapFetch<{ ceoEmail: string, directorEmail: string }>('getExecutiveEmails', 'los correos ejecutivos', null, false);
  }

  async getCreditCards(): Promise<{ value: string, label: string }[]> {
    return this._bootstrapFetch<{ value: string, label: string }[]>('getCreditCards', 'las tarjetas de crédito');
  }

  async getSites(): Promise<string[]> {
    return this._bootstrapFetch<string[]>('getSites', 'las sedes');
  }

  /**
   * Etapa 2.1 + 2.4: bootstrap consolidado del LOGIN.
   *
   * Reemplaza 3-4 calls del flujo de login (validateSession +
   * getIntegrantesData + getXxxRequestsLite + checkIsAnalyst) con una
   * sola llamada al backend. El servidor valida la sesión, decide el rol
   * server-side (NUNCA confía en el cliente), y retorna todo lo necesario
   * para mostrar el dashboard.
   *
   * Cache de integrantes: se envía el hash que el cliente tiene cacheado
   * en localStorage. Si coincide con el actual del backend, la respuesta
   * NO incluye el array (~70KB → ~1.5KB). El cliente usa su cache local.
   *
   * @param integrantesHash MD5 del integrantes cacheado, o '' si no hay cache.
   */
  async bootstrap(integrantesHash: string): Promise<{
    valid: boolean;
    reason?: string;
    role?: 'REQUESTER' | 'ANALYST' | 'SUPERADMIN';
    // #A77: si puede saltar la etapa de aprobación (solo Yurani y David). Ausente con un backend anterior.
    canSkipApproval?: boolean;
    // #A100: aviso de cómo funcionan ahora las solicitudes. Ausente con un backend anterior.
    policyNotice?: PolicyNotice | null;
    // #A103: «Cambiar mi viaje». Ausente con un backend anterior (sigue el formulario de siempre).
    tripChange?: TripChangeConfig | null;
    // #A119: «Mis aprobaciones». Ausente con un backend anterior (no se muestra el botón).
    approvals?: { isApprover: boolean } | null;
    // #A138: medición del uso. Ausente con un backend anterior (no se muestra el aviso ni se mide).
    measurement?: MeasurementInfo | null;
    integrantesHash?: string;
    integrantes?: Integrant[];
    requestsLite?: TravelRequest[];
  }> {
    const response = await this.runGas('bootstrap', { integrantesHash: integrantesHash || '' });
    if (!response || response.success === false) {
      // Sesión expirada → handler global ya disparó re-login. Retornar valid:false
      // para que el caller no procese resultado. Otros errores también caen aquí.
      if (response && response.code === 'SESSION_EXPIRED') {
        return { valid: false, reason: 'SESSION_EXPIRED' };
      }
      throw new Error(response?.error || 'No se pudo cargar el bootstrap del login.');
    }
    return response.data || { valid: false };
  }

  /**
   * Etapa 2.3: bootstrap consolidado del formulario "Nueva Solicitud".
   * Reemplaza 5 fetches separados (rules, executives, sites, costCenters,
   * cities) con una sola llamada al backend. Reduce el overhead HTTP en
   * ~70% al abrir el form.
   *
   * El _bootstrapFetch ya tiene retry x2 y validación, así que si el
   * backend está caído, el caller recibe una excepción clara en lugar
   * de un objeto parcial.
   */
  async getFormBootstrap(): Promise<{
    coApproverRules: { principalEmail: string, coApproverName: string, coApproverEmail: string, condition: string }[];
    executiveEmails: { ceoEmail: string, directorEmail: string };
    sites: string[];
    costCenters: CostCenterMaster[];
    cities: CityMaster[];
    /** #A100: solo con un servidor que deja en espera las solicitudes fuera de plazo. */
    policyApproval?: PolicyApprovalInfo;
    /** #A133: solo con un servidor que hace la regla de los centros de costos de otra unidad. */
    otherUnitCharges?: OtherUnitChargesInfo;
    /** #A139: solo con un servidor que guarda la constancia de «sin OT»; entonces el formulario pregunta por la OT al enviar. */
    workOrderPrompt?: boolean;
  }> {
    return this._bootstrapFetch('getFormBootstrap', 'los datos del formulario', null, false);
  }

  /** #A100: solicitudes en espera de la aprobación del CFO (solo administradores, solo lectura). */
  async getPolicyHeldRequests(): Promise<PolicyHeldResponse> {
    const response = await this.runGas('getPolicyHeldRequests', {});
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A119: «Mis aprobaciones» de quien inició sesión: lo pendiente y el historial. */
  async getMyApprovals(): Promise<MyApprovalsResponse> {
    const response = await this.runGas('getMyApprovals', {});
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A119: aprobar o denegar desde la app. El servidor decide con qué rol vota la persona. */
  async decideMyApproval(requestId: string, decision: 'approved' | 'denied', comment: string): Promise<ApprovalDecisionResult> {
    const response = await this.runGas('decideMyApproval', { requestId, decision, comment });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /**
   * #A138: tiempo activo en la app (medición del uso). Nunca lanza: dice qué hacer con lo enviado.
   * 'stop' si el servidor no mide (Code.gs anterior, medición apagada o aviso sin aceptar).
   */
  async logWork(entries: WorkEntry[]): Promise<WorkSendResult> {
    try {
      const response = await this.runGas('logWork', { entries });
      if (!response.success) {
        if (/Acción desconocida/i.test(String(response.error || '')) || (response as any).code === 'SESSION_EXPIRED') return 'stop';
        return 'retry';
      }
      const reason = response.data && response.data.reason;
      if (reason === 'off' || reason === 'notice') return 'stop';
      return reason === 'rate' ? 'retry' : 'ok';
    } catch {
      return 'retry';
    }
  }

  /** #A100: «Entendido» en el aviso de cómo funcionan ahora las solicitudes (deja constancia en el servidor). */
  async ackPolicyNotice(noticeId: string): Promise<void> {
    const response = await this.runGas('ackPolicyNotice', { noticeId });
    if (!response.success) throw new Error(response.error);
  }

  async uploadSupportFile(requestId: string, fileData: string, fileName: string, mimeType: string): Promise<SupportData> {
    const response = await this.runGas('uploadSupportFile', { requestId, fileData, fileName, mimeType });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A128: sube un soporte del costo al confirmar costos (solo administradores). Devuelve su ID para la confirmación. */
  async uploadCostEvidence(requestId: string, fileData: string, fileName: string, mimeType: string): Promise<{ id: string; name: string; mimeType: string }> {
    const response = await this.runGas('uploadCostEvidence', { requestId, fileData, fileName, mimeType });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  // --- PASSPORT VALIDATION (solicitudes internacionales) ---
  // Si `requestId` se proporciona, el backend filtra el `fileUrl` a las cédulas
  // pertenecientes a esa solicitud (y solo si el actor tiene acceso a ella).
  // Sin `requestId`, el usuario común solo recibe `fileUrl` para sus propias
  // cédulas (las que figuran como dueño en USUARIOS). Admin siempre ve todo.
  async getPassportStatus(cedulas: string[], requestId?: string): Promise<PassportStatus[]> {
    const response = await this.runGas('getPassportStatus', { cedulas, requestId });
    if (!response.success) throw new Error(response.error);
    return response.data as PassportStatus[];
  }

  // Fecha de nacimiento y celular de los pasajeros (máx. 5 cédulas): solo indica
  // si cada persona está registrada y si ya los tiene. Nunca devuelve los datos.
  async getBirthdateStatus(cedulas: string[]): Promise<BirthdateStatus[]> {
    const response = await this.runGas('getBirthdateStatus', { cedulas });
    if (!response.success) throw new Error(response.error);
    return response.data as BirthdateStatus[];
  }

  // Solo administradores: fecha de nacimiento y celular de cada pasajero de una
  // solicitud. Respaldo: desde #A74 el detalle los recibe dentro de getRequestById.
  async getPassengerBirthdates(requestId: string): Promise<PassengerAdminInfo[]> {
    const response = await this.runGas('getPassengerBirthdates', { requestId });
    if (!response.success) throw new Error(response.error);
    return response.data as PassengerAdminInfo[];
  }

  async uploadPassport(payload: { cedula: string; nombre: string; fileData: string; fileName: string; mimeType: string; requestContext?: string }): Promise<PassportStatus> {
    const response = await this.runGas('uploadPassport', payload);
    if (!response.success) throw new Error(response.error);
    return response.data as PassportStatus;
  }

  // --- OPTION IMAGES UPLOAD ---
  async uploadOptionImage(requestId: string, fileData: string, fileName: string, type: 'FLIGHT' | 'HOTEL', optionLetter: string, direction?: 'IDA' | 'VUELTA'): Promise<Option> {
    const response = await this.runGas('uploadOptionImage', { requestId, fileData, fileName, type, optionLetter, direction });
    if (!response.success) throw new Error(response.error);
    return response.data; // Returns Option object with URL
  }

  async deleteOptionFile(fileId: string): Promise<boolean> {
    const response = await this.runGas('deleteDriveFile', { fileId });
    if (!response.success) throw new Error(response.error);
    return response.data === true;
  }

  /** Aerolínea y canal de compra (#A82). Solo administradores. */
  /**
   * Aerolínea, canal y hotel de la compra. Solo se envían las claves que vienen:
   * returnAirline undefined = no tocar la del regreso (#A85); sin channel solo se
   * guarda el hotel; sin hotelChannel no se toca el hotel (#A94); sin fareOption no se
   * toca la tarifa (#A95).
   */
  async setPurchaseInfo(requestId: string, info: { airline?: string; channel?: string; returnAirline?: string; hotelName?: string; hotelChannel?: string; fareOption?: string; fareJustification?: string; paidTickets?: string; paidHotel?: string }): Promise<{ airline?: string; channel?: string; returnAirline?: string; hotelName?: string; hotelChannel?: string; fareType?: string; paidTickets?: number | ''; paidHotel?: number | '' }> {
    const payload: Record<string, string> = { requestId };
    (['airline', 'channel', 'returnAirline', 'hotelName', 'hotelChannel', 'fareOption', 'fareJustification', 'paidTickets', 'paidHotel'] as const).forEach((k) => {
      if (info[k] !== undefined) payload[k] = info[k] as string;
    });
    const response = await this.runGas('setPurchaseInfo', payload);
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** Facturas listas para cerrar y por revisar (#A83). Solo administradores. */
  async getInvoiceReview(): Promise<InvoiceReview> {
    const response = await this.runGas('getInvoiceReview', {});
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** Omite el aviso de facturas incompletas de una solicitud (#A83). Solo administradores. */
  async dismissInvoiceAlert(requestId: string): Promise<{ dismissed: boolean; note: string }> {
    const response = await this.runGas('dismissInvoiceAlert', { requestId });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A143: las facturas de una solicitud para «Validar valores» (solo administradores). Un servidor anterior no la tiene. */
  async getInvoiceRegister(requestId: string): Promise<InvoiceRegister> {
    const response = await this.runGas('getInvoiceRegister', { requestId });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A143: el PDF de una factura ya subida (bytes), para leerlo en el navegador. */
  async getInvoicePdf(requestId: string, fileId: string): Promise<Uint8Array> {
    const response = await this.runGas('getInvoicePdf', { requestId, fileId });
    if (!response.success) throw new Error(response.error);
    const bin = atob(String(response.data?.data || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** #A143: registra las facturas validadas en los espacios libres. Devuelve en cuáles quedaron. */
  async registerInvoices(requestId: string, invoices: InvoiceToRegister[]): Promise<{ registered: { n: number; number: string; total: number }[]; register: InvoiceRegister }> {
    const response = await this.runGas('registerInvoices', { requestId, invoices });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A144: las facturas de la carpeta de Aviatur que faltan por registrar. */
  async getAviaturInbox(refresh = false): Promise<AviaturInbox> {
    const response = await this.runGas('getAviaturInbox', { refresh });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A144: el PDF de una factura de la carpeta de Aviatur (bytes), para leerlo en el navegador. */
  async getAviaturInvoicePdf(fileId: string): Promise<Uint8Array> {
    const response = await this.runGas('getAviaturInvoicePdf', { fileId });
    if (!response.success) throw new Error(response.error);
    const bin = atob(String(response.data?.data || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** #A144: asocia facturas de la carpeta a una solicitud (copia el PDF a sus soportes) y las registra. */
  async linkAviaturInvoices(requestId: string, invoices: InvoiceToLink[]): Promise<{ registered: { n: number; number: string; total: number }[]; register: InvoiceRegister }> {
    const response = await this.runGas('linkAviaturInvoices', { requestId, invoices });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A144: oculta de la bandeja una factura de la carpeta que no es de ninguna solicitud. */
  async omitAviaturInvoice(fileId: string, reason: string): Promise<{ ok: boolean }> {
    const response = await this.runGas('omitAviaturInvoice', { fileId, reason });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  async getMetrics(filters: MetricsFilters = {}): Promise<MetricsResponse> {
    const response = await this.runGas('getMetrics', { filters });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** Estadísticas de compra de tiquetes y hospedaje (#A80). Solo administradores. */
  async getPurchaseStats(filters: PurchaseStatsFilters = {}): Promise<PurchaseStats> {
    const response = await this.runGas('getPurchaseStats', { filters });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /**
   * Resumen mensual de consumo de presupuesto para la unidad seleccionada
   * en el formulario de solicitud. Informativo (no bloquea el flujo).
   * Devuelve hasBudget=false si la unidad no tiene presupuesto configurado.
   */
  async getMonthlyBudgetUsage(empresa: string, unidad: string): Promise<{
    hasBudget: boolean;
    monthLabel?: string;
    unit?: string;
    company?: string;
    // Backend deliberadamente NO retorna montos absolutos (presupuesto,
    // ejecutado, reserva). Un REQUESTER solo ve el % de su unidad.
    percent?: number;
    percentClamped?: number;
    isOverBudget?: boolean;
    /** #A64: true solo si la regla real de presupuesto YA está excedida (mes en
     *  curso o periodo configurado, sin la reserva del 10%). Es lo que decide
     *  si se anuncia la aprobación adicional — `isOverBudget` sigue siendo el
     *  indicador visual de la barra, que sí incluye la reserva. */
    willRequireApproval?: boolean;
    periodMonths?: number;
    reason?: string;
    error?: string;
  }> {
    const response = await this.runGas('getMonthlyBudgetUsage', { empresa, unidad });
    if (!response.success) {
      // Informativo: si falla, retornamos hasBudget:false en lugar de lanzar.
      // La barra simplemente no se muestra. No bloqueamos al usuario.
      return { hasBudget: false, error: response.error };
    }
    return response.data || { hasBudget: false };
  }

  /**
   * Cierra una solicitud (→ PROCESADO). El backend valida completitud de
   * facturas: si se declararon más totales de factura que archivos cargados
   * y `options.ackInvoiceMismatch` no viene, retorna `{ needsInvoiceAck, declared,
   * uploaded }` SIN cerrar (advertencia con override). Con el ack, cierra igual
   * y deja nota de auditoría. Retorna la data del backend para que el llamador
   * decida (mostrar advertencia vs. éxito).
   */
  async closeRequest(
    requestId: string,
    options?: { ackInvoiceMismatch?: boolean }
  ): Promise<{ needsInvoiceAck?: boolean; declared?: number; uploaded?: number; closed?: boolean; success?: boolean }> {
    // invoiceCheck:true activa el chequeo de facturas en el backend. Si el
    // backend fuera anterior a esta versión, simplemente ignora `options` y
    // cierra como siempre (compatibilidad hacia atrás).
    const response = await this.runGas('closeRequest', { requestId, options: { invoiceCheck: true, ...(options || {}) } });
    if (!response.success) throw new Error(response.error);
    return response.data || {};
  }

  // --- RESERVATION ---
  async registerReservation(requestId: string, reservationNumber: string, files: { fileData: string, fileName: string }[], creditCard: string, purchaseDate?: string, skipNotification?: boolean): Promise<void> {
    const response = await this.runGas('registerReservation', { requestId, reservationNumber, files, creditCard, purchaseDate, skipNotification });
    if (!response.success) throw new Error(response.error);
  }

  /**
   * Reserva parcial — "guardar sin enviar". Sube archivos de reserva (tiquete,
   * hotel) SIN cambiar el estado (queda APROBADO) ni notificar al usuario.
   * PNR/tarjeta/fecha son opcionales en este punto. Al tener todo el paquete,
   * usar registerReservation para finalizar (RESERVADO + correo completo).
   */
  async saveReservationDraft(
    requestId: string,
    reservationNumber: string,
    files: { fileData: string, fileName: string }[],
    creditCard?: string,
    purchaseDate?: string
  ): Promise<{ success?: boolean; savedFiles?: number; totalReservationFiles?: number }> {
    const response = await this.runGas('saveReservationDraft', { requestId, reservationNumber, files, creditCard, purchaseDate });
    if (!response.success) throw new Error(response.error);
    return response.data || {};
  }

  /**
   * Superadmin-only: salta la etapa PENDIENTE_SELECCION de una solicitud.
   * Backend valida rol en tiempo real + justificación min 10 chars.
   */
  async skipSelectionStage(requestId: string, justification: string): Promise<void> {
    const response = await this.runGas('skipSelectionStage', { requestId, justification });
    if (!response.success) throw new Error(response.error);
  }

  /**
   * Saltar la etapa de aprobación (solo SUPERADMIN). La solicitud pasa de
   * PENDIENTE_APROBACION → APROBADO directamente. No se envían correos a
   * CEO/CDS/área. Queda registrado en OBSERVACIONES y EVENTOS_JSON.
   */
  async skipApprovalStage(requestId: string, justification: string): Promise<void> {
    const response = await this.runGas('skipApprovalStage', { requestId, justification });
    if (!response.success) throw new Error(response.error);
  }

  /**
   * Recupera una solicitud que avanzó por error a PENDIENTE_CONFIRMACION_COSTO
   * (típicamente porque se cargaron opciones con "no notificar" sin querer).
   * Revierte el status a PENDIENTE_SELECCION, limpia el texto de selección y
   * opcionalmente reenvía el correo al usuario con las opciones existentes.
   * Solo admin/superadmin. Queda registro en OBSERVACIONES y EVENTOS_JSON.
   */
  async revertToSelectionStage(requestId: string, reason: string, notifyUser: boolean = true): Promise<void> {
    const response = await this.runGas('revertToSelectionStage', { requestId, reason, notifyUser });
    if (!response.success) throw new Error(response.error);
  }

  /**
   * Amend an existing reservation: update PNR/card/date, delete old files,
   * upload new files, and send a correction email to the user.
   */
  async amendReservation(
    requestId: string,
    reservationNumber: string,
    creditCard: string,
    purchaseDate: string,
    fileIdsToDelete: string[],
    newFiles: { fileData: string, fileName: string }[],
    correctionNote?: string
  ): Promise<void> {
    const response = await this.runGas('amendReservation', {
      requestId,
      reservationNumber,
      creditCard,
      purchaseDate,
      fileIdsToDelete,
      newFiles,
      correctionNote
    });
    if (!response.success) throw new Error(response.error);
  }

  // --- MODIFICATION FEATURES ---

  /** Devuelve el ID de la solicitud de cambio creada (SOL-xxxxxx) para poder
   *  confirmárselo al usuario — sin confirmación explícita, algunos reenviaban
   *  el formulario creyendo que no había funcionado (#A63). */
  async requestModification(requestId: string, modifiedRequest: Partial<TravelRequest>, changeReason: string, emailHtml?: string): Promise<string> {
    const response = await this.runGas('requestModification', { requestId, modifiedRequest, changeReason, emailHtml });
    if (!response.success) throw new Error(response.error);
    return response.data as string;
  }

  /** #A103: pide un cambio de viaje con solo lo que cambia. El servidor arma la solicitud de cambio desde la original. */
  async requestTripChange(requestId: string, changes: TripChangeRequestChanges, changeReason: string): Promise<{ id: string; comprado: boolean; parentId: string }> {
    const response = await this.runGas('requestTripChange', { requestId, changes, changeReason });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /** #A103: control de cambios: cada cambio con lo que costó el viaje y lo que suma. Solo administradores. */
  async getChangeControl(): Promise<ChangeControl> {
    const response = await this.runGas('getChangeControl', {});
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  /**
   * Admin: resolve a pending change request (PENDIENTE_ANALISIS_CAMBIO) from the app.
   * - decision 'study' → pass the change to PENDIENTE_OPCIONES (same as the email button)
   * - decision 'deny'  → deny the change with a required reason. `parentAction` controls
   *   what happens to the original request: 'keep' (default) or 'anulate'.
   */
  async processChangeDecision(
    childRequestId: string,
    decision: 'study' | 'deny',
    options?: { reason?: string; parentAction?: 'keep' | 'anulate' | 'consult' }
  ): Promise<{ childId: string; action: string; parentAction?: string; parentId?: string | null }> {
    const response = await this.runGas('processChangeDecision', {
      childRequestId,
      decision,
      reason: options?.reason || '',
      parentAction: options?.parentAction || 'keep',
    });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  // --- ADMIN SECURITY ---

  async cancelRequest(requestId: string, reason: string): Promise<void> {
    const response = await this.runGas('anularSolicitud', { requestId, reason });
    if (!response.success) throw new Error(response.error);
  }

  /** User self-cancellation: cancel own request (no admin required). */
  async cancelOwnRequest(requestId: string, reason: string): Promise<void> {
    const response = await this.runGas('cancelOwnRequest', { requestId, reason });
    if (!response.success) throw new Error(response.error);
  }

  async generateReport(requestId: string): Promise<string> {
    const response = await this.runGas('generateReport', { requestId });
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  async createReportTemplate(): Promise<string> {
    const response = await this.runGas('createReportTemplate');
    if (!response.success) throw new Error(response.error);
    return response.data;
  }

  async checkIsAnalyst(email: string): Promise<boolean> {
    const response = await this.runGas('checkIsAnalyst', { userEmail: email });
    // CRÍTICO: si response.success es false (cold start GAS, timeout, error red),
    // NO retornar false silenciosamente — eso hace que el UI muestre "no tiene
    // permisos de administrador" cuando en realidad hubo un error de conexión.
    // Lanzar para que el caller distinga: "Error al verificar" vs "no es admin".
    if (!response.success) {
      throw new Error(response.error || 'Error verificando permisos.');
    }
    return response.data === true;
  }

  async verifyAdminPin(pin: string, email: string): Promise<{ success: boolean, token?: string, expiresAt?: number, role?: string }> {
    const response = await this.runGas('verifyAdminPin', { pin, email, userEmail: email });
    if (!response.success) throw new Error(response.error);
    // New response shape: { success, token, expiresAt, role }
    if (response.data && typeof response.data === 'object') {
      return response.data;
    }
    // Backward-compat fallback (old backend that returns boolean)
    return { success: response.data === true };
  }

  async updateAdminPin(newPin: string): Promise<boolean> {
    const response = await this.runGas('updateAdminPin', { newPin });
    if (!response.success) throw new Error(response.error);
    return response.data === true;
  }

  // --- USER PIN AUTHENTICATION ---

  async requestUserPin(email: string, forceRegenerate: boolean = false): Promise<{ sent: boolean, hasExistingPin: boolean, isFirstTime: boolean, maskedEmail: string }> {
    const response = await this.runGas('requestUserPin', { email, forceRegenerate, userEmail: email });
    if (!response.success) throw new Error(response.error || 'No se pudo enviar el PIN. Reintenta en unos segundos.');
    // HARDENING: si el servidor responde success sin data (lentitud / respuesta
    // malformada), lanzamos un error legible en vez de devolver undefined —
    // así el caller muestra un alert claro y no revienta con
    // "undefined is not an object (evaluating 'result.hasExistingPin')".
    if (!response.data) throw new Error('El servidor no devolvió una respuesta válida (posible lentitud). Espera unos segundos y reintenta.');
    return response.data;
  }

  async verifyUserPin(email: string, pin: string): Promise<{ success: boolean, token?: string, expiresAt?: number, role?: string }> {
    const response = await this.runGas('verifyUserPin', { email, pin, userEmail: email });
    if (!response.success) throw new Error(response.error || 'No se pudo verificar el PIN. Reintenta en unos segundos.');
    // HARDENING: mismo blindaje que requestUserPin contra respuestas vacías.
    if (!response.data) throw new Error('El servidor no devolvió una respuesta válida (posible lentitud). Espera unos segundos y reintenta.');
    return response.data;
  }

  async validateSession(email: string, token: string): Promise<{ valid: boolean, role?: string, expiresAt?: number }> {
    const response = await this.runGas('validateSession', { email, token, userEmail: email });
    if (!response.success) return { valid: false };
    return response.data || { valid: false };
  }

  async logout(): Promise<void> {
    if (!this._userEmail || !this._sessionToken) {
      this.clearSession();
      return;
    }
    try {
      await this.runGas('logout', { email: this._userEmail, token: this._sessionToken });
    } catch (_) { /* best-effort */ }
    this.clearSession();
  }
}

export const gasService = new GasService();
