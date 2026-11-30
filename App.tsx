import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Layout } from './components/Layout';
import { RequestForm } from './components/RequestForm';
import { AdminDashboard } from './components/AdminDashboard';
import { UserDashboard } from './components/UserDashboard';
import { RequestDetail } from './components/RequestDetail';
import { PinEntryModal } from './components/PinEntryModal';
import { gasService, setOnSessionExpired, setOnHealthChange } from './services/gasService';
import { TravelRequest, UserRole, Integrant, PolicyNotice, TripChangeConfig, MeasurementInfo } from './types';
import { PolicyNoticeModal } from './components/PolicyNoticeModal';
import { MeasurementNoticeModal } from './components/MeasurementNoticeModal';
import { workTracker, useWorkTask } from './utils/workTime';
import { TripChangeModal } from './components/TripChangeModal';
import { TripChangeIntroModal } from './components/TripChangeIntroModal';
import { MyApprovalsPanel } from './components/MyApprovalsPanel';
import { LOGO_URL, APP_VERSION } from './constants';

const POLL_INTERVAL_MS = 30000;
const SESSION_STORAGE_KEY = 'equitel_session';
// Etapa 2.4: cache localStorage del directorio de usuarios. Se comparte entre
// sesiones del mismo navegador (el directorio es organizacional, no PII
// sensible específica del usuario). Versionado con `_v1` para poder forzar
// invalidación masiva si cambia la estructura del Integrant en el futuro.
const INTEGRANTES_CACHE_KEY = 'equitel_integrantes_cache_v1';

interface IntegrantesCache {
  hash: string;
  data: Integrant[];
}

const readIntegrantesCache = (): IntegrantesCache | null => {
  try {
    const raw = localStorage.getItem(INTEGRANTES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.hash !== 'string' || !parsed.hash) return null;
    if (!Array.isArray(parsed.data)) return null;
    // Validación de shape de cada Integrant. Si el localStorage fue manipulado
    // (XSS, edición manual, otro tab corrupto), descartamos los items malformados
    // en lugar de propagarlos al form o a determineUserName, donde podrían
    // fallar al acceder .toLowerCase() etc. Sin esta defensa, una sola fila
    // con `email: null` rompía el render.
    const validData = parsed.data.filter(
      (i: any) =>
        i &&
        typeof i === 'object' &&
        typeof i.email === 'string' &&
        typeof i.name === 'string' &&
        typeof i.idNumber === 'string'
    );
    if (validData.length === 0) return null;
    // Si filtramos items, el hash guardado YA NO corresponde a la data que
    // estamos retornando. Si lo enviáramos al bootstrap, el backend diría
    // "match" y omitiría el array → quedaríamos con el subset filtrado para
    // siempre. Devolver hash vacío fuerza al backend a incluir data fresca
    // en el próximo bootstrap, restaurando el cache completo.
    const hashToUse = validData.length === parsed.data.length ? parsed.hash : '';
    return { hash: hashToUse, data: validData };
  } catch {
    return null;
  }
};

const writeIntegrantesCache = (cache: IntegrantesCache) => {
  try { localStorage.setItem(INTEGRANTES_CACHE_KEY, JSON.stringify(cache)); } catch { /* noop */ }
};

type StoredRole = 'REQUESTER' | 'ANALYST' | 'SUPERADMIN';

// #A77: permiso para saltar la etapa de aprobación, según bootstrap. Con un
// backend anterior (sin el campo) se mantiene la regla vieja: superadmin. El
// backend siempre revalida al ejecutar la acción.
/** #A103: config de «Cambiar mi viaje» con la diferencia de reloj frente al servidor. null = servidor anterior. */
const readTripChangeConfig = (tc: TripChangeConfig | null | undefined): TripChangeConfig | null =>
  tc && tc.enabled ? { ...tc, clockOffset: tc.serverNow ? tc.serverNow - Date.now() : 0 } : null;

const resolveCanSkipApproval = (data: { role?: string; canSkipApproval?: boolean }): boolean =>
  data.canSkipApproval === undefined ? data.role === 'SUPERADMIN' : data.canSkipApproval === true;

interface StoredSession {
  email: string;
  token: string;
  expiresAt: number;
  role: StoredRole;
}

// Validación estricta de shape de sesión guardada. Si el localStorage fue
// manipulado por XSS o por un usuario cambiando manualmente el valor, los
// campos que no cumplan el formato exacto esperado del backend se rechazan
// y el usuario debe re-autenticarse con PIN. El PIN correcto no cuenta
// como intento fallido — no hay riesgo de lockout por este fix.
//
// Formatos verificados contra Code.gs:
//   token:     64 chars hex (dos UUIDs concatenados sin guiones)
//   email:     regex estándar RFC-like (mismo patrón que server)
//   expiresAt: epoch ms finito, futuro
//   role:      enum cerrado
const SESSION_TOKEN_REGEX = /^[a-f0-9]{64}$/;
const SESSION_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STORED_ROLES: ReadonlyArray<StoredRole> = ['REQUESTER', 'ANALYST', 'SUPERADMIN'];

const readStoredSession = (): StoredSession | null => {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    if (typeof parsed.email !== 'string' || !SESSION_EMAIL_REGEX.test(parsed.email)) return null;
    if (typeof parsed.token !== 'string' || !SESSION_TOKEN_REGEX.test(parsed.token)) return null;
    if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
    if (typeof parsed.role !== 'string' || !VALID_STORED_ROLES.includes(parsed.role as StoredRole)) return null;

    if (Date.now() > parsed.expiresAt) return null;

    return {
      email: parsed.email,
      token: parsed.token,
      expiresAt: parsed.expiresAt,
      role: parsed.role as StoredRole
    };
  } catch {
    return null;
  }
};

const writeStoredSession = (s: StoredSession) => {
  try { localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(s)); } catch { /* noop */ }
};

const clearStoredSession = () => {
  try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch { /* noop */ }
};

const App: React.FC = () => {
  const [userEmail, setUserEmail] = useState<string>('');
  const [userName, setUserName] = useState<string>('Integrante Equitel');

  // #A119: APPROVALS = «Mis aprobaciones».
  const [view, setView] = useState<'LIST' | 'NEW' | 'ADMIN' | 'APPROVALS'>('LIST');
  const [requests, setRequests] = useState<TravelRequest[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<TravelRequest | null>(null);
  // Etapa 1.2: spinner mientras getRequestById hidrata el detalle. Evita que
  // el admin clickee acciones sobre datos lite (ventana ~500ms).
  const [hydratingDetail, setHydratingDetail] = useState(false);
  // Cancelable de hidratación: si una petición tarda demasiado o el usuario
  // cancela manualmente, marca el flag y descarta el resultado tardío. Sin
  // esto, un fetch lento que termina DESPUÉS de cancelar abriría el detalle
  // de forma inesperada — y peor, si runGas se colgara sin timeout, el spinner
  // quedaba eterno hasta F5 (bug reportado en producción).
  const hydrationCancelRef = useRef<{ cancelled: boolean } | null>(null);
  // userEmailRef para detectar si la sesión se invalidó mid-fetch dentro de
  // handleViewRequest (que tiene useCallback con deps []). Si el handler
  // global de runGas reseteó el state por SESSION_EXPIRED, el ref refleja ''
  // y evitamos disparar alerts redundantes encima del alert de sesión.
  const userEmailRef = useRef(userEmail);

  // Modification State
  const [modificationRequest, setModificationRequest] = useState<TravelRequest | null>(null);

  const [integrantes, setIntegrantes] = useState<Integrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchingData, setFetchingData] = useState(false);
  const [role, setRole] = useState<UserRole>(UserRole.REQUESTER);
  // Permite a un analista ver su propio dashboard de usuario (para crear
  // solicitudes propias). true = ver como usuario, false = ver como admin.
  // Solo aplica cuando role === ANALYST; si role es REQUESTER, se ignora.
  const [viewAsRequester, setViewAsRequester] = useState(false);
  // #A77: "Saltar aprobación" solo para quien el backend autoriza (Yurani y David).
  const [canSkipApprovalFlag, setCanSkipApprovalFlag] = useState(false);
  // #A100: aviso de cómo funcionan ahora las solicitudes (lo decide el servidor en bootstrap).
  const [policyNotice, setPolicyNotice] = useState<PolicyNotice | null>(null);
  // #A138: medición del uso (lo decide el servidor en bootstrap). No se mide hasta el «Entendido» del aviso.
  const [measurement, setMeasurement] = useState<MeasurementInfo | null>(null);
  // #A103: «Cambiar mi viaje» (lo activa el servidor en bootstrap) y el viaje que se está cambiando.
  const [tripChangeConfig, setTripChangeConfig] = useState<TripChangeConfig | null>(null);
  const [tripChangeTarget, setTripChangeTarget] = useState<TravelRequest | 'pick' | null>(null);
  // #A103: la explicación se saltó por una falla al guardar la constancia (vuelve a salir en el próximo ingreso).
  const [tripChangeIntroSkipped, setTripChangeIntroSkipped] = useState(false);
  // #A119: «Mis aprobaciones». enabled = el servidor dice que la persona aprueba algo; count = pendientes.
  const [approvalsEnabled, setApprovalsEnabled] = useState(false);
  const [approvalsCount, setApprovalsCount] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [loginEmailInput, setLoginEmailInput] = useState('');
  const [showPinModal, setShowPinModal] = useState(false);
  const [pendingAdminEmail, setPendingAdminEmail] = useState('');

  // User PIN flow state
  const [showUserPinModal, setShowUserPinModal] = useState(false);
  const [pendingPinEmail, setPendingPinEmail] = useState('');
  const [pinFlowMessage, setPinFlowMessage] = useState('');
  const [pinFlowKind, setPinFlowKind] = useState<'existing' | 'sent'>('sent');
  const [loginBusy, setLoginBusy] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);

  // Health monitoring: el banner aparece SOLO cuando hay fallos de transporte
  // (red caída, GAS caído, 5xx). Errores lógicos del backend no lo disparan.
  const [systemHealth, setSystemHealth] = useState<'ok' | 'down'>('ok');

  // Listen for session expiry events from gasService
  useEffect(() => {
    setOnSessionExpired(() => {
      clearStoredSession();
      setUserEmail('');
      gasService.clearSession();
      setRequests([]);
      setRole(UserRole.REQUESTER);
      setCanSkipApprovalFlag(false);
      setPolicyNotice(null);
      setMeasurement(null);
      setTripChangeTarget(null);
      setTripChangeIntroSkipped(false);
      setApprovalsEnabled(false);
      setApprovalsCount(null);
      setView('LIST');
      setLoading(false);
      alert('Tu sesión ha expirado. Por favor inicia sesión nuevamente.');
    });
    return () => setOnSessionExpired(null);
  }, []);

  // Listen for health changes from gasService (transport failures only)
  useEffect(() => {
    setOnHealthChange((status) => setSystemHealth(status));
    return () => setOnHealthChange(null);
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        const stored = readStoredSession();
        if (!stored) {
          setLoading(false);
          return;
        }
        // Etapa 2.1: bootstrap consolidado reemplaza validateSession +
        // getIntegrantesData + fetchRequests + checkIsAnalyst. El backend
        // valida la sesión y decide el rol server-side. Si la sesión está
        // expirada, bootstrap retorna `valid: false`.
        gasService.setUserEmail(stored.email);
        gasService.setSessionToken(stored.token);

        const cached = readIntegrantesCache();
        const data = await gasService.bootstrap(cached?.hash || '');
        if (!data.valid) {
          // Sesión expirada o no autorizada → limpiar y volver a login.
          clearStoredSession();
          gasService.clearSession();
          setLoading(false);
          return;
        }

        // Etapa 2.4: integrantes cacheados — si backend dice "match", usar cache.
        // Si vino con datos, refrescar cache y usar.
        let resolvedIntegrantes: Integrant[];
        if (data.integrantes && Array.isArray(data.integrantes) && data.integrantes.length > 0) {
          resolvedIntegrantes = data.integrantes;
          if (data.integrantesHash) {
            writeIntegrantesCache({ hash: data.integrantesHash, data: data.integrantes });
          }
        } else if (cached && cached.data.length > 0) {
          // Hash match → usar cache local
          resolvedIntegrantes = cached.data;
        } else {
          throw new Error('El directorio de usuarios vino vacío desde el servidor.');
        }
        setIntegrantes(resolvedIntegrantes);

        // Aplicar requestsLite directamente (ya viene del bootstrap).
        if (Array.isArray(data.requestsLite)) {
          setRequests(data.requestsLite);
        }

        setCanSkipApprovalFlag(resolveCanSkipApproval(data));
        setPolicyNotice(data.policyNotice && data.policyNotice.show ? data.policyNotice : null); // #A100
        setTripChangeConfig(readTripChangeConfig(data.tripChange)); // #A103
        setApprovalsEnabled(!!data.approvals?.isApprover); // #A119
        setMeasurement(data.measurement && data.measurement.enabled ? data.measurement : null); // #A138

        await handleLoginSuccess(stored.email, (data.role as StoredRole) || 'REQUESTER', resolvedIntegrantes, /*skipFetch=*/true);
      } catch (err: any) {
        console.error("Init failed", err);
        const msg = String(err?.message || err || '');
        const isDirectoryError = msg.includes('directorio');
        if (isDirectoryError) {
          alert(
            'No se pudo cargar el directorio de usuarios.\n\n' +
            'Esto suele ser un problema temporal de red o del servidor. ' +
            'Por favor recargue la página (Ctrl+Shift+R) o vuelva a iniciar sesión en unos segundos.\n\n' +
            'Si el problema persiste, contacte al administrador del aplicativo.'
          );
        }
        clearStoredSession();
        gasService.clearSession();
        setLoading(false);
      }
    };
    init();
  }, []);

  // #A138: medir solo con sesión, con el servidor que mide y después del «Entendido» del aviso.
  useEffect(() => {
    if (!userEmail || !measurement || !measurement.enabled || measurement.showNotice) {
      workTracker.configure({ enabled: false });
      return;
    }
    workTracker.configure({ enabled: true, flushSeconds: measurement.flushSeconds, sender: (entries) => gasService.logWork(entries) });
  }, [userEmail, measurement]);

  // Modo efectivo: analista/superadmin viendo como usuario → fetch como usuario.
  // Un SUPERADMIN ES un ANALYST con extras (herencia), así que en modo admin
  // ambos roles tienen acceso al dashboard de admin.
  const isAdminRole = role === UserRole.ANALYST || role === UserRole.SUPERADMIN;
  const isEffectiveAdmin = isAdminRole && !viewAsRequester;
  // #A138: el formulario (crear, o cambiar con el formulario completo) es una tarea del que lo llena.
  useWorkTask(view === 'NEW' ? (isEffectiveAdmin ? 'registrar_solicitud' : (modificationRequest ? 'pedir_cambio' : 'crear_solicitud')) : null,
    modificationRequest ? modificationRequest.requestId : undefined);
  // Saltar la etapa de aprobación: permiso aparte del rol, decidido por el backend (#A77).
  const isEffectiveSkipApprover = canSkipApprovalFlag && isEffectiveAdmin;

  useEffect(() => {
    if (!userEmail) return;
    // SECURITY/RACE (#A3): capturamos snapshot de los valores AL momento de
    // disparar el tick, y al terminar comparamos con los actuales. Si el
    // usuario alternó viewAsRequester durante el tick en vuelo, el resultado
    // corresponde a la vista anterior — no lo aplicamos para evitar mostrar
    // lista de otra vista. `mounted` evita setState sobre componente desmontado.
    let mounted = true;

    // Un tick de sincronización, reutilizado por el intervalo y por el
    // re-enfoque de la pestaña.
    const runSync = async () => {
      const snapshotAdmin = isEffectiveAdmin;
      setIsSyncing(true);
      try {
        await fetchRequests(userEmail, snapshotAdmin, true, () => mounted && snapshotAdmin === isEffectiveAdmin);
      } finally {
        if (mounted) setIsSyncing(false);
      }
    };

    const intervalId = setInterval(() => {
      // No golpear GAS mientras la pestaña está oculta: muchos tabs de admin
      // abiertos en segundo plano multiplican la concurrencia y los cold-starts
      // sin que nadie esté mirando (contribuye a las fallas intermitentes). Al
      // reenfocar se refresca de inmediato (onVisible).
      if (typeof document !== 'undefined' && document.hidden) return;
      runSync();
    }, POLL_INTERVAL_MS);

    const onVisible = () => {
      if (typeof document !== 'undefined' && !document.hidden) runSync();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      mounted = false;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userEmail, role, viewAsRequester]);

  // #A119: el número del botón «Mis aprobaciones». Una vez al entrar; el panel lo pone al día al abrirse y
  // después de cada decisión, y «Refrescar» también. Si falla, el botón queda sin número y el panel muestra
  // el error con «Reintentar» (#A49): nunca un cero que no lo es.
  const refreshApprovalsCount = useCallback(async () => {
    try {
      const d = await gasService.getMyApprovals();
      if (userEmailRef.current) setApprovalsCount(d.pending.length);
    } catch (e) {
      console.warn('Mis aprobaciones: no se pudo contar lo pendiente', e);
      setApprovalsCount(null);
    }
  }, []);

  useEffect(() => {
    if (userEmail && approvalsEnabled) refreshApprovalsCount();
  }, [userEmail, approvalsEnabled, refreshApprovalsCount]);

  const determineUserName = (email: string, currentIntegrantes: Integrant[] = []) => {
    // Defensive: si integrantes tiene filas con email/name undefined, no queremos
    // que .toLowerCase() lance TypeError y tumbe el flujo de login.
    try {
      const target = String(email || '').toLowerCase();
      const found = currentIntegrantes.find(i => i && i.email && String(i.email).toLowerCase() === target);
      if (found && found.name) return `Hola, ${String(found.name).toUpperCase()}`;
    } catch (e) {
      console.warn('determineUserName error:', e);
    }
    return "Hola, Integrante Equitel";
  };

  const handleLoginSuccess = async (email: string, storedRole: StoredRole = 'REQUESTER', preloadedIntegrantes?: Integrant[], skipFetch: boolean = false) => {
    // CRÍTICO: toda la función está envuelta en try/finally para GARANTIZAR
    // que setLoading(false) siempre se ejecute, aun si alguna operación lanza
    // una excepción inesperada. Sin esto, el usuario podría quedar atrapado
    // en un spinner infinito.
    setLoading(true);
    let finalRole: StoredRole = storedRole;
    try {
      gasService.setUserEmail(email);
      const list = preloadedIntegrantes || integrantes;

      // Etapa 2.1: cuando `skipFetch` es true, el rol viene de `bootstrap`
      // (que ya lo validó server-side y trajo requestsLite). Saltamos el
      // checkIsAnalyst defense-in-depth (redundante con la validación de
      // bootstrap) y el fetchRequests (los datos ya están aplicados).
      if (!skipFetch) {
        // DEFENSE-IN-DEPTH legacy path: si la sesión dice que somos admin, re-confirmar.
        if (storedRole === 'ANALYST' || storedRole === 'SUPERADMIN') {
          try {
            const confirmedAnalyst = await gasService.checkIsAnalyst(email);
            if (!confirmedAnalyst) {
              console.warn('Session role was admin but backend downgraded to REQUESTER.');
              finalRole = 'REQUESTER';
            }
          } catch (err) {
            console.error('checkIsAnalyst failed during login, defaulting to REQUESTER:', err);
            finalRole = 'REQUESTER';
          }
        }

        const isAdmin = finalRole === 'ANALYST' || finalRole === 'SUPERADMIN';
        // Pre-cargar los requests silenciosamente.
        await fetchRequests(email, isAdmin, true);
      }

      // Batch de state updates finales: React 18 los procesa en un solo render,
      // así que la transición de spinner → dashboard correcto es atómica.
      const nextRole = finalRole === 'SUPERADMIN' ? UserRole.SUPERADMIN
                     : finalRole === 'ANALYST' ? UserRole.ANALYST
                     : UserRole.REQUESTER;
      setRole(nextRole);
      setViewAsRequester(false);
      setUserName(determineUserName(email, list));
      setUserEmail(email);
    } catch (err) {
      // Fallback defensivo: si algo inesperado se rompe (p.ej. data malformada),
      // limpia la sesión y devuelve al usuario al login para que reintente en
      // lugar de dejarlo en un estado híbrido inconsistente.
      console.error('handleLoginSuccess failed:', err);
      clearStoredSession();
      gasService.clearSession();
      setUserEmail('');
      setRequests([]);
      setRole(UserRole.REQUESTER);
      setCanSkipApprovalFlag(false);
      setPolicyNotice(null);
      setMeasurement(null);
      setTripChangeTarget(null);
      setTripChangeIntroSkipped(false);
      setViewAsRequester(false);
      alert('No se pudo completar el inicio de sesión. Por favor intenta de nuevo.');
    } finally {
      // SIEMPRE apaga el spinner — no importa qué haya pasado arriba.
      setLoading(false);
    }
  };

  const handleRequesterLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailLower = loginEmailInput.toLowerCase().trim();
    if (!emailLower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      alert('Por favor ingresa un correo válido.');
      return;
    }
    setLoginBusy(true);
    try {
      const result = await gasService.requestUserPin(emailLower, false);
      setPendingPinEmail(emailLower);
      if (result.hasExistingPin) {
        setPinFlowKind('existing');
        setPinFlowMessage(
          `Ya tienes un PIN configurado para ${result.maskedEmail}. Ingresa el PIN que recibiste anteriormente. Si no lo recuerdas, usa "Reenviar PIN" para generar uno nuevo.`
        );
      } else if (result.isFirstTime) {
        setPinFlowKind('sent');
        setPinFlowMessage(
          `Es tu primera vez ingresando. Te enviamos tu PIN inicial de 8 dígitos a ${result.maskedEmail}.`
        );
      } else {
        setPinFlowKind('sent');
        setPinFlowMessage(
          `Te enviamos un PIN de 8 dígitos a ${result.maskedEmail}.`
        );
      }
      setShowUserPinModal(true);
    } catch (err: any) {
      const msg = String(err?.message || '');
      // Si el backend marca el correo como admin-only, abrimos el flujo dedicado
      // automáticamente para no dejar al administrador colgado con un error.
      if (msg.indexOf('ADMIN_REDIRECT') >= 0) {
        setPendingAdminEmail(emailLower);
        setShowPinModal(true);
      } else {
        alert(msg || 'No se pudo enviar el PIN. Intenta nuevamente.');
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleUserPinSubmit = async (pin: string): Promise<boolean> => {
    try {
      const result = await gasService.verifyUserPin(pendingPinEmail, pin);
      if (!result.success || !result.token) return false;

      // Persist session ANTES de bootstrap — bootstrap valida con el token guardado.
      const session: StoredSession = {
        email: pendingPinEmail,
        token: result.token,
        expiresAt: result.expiresAt || (Date.now() + 30 * 24 * 60 * 60 * 1000),
        role: (result.role as StoredRole) || 'REQUESTER'
      };
      writeStoredSession(session);
      gasService.setUserEmail(pendingPinEmail);
      gasService.setSessionToken(result.token);

      // Etapa 2.1: bootstrap consolidado en lugar de getIntegrantesData + fetchRequests.
      // Si falla o viene vacío, limpiamos sesión y forzamos re-login.
      try {
        const cached = readIntegrantesCache();
        const data = await gasService.bootstrap(cached?.hash || '');
        if (!data.valid) {
          clearStoredSession();
          gasService.clearSession();
          alert('Inicio de sesión incompleto. Recargue la página e intente de nuevo.');
          return false;
        }

        let resolvedIntegrantes: Integrant[];
        if (data.integrantes && Array.isArray(data.integrantes) && data.integrantes.length > 0) {
          resolvedIntegrantes = data.integrantes;
          if (data.integrantesHash) {
            writeIntegrantesCache({ hash: data.integrantesHash, data: data.integrantes });
          }
        } else if (cached && cached.data.length > 0) {
          resolvedIntegrantes = cached.data;
        } else {
          clearStoredSession();
          gasService.clearSession();
          alert('El directorio de usuarios vino vacío desde el servidor. Recargue la página e intente de nuevo.');
          return false;
        }

        setIntegrantes(resolvedIntegrantes);
        if (Array.isArray(data.requestsLite)) {
          setRequests(data.requestsLite);
        }

        setShowUserPinModal(false);
        setPendingPinEmail('');
        setPinFlowMessage('');
        // bootstrap ya retornó rol verificado server-side y los requests.
        setCanSkipApprovalFlag(resolveCanSkipApproval(data));
        setPolicyNotice(data.policyNotice && data.policyNotice.show ? data.policyNotice : null); // #A100
        setTripChangeConfig(readTripChangeConfig(data.tripChange)); // #A103
        setApprovalsEnabled(!!data.approvals?.isApprover); // #A119
        setMeasurement(data.measurement && data.measurement.enabled ? data.measurement : null); // #A138
        await handleLoginSuccess(pendingPinEmail, (data.role as StoredRole) || session.role, resolvedIntegrantes, /*skipFetch=*/true);
        return true;
      } catch (bootstrapErr) {
        console.error('handleUserPinSubmit: bootstrap falló', bootstrapErr);
        clearStoredSession();
        gasService.clearSession();
        alert(
          'Inicio de sesión correcto, pero no se pudo cargar el contenido inicial.\n\n' +
          'Recargue la página (Ctrl+Shift+R) e intente nuevamente.'
        );
        return false;
      }
    } catch (err: any) {
      console.error('verifyUserPin error', err);
      return false;
    }
  };

  const handleResendUserPin = async () => {
    if (!pendingPinEmail) return;
    const result = await gasService.requestUserPin(pendingPinEmail, true);
    setPinFlowKind('sent');
    setPinFlowMessage(
      `Te enviamos un nuevo PIN de 8 dígitos a ${result.maskedEmail}. El PIN anterior ya no es válido.`
    );
  };

  const handleAdminLoginClick = async () => {
    const emailToUse = loginEmailInput.trim();
    if (!emailToUse) {
      alert('Por favor ingrese su correo corporativo de administrador.');
      return;
    }
    // CRÍTICO: setAdminBusy da retroalimentación visual inmediata ("VERIFICANDO...").
    // Sin esto, en Safari iPhone el botón parecía no responder durante la latencia
    // de checkIsAnalyst (puede tardar varios segundos en cold-start de GAS).
    setAdminBusy(true);
    try {
      // RETRY: reintentamos una sola vez si el primer intento falla — cubre
      // cold start de GAS donde la primera llamada toma 8-15s y puede abortar
      // antes de que el servidor esté listo. Segunda llamada casi siempre OK.
      let isAnalyst: boolean;
      try {
        isAnalyst = await gasService.checkIsAnalyst(emailToUse);
      } catch (firstErr) {
        console.warn('checkIsAnalyst primer intento falló, reintentando:', firstErr);
        await new Promise(r => setTimeout(r, 800));
        isAnalyst = await gasService.checkIsAnalyst(emailToUse);
      }
      if (isAnalyst) {
        setPendingAdminEmail(emailToUse);
        setShowPinModal(true);
      } else {
        // SOLO aquí, con respuesta CONFIRMADA del backend de que NO es analista,
        // mostramos el mensaje de "no tiene permisos". Antes, cualquier error
        // de red se confundía con "no es analista" (bug crítico).
        alert('El correo ingresado no tiene permisos de administrador.');
      }
    } catch (err: any) {
      console.error('handleAdminLoginClick error:', err);
      alert('Error de conexión al verificar permisos. Verifique su internet y vuelva a intentar. Si persiste, intente dentro de 1 minuto (el servidor puede estar arrancando).');
    } finally {
      setAdminBusy(false);
    }
  };

  const handlePinSubmit = async (pin: string): Promise<boolean> => {
    try {
      const result = await gasService.verifyAdminPin(pin, pendingAdminEmail);
      if (!result.success || !result.token) return false;

      const sessionRole: StoredRole = (result.role as StoredRole) || 'ANALYST';
      const session: StoredSession = {
        email: pendingAdminEmail,
        token: result.token,
        expiresAt: result.expiresAt || (Date.now() + 30 * 24 * 60 * 60 * 1000),
        role: sessionRole
      };
      writeStoredSession(session);
      gasService.setUserEmail(pendingAdminEmail);
      gasService.setSessionToken(result.token);

      // Etapa 2.1: bootstrap consolidado (mismo patrón que handleUserPinSubmit).
      try {
        const cached = readIntegrantesCache();
        const data = await gasService.bootstrap(cached?.hash || '');
        if (!data.valid) {
          clearStoredSession();
          gasService.clearSession();
          alert('Inicio de sesión incompleto. Recargue la página e intente de nuevo.');
          return false;
        }

        let loadedIntegrantes: Integrant[];
        if (data.integrantes && Array.isArray(data.integrantes) && data.integrantes.length > 0) {
          loadedIntegrantes = data.integrantes;
          if (data.integrantesHash) {
            writeIntegrantesCache({ hash: data.integrantesHash, data: data.integrantes });
          }
        } else if (cached && cached.data.length > 0) {
          loadedIntegrantes = cached.data;
        } else {
          clearStoredSession();
          gasService.clearSession();
          alert('El directorio de usuarios vino vacío desde el servidor. Recargue la página e intente de nuevo.');
          return false;
        }

        setIntegrantes(loadedIntegrantes);
        if (Array.isArray(data.requestsLite)) {
          setRequests(data.requestsLite);
        }

        setShowPinModal(false);
        setCanSkipApprovalFlag(resolveCanSkipApproval(data));
        setPolicyNotice(data.policyNotice && data.policyNotice.show ? data.policyNotice : null); // #A100
        setTripChangeConfig(readTripChangeConfig(data.tripChange)); // #A103
        setApprovalsEnabled(!!data.approvals?.isApprover); // #A119
        setMeasurement(data.measurement && data.measurement.enabled ? data.measurement : null); // #A138
        await handleLoginSuccess(pendingAdminEmail, (data.role as StoredRole) || sessionRole, loadedIntegrantes, /*skipFetch=*/true);
        return true;
      } catch (bootstrapErr) {
        console.error('handlePinSubmit: bootstrap falló', bootstrapErr);
        clearStoredSession();
        gasService.clearSession();
        alert(
          'Inicio de sesión correcto, pero no se pudo cargar el contenido inicial.\n\n' +
          'Recargue la página (Ctrl+Shift+R) e intente nuevamente.'
        );
        return false;
      }
    } catch (e) {
      console.error('verifyAdminPin error', e);
      return false;
    }
  };

  const handleLogout = () => {
    // #A138: lo medido sale antes de cerrar la sesión (la llamada lleva el token de ahora).
    void workTracker.flush();
    workTracker.disable();
    // Best-effort backend logout (does not block UI)
    gasService.logout().catch(() => { /* noop */ });
    clearStoredSession();

    setUserEmail('');
    gasService.clearSession();
    setRequests([]);
    setRole(UserRole.REQUESTER);
    setCanSkipApprovalFlag(false);
      setPolicyNotice(null);
      setMeasurement(null);
      setTripChangeTarget(null);
      setTripChangeIntroSkipped(false);
    setApprovalsEnabled(false);
    setApprovalsCount(null);
    setViewAsRequester(false);
    setLoginEmailInput('');

    // RESET STATE to avoid ghosts on re-login
    setView('LIST');
    setModificationRequest(null);
    setSelectedRequest(null);

    window.location.hash = '';
  };

  const fetchRequests = async (
    email: string,
    isAdmin: boolean,
    silent: boolean = false,
    stillValid: () => boolean = () => true
  ) => {
    if (!silent) setFetchingData(true);
    try {
      // Etapa 1.2: usamos los endpoints lite (sin parse de analystOptions ni
      // selectionDetails). El detalle hidrata con getRequestById al abrirse.
      // Los lite ahora LANZAN si hay error (timeout/network) en lugar de
      // retornar [] silencioso → el dashboard ya no muestra "0 solicitudes"
      // por una falla transient.
      // Reintento-1 ante blip transitorio de GAS (cold start, 500, timeout):
      // un solo fallo aislado no debe alertar, vaciar la lista, ni contar hacia
      // el banner de conectividad. Si el 2º intento también falla, propaga al
      // catch de abajo (comportamiento previo intacto). Solo lecturas.
      const _fetchLite = () => (isAdmin ? gasService.getAllRequestsLite(email) : gasService.getMyRequestsLite(email));
      let data;
      try {
        data = await _fetchLite();
      } catch (e1) {
        await new Promise(r => setTimeout(r, 1500));
        data = await _fetchLite();
      }
      // RACE (#A3): si durante el fetch el usuario alternó vista (admin↔user)
      // o el componente se desmontó, descartamos el resultado para no
      // sobreescribir el estado actual con la lista de la vista anterior.
      if (!stillValid()) {
        return;
      }
      // DEFENSIVA 1: si el backend devuelve algo que no es array (undefined, null,
      // objeto de error), NO sobreescribir el estado. Mantiene la lista previa.
      if (!Array.isArray(data)) {
        console.warn('fetchRequests: respuesta no es array, se preserva estado anterior', data);
        return;
      }
      // DEFENSIVA 2: durante auto-refresh silencioso, si la respuesta viene vacía
      // pero la lista previa tenía datos, es casi seguro un hiccup transitorio
      // (cold start, timeout parcial, red). No vaciamos la UI — el admin veía 30
      // solicitudes y de repente ninguna es una experiencia aterrorizante. Si el
      // admin quiere confirmar vaciado real, usa el botón Refrescar manual.
      if (silent && data.length === 0) {
        setRequests(prev => (prev.length > 0 ? prev : data));
        return;
      }
      setRequests(data);
    } catch (e) {
      console.error('fetchRequests error:', e);
      // Si NO es silent (toggle de vista, refresh manual), avisamos al usuario
      // y NO sobrescribimos la lista anterior — así no ve "0 solicitudes" tras
      // una falla transient. Silent (polling) come el error como antes.
      // Si la sesión expiró durante el fetch, el handler global de runGas ya
      // mostró su alert + cleanup. Saltarse el alert local evita el doble.
      if (!silent && userEmailRef.current) {
        const msg = String((e as any)?.message || e || '');
        alert('No se pudieron cargar las solicitudes:\n\n' + msg + '\n\nReintenta con el botón Refrescar.');
      }
    } finally { if (!silent) setFetchingData(false); }
  };

  // useCallback para que la referencia sea estable y React.memo en
  // AdminDashboard/UserDashboard pueda evitar re-renders innecesarios (Etapa 1.5).
  // Solo cambia si cambia el correo o el modo efectivo de admin.
  const handleManualRefresh = useCallback(async () => {
    if (approvalsEnabled) refreshApprovalsCount(); // #A119, en paralelo
    await fetchRequests(userEmail, isEffectiveAdmin, false);
  }, [userEmail, isEffectiveAdmin, approvalsEnabled, refreshApprovalsCount]);

  // Hidratación al abrir detalle (Etapa 1.2): el dashboard pasa solicitudes lite
  // (sin analystOptions). Para el detalle pedimos el objeto COMPLETO antes de
  // mostrar el modal — así evitamos la ventana donde el admin podría abrir
  // OptionUploadModal con datos lite y sobrescribir opciones existentes.
  // Trade-off: ~500ms de espera entre click y modal abierto. A cambio: cero
  // riesgo de mostrar/editar datos parciales.
  // gasService.getRequestById ya hace 1 retry con 1.5s de backoff antes de
  // retornar null, así que llegar aquí con null implica falla persistente.
  const handleViewRequest = useCallback(async (req: TravelRequest) => {
    // Si había una hidratación previa en curso, cancelarla. Su resultado
    // (cuando llegue) se descartará por el flag.
    if (hydrationCancelRef.current) hydrationCancelRef.current.cancelled = true;
    const flag = { cancelled: false };
    hydrationCancelRef.current = flag;

    setHydratingDetail(true);
    try {
      const full = await gasService.getRequestById(req.requestId);
      // Si el usuario canceló (o disparó otra hidratación), descartar.
      if (flag.cancelled) return;
      // Si la sesión expiró durante el fetch, el handler global ya disparó
      // su alert "Tu sesión ha expirado" + cleanup. NO mostramos el nuestro
      // encima — sería un segundo alert redundante.
      if (!userEmailRef.current) return;

      if (full) {
        setSelectedRequest(full);
        return;
      }
      // Hidratación falló persistentemente (gasService ya hizo 1 retry interno
      // + el timeout de 30s en runGas evita el spinner eterno). Política
      // conservadora: NO abrir el detalle con datos parciales — la galería de
      // opciones puede aparecer en cualquier estado (incluso PROCESADO/RESERVADO
      // como referencia histórica) y mostrar `analystOptions = []` cuando hay
      // opciones es engañoso o, en el caso del admin, riesgo de sobrescribir.
      alert('No se pudieron cargar los detalles completos de la solicitud (problema de red o servidor). Por favor reintente en unos segundos.');
    } catch (err) {
      // Defensa final: cualquier excepción no esperada (ej. error en
      // gasService que se escape del catch interno) cierra el spinner y
      // notifica. Sin esto, el spinner quedaba eterno hasta F5.
      // Skip alert si la sesión ya se invalidó (ver comentario arriba).
      if (!flag.cancelled && userEmailRef.current) {
        console.error('handleViewRequest error inesperado:', err);
        alert('Ocurrió un error cargando el detalle. Reintenta en unos segundos.');
      }
    } finally {
      // Solo cerrar el spinner si esta llamada sigue siendo la "vigente".
      // Si se canceló (porque el usuario abrió otra solicitud), la nueva
      // llamada gestionará su propio spinner.
      if (!flag.cancelled) setHydratingDetail(false);
    }
  }, []);

  const handleCancelHydration = useCallback(() => {
    if (hydrationCancelRef.current) hydrationCancelRef.current.cancelled = true;
    setHydratingDetail(false);
  }, []);

  // ESC también cancela el spinner mientras está activo.
  useEffect(() => {
    if (!hydratingDetail) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCancelHydration();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hydratingDetail, handleCancelHydration]);

  // Mantener el ref de userEmail sincronizado para que handleViewRequest pueda
  // detectar mid-fetch si la sesión fue invalidada por el handler global.
  useEffect(() => {
    userEmailRef.current = userEmail;
  }, [userEmail]);

  const handleToggleView = async () => {
    const next = !viewAsRequester;

    // DEFENSE-IN-DEPTH: antes de cambiar a vista admin, re-verificar con el
    // backend que el usuario SIGUE siendo analyst. Esto previene que alguien
    // con React DevTools manipule el state `role` en memoria para acceder al
    // dashboard admin. Si el backend dice que NO es analyst, forzar logout.
    if (!next) {
      // next=false significa "cambiar a vista admin"
      const _isAdminLike = role === UserRole.ANALYST || role === UserRole.SUPERADMIN;
      if (!_isAdminLike) {
        // Sanity check adicional — no debería ni mostrarse el botón en este caso
        alert('No tienes permisos de administrador.');
        return;
      }
      try {
        const stillAnalyst = await gasService.checkIsAnalyst(userEmail);
        if (!stillAnalyst) {
          alert('Tus permisos de administrador han cambiado. Se cerrará la sesión por seguridad.');
          handleLogout();
          return;
        }
      } catch (err) {
        alert('No se pudo verificar tus permisos. Intenta de nuevo.');
        return;
      }
    }

    setViewAsRequester(next);
    // Reset view state to LIST al cambiar de modo para no dejar forms colgados
    setView('LIST');
    setSelectedRequest(null);
    setModificationRequest(null);
    // BUGFIX: la condición vieja era `role === UserRole.ANALYST && next === false`,
    // que dejaba afuera al SUPERADMIN. Resultado: cuando un superadmin clickeaba
    // "VER ADMIN" desde la vista de usuario, fetchRequests recibía isAdmin=false
    // y traía solo las solicitudes propias en lugar de todas. Ahora reusamos
    // `isAdminRole` (= ANALYST || SUPERADMIN) que ya cubre ambos roles, y el
    // resultado coincide con el `isEffectiveAdmin` que se computará tras el
    // setViewAsRequester(next).
    await fetchRequests(userEmail, isAdminRole && !next, false);
  };

  // --- MODIFICATION FLOW ---
  const handleRequestModification = (req: TravelRequest) => {
    setSelectedRequest(null); // Close detail modal
    // #A103: con un servidor que maneja «Cambiar mi viaje», se abre el formulario corto.
    if (tripChangeConfig) { setTripChangeTarget(req); return; }
    setModificationRequest(req); // Set context
    setView('NEW'); // Go to form view
  };

  /** #A103: solo administradores: el formulario completo de siempre (pasajeros, centro de costo, hotel). */
  const openFullModificationForm = (req: TravelRequest) => {
    setTripChangeTarget(null);
    setSelectedRequest(null);
    setModificationRequest(req);
    setView('NEW');
  };

  const handleFormCancel = () => {
    setModificationRequest(null);
    setView('LIST');
  };

  // #A100: aviso para el solicitante cuando su solicitud quedó en espera del CFO.
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const handleFormSuccess = (notice?: string) => {
    setModificationRequest(null);
    setFormNotice(notice || null);
    setView('LIST');
    handleManualRefresh();
  };

  // Banner global de salud del sistema. Solo se renderiza cuando systemHealth
  // === 'down' — si está 'ok', retorna null (cero impacto visual). Posición
  // fixed top-0, z-index muy alto → NUNCA desplaza ni se superpone bajo otro
  // contenido. Pointer-events: auto en el banner para que el link sea clickeable.
  const healthBanner = systemHealth === 'down' ? (
    <div
      role="alert"
      aria-live="polite"
      className="fixed top-0 left-0 right-0 z-[10000] bg-red-700 text-white shadow-2xl border-b-2 border-red-900"
    >
      <div className="max-w-5xl mx-auto px-3 py-2 sm:px-4 flex items-start gap-2 text-xs sm:text-sm leading-snug">
        <span className="text-base sm:text-lg flex-shrink-0 mt-0.5" aria-hidden="true">⚠️</span>
        <div className="flex-1">
          <strong className="font-bold">Sistema presentando fallas de conectividad.</strong>{' '}
          <span className="opacity-95">
            Probablemente sea una <strong>falla del servicio de Google Apps Script</strong> (no del Portal de Viajes). Verifícalo en{' '}
            <a
              href="https://www.google.com/appsstatus/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold hover:text-red-100 break-all"
            >
              google.com/appsstatus
            </a>{' '}
            o reintenta en un momento.
          </span>
        </div>
      </div>
    </div>
  ) : null;

  // Spinner mientras loading esté activo — sin importar si userEmail ya se seteó.
  // Esto previene el "flash" de dashboard equivocado cuando se está validando la
  // sesión de un analyst (orden: setUserEmail → render intermedio con role=REQUESTER
  // → setRole(ANALYST) → render correcto). Ahora loading cubre todo el proceso.
  if (loading) {
    return (
      <>
        {healthBanner}
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-red mx-auto"></div>
            <p className="mt-4 text-gray-500">Conectando...</p>
          </div>
        </div>
      </>
    );
  }

  if (!userEmail) {
    return (
      <>
        {healthBanner}
      <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
        {showPinModal && (
          <PinEntryModal
            isOpen={showPinModal}
            title="PIN de Administrador"
            associatedEmail={pendingAdminEmail}
            onClose={() => setShowPinModal(false)}
            onSubmit={handlePinSubmit}
          />
        )}
        {showUserPinModal && (
          <PinEntryModal
            isOpen={showUserPinModal}
            title="Ingresa tu PIN de acceso"
            subtitle="Para proteger tu información, ingresa el PIN de 8 dígitos asociado a tu cuenta."
            associatedEmail={pendingPinEmail}
            infoBox={
              pinFlowKind === 'existing' ? (
                <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-900 text-left">
                  <p className="font-bold mb-1">🔑 PIN ya configurado</p>
                  <p>{pinFlowMessage}</p>
                </div>
              ) : (
                <div className="bg-blue-50 border border-blue-200 rounded p-3 text-xs text-blue-800 text-left">
                  <p className="font-bold mb-1">📧 PIN enviado</p>
                  <p>{pinFlowMessage}</p>
                  <p className="mt-2 text-blue-600">
                    Revisa tu bandeja de entrada y la carpeta de spam. El PIN llega en segundos.
                  </p>
                </div>
              )
            }
            onClose={() => { setShowUserPinModal(false); setPendingPinEmail(''); setPinFlowMessage(''); }}
            onSubmit={handleUserPinSubmit}
            onResend={handleResendUserPin}
          />
        )}
        <div className="bg-white p-8 rounded-lg shadow-2xl text-center max-w-md w-full border-t-8 border-brand-red">
          <div className="flex justify-center mb-6">
            <img src={LOGO_URL} alt="Organización Equitel" className="h-20 w-auto object-contain" referrerPolicy="no-referrer" />
          </div>
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-gray-900 tracking-tight leading-tight">Portal de Viajes</h2>
            <h3 className="text-xl font-bold text-brand-red tracking-wide">Organización Equitel</h3>
          </div>
          <form onSubmit={handleRequesterLogin}>
            <div className="text-left mb-6">
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Correo Corporativo</label>
              <input name="email" type="email" autoComplete="username" placeholder="usuario@equitel.com.co" className="w-full bg-gray-50 text-gray-900 placeholder-gray-400 border border-gray-300 rounded-md shadow-sm p-3 focus:ring-2 focus:ring-brand-red focus:border-brand-red outline-none transition" value={loginEmailInput} onChange={(e) => setLoginEmailInput(e.target.value)} autoFocus disabled={loginBusy || adminBusy} />
            </div>
            <div className="space-y-3">
              <button type="submit" disabled={loginBusy || adminBusy} className="w-full bg-brand-red text-white py-3 px-4 rounded font-bold uppercase tracking-wide hover:bg-red-700 transition shadow-lg hover:shadow-xl transform hover:-translate-y-0.5 disabled:opacity-60 disabled:cursor-not-allowed">{loginBusy ? 'ENVIANDO PIN...' : 'INGRESAR'}</button>
              <div className="relative flex py-2 items-center"><div className="flex-grow border-t border-gray-300"></div><span className="flex-shrink-0 mx-4 text-gray-400 text-xs uppercase font-bold">O Acceso Staff</span><div className="flex-grow border-t border-gray-300"></div></div>
              <button type="button" onClick={handleAdminLoginClick} disabled={loginBusy || adminBusy} className="w-full bg-black text-white py-3 px-4 rounded font-bold uppercase tracking-wide hover:bg-gray-800 transition shadow hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2">
                {adminBusy && (
                  <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                  </svg>
                )}
                <span>{adminBusy ? 'VERIFICANDO...' : 'ADMINISTRADOR'}</span>
              </button>
            </div>
          </form>
          <p className="mt-6 text-[10px] text-gray-400 leading-relaxed">
            🔒 La primera vez que ingreses, recibirás un PIN de 8 dígitos en tu correo corporativo. Lo usarás cada vez que accedas desde un navegador o dispositivo nuevo.
          </p>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
    {healthBanner}
    <Layout
      userEmail={userEmail}
      userName={userName}
      role={isEffectiveAdmin ? (role === UserRole.SUPERADMIN ? 'SUPERADMIN' : 'ANALYST') : 'REQUESTER'}
      onLogout={handleLogout}
      onRefresh={handleManualRefresh}
      canToggleView={role === UserRole.ANALYST || role === UserRole.SUPERADMIN}
      viewAsRequester={viewAsRequester}
      onToggleView={handleToggleView}
      // Solo el panel de analista necesita el ancho extra: es la única vista con
      // una tabla ancha. El formulario y el dashboard de usuario se leen mejor
      // en la columna angosta de siempre.
      wide={isEffectiveAdmin && view === 'LIST'}
      // #A119: no se ofrece con el formulario abierto (se perdería lo escrito).
      onApprovals={approvalsEnabled && view !== 'NEW' ? () => setView((v) => (v === 'APPROVALS' ? 'LIST' : 'APPROVALS')) : undefined}
      approvalsCount={approvalsCount}
      approvalsActive={view === 'APPROVALS'}
      // #A130: los manuales van por el rol real, no por la vista en que esté.
      isAdminUser={role === UserRole.ANALYST || role === UserRole.SUPERADMIN}
      isApprover={approvalsEnabled}
    >

      {/* #A100: aviso de cómo funcionan ahora las solicitudes; constancia al tocar «Entendido». */}
      {policyNotice && userEmail && (
        <PolicyNoticeModal
          notice={policyNotice}
          onAcknowledge={async () => {
            // Si falla, el error sube a la ventana: lo muestra y deja reintentar (no se cierra en silencio).
            await gasService.ackPolicyNotice(policyNotice.id);
            setPolicyNotice(null);
          }}
          onSkip={() => setPolicyNotice(null)}
        />
      )}

      {/* #A138: aviso de la medición del uso; no se mide nada hasta el «Entendido» (después del aviso de la política). */}
      {!policyNotice && measurement && measurement.showNotice && userEmail && (
        <MeasurementNoticeModal
          info={measurement}
          onAcknowledge={async () => {
            await gasService.ackPolicyNotice(measurement.noticeId || '');
            setMeasurement({ ...measurement, showNotice: false });
          }}
          onSkip={() => setMeasurement(null)}
        />
      )}

      {view === 'LIST' && formNotice && (
        <div role="status" className="mb-4 bg-amber-50 border border-amber-300 text-amber-900 rounded-md p-4 text-sm leading-relaxed flex gap-3 items-start">
          <span className="text-lg" aria-hidden="true">⏳</span>
          <p className="flex-1">{formNotice}</p>
          <button type="button" onClick={() => setFormNotice(null)} className="text-amber-700 hover:text-amber-900 text-xs font-bold underline">Entendido</button>
        </div>
      )}

      {!isEffectiveAdmin && view === 'LIST' && (
        <UserDashboard
          requests={requests}
          isLoading={fetchingData}
          isSyncing={isSyncing}
          onNewRequest={() => setView('NEW')}
          onViewRequest={handleViewRequest}
          onRefresh={handleManualRefresh}
          onChangeTrip={tripChangeConfig ? () => setTripChangeTarget('pick') : undefined}
        />
      )}

      {/* #A103: la primera vez, la explicación de cómo se cambia un viaje ahora; después, el formulario. */}
      {tripChangeConfig && tripChangeTarget && !isEffectiveAdmin && tripChangeConfig.showNotice === true && !tripChangeIntroSkipped && (
        <TripChangeIntroModal
          config={tripChangeConfig}
          onAcknowledge={async () => {
            // Si falla, el error sube a la ventana: lo muestra y deja reintentar (no se cierra en silencio).
            await gasService.ackPolicyNotice(tripChangeConfig.noticeId || '');
            setTripChangeConfig((c) => (c ? { ...c, showNotice: false } : c));
          }}
          onContinueWithoutSaving={() => setTripChangeIntroSkipped(true)}
          onCancel={() => setTripChangeTarget(null)}
        />
      )}

      {tripChangeConfig && tripChangeTarget && (isEffectiveAdmin || tripChangeConfig.showNotice !== true || tripChangeIntroSkipped) && (
        <TripChangeModal
          requests={requests}
          initialRequest={tripChangeTarget === 'pick' ? null : tripChangeTarget}
          isAdmin={isEffectiveAdmin}
          config={tripChangeConfig}
          onClose={() => setTripChangeTarget(null)}
          onDone={handleManualRefresh}
          onOpenFullForm={isEffectiveAdmin ? openFullModificationForm : undefined}
        />
      )}

      {view === 'NEW' && (
        <RequestForm
          userEmail={userEmail}
          integrantes={integrantes}
          onSuccess={handleFormSuccess}
          onCancel={handleFormCancel}
          isModification={!!modificationRequest}
          initialData={modificationRequest || undefined}
        />
      )}

      {view === 'APPROVALS' && (
        <MyApprovalsPanel
          onBack={() => {
            setView('LIST');
            // Una decisión pudo cambiar la lista (p. ej. una aprobadora que también es administradora).
            fetchRequests(userEmail, isEffectiveAdmin, true);
          }}
          onCountChange={setApprovalsCount}
        />
      )}

      {isEffectiveAdmin && view === 'LIST' && (
        <AdminDashboard requests={requests} integrantes={integrantes} onRefresh={handleManualRefresh} isLoading={fetchingData} onViewRequest={handleViewRequest} canSkipApproval={isEffectiveSkipApprover} />
      )}

      {selectedRequest && (
        <RequestDetail
          request={selectedRequest}
          integrantes={integrantes}
          onClose={() => setSelectedRequest(null)}
          onRefresh={handleManualRefresh}
          onModify={handleRequestModification}
          isAdmin={isEffectiveAdmin}
          canSkipApproval={isEffectiveSkipApprover}
          tripChangeEnabled={!!tripChangeConfig}
        />
      )}
      {hydratingDetail && !selectedRequest && (
        // Tailwind 4: usar la sintaxis `bg-color/opacity` (no `bg-opacity-N`).
        // Mismo tono que el modal del detalle (bg-gray-500/75) para consistencia
        // visual al transicionar de spinner a contenido.
        // Click en el fondo o botón "Cancelar" cierra el spinner — escape de
        // emergencia si la red se cuelga (defensa adicional al timeout de 30s
        // en runGas, que ya garantiza que el spinner no quede eterno).
        <div
          className="fixed inset-0 bg-gray-500/75 z-[10000] flex items-center justify-center transition-opacity"
          onClick={handleCancelHydration}
        >
          <div
            className="bg-white rounded-lg shadow-xl px-6 py-4 flex items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <svg className="animate-spin h-5 w-5 text-brand-red" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            <span className="text-sm text-gray-700">Cargando detalle…</span>
            <button
              type="button"
              onClick={handleCancelHydration}
              className="text-xs text-gray-500 hover:text-gray-800 underline focus:outline-none"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      <div className="fixed bottom-2 left-4 text-xs text-gray-400 font-mono font-bold z-[9999] pointer-events-none drop-shadow-sm">
        v{APP_VERSION}
      </div>
    </Layout>
    </>
  );
};

export default App;
