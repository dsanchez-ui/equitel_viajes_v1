# Bug Report — Equitel Viajes

**Auditado:** 2026-04-13 · **Re-auditoría profunda:** 2026-04-18 · **Re-verificación:** 2026-04-20 · **Fix #A15/A19/A27:** 2026-04-20 · **Quick wins menores:** 2026-04-20

---

## ESTADO ACTUAL AL 2026-04-20

Verificación línea por línea contra el código actual (post commits de HMAC, rol SUPERADMIN, Fase A/B/C de columnas, íconos ⭐ 👥, fecha creación visible).

### Resumen numérico

| Categoría | Total original | Corregidos | Pendientes |
|---|---|---|---|
| 🔴 Bloqueantes | 5 | **5** ✅ | 0 |
| 🟠 Importantes | 21 | **20** ✅ | 1 (por decisión de negocio) |
| 🟡 Menores | 10 | **4** ✅ | 6 (descartados por bajo ROI) |

**Estado global: sin bloqueantes. Solo #A18 pendiente por decisión del usuario. Menores cubiertos o descartados.**

---

## 🔴 BLOQUEANTES — TODOS CORREGIDOS

- [x] **#A1 — Formula injection en Sheets** · `safeSheetValue_` prefija `'` cuando input empieza por `= + - @`
- [x] **#A2 — sendEmailRich CC→TO fallback** · Aborta si TO vacío, no promueve CC
- [x] **#A3 — fetchRequests polling race** · Guard `mounted` + comparación antes de setState
- [x] **#A4 — policyViolation timezone** · Usa `parseDate` de dateUtils
- [x] **#A5 — Approval links sin firma HMAC** ← **FIX APLICADO (commit reciente)**
      Implementado `_verifyApprovalLinkSig_` con HMAC-SHA256 + secret en ScriptProperty.
      Links nuevos firmados con `t` + `sig`. Cutover **per-request** (`APPROVAL_LINK_HMAC_CUTOVER_AT`):
      links legacy se aceptan solo si la solicitud entró a su etapa ANTES del cutover — evita
      invalidar correos en vuelo. Aplicado en processApprovalFromEmail, processStudyDecision,
      processUserConsultResponse.

---

## 🟠 IMPORTANTES — CORREGIDOS (17/21)

- [x] **#A6** — MIME reject estricto en validateFileUpload_
- [x] **#A7** — anularSolicitud valida estado previo (no permite terminal)
- [x] **#A8** — closeRequest solo desde RESERVADO o APROBADO
- [x] **#A9** — OptionUploadModal límite 10MB frontend
- [x] **#A10** — ConfirmationDialog click-outside = onCancel/no-op
- [x] **#A11** — Enter en input VARIOS no envía form
- [x] **#A12 — PIN admin rate-limit per-email** ← FIX APLICADO
      `_adminPinLockKey_(email)` con hashEmail por admin. Lockout no afecta a otros.
- [x] **#A13 — requestUserPin rate-limit regeneración** ← FIX APLICADO
      `_isRegenRateLimited_` + `_recordPinRegen_` · máx 3/hora, ventana rolling.
- [x] **#A14 — createRequest rate-limit** ← FIX APLICADO
      `_isCreateRequestRateLimited_` · máx 10/día por solicitante. Solo cuenta tras éxito.
- [x] **#A16 — Reminders sin cooldown** ← FIX APLICADO (aproximación distinta)
      No se hizo cooldown por correo, se implementó **escalación automática a superadmins**
      después de 30h laborales (~3 días hábiles) sin respuesta. Marca `remindersEscalatedAt`
      en EVENTOS_JSON → detiene recordatorios a aprobadores morosos.
- [x] **#A17 — deleteDriveFile ownership** ← FIX APLICADO
      Valida que el archivo viva bajo ROOT_DRIVE_FOLDER_ID (directo o en subcarpeta).
      Rechaza con log si está fuera.
- [x] **#A20 — viewAsRequester no rechequea SUPERADMIN** ← FIX APLICADO
      `_isAdminLike = role === ANALYST || role === SUPERADMIN` en App.tsx:457.
- [x] **#A22 — uploadOptionImage MIME frontend** ← FIX APLICADO
      OptionUploadModal.tsx:90 `if (file.type && !file.type.startsWith('image/'))` rechaza.
- [x] **#A23 — requestModification valida estado padre** ← FIX APLICADO
      Guard `_forbiddenParents = ['ANULADO','DENEGADO','PROCESADO']` lanza antes de crear hija.
- [x] **#A24 — Timezone unificado** ← FIX APLICADO
      processApprovalFromEmail: `Utilities.formatDate(now, 'America/Bogota', "d/M/yyyy H:mm")`
      (igual que skipSelectionStage).
- [x] **#A25 — ConfirmationDialog ESC key** ← FIX APLICADO
      Handler `window.addEventListener('keydown', ...)` que cierra con ESC siguiendo la misma
      semántica que click-outside (#A10).
- [x] **#A26 — AdminDashboard sin paginación** ← FIX APLICADO
      PAGE_SIZE=50 + controles Anterior/Siguiente. UserDashboard también paginado.

---

## 🟠 IMPORTANTES — CORREGIDOS RECIENTEMENTE (2026-04-20)

- [x] **#A15 — Session TTL cleanup automático** ← FIX APLICADO
      `cleanupExpiredSessions()` ahora delega a `cleanupExpiredPropsWeekly()` que limpia:
      - `SESSION_*` expiradas
      - `*_PIN_LOCKOUT_*` vencidos
      - `PIN_REGEN_*` con ventana expirada
      - `CREATE_REQ_*` con ventana expirada
      - Properties JSON corruptas
      NO toca `*_PIN_FAILS_*` activos (no resetear rate-limit mid-attack) ni config base.
      El trigger existente en producción (cleanupExpiredSessions diario a 1-2 AM) ahora
      limpia todo el scope sin necesidad de re-configurar el trigger. Se incluye también
      `setupWeeklyCleanupTrigger()` / `deleteWeeklyCleanupTrigger()` para casos donde
      se prefiera instalación semanal dedicada.

- [x] **#A19 — Token localStorage validación estricta** ← FIX APLICADO
      `readStoredSession` ahora valida shape exacta contra el formato del backend:
      - `email` regex RFC-like
      - `token` regex `/^[a-f0-9]{64}$/` (dos UUIDs concatenados sin guiones)
      - `expiresAt` typeof number finito y futuro
      - `role` enum cerrado `['REQUESTER','ANALYST','SUPERADMIN']`
      Cualquier falla → clearStoredSession() + re-login con PIN (sin afectar rate-limit).
      PIN system 100% intacto. Cero riesgo de lockout.

- [x] **#A27 — creditCard validación de longitud** ← FIX APLICADO
      `registerReservation` y `amendReservation` ahora validan `creditCard.length > 100`.
      `amendReservation` además valida `newPnr.length > 100` (faltaba).

## 🟠 IMPORTANTES — PENDIENTE (1, por decisión de negocio)

- [ ] **#A18 — Archivos de reserva ANYONE_WITH_LINK**
      PNR, imágenes de confirmación quedan accesibles con el link. Considerar
      DOMAIN_WITH_LINK (solo equitel.com.co).
      **IMPACTO**: Bajo — el link solo se envía al solicitante/admin por correo. Para leak
      se necesita reenvío accidental del link.
      **DECISIÓN DEL USUARIO** (2026-04-20): NO cambiar. Mantener ANYONE_WITH_LINK.
      Se requiere para que proveedores externos/pasajeros externos accedan al PNR.

---

## 🟡 MENORES — CORREGIDOS RECIENTEMENTE (4 — commit 22295fa)

- [x] **#A21** — RequestForm preserva name+email manual al cambiar cédula de pasajeros 2-5
- [x] **#A28** — `enhanceTextWithGemini` límite 5000 chars antes de invocar Gemini
- [x] **#A31** — `diagnosticarAprobacion` enmascara correos en logs (PII safe)
- [x] **#A34** — `removePassenger` pide confirmación si la fila tiene datos
- [x] **#A36** — Ya estaba aplicado (`min="1"` en input de noches, línea 946)

## 🟡 MENORES — DESCARTADOS POR BAJO ROI (6, todos aceptables)

- [ ] **#A29** GEMINI_API_KEY.includes('test') check frágil — la key real no contiene "test", escenario improbable
- [ ] **#A30** Hardcoded URL defaults — el proyecto no es un fork, defaults funcionales
- [ ] **#A32** renderMessagePage patrón HTML mixto — refactor amplio por beneficio mínimo
- [ ] **#A33** Upload state cleanup al cerrar modal mid-request — solo warning React, no user-visible
- [ ] **#A35** manualNights preferencia perdida al cambiar tripType — UX menor, <1% de casos
- [ ] **#A37** getViewerUrl/getDriveImageUrl sin encodeURIComponent — **no-op en práctica** (Drive IDs ya son URL-safe: letras, dígitos, `-`, `_`)

---

## 🆕 MEJORAS AGREGADAS DESDE LA AUDITORÍA (no estaban en el report)

- **Fase A/B/C columnas**: backup visible + validarColumnasActivas + bloqueo primer pasajero no registrado
- **Íconos ⭐ 👥**: detección de prioritario (por pasajero) y proxy (por cédula contra directorio)
- **Fecha de creación visible**: admin/user dashboard + RequestDetail con parser tolerante DD/MM/YYYY
- **Saltar aprobación (superadmin)**: pasa PENDIENTE_APROBACION → APROBADO con justificación
- **Saltar selección**: Wendy/superadmin puede avanzar cuando compra se gestionó fuera
- **Skip notificación reserva**: checkbox en ReservationModal con doble confirmación
- **DEFENSA CEO/CDS**: si status=APROBADO pero columna ejecutiva vacía, forzar APPROVED en mapper
- **Cache email→cédula por-ejecución**: minimiza reads del sheet cuando mapRowToRequest corre N veces

---

## ✅ CONFIRMADO CORRECTO (sin cambios)

- sessionExemptActions / adminOnlyActions / superAdminOnlyActions segmentación correcta
- setScriptProperty / listScriptProperties / diagnosticarAprobacion NO expuestos vía dispatch
- validateUserSession_ valida email-token binding
- _requireAnalyst_ en todas usuarios_/nbs_/mobileAdmin_
- cancelOwnRequest verifica ownership
- LockService cubre writeActions
- No dangerouslySetInnerHTML en todo el frontend
- React escapa en renders; escapeHtml_ en templates de correo
- checkIsAnalyst distingue error de red vs "no es admin"
- SUPERADMIN ⊇ ANALYST · revocación en caliente · fail-closed sin SUPER_ADMIN_EMAILS
- skipSelectionStage y skipApprovalStage triple validación (dispatch + backend + status + justificación)

---

---

# 🔍 AUDITORÍA FINAL EXHAUSTIVA — 2026-04-20

3 auditores especializados (backend, frontend, integración) en paralelo. Hallazgos filtrados
contra el código actual, descartando falsos positivos. Solo reporto lo que validé manualmente
contra el código.

## 🔴 Nuevos bloqueantes detectados (2)

### **#A38 — requestModification sin validación de ownership**
**Ubicación:** [server/Code.gs:1519](server/Code.gs#L1519) `requestModification()`

**El bug:** Un usuario autenticado puede llamar `requestModification(originalRequestId, ...)` con
el ID de **cualquier solicitud** — no valida que el `originalRequestId` pertenezca al usuario
que llama. Solo verifica que el ID exista y que el estado no sea terminal.

**Escalamiento de privilegios real:** Usuario A (autenticado válidamente) puede:
1. Adivinar o enumerar IDs (son secuenciales: SOL-000001, SOL-000002...)
2. Llamar `requestModification('SOL-000050', {datos falsos})` sobre solicitud de Usuario B
3. Crea una hija PENDIENTE_ANALISIS_CAMBIO que el analista verá y gestionará, pensando que
   Usuario B solicitó el cambio.

**Impacto:** Alta. Un usuario interno malicioso puede forzar modificaciones falsas a viajes
ajenos. Observación escrita en padre menciona el ID hija — confuso para el analista.

**FIX sugerido:** ~5 líneas agregar validación:
```javascript
const requesterOnParent = String(sheet.getRange(rowNumber, H("CORREO ENCUESTADO") + 1).getValue()).toLowerCase().trim();
if (requesterOnParent !== String(currentUserEmail).toLowerCase().trim()) {
  throw new Error("No puede modificar una solicitud que no le pertenece.");
}
```
Requiere pasar `currentUserEmail` desde dispatch (hoy no se pasa).

### **#A39 — Payload JSON sin límite de tamaño en doPost**
**Ubicación:** [server/Code.gs:398](server/Code.gs#L398) `doPost()`

**El bug:** `JSON.parse(e.postData.contents)` sin validar length. GAS permite hasta ~50MB.
Un atacante autenticado puede enviar JSONs gigantes (millones de passengers duplicados, archivos
base64 de 50MB).

**Impacto:** DoS por consumo de cuota de Apps Script (6h/día en Workspace), timeout de request,
bloqueo temporal del backend para otros usuarios.

**FIX sugerido:** 3 líneas al inicio de doPost:
```javascript
if (e.postData.contents.length > 10 * 1024 * 1024) {  // 10 MB
  return ContentService.createTextOutput(JSON.stringify({ success: false, error: 'Payload demasiado grande.' }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

## 🟠 Importantes nuevos (5)

### **#A40 — Modales cerrables durante upload mid-transaction**
**Ubicación:** OptionUploadModal.tsx, ReservationModal.tsx, SupportUploadModal.tsx

Click-outside u onClose durante upload secuencial deja archivos huérfanos en Drive sin
referencia en SOPORTES/OPCIONES JSON. **FIX:** `if (loading || uploading) return;` en onClose.

### **#A41 — Double-click en botones críticos (skip approval, skip selection, aprobar)**
**Ubicación:** RequestDetail.tsx modal de confirmación, CostConfirmationModal

Entre click y `setLoading(true)` hay un frame donde doble click genera 2 llamadas. Backend
maneja idempotencia parcialmente (por status check) pero puede duplicar entries en OBSERVACIONES.
**FIX:** `useRef` con flag procesado antes de setLoading.

### **#A42 — Missing event recording en flujos de cancelación/enmienda**
**Ubicación:** cancelOwnRequest, anularSolicitud, amendReservation en Code.gs

Ninguno llama `_recordEvent_`. Métricas de ciclo incompletas — el dashboard no sabe cuántas
solicitudes fueron canceladas, cuándo ni por quién. **FIX:** 1 línea por función con
`_recordEvent_(id, 'cancelled', {actor})`.

### **#A43 — anularSolicitud permite anular padre con hija PENDIENTE_ANALISIS_CAMBIO activa**
**Ubicación:** [server/Code.gs:5913](server/Code.gs#L5913) y cancelOwnRequest

La hija queda huérfana apuntando a padre ANULADO. `processChangeDecision` seguiría funcionando
pero `relatedRequestId` es inválido.

**FIX:** ~10 líneas — antes de anular, chequear si existe hija no-terminal y rechazar.

### **#A44 — approverPerformance división por cero en métricas**
**Ubicación:** [server/Code.gs:~8672](server/Code.gs) `_aggregateMetrics_`

`Math.round(a.total / a.count)` sin guard. Si `a.count === 0` retorna Infinity → dashboard
muestra "Infinity" como promedio. **FIX:** 1 línea `a.count > 0 ? ... : null`.

## 🟡 Menores nuevos (4)

- **#A45** — `_recordEvent_` approvals persiste emails (PII) en EVENTOS_JSON. Logs internos OK pero export a reportes sin mask.
- **#A46** — USER_CONSULT_MARKER sin cleanup automático tras 30 días de inactividad. Padre queda con recordatorios pausados indefinidamente si usuario nunca responde.
- **#A47** — `skipNotification=true` en carga de opciones no genera evento propio (solo nota en OBSERVACIONES). Métricas no distinguen entre opciones normales vs aceleradas.
- **#A48** — PinEntryModal permite paste del PIN. Bajo riesgo (solo si clipboard está comprometido por malware), es defense-in-depth.

## Falsos positivos descartados

Los auditores reportaron varios items que verifiqué manualmente y **no son bugs**:

- ❌ "getAllRequests leak" — dispatch YA filtra por `isUserAnalyst`, usuarios normales obtienen solo sus propias.
- ❌ "Race condition en ID creation" — `isWriteAction` incluye createRequest, lock se toma en dispatch ANTES de createNewRequest.
- ❌ "HTML injection en renderMessagePage" — todos los callers pasan texto pre-escapado o ID/status; validé cada uno.
- ❌ "validateUserEmail_ case mismatch" — hace `.toLowerCase().trim()` en ambos lados.
- ❌ "Stored XSS en OBSERVACIONES" — React escapa en render, escapeHtml_ en correos.
- ❌ "Session TTL mismatch" — frontend lee `expiresAt` del token, backend valida expiración.
- ❌ "requestMode init en modificaciones" — payload lo incluye correctamente.
- ❌ "Infinite change loop" — teórico, el status PENDING_CHANGE_APPROVAL bloquea nueva modificación sobre hija activa.

## ✅ HALLAZGOS DE LA AUDITORÍA FINAL — TODOS CORREGIDOS (2026-04-20)

- [x] **#A38** — ownership en requestModification (commit de cierre)
- [x] **#A39** — límite 30MB en payload doPost
- [x] **#A44** — guard `count > 0` en approverPerformance
- [x] **#A43** — `_parentHasActiveChild_` bloquea anular padre con hija activa
- [x] **#A42** — `_recordEvent_` en cancelOwnRequest, anularSolicitud, amendReservation
- [x] **#A40** — `handleClose` guard en OptionUploadModal, ReservationModal, SupportUploadModal durante loading/uploading
- [x] **#A41** — useRef double-click guard en RequestDetail (skip) y CostConfirmationModal (executeSubmission)

---

## 🏁 ESTADO FINAL

| Categoría | Total | Corregidos | Cerrados por decisión | Descartados |
|---|---|---|---|---|
| 🔴 Bloqueantes | 7 | 7 | 0 | 0 |
| 🟠 Importantes | 26 | 25 | 1 (#A18) | 0 |
| 🟡 Menores | 14 | 4 | 0 | 10 |

**La app queda lista para versión casi-final.** Sin bloqueantes ni críticos pendientes.
Los 🟡 restantes son cosméticos o defense-in-depth que no justifican esfuerzo.

---

# 🔥 BUG CRÍTICO EN PRODUCCIÓN — 2026-04-24

## **#A49 — Silencio criminal en fetches de bootstrap (resuelto)**

### Síntoma reportado
Dos usuarios (Alejandra Bejarano, Andrés Camilo Rocha) vieron el banner rojo **"⚠️ Cédula no encontrada en el directorio"** aunque sus cédulas **sí estaban** correctamente registradas en la hoja USUARIOS. Sin forma de distinguir el error real de un problema de carga.

### Causa raíz
`gasService.getIntegrantesData()` devolvía `response.data || []` silenciosamente. Cualquier fallo transient (cold start de GAS, hipo de red, token stale, excepción en runtime) se convertía en un array vacío → `integrantes.some(...)` siempre false → el form marcaba **cualquier cédula** como "no encontrada". Este patrón estaba replicado en 6 endpoints más (`getCostCenterData`, `getCitiesList`, `getCoApproverRules`, `getExecutiveEmails`, `getCreditCards`, `getSites`) — cualquiera de ellos podía dejar la UI rota e invisible.

Además, el flag `USE_USUARIOS_SHEET` (Script Property con default `'false'`) seguía controlando qué hoja leer, pese a que la hoja `INTEGRANTES` fue **eliminada de producción el 2026-04-24**. Un flipe accidental del flag rompería login, PIN y directorio para todos.

### Fix aplicado (commit pendiente de envío)

**Frontend (`services/gasService.ts`):**
- Nuevo helper `_bootstrapFetch<T>(action, humanName, payload, expectArray)` con reintento 800 ms + throw.
- Aplicado a los 7 endpoints bootstrap críticos. Los endpoints de polling (`getMyRequests`, `getAllRequests`, `getCurrentUser`) NO se tocaron — su silencio está bien porque se auto-recuperan.

**Frontend (`App.tsx`, `RequestForm.tsx`, `ModificationForm.tsx`, `ReservationModal.tsx`):**
- Callers capturan el throw y muestran alert legible: _"No se pudo cargar X. Recargue la página con Ctrl+Shift+R…"_
- En `RequestForm` además: si `integrantes.length === 0`, el banner del pasajero muestra mensaje ámbar distintivo ("No se pudo cargar el directorio") en lugar del rojo ("Cédula no encontrada").

**Backend (`server/Code.gs`):**
- Constante `USE_USUARIOS_SHEET` hardcodeada a `true`. Ninguna configuración accidental del Script Property puede romper el runtime.
- `getIntegrantesData` lanza error explícito si USUARIOS viene vacío (en vez de retornar `[]` silencioso).

**Types (`types.ts`):**
- `ApiResponse<T>` extendido con `code?: string` para el check de `SESSION_EXPIRED`.

### Verificado
- `npx tsc --noEmit` limpio.
- `npm run build` OK (395.62 kB → 109.61 kB gzip).
- Todos los callers grepeados y actualizados.
- Review de seguridad: cero vulnerabilidades introducidas.

---

# 🧹 LIMPIEZA DE CÓDIGO PENDIENTE (no crítico, posterior)

## **#A50 — Eliminar cableado legacy de INTEGRANTES**

Tras el hardcode de `USE_USUARIOS_SHEET = true`, los siguientes elementos quedan como dead code o funciones conservadas por compatibilidad. Eliminarlas en una limpieza futura:

**server/Code.gs:**
- Función `_getIntegrantesDataFromIntegrantes_()` — nunca se llama desde ningún flujo runtime.
- Constante `SHEET_NAME_INTEGRANTES` — solo usada por la función dead code anterior y por paths que ya no se ejecutan (ramas `!USE_USUARIOS_SHEET` en `validateUserEmail_`, `_getActiveUserSheet_`, `_getRequesterCedulaMap_`).
- Ramas `else` de los branches del flag en: `validateUserEmail_` (línea ~608), `_getActiveUserSheet_` (~1099), `setUserPinHash_` (~1115), `_getRequesterCedulaMap_` (~4702, 4717).
- Función `toggleUsuariosMode()` (línea ~9181) — conservada por compatibilidad con triggers pero sin efecto real.
- Menú "Modo activo" en `onOpen` — mismo caso.
- Item de menú "Crear hoja USUARIOS" y "Migrar desde INTEGRANTES" (líneas ~6440-6460) — migración ya completa.

**server/Code.gs — constante del flag:**
- `const USE_USUARIOS_SHEET = true;` — eventualmente reemplazar todos los usos por directamente `SHEET_NAME_USUARIOS` y eliminar la constante.

**Script Properties:**
- `USE_USUARIOS_SHEET` — se puede borrar del entorno; no afecta. Documentar en guía admin.

**Riesgo**: muy bajo (dead code). Se recomienda hacerlo en un solo commit separado con validación manual en localhost antes de deploy.

## **#A51 — TTL fallback inconsistente en App.tsx**

En `App.tsx` líneas 319 y 398, el fallback de `expiresAt` cuando el backend no lo retorna es `Date.now() + 30 * 24 * 60 * 60 * 1000` (30 días). El TTL real del backend es **7 días** (`SESSION_TTL_MS`). Pre-existente, no relacionado con el bug de #A49.

**Impacto**: mínimo. El backend siempre retorna `expiresAt`, el fallback casi nunca se usa. Pero si llegara a usarse, el frontend pensaría que la sesión dura más de lo real → validateSession fallaría inesperadamente antes del expires estimado.

**Fix**: cambiar a `7 * 24 * 60 * 60 * 1000` en ambas líneas. 30 segundos de cambio.

## **#A52 — Endpoints de polling siguen silenciando errores**

`getMyRequests`, `getAllRequests`, `getCurrentUser` siguen con `response.data || []`. Intencional: son polling, se auto-recuperan con el siguiente ciclo. Pero si el usuario queda muchos minutos con la app abierta y GAS está caído persistentemente, la UI muestra lista vacía sin explicación.

**Fix sugerido**: al detectar N fallos consecutivos de polling, mostrar un banner informativo sutil (distinto del banner de conectividad, que ya existe para transport errors). Bajo ROI — el banner de conectividad probablemente ya se dispara en esos casos.

---

# 🐛 BUG DE PRODUCCIÓN — 2026-05-27

## **#A53 — Botón APROBAR no abre en Chrome móvil Android (multi-cuenta Google)**

### Síntoma reportado

Un aprobador (rol `BUDGET_OVERRUN`) reporta que al tocar el botón **APROBAR** en el correo de aprobación desde su Android, Google muestra:

> **No se pudo abrir el archivo en este momento.**
> Verifica la dirección e inténtalo de nuevo.

Pestaña del navegador: "No se encontró la página — script.google.com".

El correo se renderiza bien (ve costos, ruta, banners, botones). El error ocurre solo al cargar la página de Apps Script tras tocar el botón. **En escritorio el mismo link funciona perfecto.** El aprobador confirma que estaba logueado en su Gmail al momento del intento.

### Diagnóstico

Se descartaron en orden:

1. ❌ **Acceso restringido al dominio** — el deployment estaba ya en "Cualquier usuario" (no era el problema).
2. ❌ **Firma HMAC inválida o expirada** — la firma se valida server-side, y la falla ocurría ANTES de que el server-side se ejecutara (Google rechazaba a nivel de routing).
3. ❌ **Sesión Google ausente** — el aprobador estaba logueado en Gmail. El problema no es estar logueado.
4. ✅ **Bug conocido de Chrome móvil Android con múltiples cuentas Google logueadas.**

### Causa raíz

Cuando un usuario tiene **varias cuentas Google logueadas en el teléfono** (típicamente personal + corporativa), Chrome móvil hace un redirect interno con `/u/N/` para identificar cuál cuenta usar al abrir script.google.com. Los **privacy features modernos de Chrome móvil bloquean una cookie crítica** durante ese redirect → Apps Script no puede cargar la página → error genérico "No se pudo abrir el archivo".

Bug del lado de Google/Chrome, no del lado de este proyecto. Documentado en:

- [Webapp (google script) in Android Chrome — Sorry, unable to open the file](https://support.google.com/sites/thread/81141635/)
- [Persistent error from Apps Script Web App — Google Drive Community](https://support.google.com/drive/thread/360136902/)
- [Issue Tracker — Multi-account App Script web app fails](https://issuetracker.google.com/issues/165350842)

### Fix aplicado

Cambiar la **Script Property `WEB_APP_URL`** del formato corto al formato Workspace-scoped (con el dominio explícito en la URL).

**Antes:**
```
https://script.google.com/macros/s/AKfycby<...>/exec
```

**Después:**
```
https://script.google.com/a/macros/equitel.com.co/s/AKfycby<...>/exec
```

Solo se inserta `a/macros/equitel.com.co/` entre `script.google.com/` y `s/AKfyc...`. **Es el mismo deployment** — Google lo enruta idéntico, solo que sin el redirect `/u/N/` que rompe Chrome móvil.

**Dónde:** Apps Script editor → ⚙️ Configuración del proyecto → Propiedades del script → editar o crear `WEB_APP_URL` con el valor nuevo. **No requiere cambio de código** (el default en `Code.gs:15` queda como fallback) y **no requiere redeploy**.

### Verificado

| Paso | Test | Resultado |
|---|---|---|
| 1 | URL transformada en desktop normal | ✅ "Decisión Previa Detectada" igual que con URL corta — confirma mismo deployment |
| 2 | URL transformada en desktop **incógnito** (sin sesión Google alguna) | ✅ Sirve la página igual — confirma que funciona sin ninguna sesión (`deployment="Anyone"`) |
| 3 | URL transformada en móvil con multi-cuenta | Por confirmar con aprobador en su próximo recordatorio automático (cada 2h en horario laboral) |

### Por qué es seguro

- Es el **MISMO deployment** (mismo ID `AKfycby...`), solo cambia el namespace de la URL.
- Desktop sigue funcionando igual (Google maneja ambos formatos transparente).
- Los links viejos ya emitidos en correos anteriores **siguen siendo válidos**.
- **Cero cambio de código** → cero riesgo de regresión.
- **Rollback en 30 segundos**: eliminar la Script Property → el default hardcoded en `Code.gs:15` (formato corto) vuelve a aplicar.

### Para verificación futura

Si vuelve a aparecer el síntoma "No se pudo abrir el archivo" en otro dispositivo móvil:

1. **No es un bug nuestro** — es del lado de Google.
2. Verificar que la Script Property `WEB_APP_URL` siga con el formato `/a/macros/equitel.com.co/`. Si alguien la cambió o borró, restaurarla.
3. Si el usuario reporta el problema con un dispositivo o navegador exótico (no Chrome Android), reproducir primero y confirmar que es el mismo síntoma exacto antes de asumir causa raíz.
4. Workaround manual para el usuario: pegar el link en una pestaña de Chrome desktop, o usar el portal de viajes para ver/actuar sobre solicitudes desde ahí.

### Referencias en el código

- [`server/Code.gs:15`](server/Code.gs#L15) — definición de `WEB_APP_URL` (lee Script Property, fallback a URL corta hardcoded).
- Funciones que generan links con `WEB_APP_URL`: `sendApprovalRequestEmail`, `sendReminderEmail`, `sendUserConsultEmail_`, `sendRequestEmailWithHtml`, `renderConfirmationPage`, `renderDenialReasonPage`.

---

# 🛠️ FIX EN PRODUCCIÓN — 2026-06-23 (commit `ef9958f`)

## **#A54 — Solicitudes con OT válida pedían aprobación de sobrecosto (Alejandro Gómez)**

### Síntoma reportado
Yurani (Dirección de Cadena de Suministro) reporta que solicitudes del área de Energía con una **Orden de Trabajo (OT) válida** vinculada estaban pidiendo la aprobación adicional de **Alejandro Gómez de Greiff** (rol `BUDGET_OVERRUN`) y mostrando el banner "💰 PRESUPUESTO DE UNIDAD EXCEDIDO" al usuario. Caso concreto: **SOL-000246** (Cumandes · ENERGIA PROYECTOS · OT `OT-CUBTA-110256` · internacional BOG→UIO).

### Causa raíz
Una solicitud con OT válida carga su costo a la orden de trabajo, **no al presupuesto de la unidad** — y el cálculo de ejecutado ([`_calcularEjecutadoPeriodo_`](server/Code.gs)) ya **excluía** las OTs válidas vía `_esOTValida_`. Pero al confirmar costos, `updateRequestStatus` marcaba `REQUIERE APROB PPTO = "SI"` con base en `_chk.exceedsBudget`, que es `executedPeriod + costoDeEstaSolicitud > presupuesto`. Si el área ya estaba excedida **por otras solicitudes**, la solicitud con OT igual quedaba marcada — aunque su costo no afecte el presupuesto.

### Fix aplicado
Helper canónico **`_requiresBudgetOverrun_(flag, workOrder)`** (junto a `_esOTValida_`): solo `true` si el flag es `SI` **y** la OT no es válida.
- **Lectura (compute-on-read, corrige también lo ya marcado sin reescribir el sheet):** `mapRowToRequest`, `processApprovalFromEmail` (verificación de completitud) y `sendPendingApprovalReminders` (planificación de recordatorios).
- **Escritura:** `updateRequestStatus` no marca `SI` para OT y **limpia** un `SI` previo (normaliza el sheet).
- **Frontend:** sin cambios — el banner y la fila de estado dependen de `requiresBudgetOverrunApproval`, ya corregido en la lectura.

**Efecto:** OT válida → nunca requiere ni muestra aprobación de presupuesto. Sin OT → comportamiento idéntico. El mecanismo de envío de correos no se tocó; solo se excluye al aprobador de presupuesto para OTs.

**Mitigación del caso existente:** al desplegar, la solicitud OT deja de requerir presupuesto automáticamente (compute-on-read). Para SOL-000246 (internacional, sin aprobaciones aún) avanza sola cuando CEO/CDS/Área aprueben, sin Alejandro.

## **#A55 — Aprobador "congelado": no se reevaluaba al cambiar en USUARIOS**

### Síntoma
El aprobador se resuelve una sola vez al crear la solicitud (primer pasajero → hoja USUARIOS) y se congela en las columnas `(AUTOMÁTICO)`. Si luego cambia el aprobador del usuario en USUARIOS (cambio organizacional), las solicitudes ya creadas y aún no aprobadas seguían apuntando al aprobador viejo, sin forma de actualizarlas salvo gestión manual.

### Fix aplicado
- **`_resolveApproverForFirstPassenger_`**: fuente única de "quién aprueba" (área + co-aprobadores internacionales), extraída de `createNewRequest` y reutilizada por ambos flujos.
- **`reevaluarAprobadoresPendientes()`** (manual, Sheet-side): recorre solicitudes en `PENDIENTE_OPCIONES / SELECCION / CONFIRMACION_COSTO / APROBACION`; reasigna el aprobador de área si cambió en USUARIOS; anota en `OBSERVACIONES`; para las `PENDIENTE_APROBACION` reenvía el correo **solo al nuevo aprobador**. No toca solicitudes aprobadas/terminales ni las que ya tienen voto de área (trazabilidad). Bajo `LockService`.
- **Exposición:** ítem en el menú "Equitel Viajes" del Sheet + botón "Reevaluar solicitudes pendientes" en el tab "Reemplazar" del sidebar. **No** se expone al endpoint web público (cero superficie de ataque nueva).

## **#A56 — Hardening: links de aprobación huérfanos tras reasignación**

### Causa
En `processApprovalFromEmail` (rama NORMAL/área), si el `actor` del link no coincidía con el aprobador esperado, el voto se **atribuía** al aprobador esperado en vez de rechazarse. Tras una reasignación (#A55), el aprobador **viejo** podía aprobar con su link viejo y quedar registrado como el **nuevo**.

### Fix aplicado (puramente aditivo)
Antes de la lógica original (intacta), se **rechaza** el link cuando el `actor` no está entre los aprobadores vigentes de la columna (maneja co-aprobadores; links legacy sin `actor` no se rechazan). Devuelve la página "Enlace ya no válido". Las aprobaciones legítimas quedan byte-idénticas; el rechazo está inerte hasta que exista una reasignación.

### Verificado
- `npx tsc --noEmit` limpio · sintaxis de `Code.gs` válida (`node --check`).
- Archivos: [`server/Code.gs`](server/Code.gs), [`server/AdminSidebar.html`](server/AdminSidebar.html). Sin cambios de frontend.
- Despliegue: subir Code.gs + AdminSidebar.html al editor de Apps Script (menú/sidebar activos al guardar) y **crear nueva versión** del web app (mismo deployment, conserva `WEB_APP_URL`) para que el fix de OT y la lógica de aprobación apliquen a los correos.
- Rollback: Gestionar implementaciones → versión anterior (~30 s, sin pérdida de datos).

### Nota de tooling (no relacionado con el fix)
`npm run build` fallaba en macOS por el binario nativo `@rollup/rollup-darwin-arm64` ausente en `node_modules` (el último `npm install` se hizo en Windows; `node_modules` no se versiona). El `package-lock.json` ya lista la dependencia opcional — basta `npm install` en el equipo Mac para instalar el binario. No requiere cambios versionados.

---

## **#A57 — Feature: reserva parcial "guardar sin enviar" + alerta de facturas al cerrar**

Origen: reunión con Yurani (2026-07-02), verificado contra la transcripción.

### A) Reserva parcial ("guardar sin enviar")
**Necesidad:** cuando una solicitud pide tiquete + hotel, Wendy compra el tiquete antes de tener la reserva del hotel. Antes, la única acción en APROBADO era "Registrar Reserva", que subía archivos, pasaba a RESERVADO y **enviaba el correo de una vez**. Yurani pidió poder cargar el tiquete, dejarlo en Drive **sin notificar**, y al llegar el hotel enviar **el paquete completo**.

**Decisión de diseño:** NO se creó un estado nuevo. Se reutilizó el patrón que ya existía en RESERVADO→PROCESADO (cargar archivos sin avanzar + finalizar), aplicado a APROBADO→RESERVADO. Una solicitud **APROBADO con archivos de reserva guardados = reserva parcial en curso** (sigue visible en panel/recordatorios porque APROBADO ya está en el bucket "por reservar").

**Backend ([`server/Code.gs`](server/Code.gs)):**
- **`_uploadReservationFilesToFolder_`** — helper (upload-only, tag `isReservation:true`), compartido por draft y finalize.
- **`saveReservationDraft(requestId, reservationNumber, files, creditCard, purchaseDate)`** — guard: estado DEBE ser APROBADO; sube archivos como reserva; guarda PNR/tarjeta/fecha si vienen; **no cambia estado, no envía correo**; nota `[RESERVA PARCIAL]` en OBSERVACIONES. Admin-only + `LockService` (en `dispatch`).
- **`registerReservation`** (finalize): permite `files` vacío si ya hay reservas parciales guardadas; construye el correo desde **todos** los archivos `isReservation` (drafts + nuevos); renombra las entradas "Reserva parcial" al PNR final; guarda contra `uploadedFiles` vacío.

**Frontend:**
- [`ReservationModal.tsx`](components/ReservationModal.tsx): `isEditMode = status===RESERVED` (antes por `reservationNumber`, que fallaba si un draft guardaba PNR). En APROBADO: **"Guardar sin enviar"** + **"Confirmar reserva y enviar"**; muestra los archivos ya guardados.
- [`AdminDashboard.tsx`](components/AdminDashboard.tsx): badge "Reserva parcial · falta completar" y botón "Completar Reserva" cuando APROBADO tiene archivos de reserva.
- [`RequestDetail.tsx`](components/RequestDetail.tsx): bloque de reserva parcial **solo admin** (el solicitante no ve la reserva hasta que esté completa).
- [`gasService.ts`](services/gasService.ts): `saveReservationDraft`.

### B) Alerta de facturas faltantes (con override) + concientización de carga manual
**Necesidad (David/Yurani, 00:11:24):** Wendy sube facturas a mano a Drive y **no quedan registradas en el app**; y a veces declara N totales de factura pero sube menos archivos. Se pidió **alertar** al marcar "Procesada" — **con override** (dos facturas pueden venir en un PDF).

**Backend:** **`closeRequestWithChecks(requestId, actorEmail, options)`** (extraído del case inline de `closeRequest`): cuenta facturas con valor declarado (`_csComputeRowExecuted_` breakdown) vs archivos de soporte no-reserva; si declaró > cargó y no viene `ackInvoiceMismatch`, retorna `{needsInvoiceAck}` **sin cerrar**; con el ack cierra y deja nota `[CIERRE]` en OBSERVACIONES. El chequeo es **opt-in** (`options.invoiceCheck===true`) para que un frontend viejo cierre como siempre (compatibilidad de despliegue). Envuelto en try/catch: un error interno nunca bloquea el cierre.

**Frontend:** [`SupportUploadModal.tsx`](components/SupportUploadModal.tsx) y [`AdminDashboard.tsx`](components/AdminDashboard.tsx) manejan `needsInvoiceAck` con diálogo de override; aviso permanente "los archivos subidos a mano a Drive no se registran"; `gasService.closeRequest(options?)` retorna la data.

### Auditoría (revisión adversarial)
Sin defectos altos ni regresiones a los flujos existentes. Corregido: correo mostraba "Reserva parcial" (ahora renombra al PNR); texto de la alerta más honesto (conteo de facturas vs archivos). Hardening de despliegue: chequeo de facturas **opt-in** → **cualquier orden de despliegue es seguro** (backend nuevo + frontend viejo cierra normalmente; frontend nuevo + backend viejo cierra sin chequeo y el botón de draft simplemente no está disponible hasta desplegar backend). Limitación conocida (intencional): la alerta es un recordatorio con override, no un control duro.

### Verificado
`node --check` (Code.gs) · `npx tsc --noEmit` · `npm run build` — todo limpio.

### Despliegue
- **Frontend:** push a `main` → redeploy automático a Cloud Run.
- **Backend:** subir [`server/Code.gs`](server/Code.gs) al editor de Apps Script y **crear nueva versión** del web app (conserva `WEB_APP_URL`). Sin migración de hoja ni columnas nuevas.
- Rollback: versión anterior del web app (~30 s) / revert del commit.

---

## **#A58 — Feature: comentario opcional del aprobador al aprobar (solicitud de Yurani)**
**Fecha:** 2026-07-27 · **Reportado por:** Yurani (chat sáb 19:32) · **Estado:** Implementado, pendiente de despliegue

**Necesidad:** Yurani aprobó un tiquete pero necesitaba dejar una salvedad ("solo comprar tiquete, el hotel no era necesario — se aloja en el apartamento") y no había dónde. Se pidió un campo de comentario **opcional** (nunca obligatorio) al aprobar, guardado por aprobador, visible para el área de viajes y el solicitante. La instrucción del aprobador **prima** sobre la selección del usuario.

### Diseño
- **Captura:** al hacer clic en APROBAR desde el correo, la página de confirmación ahora incluye un textarea opcional (`renderApprovalCommentPage`, espejo de la página de motivo de denegación). Mismo flujo de 2 pasos: un solo clic con el campo vacío aprueba idéntico a antes. Los recordatorios reutilizan los mismos links → obtienen la página nueva automáticamente.
- **Almacenamiento:** nueva columna **`COMENTARIOS APROBADORES (JSON)`** en "Nueva Base Solicitudes": `[{role, email, comment, at}]`, máx. 1 por rol (first-wins, igual que los votos). Se guarda dentro del `LockService` global, tras el guard `alreadyDecided`, en `processApprovalFromEmail` (`_appendApproverComment_`, todo en try/catch — jamás rompe una aprobación).
- **Visualización:** (1) correo "SOLICITUD APROBADA" — bloque ámbar prominente con rol + correo + comentario (`decisionNotification`); llega al usuario con CC al admin y pasajeros; (2) `ReservationModal` — banner ámbar antes de comprar (la fila lite ya trae el campo); (3) `RequestDetail` — comentario bajo la fila del rol en "Estado de Aprobaciones" (+ fallback para roles sin fila visible, ej. BUDGET_OVERRUN exento por OT); (4) `AdminDashboard` — pill "💬 Comentario aprobador" con tooltip en filas APROBADO.
- **Comentario tardío:** si un segundo ejecutivo aprueba con comentario cuando la solicitud YA avanzó (ej. ya RESERVADO), se envía aviso `[COMENTARIO TARDÍO DE APROBADOR]` al admin (hallazgo de auditoría — antes quedaba guardado en silencio).

### Hardening incluido (hallazgos de auditoría, corregidos)
- **`_safeDecode_` en motivo de denegación:** el `decodeURIComponent` legacy doble-decodificaba y un motivo con `%` literal (ej. "excede el 10%") lanzaba URIError **después** de registrar el voto pero **antes** de pasar a DENEGADO → solicitud varada con link muerto. Ahora nunca lanza.
- **`_jsUrlParam_`:** `encodeURIComponent` no escapa `'` — valores interpolados en strings JS de las páginas HtmlService (aprobación **y** denegación) ahora reemplazan `'`→`%27` (cierra vector de inyección, comportamiento idéntico para valores legítimos).
- **Migración robusta:** `agregarColumnaComentariosAprobadores()` (idempotente, UI-free + wrapper de menú) auto-repara headers con espacios no-canónicos e inserta columna si el grid está recortado. **NO usar `setupDatabase()`** (recrearía INTEGRANTES, eliminada en producción).

### Seguridad
El comentario viaja sin firmar (mismo modelo que el `reason` de denegación: el link HMAC es la credencial); `escapeHtml_` en correos y escape nativo de React en la app; el JSON en celda empieza con `[` → sin formula injection; cap 500 chars (página) / 1000 (servidor).

### Deploy-safety (cualquier orden es seguro)
Guard `H() === -1`: backend nuevo sin columna → aprueba idéntico a hoy (comentario descartado con warning). Backend viejo ignora la columna extra. Frontend con optional chaining → seguro con backend viejo.

### Verificado
`node --check` (Code.gs) · `npx tsc --noEmit` · `npm run build` — limpio. Auditoría adversarial: 0 críticos/altos; 1 medio + 2 bajos corregidos (arriba).

### Despliegue
1. Push a `main` → Cloud Run (frontend).
2. Apps Script: pegar `Code.gs` y **Guardar** (el web app sigue en la versión vieja).
3. Ejecutar **`agregarColumnaComentariosAprobadores()`** una vez (editor o menú "Equitel Viajes → Agregar columna Comentarios Aprobadores").
4. Crear **nueva versión** del web app (mismo `WEB_APP_URL`).
5. No correr "Reorganizar Base Principal" entre los pasos 2-4.

---

## **#A59 — Feature: Viaje Multidestino (caso Simón García / solicitud de Yurani)**
**Fecha:** 2026-07-30 · **Reportado por:** Yurani (correo 28-jul, fwd de Simón García) · **Estado:** Implementado, pendiente de despliegue

**Necesidad:** Simón García necesitaba un itinerario de 3 tramos (Medellín→Panamá 11/08 + hotel, Panamá→Miami 13/08, Miami→Medellín 16/08) y lo pidió por correo porque la app no tenía opción multidestino — exactamente el bypass que queremos eliminar.

### Diseño (frontend-only, CERO cambios a Code.gs)
- Toggle **"🧭 Viaje multidestino"** en el formulario (solo creación de vuelos; oculto en modificación y solo-hospedaje). Permite hasta **5 tramos** (cap bajo el rate limit de 10 creaciones/día). Cada tramo: origen (pre-llenado = destino del anterior, **editable**), destino, fecha, hora y hotel propio con **sugerencia automática de noches** (días hasta el siguiente tramo).
- Al enviar se crean **N solicitudes estándar en secuencia** (`createRequest` existente, IDs consecutivos bajo lock del backend), cada una con nota single-line en observaciones: `[MULTIDESTINO] Tramo i/N · Itinerario: MEDELLIN→PANAMA (11/08) | ...`. La nota es **texto inerte** para el backend (validado: solo `USER_CONSULT_MARKER` se parsea) y viaja sola a correos/detalle/hoja.
- Cada tramo vive su **ciclo 100% normal** por separado: opciones, selección, aprobación, costos, PNR, facturas, modificación, anulación.
- **Internacional por tramo** (`legIntl`): el estado global pasa a "algún tramo internacional" (activa pasaportes/co-aprobadores/gating para todo el itinerario); cada payload lleva su valor propio. **Política por tramo** (`legPolicyViolations`): banner lista los tramos que violan; cada solicitud persiste su propio flag. Miami→Medellín queda internacional correctamente (origen O destino ≠ Colombia).
- **Fallo parcial**: snapshot congelado de {payload, email} por tramo (`pendingSubmissionRef`), progreso "Creando tramo i/N…", bookkeeping de IDs creados; al fallar → form bloqueado (fieldset) con "Reintentar tramos pendientes" (solo crea faltantes, numeración inmutable) y "Descartar tramos pendientes". Aviso explícito cuando el error es timeout/red ("el tramo PUDO haberse creado — verifique antes de reintentar").
- Validaciones por tramo insertadas en la secuencia existente: ciudades contra lista, fechas presentes y cronológicas, hotel (nombre + 1-100 noches), y **clamp pre-envío de observaciones** (nota + texto ≤ 2000, evita fallo a mitad de loop).
- Refactors conservadores (comportamiento idéntico): matemática de política → `computePolicyViolation` puro; resolución de CC/aprobador → `resolveSharedSubmitFields`; `getVariousCCFormatted` izado. Camino single-leg verificado **byte-idéntico** contra HEAD por el auditor.
- `RequestDetail`: +`whitespace-pre-line` en observaciones (los saltos de línea de todas las notas ahora se ven).

### Auditoría (adversarial, corregida)
- **HIGH**: ventana de doble-click durante el `await import` del generador de correos → dos loops concurrentes → duplicados. Fix: `setLoading(true)` síncrono antes del primer await (misma garantía del camino single-leg).
- **HIGH**: fallo en el tramo 1 (0 creados) dejaba el form editable con el snapshot armado → un reenvío replayaba data vieja saltándose validaciones. Fix: con 0 creados se descarta el snapshot (el próximo envío revalida y reconstruye); el toggle también limpia snapshot/error; banner diferenciado "No se pudieron crear" vs "Creación parcial".
- **LOW**: ID falsy del backend (respuesta vacía) rompía el skip del reintento → duplicado. Fix: ID falsy = error con aviso "pudo haberse creado".
- Verificado limpio: regresión single-leg/modificación/hotel-only, máquina de estados del toggle, pills bloqueados, fieldset (cubre botones de pasaporte; acciones fuera), pureza de updaters (StrictMode-safe), snapshot genuinamente congelado, regex de maybeCreated contra los mensajes reales de gasService, numeración consistente de tramos, EmailGenerator por tramo.

### Verificado
`npx tsc --noEmit` · `npm run build` — limpios. `git diff --stat`: **solo** `RequestForm.tsx` y `RequestDetail.tsx` (Code.gs intacto).

### Despliegue
**Solo frontend**: push a `main` → Cloud Run. **Sin pasos de Apps Script** (no hay versión nueva del web app, ni migración, ni columna). Rollback = revert del commit.

---

## **#A60 — CRÍTICO: "Editar Opciones" abría con galería vacía y podía borrar las opciones existentes al guardar**
**Fecha:** 2026-08-06 · **Reportado por:** David (galería en 0 con opciones ya cargadas, SOL-000420 y otras) · **Estado:** Corregido y desplegado (`4694a02`)

**Síntoma:** en solicitudes PENDIENTE_SELECCIÓN, el botón "Editar Opciones" de la fila del panel admin abría el modal con "GALERÍA DE OPCIONES (0)", aunque el detalle y el correo sí mostraban las opciones. Imposible corregir/eliminar opciones.

**Causa raíz:** NO fue un cambio reciente ni Google/Drive — las imágenes estaban intactas. La optimización "lite" (Etapa 1.2) hace que las filas del dashboard viajen sin `analystOptions` (el detalle hidrata el objeto completo vía `getRequestById` antes de abrirse), pero el botón de fila pasaba la fila lite **directo** a `OptionUploadModal`. Riesgo mayor: `executeSubmission` reescribe OPCIONES (JSON) con `confirmados-sobrevivientes + nuevos`; con confirmados=[] (lite), **guardar habría borrado las opciones existentes** de la solicitud.

### Fix (2 capas, frontend-only)
1. **AdminDashboard**: "Editar/Cargar Opciones" ahora hidrata la solicitud completa antes de abrir el modal (mismo patrón del detalle). Botón muestra "Cargando…", se deshabilita durante la carga, y si el fetch falla el modal NO se abre (alerta explícita, sin datos parciales).
2. **OptionUploadModal**: candado anti-sobrescritura estructural — si `status === PENDIENTE_SELECCIÓN` y la galería de confirmadas está vacía (estado imposible con datos completos), el guardado se bloquea con alerta, sin importar desde dónde se abrió el modal. Protege también contra futuros puntos de entrada con datos lite.

### Auditoría del resto de la superficie lite (pedida por David)
`mapRowToRequest(lite)` omite **únicamente** `analystOptions` — `selectedOption`, `supportData`, `approverComments`, pasajeros y todos los escalares se parsean idéntico (verificado en Code.gs). Consumidores revisados uno a uno: tabla admin y filtros (no usan opciones) ✓ · UserDashboard ✓ · RequestDetail (hidratado; si falla NO abre) ✓ · ReservationModal (lee approverComments, incluido en lite; escribe solo reserva) ✓ · CostConfirmationModal (escribe solo costos) ✓ · SupportUploadModal (lee supportData incluido en lite; sube archivo-por-archivo y el backend agrega server-side, sin round-trip de array) ✓ · CancellationModal admin/user ✓ · MetricsPanel (datos propios vía getMetrics) ✓. **OptionUploadModal era el único lector de `analystOptions` fuera del detalle → superficie cerrada.**

### Verificado
`npx tsc --noEmit` · `npm run build` — limpios. Cero cambios a Code.gs (no interfiere con la transición de administradora en curso).

## **#A61 — Letras de opciones duplicadas (SOL-000419: "B, C, C") y galería en desorden**
**Fecha:** 2026-08-06 · **Reportado por:** Wendy (chat: "las opciones me salen en desorden de alfabeto... me dicen la opción C pero hay dos") · **Estado:** Corregido

**Evidencia:** OPCIONES (JSON) de SOL-000419 contenía 3 archivos Drive distintos con ids `B`, `C`, `C` (dos "Opcion_C"). El solicitante "seleccionó la C" habiendo dos C distintas (JetSmart $557.939 vs Avianca $854.960).

**Causa raíz (pre-existente, NO relacionada con los cambios recientes):** `getNextLetter` asignaba la siguiente letra por CONTEO (`65 + cantidad de opciones`), no por letras usadas. Subir A, B, C → eliminar A → agregar una nueva: conteo = 2 → la nueva se llama "C" otra vez. Reproducible desde siempre, incluso quitando/re-agregando imágenes pendientes en la primera carga.

### Fix (frontend-only, 3 capas)
1. **Asignación**: siguiente letra = `MAX(letras usadas) + 1` por tipo, incluyendo pendientes y marcadas-para-borrar → letras monotónicas por solicitud; pueden quedar huecos (B, C, D sin A) pero jamás duplicados.
2. **Compuerta de guardado**: antes de confirmar, se valida que el set final (sobrevivientes + nuevas) no tenga letras repetidas por tipo — bloquea con alerta explicativa incluso con datos legacy ya duplicados o estados anómalos.
3. **Display**: galerías de RequestDetail y OptionUploadModal ordenadas alfabéticamente por letra (el array guarda orden de subida).

**Reparación de SOL-000419 (operativa):** con "Editar Opciones" (ya funcional por #A60), eliminar una de las dos C y re-subirla → entra como "D" (B, C, D). Confirmar con el solicitante por aerolínea/precio cuál "C" quiso antes de comprar.

**Límite conocido:** dos analistas editando la MISMA solicitud simultáneamente en dos navegadores podrían asignar la misma letra (el guardado es last-write-wins por diseño); escenario sin ocurrencia real con una sola analista operando. La compuerta de la capa 2 protege cada sesión contra su propio estado.

### Verificado
`npx tsc --noEmit` · `npm run build` — limpios. Cero cambios a Code.gs.

## **#A62 — Retirada de la integración con IA (botón "Mejorar con IA")**
**Fecha:** 2026-08-19 · **Estado:** Retirada · **Decisión:** David

**Diagnóstico:** al ejecutar `diagnosticarGemini()` desde el editor, los tres modelos fallaron con `Specified permissions are not sufficient to call UrlFetchApp.fetch. Required permissions: script.external_request`. Es decir: el proyecto NO tiene concedido el scope de llamadas HTTP salientes.

**Implicación:** el botón "Mejorar con IA" llevaba tiempo devolviendo el borrador **sin cambios y en silencio** (el `catch { return userDraft; }` original se tragaba la excepción de permisos). La retirada de Gemini 2.5 nunca llegó a ser la causa operativa — el problema era anterior y de permisos. Nadie lo reportó nunca en todo ese tiempo.

**Decisión:** retirar la función en vez de habilitarla. Recuperarla exigía modificar los scopes OAuth de un sistema en producción recién estabilizado (riesgo real para los triggers de recordatorios/backup, que corren con la autorización del dueño) a cambio de un botón opcional en un flujo secundario y sin uso demostrado.

**Alcance de la limpieza:**
- `server/Code.gs`: `enhanceTextWithGemini`, `case 'enhanceChangeText'` del dispatch, constantes `GEMINI_API_KEY`/`GEMINI_MODEL` y sus filas en `verPropiedadesDelScript`. **Tras esto no queda ni un solo uso de `UrlFetchApp` en el backend** — el sistema ya no necesita salida a internet.
- Frontend: botón + handler + estado en `RequestForm.tsx` y en el (muerto) `ModificationForm.tsx`; método `gasService.enhanceTextWithGemini`; paso 4 del `correo-introductorio.html`.
- Docs: `CLAUDE.md` (sección de retiro con el porqué y la ruta si algún día se reactiva), `README.md`.

**Verificado:** `npx tsc --noEmit` · `npm run build` · sintaxis de `Code.gs` — limpios. Diff contra la versión desplegada (`c05aa89`): **solo eliminaciones, todas de Gemini, cero líneas agregadas**; transición de administradora (ADMIN_EMAIL, whitelists, `MAIL_FROM_ALIAS`, `_sendMail_`, panel de transición) intacta línea por línea.

**Propiedad huérfana (opcional):** `GEMINI_API_KEY` sigue en Script Properties sin uso. Se puede borrar con `deleteScriptProperty('GEMINI_API_KEY')`.

## **#A63 — Dos solicitudes de cambio sobre la misma solicitud (SOL-000470 / SOL-000471)**
**Fecha:** 2026-08-24 · **Reportado por:** Laura (chat) vía David · **Estado:** Corregido

**Síntoma reportado:** de SOL-000464 salieron dos solicitudes de cambio (470 y 471); al anular una, apareció además SOL-000472 colgando de 471.

**Qué pasó realmente (evidencia de la hoja, no hipótesis):**
- `SOL-000470` (15:12:50) — TEXTO_CAMBIO: *"hay mejor opción el 31"*
- `SOL-000471` (15:14:49) — TEXTO_CAMBIO: *"hay mejor opción el 31 de agosto en avianca 5:15am categoria flex. el regreso en opción D categoria flex"*

**Los textos son distintos**: el segundo es el primero ampliado. No hubo duplicación automática — el usuario envió el formulario, quiso detallar más su justificación y lo volvió a enviar 2 minutos después. `SOL-000472` (15:34) es un tercer cambio legítimo del mismo usuario ("me quedo mal la hora de ida, es a las 5 am") sobre la que ya era la solicitud viva. Ambas las anuló él mismo ("la veo duplicada" / "ya quedo en la 471").

**Causa raíz (defecto de diseño, no regresión):** `requestModification` solo bloqueaba padres en estado terminal (ANULADO/DENEGADO/PROCESADO). **Nada impedía crear una segunda solicitud de cambio mientras la primera seguía viva.** `_parentHasActiveChild_` existía pero solo se usaba para bloquear la ANULACIÓN del padre, nunca la creación.

**Descartado explícitamente:** no tiene relación con el botón de IA (retirado el 19-ago, cinco días antes, y solo eliminaba un botón) ni con multidestino. El primer caso histórico es del **18 de abril de 2026**.

**Alcance histórico (barrido de las 474 solicitudes):** ocurrió **5 veces en 4 meses** — SOL-000053, 082, 174, 419 y 464. Todas cerradas salvo la de 464 (que ya quedó consistente: solo SOL-000471 viva). Cadenas hija-de-hija: 2 en total (SOL-000009→010 y 471→472).

### Fix (dos capas)
1. **Backend — guard duro** (`requestModification`): nuevo helper `_findActiveChildOfParent_` que devuelve la primera hija en estado NO terminal. Si existe, se rechaza el cambio con un mensaje que nombra el ID y el estado de la solicitud de cambio ya en curso y explica qué hacer. Corre bajo `LockService` (`requestModification` es acción de escritura), así que también cubre el doble-click real: el segundo envío ve la fila del primero.
   - Deliberadamente **más amplio** que `_parentHasActiveChild_` (#A43), que solo mira `PENDIENTE_ANALISIS_CAMBIO` porque responde otra pregunta ("¿puedo anular el padre?"). Ambos helpers conviven documentados.
2. **Frontend — confirmación explícita**: `gasService.requestModification` ahora devuelve el ID de la solicitud creada y `RequestForm` muestra *"Solicitud de cambio creada: SOL-XXXXXX"* con la instrucción de no enviar otra. Antes el formulario se cerraba en silencio y el usuario no tenía señal de que hubiera funcionado.

**No bloquea flujos legítimos:** si el cambio anterior fue DENEGADO o ANULADO, se puede pedir uno nuevo; si fue APROBADO, el padre queda ANULADO (ya bloqueado antes) y la hija —ahora la solicitud viva— sí admite cambios.

**Orden de despliegue seguro en ambos sentidos:** frontend nuevo + backend viejo → comportamiento actual con confirmación; backend nuevo + frontend viejo → el guard lanza y el `alert('Error: ...')` existente muestra el mensaje.

**Verificado:** `npx tsc --noEmit` · `npm run build` · sintaxis `Code.gs` — limpios. Diff en `Code.gs`: **51 líneas agregadas, 0 eliminadas**.

## **#A64 — El banner de presupuesto y la regla de aprobación medían ventanas distintas**
**Fecha:** 2026-08-31 · **Detectado durante:** análisis del caso SOL-000453 (JC Pineda / N. Tobón) · **Estado:** Corregido

**Problema:** la barra del formulario (`getMonthlyBudgetUsage`) calculaba sobre el **mes en curso**, mientras la regla que realmente marca `REQUIERE APROB PPTO` (`_calcularEjecutadoPeriodo_`) calculaba sobre el **periodo configurado** (`budgetPeriodMonths`, hoy **3** = trimestre). Dos medidas distintas, y el banner afirmaba categóricamente *"Esta solicitud requerirá la aprobación adicional de X"*.

Podían discrepar en ambas direcciones. La peligrosa: **mes holgado dentro de un trimestre agotado** → el usuario veía todo en verde y la aprobación le caía después. Agravante: el % del banner incluye la reserva del 10% (deterrente deliberado), así que el aviso de aprobación se derivaba de un número inflado.

**Caso real que lo expuso:** POTENCIA (GDM – P&M) marcaba **119,2% (agosto)** en el banner mientras el trimestre jul–sep iba en **99,9%** — margen real de $44.734.

### Cambio (decisión de David: "que no sea posible exceder el presupuesto en ningún mes")
1. **Regla (`_calcularEjecutadoPeriodo_`)**: ahora exige aprobación si se excede **el periodo configurado O el mes en curso** — la más estricta de las dos ventanas. Con `budgetPeriodMonths = 1` ambas coinciden y el comportamiento se reduce al de siempre. Devuelve `exceedsPeriod` / `exceedsMonth` y las cifras de ambas ventanas.
2. **Nota de auditoría** en OBSERVACIONES: dice **cuál** ventana se excedió, con presupuesto, ejecutado previo y proyectado de cada una.
3. **Banner (`getMonthlyBudgetUsage`)**: evalúa las dos ventanas en una sola pasada, muestra y **nombra la que realmente limita** (p. ej. *"Presupuesto julio–septiembre 2026"*), y expone `willRequireApproval` calculado **sin la reserva**, con el mismo criterio del backend.
4. **Frontend (`BudgetUsageBar`)**: el aviso de aprobación se rige por `willRequireApproval`; la barra y su color siguen usando el % con reserva (la presión visual se mantiene). Fallback a la lógica anterior si el backend es viejo.

**Impacto medido sobre datos reales (15 unidades con presupuesto 2026):** cambian **3** — ADM DESARROLLO HUMANO (142,7% mes / 47,6% trimestre), ENERGIA PROYECTOS (151,1% / 85,7%) y POTENCIA (109,2% / 99,9%, que iba a disparar igual en la siguiente solicitud). Las otras 12 no cambian. Es exactamente el agujero que se quería cerrar: unidades que reventaban su mes amparadas en la holgura del trimestre.

**Reversible sin código:** subir `budgetPeriodMonths` no relaja el mes; para volver al criterio anterior habría que revertir este commit. Bajarlo a 1 hace que ambas ventanas coincidan.

**Verificado:** `npx tsc --noEmit` · `npm run build` · sintaxis `Code.gs` — limpios. La réplica del cálculo reproduce el 119,2% del banner al decimal contra la hoja real.

## **#A65 — El panel de analista se encogía a 1280px y cortaba la tabla y los filtros**
**Fecha:** 2026-09-05 · **Reportado por:** David · **Estado:** Corregido

**Síntoma:** en el panel de analista la lista se extendía más allá de su recuadro y se cortaba. La tabla tenía barra de scroll horizontal, pero al estar al final de las 50 filas de la página había que bajar hasta el fondo para alcanzarla. Todo esto con espacio en blanco de sobra a los lados. Confuso para quien está aprendiendo el sistema.

**Causa raíz:** `Layout` fijaba `max-w-7xl` (1280px) para TODAS las vistas. Medido con Chrome headless sobre el panel real: la tabla quedaba clavada en **1216px sin importar el monitor** (1440, 1600 o 1920 daban lo mismo). Además la fila de filtros de estado tenía su propio `overflow-x-auto`, así que los estados de la derecha (DENEGADO, PROCESADO, ANULADO) quedaban ocultos tras una segunda barra.

### Fix (frontend-only, 3 archivos)
1. **`Layout`**: nueva prop `wide` que cambia el contenedor a `max-w-[1800px]` en header, main y footer a la vez (quedan alineados). Sin la prop, el ancho es idéntico al de siempre.
2. **`App.tsx`**: `wide` se activa solo con `isEffectiveAdmin && view === 'LIST'`. El formulario y el dashboard de usuario conservan la columna angosta, que se lee mejor.
3. **`AdminDashboard`**: los filtros pasan de `overflow-x-auto` a `flex-wrap` — bajan de línea en vez de esconderse tras una barra.

### Verificado (medición, no impresión)
Render del panel real en Chrome headless con datos de peor caso tomados de la hoja (las ciudades más largas: "BARRA DE PARISMINA, COSTA RICA" / "PUNTA CANA, DOMINICAN REPUBLIC", el centro de costos más largo, y los estados que generan 3 botones de acción):

| Viewport | Ancho de tabla antes | Ancho después | Contenedores con scroll-H |
|---|---|---|---|
| 1920 | 1216 | **1736** | 1 → **0** |
| 1600 | 1216 | **1521** | 1 → **0** |
| 1440 | 1216 | **1361** | 1 → **0** |
| 1280 | 1201 | 1201 | 0 → 0 |

La columna "después" refleja los dos cambios juntos. Atribución precisa: el ensanchamiento por sí solo llevaba los contenedores con scroll de 1 a 0 en 1920 y 1600, pero **a 1440 seguía en 1** — ahí el que sobra es el `flex-wrap` de los filtros. Los dos cambios se necesitan para llegar a cero en todos los anchos.

Comparación visual antes/después: la ruta pasa de 2 líneas a 1, los botones de acción de 2 filas a 1, y las filas quedan más compactas.

### Despliegue
**Solo frontend**: push a `main` → Cloud Run. Sin pasos de Apps Script. Rollback = revert del commit.

---

## **#A66 — El campo de Orden de Trabajo aceptaba cualquier cosa (SOL-000512: "CUBEL 482")**
**Fecha:** 2026-09-05 · **Reportado por:** David · **Estado:** Corregido

**Síntoma:** al crear una solicitud se podía escribir cualquier texto en la OT. En producción había `CUBEL 482` (SOL-000512), `16034` (SOL-000511), `123573` (SOL-000513, SOL-000492), y también `NA`, `PRUEBA!!`, `Visita Barranquilla`.

**Por qué no era cosmético:** una OT bien formada **exime a la solicitud de cargar al presupuesto de la unidad** y de pedir la aprobación del responsable de presupuesto (`_esOTValida_` / `_requiresBudgetOverrun_`). `_esOTValida_` exige empezar por "OT" y tener un dígito, así que `CUBEL 482` **no** la reconocía. El daño va en la dirección contraria a la que uno teme: no es que la basura evadiera el control, es que **OT reales mal escritas perdían la exención**, cargando el viaje al presupuesto de la unidad y disparando una aprobación que no correspondía.

**Contribuyó la propia ayuda del formulario**, que ponía como ejemplo `OT-1234` — sin código de empresa ni ciudad, es decir un formato que no existe.

**Alcance medido** sobre las 699 solicitudes de la hoja (2026-09-05): 149 tenían OT escrita; **67 no eran reconocibles** por el backend. De ellas, 3 eran OT reales que solo estaban mal escritas (`CUBEL 482`, `ETMED 31701`, `CUYUM 11301`).

### Formato canónico
`OT-<EE><CCC>-<NÚMERO>` — ej. `OT-CUBTA-110256`. `EE` = 2 letras de empresa (CU=Cumandes, ET=Equitel, IG=Ingenergía, LI=LAP); `CCC` = 3 letras de ciudad (BTA, MED, BQL, PEI, YUM, URA, BEL, PSO, RSO…).

Se valida la **estructura, no una lista cerrada de códigos** (decisión de David): no existe hoja maestra de OT contra la cual verificar, y una ciudad o empresa nueva debe poder operar sin esperar un despliegue.

### Fix (frontend + backend)
1. **`utils/workOrder.ts`** (nuevo): `normalizeWorkOrder` + `validateWorkOrder`. **La OT sigue siendo opcional** — vacío es válido. Normaliza las variantes reales de la hoja (`OTCUURA-207`, `OT-CUMED 46437`, `OT CUBTA 15560`, `OT-CUMED55980`, `CUBEL 482`) a la forma canónica. El número se conserva tal cual, sin quitar ceros a la izquierda: es un identificador, no una cantidad.
2. **`RequestForm`**: normaliza al salir del campo, muestra el error en línea bajo el input, y bloquea el envío (también en el camino multidestino, que comparte una sola OT). El valor normalizado se inyecta en ambos payloads — no se puede confiar en `setFormData` dentro del mismo handler.
3. **`Code.gs`**: gemelo `_normalizeWorkOrder_` / `_validateAndNormalizeWorkOrder_`, invocado desde `validateRequestInput_`, cuyos **únicos dos llamadores** son `createNewRequest` y `requestModification`. No toca las 699 solicitudes existentes ni los flujos de aprobación, reserva o costos. El backend guarda siempre la forma canónica, aunque el cliente sea viejo.
4. **Ayuda del formulario corregida**: el ejemplo pasa de `OT-1234` a `OT-CUBTA-110256`, y dice explícitamente que si no hay OT se deje vacío.

**Mensajes diferenciados:** `NA`/`N/A` recibe "es opcional, deje el campo vacío" (36 de los 67 casos malos son de este tipo); un valor puramente numérico recibe "es solo el consecutivo, falta el prefijo y el código"; el resto recibe el formato esperado con la sugerencia de usar observaciones para notas.

**Deliberadamente NO se rescatan** valores con texto extra (`INDUSUR-PUNTO NET.. OT-CUBTA-110256`, `OT-CUMED-55738 Medellín`): esa información es del usuario y va en observaciones, no en un campo que el backend interpreta.

### Riesgo de deriva entre los gemelos
El validador está escrito dos veces porque Apps Script y Vite/TS no comparten código. Para que no se separen en silencio se agregó **`tools/check-workorder-parity.cjs`**, que extrae las funciones de `Code.gs`, compila las de TypeScript y verifica que coincidan sobre 55 casos (los reales de la hoja + bordes). Corre dentro de `npm run verify`. Se validó que **detecta** una divergencia inyectada (cambiar 10→12 dígitos en un solo lado hace fallar el chequeo).

### Consecuencia conocida
`_esOTValida_` (la lectura del histórico) se dejó intacta a propósito, para no reinterpretar las 699 solicitudes ya guardadas. Esto implica que **8 solicitudes vivas** con OT mal formada quedarían bloqueadas si alguien intenta modificarlas, hasta corregir el campo: SOL-000381, 000400, 000413, 000434, 000492, 000505, 000511 y 000513. El mensaje de error dice exactamente qué hacer. También quedan fuera del formato los ~11 casos históricos tipo `OT-122912` / `OT 15606` (con prefijo pero sin código de ciudad), que sí pasaban antes.

### Verificado
`npm run verify` — typecheck, sintaxis de los 5 archivos del backend, paridad de validadores y build, todo limpio. El validador se corrió contra **las 149 OT reales** de producción: 57 aceptadas tal cual, 19 corregidas automáticamente, 73 rechazadas con el mensaje correspondiente.

### Despliegue
1. Push a `main` → Cloud Run (frontend).
2. Apps Script: pegar `Code.gs`, **Guardar** y **crear versión nueva** del web app.
3. Sin migración de hoja ni columnas nuevas.

**Orden seguro en ambos sentidos:** frontend nuevo + backend viejo → el formulario bloquea y el backend acepta lo que llegue (comportamiento actual). Backend nuevo + frontend viejo → el backend lanza y el `alert` existente muestra el mensaje.

## **#A67 — Vulnerabilidades de dependencias y limpieza de código muerto**
**Fecha:** 2026-09-05 · **Solicitado por:** David · **Estado:** Corregido

### Vulnerabilidades (5 → 0)
`npm audit` reportaba **4 high + 1 moderate**, todas en la cadena del servidor estático: `serve` → `serve-handler` → `minimatch` (ReDoS) / `brace-expansion`, más `ajv`.

`npm audit fix` las resolvió **sin cambiar un solo rango de `package.json`** — todo se resolvió en el lockfile. Se movieron 34 paquetes, todos herramientas de build (Babel, browserslist, postcss, `vite` 6.4.1→6.4.3) más los arreglos de seguridad (`minimatch` 3.1.2→3.1.5, `brace-expansion` 1.1.12→1.1.18, `serve` 14.2.5→14.2.6, `serve-handler` 6.1.6→6.1.7, `ajv` 8.12→8.18).

**`react` y `react-dom` NO se movieron** (siguen en 19.2.4): el runtime que se le sirve al usuario es idéntico.

**Hallazgo adicional — el arreglo del lockfile no cubría el contenedor.** El `Dockerfile` instala el servidor con `npm install -g serve@14`, un rango **flotante** que ignora `package-lock.json`. Cada build traía lo que hubiera en npm ese día, incluidas versiones sin auditar. Se ancló a `serve@14.2.6`, la misma versión que resuelve el lockfile. Hoy el comportamiento es idéntico (el rango ya resolvía ahí); la diferencia es que ahora el build es reproducible y auditable.

> Nota para el futuro: al subir `serve`, subirlo en **los dos** sitios — `package.json` y `Dockerfile`.

### Código muerto
Se eliminó **`components/ModificationForm.tsx`** (620 líneas). Ya estaba señalado como muerto en #A62. Verificado antes de borrar:
- Ninguna referencia en todo el repo salvo su propia definición.
- **0 apariciones en el bundle construido** — nunca entró al grafo de módulos, así que su borrado no puede alterar el runtime.
- Lo único propio que importaba (`BudgetUsageBar`) lo sigue usando `RequestForm`, así que no quedaron huérfanos.
- Tras el borrado, el build sigue transformando los mismos 53 módulos.

Se revisaron también los otros candidatos que arrojó el barrido: `utils/EmailGenerator.ts` (**vivo** — se carga con `import()` dinámico desde `RequestForm`, tiene chunk propio en `dist/`) y `vite.config.ts` (**vivo** — lo consume Vite). Ninguno se tocó.

### Verificado
`npm run verify` limpio y `npm audit` en **0 vulnerabilidades**.

### Despliegue
**Solo frontend**: push a `main` → Cloud Run. El cambio del `Dockerfile` solo aplica si el trigger de Cloud Build está configurado con Dockerfile en vez de buildpacks; en ambos caminos la versión de `serve` queda en 14.2.6. Sin pasos de Apps Script.

## **#A68 — Fecha de nacimiento en la creación y edición de usuarios**
**Fecha:** 2026-09-10 · **Solicitado en:** reunión Tiquetes/Aviatur (Diego Caballero, Yurani Prieto, Laura Molina, David) · **Estado:** Desplegado en producción (2026-09-10, `72b825e`)

**Necesidad:** las aerolíneas y agencias de viaje exigen la fecha de nacimiento para emitir tiquetes, y `USUARIOS` no la tenía. En la reunión se acordó que sea **obligatoria al crear usuarios nuevos**. Plan completo: [docs/plan-reunion-2026-09-10.md](docs/plan-reunion-2026-09-10.md), sección A.

### Diseño
- **Columna `Fecha Nacimiento` al final de `USUARIOS`**, agregada por la migración idempotente `agregarColumnaFechaNacimiento()` (menú *Equitel Viajes → 6. Agregar columnas Fecha de Nacimiento*, que desde #A70 crea también la columna de la hoja de solicitudes). **Por qué al final:** a diferencia de la hoja principal, `USUARIOS` se lee y escribe **por posición** (PIN en la col 10, aprobadores en 7–9, `_writeUsuarioRow_` escribe 1–9 fijas); una columna en medio desplazaría el PIN y rompería el inicio de sesión. La fecha se lee y escribe **siempre por nombre de encabezado**.
- **Formato:** texto `AAAA-MM-DD` en celda con formato `@`. Una fecha "real" de Sheets vuelve como `Date` con zona horaria y puede correrse un día. Se acepta también `DD/MM/AAAA`.
- **Reglas (confirmadas por David):** obligatoria al crear, opcional al editar; fecha de calendario válida, no posterior a hoy, edad entre 15 y 100 años. El backend es la autoridad (`_validateBirthdate_`); los formularios validan presencia y muestran el mensaje del backend.
- **`usuarios_create`** valida la fecha y confirma que exista la columna **antes** de escribir la fila. Si fallara después, quedaría un usuario a medias y el reintento diría "ya existe".
- **`usuarios_update`:** clave ausente = no se toca la fecha; vacía = se borra; con valor = se valida.
- **Sidebar:** campo en crear y editar. Al editar, la fecha **solo se envía si se tocó el campo**. Así, una fecha escrita a mano en un formato que el selector no puede mostrar no se borra al guardar otros cambios, y se avisa "valor guardado no reconocido". Un usuario sin fecha se muestra como "Pendiente".
- **Panel móvil:** campo obligatorio en "Crear usuario nuevo".
- **Privacidad:** nunca se incluye en `getIntegrantesData` / `bootstrap` (ese directorio llega al navegador de cada usuario). `mobileAdmin_getBootstrap` la quita del listado: el panel móvil solo crea usuarios.
- `sincronizarConMaestroRH` no cambia: sigue creando fichas sin fecha.

### Verificado
- `npm run verify` limpio. Incluye el nuevo **`check:birthdate`**: 30 casos de reglas (años bisiestos, 31/04, fechas futuras, límites exactos de 15 y 100 años, formatos).
- **Simulación del `Code.gs` completo** sobre una hoja `USUARIOS` en memoria, 19 escenarios:
  - migración: con grilla recortada, idempotente, repara encabezados con espacios raros, y deja las columnas 1–12 intactas
  - crear: sin columna, sin fecha o con edad inválida **no escribe nada**; creación válida
  - editar: sin la clave conserva fecha, PIN y pasaporte; con fecha, vacía o inválida se comporta como se espera
  - otros caminos: la sincronización con RH, el listado sin hash de PIN, una celda convertida en `Date` que vuelve como `AAAA-MM-DD`, el panel móvil sin fechas ajenas y el directorio público sin fecha
  - **La simulación detectó 3 de 3 errores inyectados a propósito** (clave ausente tratada como vacía, escritura por posición sobre el PIN, fechas ajenas en el móvil).
- **Sidebar en Chrome headless** con servidor simulado, 14 pasos (crear sin/con fecha, editar sin tocar, valor no reconocido, completar pendiente, borrar a propósito, nuevo tras editar). Los errores de consola de anomalías y duplicados aparecen **idénticos con el sidebar original de git**: son un efecto de la simulación, no una regresión.
- **Panel móvil en Chrome headless**, 9 pasos (máximo de fecha al iniciar, bloqueo sin fecha, error de edad del backend visible y formulario conservado, envío correcto, limpieza, caché local sin fechas).
- Diff de `Code.gs`: 243 líneas agregadas; las 6 "eliminadas" son líneas existentes ampliadas (un campo o una coma más), sin lógica removida.

### Despliegue
1. Apps Script: pegar `Code.gs`, `AdminSidebar.html` y `AdminMobile.html` → **Guardar**.
2. En la hoja: *Equitel Viajes → 6. Agregar columnas Fecha de Nacimiento*.
3. Crear **versión nueva** del web app (lo necesita el panel móvil).

Se despliega junto con #A70 (mismo `Code.gs`); ver el orden recomendado allí. No requiere push. **Entre los pasos 1 y 2**, crear un usuario responde "Falta la columna Fecha Nacimiento…" sin escribir nada; editar funciona siempre. Un sidebar abierto antes del paso 1 debe cerrarse y volver a abrirse.

**Rollback:** versión anterior del web app y pegar los archivos anteriores. La columna puede quedarse: el código anterior no la lee.

**Nota:** `USUARIOS` tiene una tabla de Sheets (`USERS`, A1:L). La columna nueva puede quedar fuera del formato de esa tabla; el código no depende de eso. Opcional: extender la tabla desde la interfaz de Sheets.

**Posición en producción (2026-09-10):** la migración ubicó la columna en la **O**, no en la M, porque la celda **N233** tenía un valor suelto (`ADMIN`). La migración se ubica a propósito después de la última columna con datos, para no rotular datos ajenos como fecha de nacimiento. Todo el código la localiza por **nombre de encabezado**, así que funciona en la O o movida a cualquier posición desde la M (verificado: 15 escenarios con la columna en O y movida a M, incluida la consulta del formulario, el guardado desde solicitudes, la migración repetida y un encabezado con espacios de más; la prueba detecta un código que asuma posición fija). Si se mueve, arrastrar la **columna completa** y no ubicarla entre A y L.

## **#A69 — Recordatorio de unidad de negocio y centro de costos en el formulario de solicitud**
**Fecha:** 2026-09-10 · **Solicitado en:** reunión Tiquetes/Aviatur · **Estado:** Desplegado en producción (2026-09-10, `72b825e`)

**Necesidad:** los solicitantes registraban mal la unidad de negocio o el centro de costos, y algunos pedían cambiar de aprobador por viajar a cargo de otra unidad. En la reunión se acordó un recordatorio en el formulario y **mantener fijos los aprobadores**.

**Cambio:** aviso ámbar sobre los campos *Unidad de Negocio* / *Centro de Costos* en `RequestForm`: *"⚠️ Verifique la unidad de negocio y el centro de costos. El costo del viaje se cargará exactamente a los que seleccione aquí. El aprobador no cambia por esta elección: es el que tiene asignado en el sistema el primer pasajero."* Solo texto: sin cambios de lógica ni de validación. Aparece también en modificaciones y en solo hospedaje, que usan los mismos campos.

**Verificado:** `npm run typecheck` · `npm run build` — limpios.

**Despliegue:** solo frontend, push a `main` → Cloud Run. Rollback = revert del commit.

## **#A70 — Fecha de nacimiento obligatoria en el formulario de solicitudes de vuelo**
**Fecha:** 2026-09-10 · **Solicitado por:** David · **Estado:** Desplegado en producción (2026-09-10, `72b825e`)

**Necesidad:** ir completando la fecha de nacimiento sin esperar la base de integrantes que se pidió a Karen: pedirla al crear una solicitud a los pasajeros que aún no la tengan, explicando para qué se usa. Plan: [docs/plan-reunion-2026-09-10.md](docs/plan-reunion-2026-09-10.md), sección A2.

### Decisiones (David)
- **Obligatoria** en solicitudes de vuelo (crear, modificar y multidestino) para todo pasajero sin fecha. Solo hospedaje no la pide.
- **Registrado sin fecha** → se guarda una vez en `USUARIOS`. **Externo** → se guarda solo en la solicitud; como no tiene perfil, se le pide en cada solicitud.

### Diseño
- **Consulta `getBirthdateStatus`** (máx. 5 cédulas, requiere sesión): devuelve solo `{cedula, registered, hasBirthdate}`, **nunca la fecha**. Un texto que no es fecha válida cuenta como "sin fecha".
- **Formulario (`RequestForm`):** campo por pasajero con la explicación según el caso ("la exigen las aerolíneas y agencias de viaje…", "se guarda una sola vez en su perfil" / "se guarda solo en esta solicitud"); error de edad en línea; al enviar bloquea y nombra a los pasajeros sin fecha. **Si la consulta falla, no bloquea:** pide la fecha a todos.
- **Payload `passengerBirthdates: {cédula: 'AAAA-MM-DD'}`** solo con los faltantes. **La clave presente activa la regla en el backend:** un formulario anterior abierto en otra pestaña crea solicitudes igual que antes.
- **Backend (`createNewRequest`):**
  - `_planPassengerBirthdates_` valida **antes** de escribir y rechaza nombrando al pasajero.
  - Externos → `FECHAS NACIMIENTO PASAJEROS (JSON)`, en la misma escritura de la fila.
  - Registrados → `_fillUsuariosBirthdates_` **después** de guardar la solicitud, dentro de `try/catch`: un fallo nunca afecta la solicitud.
  - **Nunca se sobrescribe una fecha válida**, con dos capas: la validación omite a quien ya la tiene y el guardado lo vuelve a comprobar.
  - `requestModification` hereda el campo por el spread del payload hija; multidestino es idempotente.
- **Columna nueva** `FECHAS NACIMIENTO PASAJEROS (JSON)` en `HEADERS_REQUESTS` (sobrevive a "Reorganizar Base Principal"), con migración `agregarColumnaFechasNacimientoSolicitudes()`. El menú *6. Agregar columnas Fecha de Nacimiento* crea las dos columnas (esta y la de `USUARIOS` de #A68).
- **Validador gemelo** `utils/birthdate.ts`, comparado con el backend en `check:birthdate`.
- **Privacidad:** la fecha nunca vuelve al navegador ni viaja en los correos. La de los externos queda visible en la hoja para el área de viajes.

### Verificado
- `npm run verify` limpio. `check:birthdate` compara frontend y backend en 30 casos (aceptación, valor normalizado y mensaje) y **detectó 3 de 3 divergencias inyectadas**.
- **Simulación del `Code.gs` completo** con ambas hojas en memoria, **20 escenarios**:
  - consulta: no devuelve fechas y respeta el límite de 5
  - formulario anterior: sin cambios
  - registrado sin fecha: rechazo sin escribir, edad inválida, guardado único como texto
  - registrado con fecha: no se exige y nunca se sobrescribe
  - externo: rechazo, guardado en la solicitud, y la fecha basura de un registrado se reemplaza
  - solo hospedaje, y columnas sin migrar (la solicitud se crea igual, con aviso en el log)
  - migración idempotente, solicitud de cambio (hereda la fecha y rechaza si falta), multidestino y la capa de guardado aislada
  - **Detectó 5 de 5 errores inyectados**, incluida cada capa de protección por separado.
  - Durante la verificación aparecieron 4 fallos que resultaron **falsos**: la simulación reutilizaba el mismo arreglo de encabezados y un escenario le quitaba la columna. Se depuró hasta confirmar que el backend era correcto (ningún caché de `Code.gs` retiene hojas ni columnas), se corrigió la simulación y se agregaron escenarios para la capa de guardado, que la primera capa ocultaba.
- **Formulario en Chrome headless** con servidor simulado, 13 pasos:
  - campos para registrado sin fecha y externo, cada uno con su texto
  - enviar sin fechas bloquea nombrando a ambos; la edad inválida se marca en línea y al enviar
  - el payload lleva solo los faltantes; un registrado con fecha no ve campo y envía el mapa vacío
  - con la consulta caída pide la fecha a todos, y con fecha la solicitud se crea
- Regresión de #A68: los 19 escenarios de `USUARIOS` siguen pasando con el `Code.gs` final.

### Despliegue (orden recomendado)
1. **Apps Script primero:** pegar `Code.gs` (junto con `AdminSidebar.html` y `AdminMobile.html` de #A68) → Guardar → menú *6. Agregar columnas Fecha de Nacimiento* → **versión nueva** del web app. El formulario anterior no envía la clave: nada cambia para los usuarios.
2. **Después el push** a `main` (frontend de #A69 y #A70).

El orden inverso también es seguro (nunca bloquea), pero mientras tanto la consulta nueva no existe, el formulario la trata como caída y pide la fecha a todos, y el backend viejo la descarta.

**Rollback:** versión anterior del web app + revert del commit. Las columnas nuevas pueden quedarse.

## **#A71 — Fecha de nacimiento visible por pasajero en el detalle de la solicitud (solo administradores)**
**Fecha:** 2026-09-10 · **Solicitado por:** David (mejora C2 del plan) · **Estado:** Desplegado en producción (2026-09-10, `72b825e`)

**Necesidad:** que el área de viajes vea la fecha de nacimiento de cada pasajero en el detalle de la solicitud, junto al nombre y la cédula, para registrarla en la aerolínea o agencia sin abrir la hoja.

### Decisión de visibilidad
**Solo administradores** (analista y superadmin). En una solicitud cualquiera puede escribir cédulas de otras personas; si el solicitante también viera las fechas, bastaría crear una solicitud para averiguar la fecha de nacimiento de un compañero. Para el solicitante, el detalle queda exactamente igual que antes.

### Diseño
- **Endpoint `getPassengerBirthdates(requestId)`**, incluido en `adminOnlyActions` de `dispatch`:
  - Los pasajeros se leen **de la fila de la solicitud**, no de cédulas enviadas por el navegador.
  - Fuente: primero `USUARIOS`; si no está, la columna `FECHAS NACIMIENTO PASAJEROS (JSON)` de la solicitud (externos, #A70); si no, "falta".
  - Tolera un JSON dañado (aviso en el log) y la columna sin migrar.
- **`_lookupUsuariosBirthdates_`** ahora también conserva la fecha, pero **solo para uso interno**: `getBirthdateStatus` (formulario de solicitudes) sigue devolviendo únicamente booleanos.
- **Detalle (`RequestDetail`):** bajo "CC" de cada pasajero se muestra:
  - `🎂 Nac.: DD-MM-AAAA (N años)`
  - `· registrada en esta solicitud` cuando es de un externo
  - `⚠️ Sin fecha de nacimiento` cuando falta
  - mientras carga, "Fecha de nacimiento…"; si la consulta falla, un aviso discreto sin afectar el resto del detalle

  La fecha se formatea **reordenando el texto**, sin crear un `Date`: una fecha `AAAA-MM-DD` interpretada en UTC se ve un día antes en Colombia.

### Verificado
- `npm run verify` limpio.
- **Simulación del `Code.gs` completo**, 11 escenarios:
  - fuentes: registrados desde `USUARIOS` (incluida la fecha recogida en el formulario), externos desde la solicitud, y solicitud antigua sin fechas
  - orden de los pasajeros sin duplicados, y prioridad de `USUARIOS` si el externo se registra luego con fecha (si se registra sin fecha, se sigue mostrando la de la solicitud)
  - robustez: JSON dañado, ID inexistente y hoja sin migrar
  - **acceso por `dispatch` real:** un solicitante recibe "requiere permisos de administrador" sin ninguna fecha, y la analista sí las recibe
  - la consulta del formulario sigue sin exponer fechas
  - **Detectó 3 de 3 errores inyectados:** control de administrador quitado, prioridad invertida y fecha filtrada en la consulta del formulario.
- **Detalle en Chrome headless con zona horaria `America/Bogota`**, 8 pasos:
  - administrador: estado de carga, una sola consulta por ID, "20-01-1985 (41 años)" sin desfase, "Sin fecha de nacimiento" y externo "registrada en esta solicitud"
  - administrador con la consulta caída: el detalle se ve igual con aviso discreto
  - solicitante: no se consulta nada y la tarjeta queda igual que antes
- Regresiones con el `Code.gs` final: #A68 (19 escenarios), #A70 (20) y posición de la columna (15), todas en verde.

### Despliegue
Se despliega junto con #A68 y #A70.
1. **Apps Script primero:** pegar `Code.gs` → Guardar → versión nueva del web app. No requiere migración adicional.
2. **Después el push** a `main`.

Con el orden inverso, entre el push y la versión nueva la consulta no existe: los administradores ven "No se pudo cargar la fecha de nacimiento" y el detalle sigue funcionando. Con backend nuevo y frontend viejo no cambia nada visible.

**Rollback:** versión anterior del web app + revert del commit.

## **#A72 — Carga masiva de fechas de nacimiento desde la lista de RR. HH.**
**Fecha:** 2026-09-10 · **Solicitado por:** David · **Estado:** Desplegado en producción (2026-09-10, `4747c4b`)

**Necesidad:** Karen (RR. HH.) envió la lista de integrantes de septiembre 2026: 842 personas con su fecha de nacimiento, en una hoja de Google Sheets con la misma estructura del maestro de RR. HH. (`cc`, `nombre`, `fecha de nacimiento`, `correo corporativo`…). Hay que cargar la fecha **por cédula** a los usuarios ya registrados. **No se crean usuarios**: la lista no trae aprobador, y los nuevos se siguen creando por el sidebar o el panel móvil (decisión de David).

### Diseño
- **Menú** *Equitel Viajes → 7. Cargar fechas de nacimiento (lista RR. HH.)*. Pide el **enlace al ejecutarse**: el ID de una hoja con datos personales **no queda en el código ni en el repositorio**. El menú exige ser analista (`_requireAnalyst_`), y corre con la cuenta de quien lo ejecuta, que debe tener acceso a la lista.
- **Lectura tolerante:** busca en cualquier pestaña, en las primeras 5 filas, los encabezados de cédula (`cc`, `cédula`, `documento`…) y de fecha de nacimiento.
  - Las fechas tipo `Date` se formatean con la **zona horaria de la hoja de origen**: con otra zona, una fecha a medianoche se corre un día.
  - Mismas reglas del sistema (fecha real, edad 15–100).
  - Una cédula repetida en la lista con fechas distintas se excluye y se reporta.
- **Cruce con `USUARIOS`** (columna de fecha localizada por nombre):
  - Llena celdas **vacías o con texto que no es fecha**.
  - **Nunca sobrescribe una fecha válida distinta:** la reporta como conflicto.
  - Usuarios que no están en la lista o que tienen fecha inválida en ella: se reportan.
- **Flujo seguro:**
  1. Vista previa con resumen y confirmación, sin escribir nada.
  2. Al confirmar, recalcula **dentro de `LockService`** (las filas pudieron cambiar) y escribe en **bloques de filas contiguas** con formato texto.
  3. Deja la pestaña **"Reporte fechas nacimiento"** con una fila por usuario: Cargada / Conflicto / Fecha inválida o repetida / No está en la lista / Ya la tenía. Se reescribe en cada carga.
- **Núcleo sin interfaz** `cargarFechasNacimientoDesdeHoja(enlace, aplicar)`, usable también desde el editor.
- Es **idempotente**: una segunda corrida no cambia nada.

### Resultado esperado con la lista real
Análisis independiente en Python y simulación del backend coinciden: de **763 usuarios registrados**, **636** reciben su fecha, **4** tienen en la lista una fecha fuera de 15–100 años, y **123** no aparecen en la lista. **202** integrantes de la lista no están registrados y no se crean.

### Verificado
- `npm run verify` limpio.
- **Simulación del `Code.gs` completo con los datos reales** (lista de 842 filas y `USUARIOS` de 763, con la columna en la O y el `ADMIN` suelto en N233, igual que producción), 20 escenarios:
  - vista previa y carga con los mismos 636/4/123, sin escribir nada en la vista previa
  - 636 fechas escritas en bloques como texto `AAAA-MM-DD`, cada una igual a la de la lista para esa cédula
  - columnas A–N intactas en las 763 filas; reporte de 763 filas; segunda corrida idempotente
  - conflicto no sobrescrito; texto no fecha reemplazado; cédula repetida excluida
  - hoja de origen en otra zona horaria (Tokio) sin desfase de un día
  - errores claros: enlace inválido, hoja sin acceso, lista sin columna de fecha, `USUARIOS` sin migrar
  - menú: cancelar, responder No, confirmar Sí, y bloqueo a quien no es analista
  - **Detectó 4 de 4 errores inyectados** (sobrescribir conflictos, formatear con la zona equivocada, quitar el control de analista, no detectar repetidos).
  - Un escenario falló al principio por un error **de la simulación**: comparaba cédulas sin normalizar y a veces nunca creaba el duplicado. Se corrigió y la mutación correspondiente confirma que ahora sí prueba algo.
- Regresiones con el `Code.gs` final: #A68 (19), #A70 (20), #A71 (11) y posición de columna (15).

### Despliegue y uso
1. Pegar `Code.gs` en Apps Script → Guardar. La carga corre desde la hoja, no desde el web app.
2. Recargar la hoja para ver el menú **7**.
3. Ejecutarlo, pegar el enlace de la lista, revisar el resumen y confirmar.
4. Revisar la pestaña "Reporte fechas nacimiento".

**Rollback:** los valores escritos son solo fechas en celdas que estaban vacías o sin fecha válida; el reporte lista exactamente qué filas se cargaron.

### Resultado en producción (2026-09-10)
Ejecutada por David desde el menú 7: **636 fechas cargadas, 4 inválidas en la lista y 123 usuarios que no aparecen**, exactamente lo esperado. El reporte exportado confirmó 763 filas, fechas `AAAA-MM-DD`, cédulas como texto, años 1962–2008 y ningún valor previo reemplazado.

**Seguimiento (sin código):** las 4 fechas inválidas (fecha de nacimiento igual a la de ingreso, o del 2018) deben corregirse con RR. HH.; de los 123 sin fecha, 6 son externos y 2 son usuarios de prueba (`PRUEBA1`, `PRUEBA2`); los otros 115 no están en la lista de integrantes de septiembre y conviene revisar si siguen en la empresa.

## **#A73 — El formulario no mostraba nada mientras verificaba la fecha de nacimiento, ni cuando ya estaba registrada**
**Fecha:** 2026-09-10 · **Reportado por:** David · **Estado:** Desplegado en producción (2026-09-10, `e9f6f89`)

**Síntoma:** en el formulario de solicitudes (#A70), bajo cada pasajero solo aparecía algo cuando **faltaba** la fecha de nacimiento. Mientras se consultaba, y cuando la persona ya la tenía registrada, quedaba un espacio en blanco: no se sabía si el sistema estaba cargando, había fallado o ya estaba todo bien.

**Cambio (solo frontend, `RequestForm`):** mismo estilo que el bloque de pasaportes.
- Mientras consulta: línea gris con "Verificando fecha de nacimiento de {nombre}…".
- Si ya la tiene: línea verde "✓ Fecha de nacimiento registrada — no es necesario ingresarla". **No muestra la fecha**: el backend nunca la envía al formulario.
- Si falta, o si la consulta falla: el campo, igual que antes.
- Solo hospedaje: nada, porque no aplica.

**Verificado:** `npm run verify`. Formulario en Chrome headless con servidor simulado, 11 pasos:
- el aviso de carga aparece y nombra al pasajero; al terminar da paso al campo o al "✓"
- el "✓" no muestra la fecha
- al agregar otro pasajero, el primero conserva su "✓" sin volver a "Verificando…"
- el externo sigue mostrando su texto de siempre
- el envío completo sigue mandando solo las fechas faltantes
- solo hospedaje no consulta nada
- con la consulta caída pide la fecha, sin quedarse en "Verificando…"

**Despliegue:** solo frontend, push a `main`. Sin cambios en Apps Script.

## **#A74 — El detalle tardaba en mostrar la fecha de nacimiento; celular del pasajero para el área de viajes**
**Fecha:** 2026-09-10 · **Reportado por:** David (celular: pedido de Laura, área de viajes) · **Estado:** Implementado, pendiente de push y despliegue

**Síntomas:**
- Al abrir el detalle de una solicitud, la fecha de nacimiento de cada pasajero (#A71) aparecía unos segundos después que el resto.
- Laura necesita el celular del pasajero para contactarlo (llamada o WhatsApp) si surge algo con la solicitud, y la app no lo tenía. La lista de RR. HH. sí lo trae.

**Causa raíz de la lentitud:** el detalle hacía **dos viajes seguidos** a Apps Script: `getRequestById` para abrirlo y, ya abierto, `getPassengerBirthdates`. Cada viaje cuesta del orden de uno a dos segundos; leer la fecha en sí es lo de menos. Guardar la fecha de todos los pasajeros en la columna JSON de la solicitud (lo primero que se evaluó) no quitaba ese segundo viaje, y además copiaba datos personales a cada solicitud, que quedarían desactualizados al corregir una fecha o cambiar un celular en `USUARIOS`.

**Cambio:**
- **Backend:** `getRequestById` agrega `passengerAdminInfo` (fecha, origen de la fecha y celular de cada pasajero) **solo si quien consulta es administrador**; lo decide `dispatch`. Si esa lectura falla, la solicitud se devuelve igual, sin el campo. `getPassengerBirthdates` queda como respaldo (también trae el celular). La fuente sigue siendo `USUARIOS`, más la columna de externos para las fechas.
- **Frontend (`RequestDetail`):** si la solicitud trae `passengerAdminInfo`, se muestra al abrir, sin otra llamada. Si no lo trae (backend anterior, o falló esa lectura), consulta aparte como antes. Junto a la fecha: "📱 300 123 4567 · WhatsApp" (enlaces `tel:` y `wa.me`), o "Sin celular registrado". La lista de pasajeros del administrador es un poco más alta para la línea extra; la del solicitante no cambia.
- **Columna `Celular`** al final de `USUARIOS`, leída por nombre, como texto de 10 dígitos. La crea sola la primera carga (también `agregarColumnaCelular()` desde el editor).
- **Menú 8. Cargar celulares (lista RR. HH.):** mismas reglas que #A72: solo usuarios ya registrados, nunca sobrescribe un celular válido distinto (lo reporta), vista previa y confirmación, detalle en la pestaña "Reporte celulares", y el enlace se pide al ejecutar. Usa "Cel corporativo"; si no es válido, "Cel personal". Válido = 10 dígitos que empiezan por 3; acepta `+57`, espacios y el número tal como lo guarda Sheets. `#N/A`, fijos y números de 9 u 11 dígitos quedan en el reporte.

**Seguridad:** fecha y celular siguen sin llegar al navegador del solicitante. No van en `mapRowToRequest` (filas lite y correos), ni en `getIntegrantesData` / `bootstrap`, ni en `getBirthdateStatus`.

**Verificado:**
- `npm run verify`.
- Simulación del `Code.gs` completo con hojas en memoria, 31 escenarios, usando la lista real de RR. HH. y `USUARIOS` con la disposición de producción:
  - vista previa: 633 celulares por cargar (312 corporativos, 321 personales), 7 sin celular válido, 123 no están en la lista; no escribe ni crea la columna
  - carga: columna P, 633 celulares como texto y en bloques; columnas A–O intactas (PIN, pasaporte, fechas, el `ADMIN` de N233); cada celular igual al de la lista; segunda corrida idempotente; la carga de fechas (menú 7) sigue dando lo mismo
  - protecciones: conflicto sin sobrescribir, mismo celular con otro formato, texto que no es celular, preferencia por el corporativo, corporativo inválido → personal, cédula repetida con celulares distintos, lista sin columnas de celular, enlace inválido, cancelación en el menú
  - acceso: el administrador recibe fecha y celular dentro de `getRequestById`; el solicitante dueño no recibe el campo ni los datos; otro usuario sigue sin ver la solicitud; filas lite sin datos; respaldo solo para administradores; un fallo de lectura no impide abrir el detalle
- 6 defectos introducidos a propósito (entregar datos al solicitante, preferir el personal, sobrescribir conflictos, no quitar el 57, sin respaldo ante fallo, crear la columna en la vista previa): todos detectados.
- Regresión: las simulaciones de #A68, #A70, #A71 y #A72 pasan con el `Code.gs` nuevo.
- Detalle en Chrome headless (zona America/Bogota) con servidor simulado, 15 pasos:
  - backend nuevo: fecha y celular desde el primer render, **cero llamadas adicionales**; enlaces `wa.me/57…` (pestaña nueva, `noopener`) y `tel:+57…` correctos; externo con "Sin celular registrado"; un re-render no vuelve a consultar
  - backend anterior: consulta una vez, muestra las fechas como antes y no inventa "Sin celular"
  - respaldo del backend nuevo con celular, y consulta caída con aviso discreto
  - solicitante: sin consultas, tarjeta y alto iguales que hoy; aunque el objeto trajera los datos, no se muestran

**Despliegue:** backend y frontend, en cualquier orden:
- Frontend nuevo + backend viejo: la solicitud no trae el campo; el detalle consulta aparte como hoy y no muestra celular.
- Backend nuevo + frontend viejo: el campo extra se ignora y el detalle consulta aparte como hoy.

Pasos en Apps Script: pegar `Code.gs` → Guardar → **nueva versión** del web app → recargar la hoja → **Equitel Viajes → 8. Cargar celulares (lista RR. HH.)** con el enlace de la lista.

## **#A75 — Celular opcional en el formulario de solicitudes y al crear o editar usuarios**
**Fecha:** 2026-09-10 · **Reportado por:** David · **Estado:** Implementado, pendiente de push y despliegue

**Pedido:** además de cargarlo desde la lista de RR. HH. (#A74), pedir el celular en el formulario de solicitudes y en los formularios de usuarios (sidebar y panel móvil), **sin que sea obligatorio**: no es vital.

**Cambio:**
- **Regla, en gemelos** (`utils/phone.ts` ↔ `Code.gs`; `tools/check-phone-rules.cjs` los compara en `npm run verify`): vacío es válido; si se escribe, debe ser un celular de 10 dígitos que empiece por 3. Acepta espacios, guiones y `+57`, y se guarda sin espacios. Mismo criterio que la OT (#A66): opcional, pero bien escrito.
- **Formulario de solicitudes**, en vuelos **y en solo hospedaje** (sirve para avisar cambios o novedades, vuele o no; decisión de David): a cada pasajero sin celular registrado se le ofrece "📱 Celular de … (opcional)". En solo hospedaje la fecha de nacimiento sigue sin pedirse.
  - Registrado: se guarda una vez en `USUARIOS`; nunca reemplaza un celular válido.
  - Externo: se guarda solo en la solicitud, en la columna nueva `CELULARES PASAJEROS (JSON)`, que el sistema crea sola la primera vez.
  - Un número incompleto o que no es celular bloquea el envío con un aviso que nombra al pasajero. Vacío no bloquea. El error en el campo aparece cuando ya hay 10 dígitos, para no marcarlo mientras se escribe.
  - El campo aparece solo si el backend informa `hasPhone`. Con el backend anterior, o si la consulta falla, no aparece (no se sabría si ya lo tiene ni se guardaría).
  - En solo hospedaje la consulta de estado ahora también se hace (antes no), pero **no hace esperar**: si tarda o falla, la solicitud se envía igual, sin el campo. En vuelos la espera es la misma que ya existía por la fecha (#A70).
- **Consulta del formulario** (`getBirthdateStatus`): agrega `hasPhone` (booleano); sigue sin devolver datos.
- **Sidebar:** "Celular (opcional)" al crear y al editar. Al editar solo se envía si se tocó el campo (vacío = quitarlo); un valor guardado mal escrito se muestra con un aviso para corregirlo.
- **Panel móvil:** "Celular (opcional)" al crear, con teclado de teléfono. En ambos formularios valida el backend y su mensaje aparece en pantalla.
- **Backend de usuarios:** `usuarios_create` y `usuarios_update` validan y guardan por nombre de columna; si `Celular` no existe, la crean al final **antes** de escribir la fila. `usuarios_listAll` lo devuelve para el sidebar; `mobileAdmin_getBootstrap` lo quita, igual que la fecha.
- **Detalle (admin):** el celular de un externo sale de su solicitud.
- **Menú 8** deja lista también la columna `CELULARES PASAJEROS (JSON)` en `Nueva Base Solicitudes` (idempotente). Así, tras el despliegue, ninguna solicitud tiene que crear columnas; si igual faltara, `createNewRequest` la crea sin bloquear la solicitud.

**Verificado:**
- `npm run verify`, que ahora incluye `check:phone` (27 casos; frontend y backend coinciden en aceptación, valor y mensaje).
- Simulación del `Code.gs` completo con hojas en memoria, 31 escenarios:
  - usuarios: crear con y sin celular; inválido rechazado sin crear la fila; columna creada al final sin tocar A–M; al editar, clave ausente no toca, vacío lo quita, inválido no cambia nada de la fila; editar la fecha no toca el celular
  - listados: el sidebar lo recibe tal cual; el panel móvil no recibe celulares ni fechas
  - consulta del formulario: `hasPhone` solo booleano
  - solicitudes: registrado sin celular → `USUARIOS`; registrado con celular → no se reemplaza; externo → solo en la solicitud y visible en el detalle del administrador; el solicitante no recibe celulares; inválido rechazado antes de escribir; vacío o cédula que no es pasajero se ignoran; formulario anterior igual; varios tramos; columna de la solicitud creada sola solo cuando hace falta; un fallo al completar `USUARIOS` no afecta la solicitud
  - solo hospedaje: guarda los celulares (registrado y externo) sin pedir ni guardar fechas; rechaza uno inválido antes de escribir; sin celulares queda igual que antes
- 9 defectos introducidos a propósito, todos detectados. La mutación de "ignorar solo hospedaje" al principio no se aplicaba por un error de formato del propio test; se notó porque no hacía fallar nada, se corrigió y se agregó un control que falla si una mutación no cambia el código. Un escenario falló la primera vez por un error del propio test (comparaba como texto un celular guardado como número en la hoja de prueba); se diagnosticó y se corrigió el test, no el código.
- Regresión: las simulaciones de #A68–#A74 pasan. La de #A74 suma 2 escenarios (el menú 8 crea la columna de solicitudes y no la duplica) y su mutación. Las dos que verificaban las claves exactas de `getBirthdateStatus` se actualizaron para incluir `hasPhone`.
- Chrome headless:
  - formulario, 20 pasos:
    - vuelos: sin parpadeo mientras consulta; campo opcional para registrado sin celular y para externo; nada para quien ya lo tiene; error solo ante un número completo inválido; envío bloqueado con aviso y luego enviado con los celulares normalizados; sin celular se crea igual; backend anterior y consulta caída no lo ofrecen
    - solo hospedaje: ofrece el celular sin pedir fecha; nada para quien ya lo tiene; externo opcional; envío bloqueado con un número incompleto y luego creado con los celulares y sin fechas; sin celular se crea igual; con la consulta **caída** o **todavía en curso** la solicitud se crea sin esperar
  - regresión del formulario: se volvió a correr el arnés de #A73 (11 pasos). Los estados de la fecha no cambiaron; solo se ajustó su expectativa de que solo hospedaje no consultaba
  - sidebar, 13 pasos: crear con y sin celular; editar sin tocar (no se envía), valor mal escrito (aviso, no se borra), completar y borrar a propósito; formulario limpio al volver a crear. Los dos errores de página del arnés (`usuarios_findDuplicates`, `usuarios_getAnomalias`) son del stub y aparecen igual con el sidebar original de git
  - panel móvil, 6 pasos: envía lo digitado, muestra el error del servidor conservando los datos, crea sin celular, limpia el formulario y no guarda celulares en su caché

**Despliegue:** junto con #A74, en cualquier orden:
- Frontend nuevo + backend viejo: el formulario no ofrece el celular (no llega `hasPhone`). En solo hospedaje hace la consulta de estado (que ya existe en producción desde #A70) y sigue igual.
- Backend nuevo + frontend viejo: el formulario sigue igual que hoy.

Pasos en Apps Script: pegar `Code.gs`, `AdminSidebar.html` y `AdminMobile.html` → Guardar → **nueva versión** del web app (el panel móvil se sirve desde ahí) → recargar la hoja → menú 8 con el enlace de la lista (crea también la columna de celulares de externos en `Nueva Base Solicitudes`).

## **#A76 — Dashboard de costos: cada líder ve solo su unidad de negocio**
**Fecha:** 2026-09-14 · **Reportado por:** Yurani (vía David) · **Estado:** En `main` (`edd641b`; ajuste del menú 9 en `85ed424`), pendiente de la versión nueva del web app

**Pedido:** que ciertos líderes entren al dashboard de costos viendo **solo** su unidad de negocio (p. ej. Simón García: Potencia, GDM y P&M), sin ver valores de las demás, y que quien no tenga un permiso asignado no pueda entrar.

**Cómo estaba:**
- Entraban analistas, superadmins y **cualquier aprobador** (regla del 2026-05-11), y todos veían todas las unidades.
- La página recibía los datos de todas las unidades y filtraba en el navegador: el filtro de unidad era solo visual.
- Simón, por ser su propio aprobador, ya veía todo.

**Cambio:**
- **Tabla de accesos en MISC:** encabezados `DASHBOARD COSTOS · CORREO` y `DASHBOARD COSTOS · UNIDAD DE NEGOCIO` en la fila 2, buscados por nombre. Una fila por persona y unidad; `TODAS` da acceso a todas.
- **Reglas:**
  - Analistas y superadmins ven todo.
  - Los de la tabla ven solo sus unidades.
  - Nadie más entra: los aprobadores que no estén en la tabla pierden el acceso.
  - Si la tabla no existe o no se puede leer, solo entran los administradores.
- **Filtro en el servidor**, dentro de `_csBuildData_` y **antes** de cualquier suma o conteo. A un líder no le llegan montos, nombres de unidades, IDs de solicitudes, contadores de exclusión ni estadísticas del caché de otras unidades, y pedir otra unidad en los filtros devuelve vacío.
- `getCostsDashboardConfig` queda solo para analistas y superadmins. El reporte de variación sigue igual (solo administradores).
- **Página:**
  - la pantalla de ingreso explica la regla nueva
  - el mensaje de "sin acceso" dice cómo pedirlo
  - al líder se le muestra "Acceso limitado a …" y el filtro de unidad dice "Todas las asignadas"
- **Menú 9. Accesos al dashboard de costos:**
  - crea la tabla al final de MISC, con una lista desplegable de las unidades conocidas más `TODAS`, que se refresca en cada corrida
  - muestra quién ve qué
  - avisa de correos no registrados en USUARIOS, unidades que no coinciden, filas repetidas o incompletas, y administradores que no necesitan fila
- Se retiraron `_csGetApproverEmails_` y `_csIsApprover_`, que quedaron sin uso.

**Verificado:**
- `npm run verify`.
- Simulación del `Code.gs` completo con la copia de la base (542 solicitudes, 764 usuarios), comparada con la versión anterior del código, 25 escenarios:
  - **administradores:** resultado idéntico al de antes (2026: 311 solicitudes y 17 unidades; también 2025 y con filtros de meses y empresa)
  - **Simón con POTENCIA:**
    - recibe solo su unidad, igual a la que ve el analista (114 solicitudes), con totales y meses calculados solo con ella
    - los contadores de exclusión cuadran exactamente con sus solicitudes
    - en su respuesta no aparece ninguna otra unidad ni IDs de solicitudes ajenas
    - pedir otra unidad devuelve vacío
  - **variantes:** dos unidades con el correo en mayúsculas y la unidad en minúsculas; `TODAS`; unidad escrita con espacio duro
  - **sin acceso:**
    - un aprobador fuera de la tabla, que antes veía todo
    - fila sin unidad, correo inválido, un usuario cualquiera
    - tabla inexistente (falla cerrado)
    - la tabla se encuentra aunque se mueva de columna o los encabezados se escriban distinto
  - **otros:**
    - configuración y reporte de variación
    - el camino real de la página (`costsDashboard_getData` → `dispatch`)
    - sedes y tarjetas de MISC idénticas con o sin la tabla nueva
  - **menú 9:**
    - crea la tabla en H–I sin tocar A–F, con la lista desplegable
    - es idempotente y da un error claro si queda un solo encabezado
    - la revisión da sus 7 tipos de aviso y la pantalla resume quién ve qué
- 7 defectos introducidos a propósito, todos detectados.
- Página en Chrome headless con los datos que devuelve el backend simulado, 13 pasos:
  - **líder:**
    - la pantalla de ingreso explica la regla nueva
    - entra y ve "Acceso limitado a POTENCIA (GDM - P&M)"; el filtro de unidad solo ofrece la suya
    - ningún nombre de otras unidades en el dashboard, ni visible ni oculto
    - sin reporte de variación, sin configuración y sin estadísticas del caché
  - **sin acceso:** vuelve al ingreso con el mensaje nuevo
  - **analista:** sin aviso de acceso limitado y con sus 17 unidades
  - una verificación falló la primera vez por un error del propio test, que buscaba los nombres en todo el texto de la página, incluido su propio script; se diagnosticó y se corrigió el test, no el código

**Ajuste antes de publicar la versión (2026-09-14):**
- **Qué pasó:** en la hoja real, el menú 9 falló con "Se ha producido un error en el script" (0 s, sin registros). MISC usa las tablas nuevas de Google Sheets, que las simulaciones no reproducen, y el menú hacía más que escribir celdas: insertaba filas y ponía una lista desplegable.
- **Qué pidió David:** encabezados en la fila 1, sin tablas ni listas; él escribe los valores debajo.
- **Cambio:**
  - el menú 9 solo escribe los dos encabezados en la fila 1, al final de lo usado y con una columna libre de separación; nada más
  - el lector busca los encabezados en las filas 1 a 3, así que funciona también si alguien los puso en la fila 2
  - el menú lista las unidades válidas, porque ya no hay lista desplegable
  - el menú deja registro al empezar y ante un error, para que un fallo futuro se pueda diagnosticar
- **Verificado:** la simulación se actualizó a 26 escenarios:
  - crea solo H1:I1 sin tocar A–F, sin lista desplegable y sin filas nuevas; con una sola escritura
  - repetido, no escribe nada
  - con los encabezados en la fila 1 y Simón debajo, ve solo POTENCIA
  - la tabla con encabezados en la fila 2 sigue funcionando
  - 8 defectos introducidos a propósito, todos detectados (incluido "buscar solo en la fila 1")

**Despliegue:** solo Apps Script (`Code.gs` y `CostsDashboard.html`); la app React no cambia. Orden para no dejar a nadie sin acceso entre medio:
1. Pegar ambos archivos y guardar. El menú de la hoja usa el código guardado; el dashboard sigue con la versión publicada.
2. Recargar la hoja → menú 9 (crea la tabla) → llenarla con la lista de Yurani → menú 9 otra vez para revisar.
3. Recién entonces, nueva versión del web app: desde ese momento aplica la regla nueva.

**Nota:** la documentación en `docs/guia-hoja-calculo.md` quedó actualizada; los `.html` y `.pdf` de las guías no se regeneraron (`npm run build:guia`).

## **#A77 — Saltar la aprobación: solo Yurani y David; nadie puede aprobar por la API**
**Fecha:** 2026-09-14 · **Reportado por:** Yurani (vía David) · **Estado:** En `main` (`edd641b`), pendiente de la versión nueva del web app

**Pedido:**
- Que saltar la etapa de aprobación lo tenga solo Yurani.
- David conserva el permiso como administrador del sistema (no lo usa, pero debe poder) y necesita comprobar que nadie más lo tiene.
- Bajar a Diego (`directorcompras`) de superadmin a administrador normal, como Laura.

**Cómo estaba:**
- Saltar la aprobación lo podía hacer **cualquier superadmin** (`SUPER_ADMIN_EMAILS`, una propiedad del script): agregar a alguien como superadmin le daba ese poder.
- La casilla del modal de costos manda una bandera para **no enviar el correo a los aprobadores**, y el backend la aceptaba de cualquier usuario.
- **Hueco de la API:**
  - `updateRequest` guardaba el estado que le enviaran, sin validar quién llamaba: cualquier usuario con sesión, incluso un solicitante, podía poner una solicitud en APROBADO (o RESERVADO, ANULADO…) llamándola directamente.
  - `createRequest` guardaba el estado que mandara el cliente: se podía crear una solicitud ya aprobada.
  - La app no ofrecía esas opciones, pero la API las aceptaba.

**Cambio:**
- **Regla fija en el código** (`SKIP_APPROVAL_ALLOWED`): pueden saltar la aprobación Yurani Prieto y David Sánchez, y además deben ser administradores.
  - No depende del rol superadmin: dar superadmin a otra persona no le da el permiso.
  - Cambiar la lista exige modificar `Code.gs`, así que queda en git.
- **Dónde se aplica:**
  - en `dispatch` para `skipApprovalStage`, y otra vez dentro de la función (defensa en profundidad)
  - en la bandera de "no avisar a aprobadores": a cualquier otro se le ignora y los correos salen normalmente
  - en `bootstrap` (`canSkipApproval`): la app muestra el botón del detalle y la casilla del modal de costos solo a quien tiene el permiso; con un backend anterior, sigue la regla vieja (superadmin)
- **`updateRequest` solo acepta los cambios que usa la app:**
  - administrador: `PENDIENTE_SELECCION`, `PENDIENTE_CONFIRMACION_COSTO` y `PENDIENTE_APROBACION`
  - solicitante: `PENDIENTE_CONFIRMACION_COSTO` con su selección, solo sobre su solicitud y solo si está en `PENDIENTE_SELECCION`; cualquier otro dato que mande (opciones, costos) se ignora
  - `APROBADO`, `DENEGADO`, `RESERVADO`, `PROCESADO` y `ANULADO` nunca entran por esa vía; tienen su propio flujo
- **`createRequest`:** toda solicitud nueva nace en `PENDIENTE_OPCIONES`. Las solicitudes de cambio siguen por `requestModification`.
- **Menú 10. Ver administradores y quién salta aprobación** (solo lectura): quién puede saltar la aprobación y la lista de superadmins y analistas, con nombre.
- **Diego:** script temporal que no queda en el código. Lo agrega a `ANALYST_EMAILS` y **después** lo quita de `SUPER_ADMIN_EMAILS` (nunca queda sin acceso), y deja en el registro quién puede saltar la aprobación. **Ejecutado por David el 2026-09-14**: el menú 10 confirma superadmins David y Yurani, analistas apcompras, Laura y Diego, y que solo Yurani y David pueden saltar la aprobación.

**Alcance de la garantía:** la app y su API. Quien tenga acceso de edición a la hoja o al proyecto de Apps Script puede cambiar celdas o código directamente; eso queda por fuera del sistema y en el historial de versiones de Google.

**Verificado:**
- `npm run verify`.
- Simulación del `Code.gs` completo, 29 escenarios:
  - **quién puede:**
    - con Yurani, Diego y David como superadmins: solo Yurani y David
    - David solo como analista: puede; David sin rol de administrador: no
    - un superadmin nuevo no puede
  - **saltar por la API:**
    - Diego (superadmin), Laura y un solicitante son rechazados, sin cambios en la solicitud
    - la función directa también rechaza a Diego
    - Yurani y David sí pueden, con trazabilidad
  - **ninguno de los cinco** (solicitante dueño, Laura, Diego, Yurani, David) puede poner `APROBADO` con `updateRequest`, ni `DENEGADO`, `RESERVADO`, `PROCESADO`, `ANULADO` o un estado vacío
  - **flujos normales intactos:**
    - publicar opciones y enviar la selección del solicitante siguen igual
    - si el solicitante manda opciones o costos, se ignoran
    - no puede reenviar la selección fuera de etapa ni sobre una solicitud ajena, ni confirmar costos o publicar opciones
    - confirmar costos envía el correo a los aprobadores
  - **bandera de no avisar:** Laura la manda y se ignora (el correo sale); con Yurani funciona como antes
  - **crear:** con `status: APROBADO` nace en `PENDIENTE_OPCIONES`; una creación normal sigue igual
  - **`bootstrap`:** `canSkipApproval` solo para Yurani y David
  - **menú 10:** con y sin David como administrador
  - **script de Diego:** resultado exacto; repetido no duplica ni cambia a nadie más; Diego, ya analista, sigue sin poder saltar; con la propiedad dañada no cambia nada
- 10 defectos introducidos a propósito, todos detectados. Un escenario falló la primera vez por un error del propio test (esperaba tres espacios en el registro y hay dos); se diagnosticó y se corrigió el test.
- Chrome headless, 4 pasos: con permiso aparecen el botón del detalle y la casilla del modal de costos; sin permiso no aparecen y el resto se ve igual.
- **Regresión con #A76 y #A77 aplicados:** las simulaciones de #A68–#A75 pasan con los mismos conteos que al crearlas: usuarios 19, posición de columna 15, A2 20, C2 11, carga masiva 20, #A74 33 y #A75 31. Se habían borrado de la carpeta temporal entre sesiones y se reconstruyeron desde el historial, reaplicando solo los bloques que escriben en esa carpeta y abortando si alguno mencionaba archivos del repo.

**Despliegue:**
1. Apps Script: pegar `Code.gs` y guardar → nueva versión del web app.
   - Con el frontend actual, un superadmin sigue viendo el botón, pero el backend rechaza a quien no sea Yurani o David, con un mensaje claro.
   - Los flujos normales no cambian.
2. Ejecutar el script temporal de Diego y borrarlo; comprobar con el menú 10.
3. Push a `main` (frontend). Si el frontend llega primero, el botón y la casilla se muestran a los superadmins (regla vieja) hasta que el backend nuevo esté publicado.

## **#A78 — Dashboard de costos: top 10 de viajeros y variación solo para Yurani, Diego y David**
**Fecha:** 2026-09-14 · **Reportado por:** Yurani (vía David, correo "Acceso a métricas de plataforma de viajes") · **Estado:** En `main` (`b52778d`), pendiente de la versión nueva del web app

**Pedido:**
- Acceso al dashboard para una lista de personas:
  - Mauricio Isaza, Alejandro Gómez y Diego Caballero: todas las unidades
  - Simón García: Potencia
  - Hernando Casas: CPK
  - Yesid Roncancio: Energía Postventa
  - Ana Ochoa y Alexandra Olave: Energía Proyectos
  - Ana Ochoa y Susana López: Ingenergía e Ingenergía Comap
  - Pablo Piedrahita: LAP
- La vista "Variación cotizado vs facturado" solo para ella y Diego.
- En cada vista, el top 10 de viajeros por costo.

**Decisiones de David:**
- La línea "Alejandro Gómez - todo lo que diga ADM" sobra: Alejandro Gómez de Greiff ve todas las unidades y ningún otro Alejandro entra. Ana Ochoa es Ana Elvira Ochoa Pacheco.
- La variación la ven Yurani, Diego y David (igual que saltar la aprobación, #A77).
- En el top, el costo de un viaje con varios pasajeros se reparte en partes iguales entre ellos.

**Cambio:**
- **Accesos:** sin código. Son filas de la tabla de MISC (#A76). Mauricio y Alejandro llevan `TODAS`; Diego no necesita fila porque es analista.
- **Variación, lista fija en el código** (`COSTS_VARIANCE_ALLOWED`: Yurani Prieto, Diego Caballero y David Sánchez), y además deben ser administradores. No depende del rol ni de la tabla de MISC: Laura y apcompras dejan de verla, y una fila con `TODAS` no la da.
  - se valida en `dispatch` y otra vez dentro de `getCostsVarianceReport`
  - `getCostsDashboard` devuelve `meta.access.canViewVariance`; la página solo pide y muestra la sección si es verdadero (antes decidía por el rol de la sesión); el distintivo dice "Acceso restringido"
- **Top 10 de viajeros** en las vistas anual, periodo actual y mensual, y en el CSV (anual y del mes):
  - cada solicitud del dashboard trae sus pasajeros como ids opacos (`v1`, `v2`…, válidos solo dentro de esa respuesta) y `meta.travelerNames` da el nombre; la cédula no sale del servidor. La misma cédula da el mismo id y el nombre es el de su solicitud más reciente.
  - los pasajeros se leen **después** de todos los filtros, incluido el acceso por unidad: un líder solo recibe nombres de quienes viajaron en sus unidades
  - la página calcula el top con las mismas solicitudes de cada vista, así que respeta empresa, unidad, "incluir estimado" y el mes o periodo
  - columnas: viajero (con "incl. estimado" si parte de su costo es estimado), unidad principal (+N si viajó por varias), viajes, costo y % del ejecutado de la vista
- **Menú 10** pasa a llamarse *Ver administradores y permisos especiales* y lista también quién ve la variación. **Menú 9** agrega una línea con quién la ve.

**Verificado:**
- `npm run verify`.
- Simulación del `Code.gs` completo con la copia de la base, comparada con #A77, 28 escenarios:
  - **cifras:** para los administradores, idénticas a #A77 salvo los pasajeros agregados (2026: 311 solicitudes; también 2025 y con filtros)
  - **pasajeros:**
    - ids opacos con nombre en todas las solicitudes (113 viajeros), con el mismo número de pasajeros que la hoja
    - ningún número de documento en la respuesta
    - la misma persona tiene el mismo id, con el nombre de su solicitud más reciente
  - **lista de Yurani**, con la tabla como quedará en MISC (encabezados en H1:I1 y la lista de unidades de David en K):
    - cada persona ve exactamente sus unidades, con las mismas cifras que un administrador
    - Mauricio y Alejandro ven todo
    - ningún líder recibe nombres de otras unidades
    - el menú 9 no da avisos
  - **top 10**, con la función real del HTML:
    - un viaje de $3.000.000 con 3 pasajeros suma $1.000.000 a cada uno
    - máximo 10 filas y, con el mismo costo, orden por nombre
    - con datos reales, repartir no crea ni pierde plata
    - el top de Simón es igual al de un administrador filtrado a POTENCIA (año y mes)
  - **variación:**
    - Yurani, Diego y David la reciben con los mismos datos que antes
    - Laura y apcompras ya no (antes sí), con un mensaje claro; Simón y Mauricio tampoco
    - la llamada directa a la función también rechaza
    - `canViewVariance` es correcto para las siete personas
    - Diego en la lista, pero sin rol de administrador, no la ve
    - la página decide por lo que dice el backend
  - **menús 9 y 10**
- 12 defectos introducidos a propósito (8 en `Code.gs` y 4 en la página), todos detectados.
- Chrome headless con la página real, 29 pasos con David, Laura y Simón:
  - el top de cada vista coincide con el cálculo esperado
  - la variación aparece solo a David; a los otros dos ni se les pide al servidor
  - el filtro de unidad cambia el top; sin el estimado desaparece la marca
  - el CSV trae los dos tops
  - sin errores de JavaScript
- **Regresión:** #A76 26 (ajustada para ignorar los pasajeros al comparar cifras entre usuarios), #A77 29, #A75 31, #A74 33, usuarios 19, posición 15, A2 20, C2 11, carga masiva 20.

**Despliegue:** solo Apps Script (`Code.gs` y `CostsDashboard.html`, los dos), junto con #A76 y #A77; la app React no cambia.
1. Pegar ambos archivos y guardar.
2. Llenar la tabla de MISC con la lista de Yurani y revisarla con el menú 9.
3. Crear la versión nueva del web app.

**Hallazgo aparte (corregido en #A79):**
- El campo de costos del modal de confirmación es `type="number"`: escribir `889.518` con punto de miles guarda 889,518 pesos.
- Hay 11 solicitudes así desde mayo (SOL-000178, 431, 440, 445, 467, 511, 512, 518, 522, 523, 533). En el top de Simón de septiembre aparecen viajeros con $890 y $604.
- Afecta el dashboard y el chequeo de presupuesto, que suman 889 pesos en vez de 889.518. El umbral de alto costo ($1.200.000) no se vio afectado: los 11 costos son menores de $1.000.000.
- Los correos no lo delatan porque muestran "$889.518".

## **#A79 — Costos escritos con punto de miles se guardaban con decimales (889.518 → 889,518 pesos)**
**Fecha:** 2026-09-14 · **Reportado por:** hallazgo de la verificación de #A78; David pidió corregirlo de inmediato ("ningún viaje puede costar 800 pesos") · **Estado:** Implementado, pendiente de desplegar Apps Script y correr el menú 11

**Síntoma:**
- En el top de viajeros de septiembre aparecían viajes de $890 y $604.
- La variación cotizado vs facturado de 2026 mostraba a SOL-000467 como "mayor sobrecosto", con +101.160 %.

**Causa raíz:**
- El modal "Confirmar costos" usaba `<input type="number">` y `Number(value)`. Escribir `889.518`, con el punto de miles que se usa en Colombia, guardaba 889,518 pesos.
- El backend guardaba cualquier número que le llegara.
- **Afectados desde mayo:** 11 solicitudes (SOL-000178, 431, 440, 445, 467, 511, 512, 518, 522, 523 y 533), 21 celdas en `COSTO_FINAL_TIQUETES`, `COSTO_FINAL_HOTEL` y `COSTO COTIZADO PARA VIAJE`.
- **Consecuencias:**
  - el dashboard y el chequeo de presupuesto contaban casi nada por esos viajes, y la variación se disparaba
  - los correos no lo delataban, porque mostraban "$889.518"
  - el umbral de $1.200.000 no se afectó: los 11 son menores de $1.000.000
- Además, el modal exigía un costo mayor que 0. Para un apartamento corporativo se escribía $1 (SOL-000310 y 378).

**Decisión de David:** ningún viaje cuesta unos cientos de pesos. Mínimo $10.000 por costo; 0 es válido cuando no hay costo.

**Cambio:**
- **Regla gemela** en `utils/money.ts` y `Code.gs`, comparada por `tools/check-cost-rules.cjs` dentro de `npm run verify`:
  - pesos enteros, con o sin puntos de miles (`889.518`, `889518`, `889,518`, `$ 1.234.567,50`); los centavos se redondean
  - un número con decimales se rechaza
  - 0 es válido; cualquier otro valor debe ser de al menos $10.000
- **Modal "Confirmar costos":**
  - campos de texto con el formato colombiano; bajo cada uno, "Se registrará: $ 889.518" o el error, y al salir el valor queda con puntos de miles
  - no deja confirmar un valor imposible; vacío pide el costo y explica que 0 es válido
  - la confirmación advierte "SIN COSTO" si el total es 0 y muestra las cifras con punto de miles
- **Backend:** `_authorizeStatusUpdate_` valida los costos que lleguen por `updateRequest`, en cualquier cambio de estado, y recalcula el cotizado como tiquetes + hotel. Si algo no es válido, no escribe nada y el mensaje explica cómo escribirlo.
- **Menú 11. Corregir costos mal digitados:**
  - multiplica por mil las celdas con hasta 3 decimales, solo si el resultado es un costo real y la fila cuadra (cotizado = tiquetes + hotel)
  - lo demás lo lista para revisar a mano, sin adivinar valores
  - vista previa y confirmación; nota en OBSERVACIONES de cada solicitud corregida; detalle en la pestaña "Reporte corrección costos"; repetirlo no cambia nada

**Para revisar a mano** (el menú no los toca): 8 celdas de 6 solicitudes con $1 u $11.
- SOL-000310 y 378: apartamento corporativo; el costo real es 0.
- SOL-000379: tiquetes en $1, con facturas por $1.800.590 y $1.698.492.
- SOL-000035: $1 en tiquetes en una solicitud de solo hospedaje.
- SOL-000002 y 109: anuladas; la 109 era de prueba.
- Hoy ninguna afecta el dashboard ni la variación.

**Verificado:**
- `npm run verify`, con el chequeo nuevo de costos: 38 casos, frontend y backend coinciden.
- Simulación del `Code.gs` completo, 20 escenarios:
  - **API:**
    - 889518 con un total que no cuadra se guarda y el cotizado es la suma
    - 889.518 desde una pestaña vieja se rechaza sin cambiar estado ni costos y sin correo
    - $889, $1 y un hotel de $5.000 se rechazan
    - un apartamento corporativo con 0 se acepta
    - el texto "1.234.567,50" se guarda bien
    - solo el total también se valida
    - un costo colado al publicar opciones se rechaza
    - saltar la aprobación con costos válidos sigue igual
  - **corrección con la copia real de la base:**
    - la vista previa encuentra exactamente las 11 solicitudes (21 celdas) y las 8 celdas para revisar, sin escribir
    - al corregir, todas cuadran (SOL-000512: 889518) y solo cambian esas 21 celdas y las OBSERVACIONES de esas 11
    - notas y reporte de 29 filas; repetirlo no cambia nada
    - en el dashboard de 2026 no queda ningún viaje entre $1 y $9.999; solo cambian los 4 corregidos de septiembre, multiplicados por mil
    - en la variación ya no hay cotizados irreales: SOL-000467 pasa de +101.160 % a +1,3 %
    - una fila que no cuadraría y un valor con decimales raros quedan sin tocar
    - menú 11 con "No", con "Sí" y ya corregido
- 9 defectos introducidos a propósito, todos detectados.
- Chrome headless con el modal real, 15 pasos:
  - "889.518" se lee como $889.518 y se envía 889518; "889518" queda "889.518" al salir del campo
  - "800" y "12a" muestran el error y no dejan confirmar; vacío pide el costo
  - $1.200.000 + $350.000,00 muestra la alerta de costo y envía los enteros
  - solo hospedaje en 0 advierte "SIN COSTO" y envía 0; con el hotel vacío pide el costo
- **Regresión:** #A78 28, #A77 29, #A76 26, #A75 31, #A74 33, usuarios 19, posición 15, A2 20, C2 11, carga masiva 20.

**Despliegue:**
1. **Push a `main`:** el modal nuevo sale con el frontend.
   - Con el backend anterior, los valores enteros se guardan igual que siempre.
   - Una pestaña con el modal viejo sigue funcionando con valores sin puntos; cuando el backend nuevo esté publicado, un valor con punto de miles se rechaza y el mensaje pide recargar.
2. **Apps Script:** pegar `Code.gs` (va junto con #A76–#A78) y guardar → recargar la hoja → **menú 11** (vista previa y confirmar) → crear la versión nueva del web app.
3. Las decisiones ya tomadas con los valores errados (aprobaciones, chequeo de presupuesto al confirmar) no se recalculan.

## **#A80 — Estadísticas de compra de tiquetes y hospedaje (reporte en Excel y pestaña en Métricas)**
**Fecha:** 2026-09-29 · **Reportado por:** David (pedido de su jefe: evaluar si otra agencia de viajes saldría más barata) · **Estado:** Desplegado el 2026-09-29: frontend en `main` (`9adfddf`) y versión nueva del web app publicada por David

**Pedido:**
- Con los datos de la base: cuántos tiquetes se compran al día y al mes y cuánto cuesta en promedio un tiquete, contando 2 tiquetes por ida y regreso y uno por pasajero. Lo mismo para el hospedaje.
- Sin datos de cada pasajero: totales, estadísticas y costo por solicitud, con gráficas y conclusiones, como base para calcular el ahorro de comprar con otra agencia.
- Primero un Excel para enviar; después, dejar las métricas útiles en la aplicación, visibles solo para los administradores, para no tener que armarlo a mano otra vez.

**Reporte en Excel** (export del 29-sep-2026, fuera del repo): `Reporte viajes - tiquetes y hospedaje (corte 28-sep-2026).xlsx`.
- 10 hojas: Resumen con conclusiones, Ahorro (escenarios), Por mes, Por día, Rutas, Hospedaje, Anticipación, Perfil de viajes, Datos (una fila por solicitud, sin nombres, cédulas, correos ni teléfonos) y Notas y método.
- Todo con fórmulas sobre la hoja Datos (10.855; 0 errores al recalcular). El periodo se puede cambiar. En Rutas y Hospedaje hay columnas amarillas para escribir los precios que cotice otra agencia y ver el ahorro anual.
- 147 cifras de las fórmulas comparadas con un cálculo independiente en Python: todas iguales.

**Reglas** (las mismas en el Excel y en la aplicación):
- Solo cuentan las solicitudes compradas: RESERVADO o PROCESADO. Una modificación aprobada anula la original, así que un viaje no se cuenta dos veces.
- **Tiquetes** = pasajeros × 2 si hay regreso (× 1 si no). Solo hospedaje = 0. Cada tramo de un multidestino es su propia solicitud. Coincide con la columna `Q TKT` en las 339 solicitudes que la tienen.
- **Noches-habitación** = noches × pasajeros (supuesto: una habitación por persona), solo con hotel pagado. Hotel pagado con 0 noches → noches según las fechas.
- **Costos** confirmados por el área de viajes. Los menores a $10.000 (marcadores de $1, #A79) no entran en los promedios.
- **Fecha de cada compra:** la fecha de compra del tiquete; si falta, la de la solicitud. **Anticipación** = ida − compra; negativa cuenta como sin dato.
- **Días hábiles:** lunes a viernes sin festivos de Colombia. En el backend se calculan para cualquier año (Pascua y Ley Emiliani), no con una lista fija.
- **Hotel en dos grupos:** estadías de 1 a 6 noches (88 % de los casos, $250.111 por noche) y de 7 o más (26 estadías, 57 % de las noches, $87.280 por noche). Un promedio único ($157.455) haría ver cara cualquier cotización.

**Cifras al 28-sep** (27-mar a 28-sep, 186 días, 122 hábiles):
- **Volumen:** 736 tiquetes (6,0 por día hábil, 120 al mes) en 398 viajes con vuelo, más 48 de solo hospedaje; 1.072 noches-habitación.
- **Precios:** tiquete nacional $391.056 (mediana $374.579); internacional $1.274.007.
- **Gasto:** $521,5 millones, unos $1.023 millones al año; cada 1 % de descuento vale cerca de $10,2 millones al año.
- **Comprar tarde:** un tiquete nacional comprado con 0 a 3 días cuesta 24 % más que con 8 días o más (Bogotá–Medellín: 35 %). El 62 % se compra con 7 días o menos. El área de viajes compra en promedio 2,0 días después de la solicitud: la anticipación se pierde antes de solicitar. Planear la mitad de esas compras ahorraría unos $24 millones al año, con cualquier agencia.
- **Cargos:** en la factura 1, lo pagado a Aviatur y/o IVA es el 34 % de lo pagado a la aerolínea u hotel. Mezcla IVA, tasas y la tarifa de servicio, así que hay que pedir el desglose.

**Cambio en la aplicación:**
- **Backend** (`Code.gs`): `getPurchaseStats(filters)`, solo administradores (`adminOnlyActions`).
  - Recibe un periodo por fecha de compra; sin fechas, toda la historia.
  - Devuelve solo agregados: totales, comprar tarde por rango de anticipación (tiquetes nacionales), por mes, 10 rutas, 10 ciudades de hotel, día de la semana y notas de calidad de datos.
  - Ni nombres, ni cédulas, ni correos.
- **Métricas** (`MetricsPanel.tsx`) pasa a tener dos pestañas: "Tiempos del flujo" (igual que antes) y **"Compras y costos"** (`PurchaseStatsPanel.tsx`):
  - periodo (todo, 30 o 90 días, este año o personalizado) y 8 tarjetas
  - tabla de comprar tarde con el sobrecosto y el ahorro estimado
  - meses, rutas y ciudades, cómo se viaja y las reglas al pie
  - botón **Descargar CSV** (separador `;`, coma decimal, BOM) con todas las tablas
  - si falla la carga, muestra el error y "Reintentar" (#A49)
- `tools/check-purchase-stats.cjs` en `npm run verify`: corre el `Code.gs` completo con una hoja sintética y compara con resultados calculados a mano, incluidos los festivos 2025-2027 y el permiso.

**Verificado:**
- `npm run verify`, con el chequeo nuevo.
- Simulación del `Code.gs` completo con el export del 29-sep, 136 verificaciones:
  - las cifras del endpoint son idénticas a las del Excel: totales, promedios, medianas, comprar tarde, 10 rutas, 10 ciudades, cada mes y cada día de la semana
  - filtro de julio igual a la fila de julio (22 días hábiles por el 20-jul); fechas invertidas → error claro; periodo sin compras → ceros
  - festivos 2025, 2026 y 2027 correctos, y las fechas se leen en la zona de Bogotá
  - un no administrador es rechazado
  - ningún nombre, cédula ni correo de la hoja en la respuesta
- 12 defectos introducidos a propósito, todos detectados por la simulación y por el chequeo del repo.
- Chrome headless con el panel real, 39 pasos en 4 escenarios:
  - las tarjetas y tablas muestran las cifras del Excel; el CSV trae las tablas con BOM y coma decimal
  - el filtro de 30 días envía las fechas; volver a la pestaña no recarga
  - con el backend anterior aparece un mensaje claro y la pestaña de tiempos sigue funcionando
  - un error de red se muestra y "Reintentar" carga los datos; sin compras aparece un aviso

**Despliegue** (los dos lados son independientes):
1. **Push a `main`:** aparece la pestaña. Mientras el backend no esté publicado dice "Esta sección estará disponible cuando se publique la nueva versión del servidor"; la de tiempos no cambia.
2. **Apps Script:** pegar `Code.gs`, guardar y crear la versión nueva del web app. Con el frontend anterior nadie llama la acción nueva.

## **#A81 — "Confirmar costos" muestra todo el detalle de la solicitud**
**Fecha:** 2026-10-02 · **Reportado por:** Laura (reunión del 1-oct: "abro para confirmar la misma solicitud de acá"); David lo comprometió ("Te lo quedo debiendo") y lo confirmó el 2-oct · **Estado:** Implementado, pendiente de push

**Síntoma:** el modal mostraba solo el número de solicitud y el texto de la selección. Para ver ruta, horas, pasajeros, hotel y opciones, Laura abría la misma solicitud en otra pestaña.

**Cambio:**
- El modal se ensancha y muestra el detalle completo a la izquierda (formulario a la derecha):
  - viaje y datos corporativos (OT incluida)
  - pasajeros con fecha de nacimiento y celular
  - preferencia de hospedaje y observaciones
  - las imágenes de las opciones
  - avisos de internacional y de fuera de política
- Las filas del panel no traen las opciones (#A60), así que el modal pide la solicitud completa con `getRequestById`. Mientras llega muestra lo que ya trae la fila. Si falla, muestra el error con "Reintentar"; el formulario sigue disponible porque solo escribe costos.
- Las secciones de solo lectura se movieron tal cual de `RequestDetail.tsx` a `components/RequestInfoSections.tsx`, que usan los dos.

**Verificado:**
- `npm run verify`.
- El detalle de la solicitud se dibuja **idéntico** antes y después del cambio, comparando el HTML en 4 casos: vuelo con opciones (administrador), solo hospedaje (administrador y usuario) e internacional. La única diferencia es la línea "Compra:" de #A82, en el caso con canal registrado.
- Chrome headless con el modal real:
  - el detalle se ve de inmediato y las 3 imágenes llegan después, con una sola consulta
  - la fecha de nacimiento y las observaciones aparecen
  - si la carga falla, se muestra el error y "Reintentar" la completa
  - el formulario sigue funcionando

**Despliegue:** solo frontend (push a `main`). Funciona con el backend actual.

## **#A82 — Aerolínea y canal de compra (Aviatur, directo u otra agencia)**
**Fecha:** 2026-10-02 · **Reportado por:** David (2-oct), a partir del pedido de Alejandro Gómez y de la reunión del 1-oct · **Estado:** Implementado, pendiente de push y de la versión nueva del web app

**Pedido:** registrar en una columna si cada compra fue por Aviatur o directo con la aerolínea, para saber cuánto se compra por fuera y comparar precios (ver `docs/plan-comparador-precios.md`).

**Cambio:**
- Dos columnas nuevas al final de la hoja: `AEROLINEA` y `CANAL DE COMPRA` (*Aviatur*, *Directo* u *Otra agencia*). Se leen por nombre.
- **Confirmar costos:** "Compra prevista" con aerolínea (lista o "Otra…") y canal. Obligatorios; solo hospedaje no pide aerolínea. Van en el mismo `updateRequest` que los costos.
  - `_authorizeStatusUpdate_` los valida antes de escribir nada.
  - `updateRequestStatus` los escribe sin poder romper el cambio de estado ni el correo de aprobación: un error de escritura solo queda en el registro.
- **Registrar reserva:** campos precargados con lo previsto, para cambiarlos si se compró por otro canal.
  - Obligatorios al registrar; al corregir, solo si se escribe alguno.
  - Se guardan con la acción nueva `setPurchaseInfo` (solo administradores) **antes** de registrar, y solo si cambiaron. Así no se tocan `registerReservation` ni `amendReservation`.
- El detalle de la solicitud muestra "Compra: LATAM · Directo con la aerolínea" (solo administradores). `mapRowToRequest` trae `purchaseAirline` y `purchaseChannel`.
- **Regla gemela** en `utils/purchase.ts` y `Code.gs`, comparada por `tools/check-purchase-info-rules.cjs` dentro de `npm run verify`:
  - el canal se reconoce sin importar tildes ni mayúsculas
  - aerolínea de hasta 40 caracteres, solo letras, números, espacios y `. & ' / -`; esto descarta fórmulas como `=…`
  - los nombres conocidos se guardan con su escritura oficial (latam → LATAM)

**Verificado:**
- `npm run verify`: 27 casos, frontend y backend coinciden.
- Simulación del `Code.gs` completo con la base del 29-sep:
  - `setPurchaseInfo` crea las columnas y guarda nombres oficiales; solo hospedaje sin aerolínea; valores inválidos no escriben
  - confirmar costos con canal inválido no cambia estado ni costos
  - confirmar con aerolínea y canal guarda todo y envía el correo de aprobación
  - un formulario anterior (sin estos campos) funciona igual y no crea columnas
  - si falla la escritura del canal, el estado cambia igual y sale el correo
  - un no administrador es rechazado
- Chrome headless (modal de costos y de reserva, 9 escenarios):
  - no deja confirmar ni registrar sin canal
  - "Otra…" con nombre libre; solo hospedaje sin aerolínea
  - envía los valores correctos y en el orden correcto (canal antes de registrar)
  - sin cambios no llama al servidor
  - con el servidor anterior registra igual y avisa que falta publicarlo
  - si falla guardar el canal, no registra
  - al corregir sin compra no llama al servidor

**Despliegue** (los dos lados son independientes):
- **Frontend nuevo con backend anterior:** confirmar costos funciona; el backend ignora los campos nuevos. En la reserva aparece la nota "falta publicar la nueva versión del servidor".
- **Backend nuevo con frontend anterior:** nada cambia.
- Pegar `Code.gs`, correr el **menú 12** (*Columnas de compra y resumen de facturas*: crea las columnas) y crear la versión nueva del web app.

## **#A83 — Facturas "Listas para cerrar" y "Facturas por revisar"**
**Fecha:** 2026-10-02 · **Reportado por:** Laura (1-oct, decisión acordada); reglas de David del 2-oct · **Estado:** Implementado, pendiente de pegar `Code.gs` y de la versión nueva del web app

**Pedido:**
- Saber qué solicitudes ya tienen facturas que suman lo cotizado, para cerrarlas.
- Avisar cuando no alcanzan, con la opción de omitir el aviso.
- Que facturar de más no genere error.

**No se cierran solas** (decisión de David, 2-oct: *"es más seguro"*). La primera versión de este cambio (commit `e5a01d5`) las cerraba con un disparador cada hora. Se cambió el mismo día, antes de pegar el backend: el sistema las muestra en una bandeja y el área de viajes las cierra con el cierre manual de siempre.

**Reglas** (decisiones de David y lo que se encontró en los datos):
- **Solo `RESERVADO` y solo con el viaje terminado.** Una solicitud `PROCESADO` ya no se puede modificar; cerrarla antes del viaje impediría pedir un cambio. En la base del 29-sep, 4 solicitudes ya cuadraban con el viaje sin terminar.
- **Lista para cerrar si facturado ≥ cotizado.** Facturar de más es lo normal (en la base, la mediana es 100 % y el percentil 90 es 125 %). Diferencias menores a **$1.000** cuentan como redondeo: había casos de $1, $360, $422 y $481.
  - David mencionó primero un 10 % de tolerancia y luego precisó: "si es menor a lo cotizado debería saltar una alerta". Se aplicó esa precisión.
- **Facturado** = la suma del dashboard de costos (`_csComputeRowExecuted_`) más las facturas 2 a 6 que la configuración no incluya (la de fábrica solo tiene 1 a 3). **Cotizado** = `COSTO COTIZADO PARA VIAJE`, o tiquetes + hotel si está vacío. Costo 0 sin facturas (apartamento corporativo) también queda lista.
- **También exige los PDF** (decisión de David del 2-oct, tras revisar los datos): al menos un PDF de factura subido por el sistema por cada factura escrita. Los de la reserva no cuentan. Es la misma regla con que avisa el cierre manual, y es necesaria porque con la solicitud `PROCESADO` la ventana de soportes queda solo para ver: si se cerrara sin el PDF, ya no se podría subir desde la app. En la base del 29-sep, 33 de las 48 solicitudes que cuadraban en montos tenían menos PDF que facturas escritas.
- **Por revisar:** facturado menor, sin facturas o sin sus PDF, con el viaje terminado hace **7 días o más**. Antes, las facturas pueden estar en camino. Cada fila dice el motivo: "faltan facturas" (con el monto que falta) o "Faltan PDF (1 de 2)".
- **Omitir aviso** escribe quién, cuándo y cuánto faltaba en la columna nueva `AVISO FACTURAS OMITIDO`. Si después se completan las facturas y sus PDF, la solicitud pasa a "Listas para cerrar". Borrar la celda vuelve a mostrar el aviso.

**Cambio:**
- **Backend:**
  - `_invoiceReviewScan_` (lee la hoja una vez, no escribe nada)
  - acciones `getInvoiceReview` y `dismissInvoiceAlert` (solo administradores)
  - no hay disparador ni función que cierre. `cierreAutomaticoPorFacturas` quedó solo para borrar el disparador de la primera versión si alguien alcanzó a activarlo: se borra en su siguiente ejecución sin cerrar nada.
  - no envía correos
- **Menú 12. Columnas de compra y resumen de facturas:** crea las tres columnas nuevas de #A82 y #A83 y muestra cuántas solicitudes hay en cada lista. No cierra nada.
- **Panel del analista** (`InvoiceReviewPanel.tsx`): barra "✅ Listas para cerrar: N · 🧾 Facturas por revisar: M".
  - **Listas para cerrar:** cotizado, facturado, PDF subidos y el botón *Cerrar*. Usa el cierre manual de siempre (`closeRequest`, con su confirmación y el reporte de soportes); la confirmación agrega el resumen "Facturado $X de $Y cotizado; N PDF de M facturas".
  - **Por revisar:** cotizado, facturado, lo que falta (monto o PDF) y los botones *Subir PDF* (abre los soportes), *Cerrar* (aunque falten) y *Omitir aviso*.
  - Se consulta al abrir el panel y con "Actualizar", no con el sondeo de 30 s. Si una solicitud se cierra, sale de su lista sin otra consulta.
  - Con el servidor anterior no se muestra; si falla, muestra el error con "Reintentar" (#A49).
- `tools/check-invoice-review.cjs` en `npm run verify`: hoja sintética con los casos límite.

**Con la base del 29-sep:** **15** listas para cerrar; **85** por revisar (54 por facturas faltantes y 31 solo por PDF faltantes) y **45** en espera (viaje sin terminar o menos de 7 días).

**Verificado:**
- `npm run verify`.
- Simulación del `Code.gs` completo con la base del 29-sep, 62 verificaciones:
  - las listas, los motivos y el conteo de facturas y PDF coinciden con un cálculo independiente en Python: 15 / 85 (31 por PDF) / 45
  - **nada se cierra solo:** revisar, el panel y el menú 12 no cambian ningún estado, no toman el bloqueo ni envían correos
  - las 15 se cierran con el botón (cierre manual) **sin** la advertencia de facturas incompletas; el cierre solo cambia el estado y genera un reporte por solicitud; sin correos; un tomar/soltar de bloqueo por cierre; después la bandeja queda vacía
  - las 4 que cuadran con el viaje sin terminar siguen `RESERVADO`
  - el disparador de la primera versión se borra solo, deja los demás disparadores y no cierra nada
  - subir el PDF que faltaba pasa la solicitud a "Listas para cerrar" y sigue `RESERVADO`; los PDF de la reserva no cuentan; un `SOPORTES (JSON)` ilegible cuenta 0 PDF
  - la factura 4 completa un total
  - omitir aviso: nota correcta, sale de la lista y pasa a "Listas para cerrar" si después se completa
  - permisos; ninguna acción crea disparadores
  - el menú 12 crea las 3 columnas una sola vez y muestra las cifras
- 18 defectos introducidos a propósito (entre ellos "revisar cierra solo", "el menú 12 cierra", "acepta un PDF de menos" y "el disparador viejo borra todos"), todos detectados por la simulación; los 15 de la revisión también por el chequeo del repo.
- Chrome headless con el panel real, 6 escenarios:
  - las dos cifras en la barra; no menciona cierre automático
  - *Cerrar* en una lista para cerrar usa el cierre normal con el resumen de facturas y no llama al servidor por su cuenta
  - "Faltan PDF (1 de 2)", *Subir PDF*, omitir, abrir y cerrar una por revisar
  - un cierre por sondeo quita la fila de su lista sin otra consulta
  - con solo listas para cerrar se muestra; con el servidor anterior o sin pendientes no se muestra
  - con un backend de la primera versión (trae el estado del disparador) se ve igual
  - un error se muestra con "Reintentar"

**Despliegue:**
1. Push a `main`: la barra aparece cuando el backend esté publicado; antes no se muestra.
2. Apps Script: pegar `Code.gs`, guardar, recargar la hoja, correr el **menú 12** (crea las columnas; no cierra nada) y crear la versión nueva del web app.
3. Si alguien alcanzó a correr el menú 12 de la primera versión: las solicitudes que cerró quedan con la nota `[CIERRE AUTOMÁTICO …]` (cumplían la condición) y su disparador se borra solo en la hora siguiente.
4. Rollback: versión anterior del web app.

## **#A84 — Rastreo de precios de tiquetes (estudio de 2 semanas)**
**Fecha:** 2026-10-07 · **Reportado por:** Alejandro Gómez (estudio de sobrecosto); diseño de David del 7-oct · **Estado:** Implementado, pendiente de pegar `Code.gs` y `CostsDashboard.html`, crear la versión nueva del web app e instalar el proyecto aparte

**Pedido:**
- Durante unas dos semanas, comparar en tiempo real el precio al que se compra con la opción más económica del mercado, para saber si hay ahorro posible.
- Que no lo vea Laura ni cambie la operación: un sistema aparte.
- Mostrarlo en el dashboard de costos, en una sección solo para administradores, como la variación cotizado vs facturado.

**Diseño** (decisiones de David y lo que se acordó):
- **Proyecto de Apps Script aparte** (`tools/comparador-precios/apps-script/`). La plataforma no tiene permiso para salir a internet (#A62): dárselo obligaría a reautorizarla, con riesgo para los recordatorios y la copia diaria. El proyecto aparte:
  - usa el mismo núcleo de la prueba (`comparador.cjs`, copiado tal cual como `Nucleo.gs`) y la clave de SerpApi en sus propias propiedades;
  - pide solo tres permisos: hojas de cálculo, conexión externa y disparadores;
  - se apaga con `desactivarRastreo`.
- **Datos en la misma base, en dos pestañas ocultas** (`COMPARATIVO PRECIOS`, una fila por búsqueda, y `COMPARATIVO ESTADO`).
  - El espacio no es problema: unas 130 filas al mes frente al límite de 10 millones de celdas de Sheets.
  - El proyecto aparte **solo lee** la hoja de solicitudes y **solo escribe** sus pestañas, que llevan un aviso si alguien intenta editarlas.
  - Así entran en la copia diaria y el dashboard las lee sin permisos nuevos.
- **Dos momentos por solicitud de vuelo**, una búsqueda en cada uno, cada 15 minutos:
  - **Al comprar** (lo que pidió David): `APROBADO`, o `RESERVADO` hace menos de 6 horas. Muestra cuánto costaría la opción más barata cuando Laura compra.
  - **Al cotizar**: `PENDIENTE_APROBACION` con los costos confirmados desde el inicio del estudio. Es la única comparación justa de la cotización de Aviatur, porque se hace en el mismo momento. Se agregó porque cuesta una búsqueda más y responde la pregunta original de Alejandro.
  - Nunca hospedaje, viajes ya salidos ni otros estados.
- **Referencia del mercado:** el más barato saliendo ±2 h de la «Hora Requerida de Vuelo» (sin hora, el más barato del día), para todos los pasajeros (comprobado el 6-oct: con 2 pasajeros el precio es el total del grupo). También guarda el más barato de la aerolínea que registró Laura (#A82), con los nombres normalizados («Copa Airlines» = «COPA»).
- **Cupo:**
  - no busca si a la cuenta le quedan menos de 15 búsquedas;
  - máximo 40 consultas al día y 8 búsquedas por pasada;
  - un error transitorio no deja fila y se reintenta;
  - los vendedores (si Aviatur vende el vuelo) están apagados por defecto porque gastan 1 o 2 consultas más.
- **Duración:** `activarRastreo` fija el inicio hoy y el fin en 14 días; después no busca.
- **Quién lo ve:** las mismas personas que la variación (`COSTS_VARIANCE_ALLOWED`: Yurani, Diego y David). Laura no. Solo agregados y datos de la solicitud: sin nombres, cédulas ni correos.

**Cambio:**
- **Proyecto aparte** `Rastreo.gs` + `appsscript.json`:
  - `rastrearPrecios` (disparador), `probarConfiguracion` (no gasta búsquedas), `activarRastreo`, `desactivarRastreo`;
  - guía de instalación paso a paso en su `README.md`.
- **`server/Code.gs`** (solo lectura, sin `UrlFetchApp`):
  - `getPriceTracking` y su envoltura `costsDashboard_getPriceTracking`;
  - permiso en `dispatch` y en la función;
  - `canViewPriceTracking` en `meta.access` del dashboard.
- **`server/CostsDashboard.html`:** sección **🔎 Comparador de precios de tiquetes**:
  - estado del rastreo, con aviso si no ha corrido en 45 minutos;
  - cotizado, mercado y ahorro posible;
  - resumen al cotizar, al comprar, por misma aerolínea y por canal;
  - detalle por solicitud con filtro (por comprar, esperando aprobación, compradas) y CSV.
- `tools/check-price-tracking.cjs` en `npm run verify`; `check-gas-syntax` revisa también la carpeta del proyecto aparte.
- El comando local (`buscar.cjs`) guarda también las respuestas de regreso y vendedores de `--vendedores`.

**Verificado:**
- `npm run verify`.
- `tools/check-price-tracking.cjs`, 47 comprobaciones: corre `Rastreo.gs` y `Code.gs` juntos sobre una hoja simulada y un SerpApi simulado, y lo que escribe uno lo lee el otro.
  - qué busca y cuándo, con prioridad a la compra y a la ida más próxima;
  - la hoja de solicitudes queda idéntica y la clave nunca llega a la hoja ni al registro de ejecuciones;
  - reserva, tope diario, tope por pasada, 401, 429, sin resultados, ciudad sin aeropuerto y reintento de errores transitorios;
  - vendedores solo en el momento configurado; disparador sin duplicar; fechas y horas guardadas como texto;
  - en el dashboard: Laura y otros usuarios no lo ven (en `dispatch` y en la función), sin datos personales, sin escrituras, cuentas correctas y, con los dos momentos, manda el de la compra.
- 23 defectos introducidos a propósito en `Rastreo.gs` y `Code.gs`: 22 detectados. El que no se detecta es la segunda capa de limpieza de la clave en DETALLE: con la primera activa, la clave no puede llegar ahí.
- **Revisión de seguridad:** los errores de red de `UrlFetchApp` traen la URL consultada, y esa URL lleva la clave de SerpApi. Antes de escribirlos en la hoja o en el registro se quitan las direcciones y la clave (`rpLimpio_`). El CSV del dashboard antepone `'` a los valores que Excel leería como fórmula.
- Chrome sin ventana con el dashboard real y datos generados por `Code.gs`: la sección completa, y los estados sin instalar, con error del servidor, sin permiso y sin correr en 45 minutos.
- **No verificado aquí:** el proyecto aparte dentro de Apps Script real (`openById`, disparador, ocultar y proteger la pestaña, `UrlFetchApp`). SerpApi sí se probó el 6-oct con el mismo núcleo. El paso 5 de la guía (`probarConfiguracion`) lo comprueba sin gastar búsquedas.

**Despliegue** (independiente del frontend de la app: no cambia nada en React):
1. Apps Script de la plataforma: pegar `Code.gs` y `CostsDashboard.html`, guardar y crear la versión nueva del web app. Sin el proyecto aparte, la sección dice que el rastreo no está activo.
2. Proyecto aparte: seguir `tools/comparador-precios/apps-script/README.md` (crear, pegar, propiedades, `probarConfiguracion`, `activarRastreo`).
3. Combinaciones:
   - backend anterior con el HTML nuevo: la sección no aparece;
   - backend nuevo con el HTML anterior: nada visible;
   - proyecto aparte activo con la plataforma anterior: escribe sus pestañas y nadie las muestra.
4. Rollback: `desactivarRastreo` y la versión anterior del web app. Las pestañas se pueden borrar; nada de la plataforma depende de ellas.

## **#A85 — Aerolínea distinta para el regreso; comparador de precios más fácil de leer**
**Fecha:** 2026-10-07 · **Reportado por:** Laura (6-oct, regreso con otra aerolínea) y David (7-oct, «costo mercado no es muy claro») · **Estado:** Implementado, pendiente de pegar `Code.gs` y `CostsDashboard.html`, crear la versión nueva del web app y hacer push

**Pedido 1 (Laura):** en "Compra prevista" se debería poder poner dos aerolíneas, una de ida y otra de regreso: a veces se compra LATAM de ida y Avianca de regreso.

**Pedido 2 (David):** en la sección del comparador de precios no se entendía qué era "Mercado". Pidió que fuera lo más fácil posible de leer.

**Cambio 1: aerolínea del regreso:**
- Columna nueva al final de la hoja, `AEROLINEA REGRESO`, leída por nombre. Solo se llena si el regreso es con **otra** aerolínea; vacía = la misma de ida o viaje solo de ida. `AEROLINEA` sigue siendo la de ida (o la de todo el viaje), así que las sumas por aerolínea y el rastreo de precios no cambian.
- **Confirmar costos y Registrar reserva:** casilla *"El regreso es con otra aerolínea"* debajo de la aerolínea. Al marcarla aparece *"Aerolínea del regreso *"* al lado (lista o "Otra…") y la primera pasa a llamarse *"Aerolínea de ida"*.
  - Solo en viajes con fecha de regreso.
  - Con la casilla marcada, la aerolínea del regreso es obligatoria.
  - Al desmarcarla se borra lo elegido.
- El detalle (solo administradores) muestra *"Compra: LATAM (ida) y Avianca (regreso) · Aviatur"*. El dashboard del comparador también.
- **Regla gemela** (`utils/purchase.ts` ↔ `Code.gs`, `_normalizePurchaseInfo_` con un 4.º argumento y `_purchaseAirlineName_`):
  - mismas reglas de escritura que la de ida;
  - los mensajes dicen *"del regreso"*;
  - igual a la de ida (sin importar tildes ni mayúsculas) se guarda vacía;
  - solo hospedaje la ignora.
- **La clave presente activa la regla** (patrón #A70):
  - `updateRequest` (`purchaseReturnAirline`) y `setPurchaseInfo` (`returnAirline`) solo tocan la columna si la clave viene. Una pestaña con la app anterior no la borra ni crea la columna.
  - El servidor deja vacío el regreso de un viaje sin fecha de regreso.
  - `mapRowToRequest` siempre manda `purchaseReturnAirline`: con eso la app sabe que el servidor ya lo guarda. Con un servidor anterior la casilla no aparece.
- El menú *12* también crea la columna.

**Cambio 2: comparador de precios en lenguaje simple** (`CostsDashboard.html`; los datos no cambian):
- **"Mercado" pasa a ser "Más barato en Google"** en todas partes, incluido el CSV.
- **Frase de resumen arriba**, por ejemplo: *"En 2 viajes comparados, lo cotizado suma $1.521.046 y lo más barato en Google Flights sumaba $665.644. Lo cotizado fue $855.402 más caro (129 % más). Google tenía un precio más bajo en 2 de 2."* Debajo, la advertencia de equipaje y tarifa.
- **"¿Cómo se lee?"** (abierto, se puede plegar), un renglón por término: cotizado, más barato en Google, misma aerolínea, diferencia, cuándo se busca y la advertencia.
- **Diferencia en palabras:**
  - *"$431.444 más caro"* en rojo, *"$35.300 más barato"* en verde, *"Igual"* si es menos de $1.000;
  - debajo, *"cotizado 111 % más que Google"*.
- **Resumen** con filas en palabras (*Al cotizar*, *Al aprobarse*, *Con la misma aerolínea*, *Comprado por Aviatur*…). Una fila sin datos dice por qué: *"se llena con los costos que se confirmen desde el inicio del estudio"*.
- **Tabla viaje por viaje**, de 11 a 6 columnas:
  - la solicitud con su estado;
  - el viaje (fechas y pasajeros);
  - el cotizado (con aerolínea y canal);
  - el más barato en Google (aerolínea, hora de salida y cuándo se buscó);
  - la misma aerolínea;
  - la diferencia.
- **Estado del rastreo en palabras:** *"✅ Funcionando · revisa cada 15 minutos · última revisión hace 4 min · … · quedan 212 este mes"*.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-purchase-info-rules.cjs`:
  - 43 casos de la regla gemela (16 con aerolínea de regreso) y 8 de la casilla del formulario.
  - 17 comprobaciones con el `Code.gs` completo sobre una hoja simulada, con el recorrido real: `_authorizeStatusUpdate_` → `updateRequestStatus`, y `setPurchaseInfo`. Confirmar y registrar con regreso distinto. La app anterior no borra el regreso ni crea la columna. Solo ida y solo hospedaje no lo guardan. Igual a la ida queda vacío. Un regreso inválido da un error claro y no escribe nada. La solicitud que recibe la app lo trae.
  - 11 defectos introducidos a propósito en el frontend y el backend: los 11 detectados.
- `tools/check-price-tracking.cjs`: el dashboard recibe la aerolínea del regreso.
- Chrome sin ventana:
  - el componente en 5 estados, a ancho de celular y de modal;
  - clic en la casilla: aparece el campo, guarda *LATAM (ida) y …*, y al desmarcar lo borra;
  - el dashboard con 5 viajes de prueba y con los 2 reales del 7-oct, en escritorio y celular.

**Despliegue:**
- **Frontend nuevo con backend anterior:** todo igual que hoy. La casilla no aparece porque el servidor no manda `purchaseReturnAirline`.
- **Backend nuevo con frontend anterior:** todo igual que hoy. La app anterior no manda la clave y no se toca la columna.
- Orden recomendado: pegar `Code.gs` y `CostsDashboard.html`, guardar y crear la versión nueva del web app; luego push del frontend. El menú *12* crea la columna (si no, se crea sola la primera vez que se usa).
- **Rollback:** revert del commit (frontend) y versión anterior del web app. La columna puede quedarse; nada depende de ella.

## **#A86 — Comparador de precios: cada tramo por separado y detalle de cada viaje**
**Fecha:** 2026-10-07 · **Reportado por:** David (7-oct, al revisar SOL-000629 en el dashboard) · **Estado:** Implementado, pendiente de pegar `Code.gs`, `CostsDashboard.html` y `Rastreo.gs`

**Síntoma:** en un viaje de ida y regreso, el comparador mostraba un solo precio (p. ej. SOL-000629: "$387.784, Wingo 06:32") que no se encontraba igual en la página de Wingo ni de Avianca. No se sabía si era un tramo o los dos, ni a qué hora era el regreso. David pidió poder tocar un viaje y ver:
- lo que registró el área de viajes y con qué aerolínea;
- las horas que pidió el viajero;
- todos los vuelos que mostró Google;
- el precio de la ida y el del regreso por separado, porque a veces se compran con aerolíneas distintas (#A85).

**Causa raíz:** el rastreo (#A84) hacía una sola búsqueda de ida y vuelta. En ese modo, Google Flights da por cada vuelo de ida el precio total del viaje redondo con el regreso más barato que le combina, sin importar la hora del regreso. Ese total no existe como tal en la página de ninguna aerolínea, y la hora pedida para el regreso nunca se usaba.

**Cambio:**
- **Rastreo (`Rastreo.gs`, proyecto aparte; el núcleo no cambia):**
  - **Un tramo por consulta**, como se compra: la ida con «Hora Requerida de Vuelo - Ida» y el regreso con la «- Vuelta», cada uno con su aerolínea registrada (la del regreso si es otra, #A85).
  - Por tramo guarda el más barato del día, el más barato a ±2 h y el de la aerolínea registrada, el rango normal de Google y hasta 60 vuelos (aerolínea, número, salida, llegada, escalas, duración, precio) en la columna nueva `TRAMOS`.
  - **El viaje = suma de los tramos** (`REFERENCIA`). `REFERENCIA A LA HORA` dice si los dos tramos tenían vuelos a la hora pedida (`SI`), solo uno (`PARCIAL`) o ninguno.
  - **Internacional de ida y vuelta:** también busca el tiquete redondo (`IDA Y VUELTA JUNTOS`) y la referencia es el menor. Comprar dos tiquetes de solo ida al exterior suele costar mucho más, y la comparación saldría a favor de la cotización sin razón.
  - Vendedores (opcional, apagado): por tramo.
  - Las columnas nuevas van al final; una pestaña de la versión anterior las recibe en la siguiente pasada.
  - Las búsquedas del formato anterior no cuentan como hechas: si la solicitud sigue en su momento, se busca otra vez por tramos (una sola vez).
  - Cupo: una consulta por tramo (ida y regreso = 2, internacional = 3). El tope diario y la reserva cuentan las consultas que va a gastar la búsqueda antes de empezarla.
- **`Code.gs`:**
  - `_ptSnapshot_` lee los dos formatos.
  - `getPriceTracking` trae los tramos sin la lista de vuelos (para que el dashboard cargue rápido) y las horas pedidas.
  - **Nueva** `getPriceTrackingDetail` (y `costsDashboard_getPriceTrackingDetail`): un viaje con todo. Mismas personas que la variación, revisado en `dispatch` y en la función. Sin datos de pasajeros ni del solicitante.
  - **Quién confirmó los costos:** al confirmar por la API se guarda `costConfirmedBy: {email, at}` en `EVENTOS_JSON`, la primera vez, como `costConfirmed`. El detalle muestra el nombre de `USUARIOS`. Las solicitudes anteriores dicen "el área de viajes".
- **`CostsDashboard.html`:**
  - Tocar un viaje abre su detalle. Se carga al abrirlo y queda en memoria.
  - *Lo que registró el área de viajes*: costo total de tiquetes, por persona, aerolínea(s), canal, quién y cuándo. Aclara que la plataforma guarda el total, no cada tramo.
  - *Lo que pidió el viajero*: ruta, fechas, horas preferidas y pasajeros.
  - *El viaje armado con lo que mostraba Google*: ida + regreso a la hora pedida, en el día y con la aerolínea registrada, y el tiquete redondo si es internacional, cada uno frente a lo cotizado; resalta el que usa el comparador.
  - Por cada tramo, todos los vuelos ordenados por hora de salida. Se resaltan en azul los de ±2 h y se marcan con etiquetas el más barato a la hora, el del día y la aerolínea registrada. Con varios pasajeros, también el precio por persona.
  - Si hay búsqueda al cotizar y al aprobarse, se cambia entre ellas.
  - Las búsquedas del formato anterior llevan una nota que explica el precio junto.
  - En la tabla, la celda de Google muestra la ida y el regreso por separado. El CSV agrega las horas pedidas, cómo se comparó y el precio, la aerolínea y la salida de cada tramo.
  - En celular, el detalle queda del ancho de la pantalla.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-price-tracking.cjs`: corre `Rastreo.gs` y `Code.gs` juntos sobre una hoja simulada.
  - Una consulta de solo ida por tramo, con su fecha y su hora. Los vuelos de cada tramo, ordenados por hora.
  - Sumas por tramo: a la hora, del día, parcial y misma aerolínea mezclando hora y día. Regreso con otra aerolínea.
  - Internacional: el redondo manda cuando es más barato y no cuando es más caro.
  - Tope diario sin pasarse. Columnas nuevas en una pestaña vieja. Las búsquedas viejas se repiten solo si siguen en su momento, y el dashboard lee los dos formatos.
  - Detalle: permisos (Laura no lo ve, ni en `dispatch` ni en la función), contenido, nombre de quien confirmó, sin datos de pasajeros, sin escrituras.
  - Los valores esperados se calcularon a mano con los vuelos de ejemplo.
- `tools/check-purchase-info-rules.cjs`: confirmar costos por `dispatch` guarda quién confirmó, y una segunda confirmación no lo cambia.
- 13 defectos introducidos a propósito en `Rastreo.gs` y `Code.gs`: los 13 detectados.
- Chrome sin ventana, con datos generados por el mismo `Rastreo.gs` y `Code.gs` (respuesta de Google simulada por ruta):
  - detalle de un viaje nacional, de uno de 2 pasajeros con LATAM de ida y Avianca de regreso y de uno internacional;
  - en escritorio y en celular.
- **No verificado aquí:** contra SerpApi real. Los parámetros de solo ida son los mismos que ya usaba la prueba del 6-oct (`--solo-ida`).

**Despliegue** (cualquier orden funciona):
- **`Rastreo.gs` nuevo con la plataforma anterior:** el dashboard anterior suma bien. Lee `MAS BARATO`/`MAS BARATO CERCA HORA`, que ahora son la suma de los tramos, y no muestra el detalle.
- **Plataforma nueva con `Rastreo.gs` anterior:** el dashboard muestra las búsquedas viejas con la nota del precio junto.
- Pasos:
  1. Plataforma: pegar `Code.gs` y `CostsDashboard.html` y crear la versión nueva del web app.
  2. Proyecto aparte: pegar `Rastreo.gs` (ver "Actualizar el código" en su README). No requiere permisos nuevos ni volver a activar.
  3. En la siguiente pasada se vuelven a buscar por tramos las solicitudes aún por comprar: unas 4 consultas con las 2 de hoy.
- **Rollback:** pegar el `Rastreo.gs` anterior. Cuenta las filas nuevas como hechas y no repite búsquedas; el `Code.gs` anterior las lee como sumas.

## **#A87 — Comparador: enlace para ir a comprar y lo facturado junto al cotizado**
**Fecha:** 2026-10-07 · **Reportado por:** David y Juan Camilo Pineda (reunión "Revisión Tiquetes/Cotizaciones Compras" del 7-oct) · **Estado:** Implementado, pendiente de pegar `Code.gs`, `CostsDashboard.html` y `Rastreo.gs`

**Pedido** (de la transcripción):
- 05:40, sobre comprar desde el comparador: *"podría ser que deje un hipervínculo y lo bote acá"*. Hoy, para ver un vuelo, hay que ir a Google Flights y buscarlo a mano.
- 09:41, ante la pregunta de si la diferencia ya es lo comprado: *"aquí se ponen dos precios… el cotizado… me falta hacerle el ajuste para que muestre el precio ya comprado como al ladito"*. El cotizado es el primer precio que Laura consulta en Aviatur; falta lo que de verdad se pagó.
- 05:02: Satena y Clic no publican en Google Flights.

**Cambio:**
- **Enlace para comprar:**
  - `Rastreo.gs` guarda en cada tramo la dirección de la misma búsqueda en Google Flights (`search_metadata.google_flights_url` de SerpApi; se comprobó en una respuesta real del 6-oct que no lleva la clave). Solo se acepta una dirección de `https://www.google.com/travel/flights?` sin `api_key` ni la clave; `Code.gs` lo vuelve a revisar antes de mandarla al navegador.
  - El detalle muestra *"Ver estos vuelos en Google Flights y comprar ↗"* en cada tramo y *"Para comprar: Ida · Regreso en Google Flights"* bajo el viaje armado. En Google Flights cada vuelo lleva a la página de la aerolínea o de la agencia.
  - Si un tramo no tiene la dirección guardada (búsquedas anteriores a esta versión), el enlace es una búsqueda equivalente armada con la ruta y la fecha.
- **Lo facturado (ya comprado):**
  - Columna *Facturado* junto a *Cotizado*: la suma de las facturas, con las mismas reglas que la variación cotizado vs facturado y las facturas por cerrar (`_invoiceTotalsForClose_`). Si no hay facturas, dice *"sin facturas aún"*; las facturas se suben después del viaje.
  - La factura no separa tiquetes y hotel: si se cotizó hotel, lo facturado lo incluye, se marca *"incluye el hotel"* y **no se compara con Google**.
  - Resumen: fila *"Lo facturado (ya comprado)"* frente a Google, solo viajes sin hotel.
  - Detalle: lo facturado en *"Lo que registró el área de viajes"* y, si se puede comparar, *"Lo facturado frente a Google"*.
  - CSV: facturado, número de facturas, si incluye hotel y la diferencia con Google.
- Satena y Clic: la explicación lo dice, y *Misma aerolínea* muestra *"no publica en Google Flights"* cuando se compró con ellas.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-price-tracking.cjs`:
  - cada tramo guarda su enlace y llega al detalle;
  - un enlace con la clave o que no es de Google Flights no se guarda ni llega al navegador (incluido un `javascript:` y uno con `"><script>`);
  - lo facturado sin hotel se compara con Google y con hotel no; el resumen y el detalle lo traen.
- 3 defectos introducidos a propósito, los 3 detectados.
- Chrome sin ventana: la columna, el resumen, la línea de lo facturado y los enlaces.
- **No verificado:** que la búsqueda equivalente de las búsquedas viejas (`?q=Flights from … to … on …`) abra la búsqueda exacta en Google Flights. Las búsquedas nuevas usan la dirección que da Google, que sí es exacta.

**Despliegue:** igual que #A86 (`Code.gs` + `CostsDashboard.html` en la plataforma y `Rastreo.gs` en el proyecto aparte; cualquier orden). Sin cambios en la app React.

## **#A88 — Comparador: solo vuelos directos**
**Fecha:** 2026-10-07 · **Reportado por:** David (al revisar #A87) · **Estado:** Implementado, pendiente de pegar `Code.gs`, `CostsDashboard.html` y `Rastreo.gs`

**Pedido:** a los viajeros no se les compran vuelos con escala: *"en el 99 % de los casos se va a escoger un vuelo directo"*. El comparador debe preferir los directos y mostrarlos primero, y después los de escala.

**Causa:** hasta #A87, lo más barato a la hora, del día y con la aerolínea registrada se calculaba con todos los vuelos. Un vuelo con escala más barato, que nunca se compraría, podía quedar como referencia e inflar la diferencia.

**Cambio:**
- **`Rastreo.gs` (formato 3):** si un tramo tiene vuelos directos, solo esos cuentan para lo más barato a la hora, del día, la misma aerolínea y la referencia del viaje; si ese día no hay directos, cuentan los de escala.
  - La lista de vuelos guarda primero los que cuentan y después los demás. Cada tramo marca si hubo directos (`dir`).
  - El tiquete redondo internacional sigue la misma regla.
  - Las búsquedas de formatos anteriores (1 y 2) se repiten una vez si la solicitud sigue en su momento.
- **`Code.gs`:** `directOnly` en cada tramo.
- **`CostsDashboard.html`:**
  - en cada tramo, primero los directos y después una fila *"Con escala: no cuentan para comparar porque hay vuelos directos"*, con esos vuelos en gris;
  - si no había directos, lo dice;
  - la explicación y el viaje armado dicen *"directo"*.
- Aclaración de David: el enlace a Google Flights y lo facturado (#A87) están **solo en el dashboard de costos** (sección restringida), no en la app. #A87 y #A88 no tocan ningún archivo de la app React.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-price-tracking.cjs`:
  - un vuelo con escala a $100.000 no le gana a los directos;
  - una ruta sin directos usa los de escala;
  - misma aerolínea sin el vuelo con escala (Avianca a las 05:00: $612.400 directo en vez de $540.100 con escala);
  - los directos van primero en la lista;
  - las búsquedas del formato 2 se repiten una vez.
- 4 defectos introducidos a propósito, los 4 detectados.
- Chrome sin ventana con vuelos de escala más baratos en los datos: la referencia sigue siendo el directo y los de escala aparecen al final, en gris y con la nota.

**Despliegue:** igual que #A86 y #A87. Si ya se había pegado el `Rastreo.gs` de #A86, las solicitudes que siguen por comprar se buscan una vez más (unas 2 consultas cada una).

## **#A89 — Dashboard de costos: carga en paralelo y respuestas en caché (velocidad)**
**Fecha:** 2026-10-08 · **Reportado por:** David (el comparador tardaba de 30 a 40 s en aparecer; *"si el dashboard no es rápido y no es fácil de consultar, nadie lo va a utilizar"*) · **Estado:** Implementado, pendiente de pegar `Code.gs` y `CostsDashboard.html`

**Síntoma:** el comparador de precios tardaba de 30 a 40 s en aparecer.

**Causa raíz:**
- **Llamadas en cadena.** La variación y el comparador se pedían **solo cuando llegaban** los datos generales, y los tiempos se sumaban, cada uno con su arranque de Apps Script.
- **Todo se recalculaba en cada carga.** `getData` lee la hoja completa, calcula un MD5 por solicitud y **lee y reescribe un archivo de caché en Drive** de cientos de KB, con candado.

**Cambio:**
- **En el navegador:**
  - los datos generales, la variación y el comparador se piden **a la vez**; cada sección aparece cuando llega su parte;
  - a quien no tiene permiso, el servidor le responde *"restringido"* y la sección no aparece;
  - botón **⟳ Actualizar datos** en el encabezado, que recalcula todo;
  - al pie, cuánto tardó cada sección y si los datos venían guardados (*"datos guardados hace 3 min"*).
- **En el servidor**, caché de respuestas en `CacheService` (`_dashCached_`):
  - Guarda los datos generales, la variación, el comparador y el detalle de un viaje.
  - **Nunca en Script Properties** (decisión de David: su límite es pequeño y, excedido, bloquea la consola del proyecto).
  - **Llave:** sección + filtros + alcance del usuario (todas las unidades, o las de ese líder) + una **versión de datos**.
  - **Se invalida sola:**
    - con cada escritura de la app, porque `dispatch` cambia la versión;
    - al guardar o restaurar la configuración del dashboard;
    - para el comparador y el detalle, cuando el rastreo escribe búsquedas nuevas (número de filas de su pestaña);
    - y vence a los 10 minutos, por lo que se edite a mano en la hoja.
  - Las respuestas grandes se guardan en trozos de 40.000 caracteres (el límite es de 100 KB por valor). Si falta un trozo, se recalcula.
  - **Permisos:** se revisan **antes** de mirar la caché. Los de cada persona (`meta.access`) se agregan **después** de leer lo guardado, así que no viajan en la caché.
  - **Si la caché falla o se vacía, se calcula como antes:** nunca es un error.
  - Las llaves son un hash en JavaScript: no llaman a ningún servicio.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-savings-analysis.cjs`, sobre una hoja simulada:
  - la segunda consulta sale de la caché, con el mismo contenido; *Actualizar* recalcula;
  - una escritura de la app y una búsqueda nueva del rastreo invalidan;
  - un líder no recibe la respuesta de otro alcance, y Laura usa la caché de David con **sus propios** permisos;
  - el rol que devuelve la variación es el de quien consulta;
  - trozos, trozo faltante, caché caída y sin `CacheService`;
  - un entorno donde Script Properties lanza error.
- Defectos introducidos a propósito: detectados todos menos uno, que no cambia nada (un trozo faltante igual rompe la lectura y se recalcula).
- Con la base real del 8-oct, en simulación local: el comparador más el análisis se calculan en unos 70 ms y la segunda consulta sale de la caché en 2 ms. Respuesta de 52 KB, en 2 trozos.
- **No medido aquí:** los tiempos reales en Apps Script. El pie del dashboard los muestra desde la primera carga.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` y crear la versión nueva del web app. Las dos combinaciones con versiones anteriores funcionan:
- Con el HTML anterior, el servidor nuevo responde igual, más un campo `_cache` que el HTML anterior ignora.
- Con el servidor anterior, el HTML nuevo pide en paralelo y no recibe `_cache` (el pie no muestra tiempos).

## **#A90 — Proyección de ahorro: volumen de viajes, ahorro observado y proyección por mes**
**Fecha:** 2026-10-08 · **Reportado por:** Juan Camilo Pineda (8-oct, al ver el comparador) · **Estado:** Implementado, pendiente de pegar `Code.gs` y `CostsDashboard.html`

**Pedido:** Juan Camilo pidió dos cosas:
- **Analíticas de volumen:** viajes por mes, totales y promedios; de ida y de ida y vuelta, con cambios, por número de pasajeros y con hospedaje.
- **Una proyección:** aplicar el ahorro que ve el comparador (promedio, mínimo, *"150 mil por solicitud"*…) a los viajes de un mes, para estimar cuánto se habría ahorrado.

Plan completo y vivo en [docs/plan-analitica-ahorro.md](docs/plan-analitica-ahorro.md).

**Cambio:**
- **`Code.gs`:** el comparador trae además `analysis`, una tabla compacta con una fila por solicitud (`_saTrips_`, `SA_COLUMNS`). Lleva:
  - mes de compra y de solicitud, y estado (comprado, anulado, denegado o en curso);
  - si es vuelo, ida y vuelta, pasajeros, internacional, hotel;
  - si es modificación (y con costo) o tramo de un multidestino;
  - cotizado en tiquetes, facturado, anticipación y canal;
  - empresa y unidad como índices de un diccionario.

  Sale de la **misma lectura** de la hoja que ya hacía el comparador, con las reglas de #A80 y #A87, y queda en la caché de #A89. Sin nombres, cédulas, correos ni observaciones. El comparador también dice si cada viaje es internacional.
- **`CostsDashboard.html`**, sección **📈 Proyección de ahorro** debajo del comparador, con el mismo permiso:
  - **Controles** que recalculan en el navegador, sin ir al servidor: periodo, método (mínimo, percentil 25, mediana o promedio por tiquete, por viaje o como % del cotizado, o un valor fijo, con los 150 mil por viaje por defecto), qué ahorro cuenta (todo o solo canal), equipaje por tiquete, adopción e internacionales. También aplican los filtros de empresa y unidad de arriba.
  - **Frase** con el ahorro del último mes, el total del periodo, el equivalente a un año y el rango prudente (solo canal) – probable (todo). Ambos con la mediana por tiquete.
  - **Volumen:**
    - indicadores al mes;
    - columnas de solo ida e ida y vuelta;
    - tabla por mes con el embudo, los tipos de viaje, pasajeros, cambios, tiquetes y gasto, anticipación y canal, con promedio y total.
  - **Ahorro observado:** indicadores y tabla por viaje con la partición **canal** y **vuelo**; aviso si la muestra es menor de 15.
  - **Proyección por mes:** columnas del método elegido con la marca del rango, y tabla con el total, el promedio y el equivalente a un año.
  - **Cotizado frente a facturado** por mes, en viajes sin hotel con facturas.
  - **CSV** con los parámetros usados.
- **Cálculo:**
  - Ahorro por tiquete × tiquetes del viaje, o % × cotizado, o valor fijo.
  - Se usa el valor del grupo (solo ida o ida y vuelta) si tiene al menos 5 viajes.
  - Se resta el equipaje.
  - Tope: el % más alto observado.
  - Se aplica la adopción.
  - Sin muestra, un método que la necesita no inventa cifras.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-savings-analysis.cjs`:
  - columnas y valores de la tabla compacta: comprado, anulado, denegado y en curso, solo hospedaje, modificación con costo, multidestino, internacional, anticipación, canal y diccionarios;
  - sin datos personales;
  - las cuentas del navegador, sacadas del mismo `CostsDashboard.html`: estadísticos, volumen por mes, cada método, tope, equipaje, adopción, internacionales, valor por grupo y sin muestra.
- Defectos introducidos a propósito (tope, adopción, internacionales, grupo, embudo): todos detectados.
- Con la base real del 8-oct, en Chrome sin ventana:
  - 68,2 viajes en avión al mes, 125,3 tiquetes, $60,0 M y $479.921 por tiquete, igual que el cálculo aparte del plan;
  - con la mediana por tiquete, septiembre da $28,9 M (38 %) sin internacionales;
  - lo facturado sale **13 % por encima** de lo cotizado (abril a septiembre, viajes sin hotel).

**Despliegue:** junto con #A89. Con el `Code.gs` anterior, la sección no aparece porque falta `analysis`.

## **#A91 — «Costos por Unidad» no abría en celulares con varias cuentas de Google**
**Fecha:** 2026-10-08 · **Reportado por:** David · **Estado:** Corregido, en `main`

**Síntoma:** desde el panel del administrador, el botón **Costos por Unidad** abría el dashboard de costos. En un celular con varias cuentas de Google abiertas, Google respondía *"No se pudo acceder al archivo"*. El mismo enlace con el dominio de Equitel sí abría.

**Causa raíz:** es el mismo problema de #A53 (botón APROBAR en Android). El botón armaba el enlace con `API_BASE_URL`, que es la URL corta del web app (`script.google.com/macros/s/…/exec`). Sin el dominio, Google no sabe con qué cuenta abrir la página. #A53 lo había resuelto solo en los correos (`WEB_APP_URL` del servidor); este botón vive en la app React y seguía con la URL corta.

**Fix:**
- `constants.ts`: `webAppPageUrl(query)` arma los enlaces a **páginas** del web app con el dominio: `script.google.com/a/macros/equitel.com.co/s/…/exec`. Si la URL ya trae el dominio, la deja igual.
- El botón *Costos por Unidad* (`AdminDashboard.tsx`) la usa.
- **`API_BASE_URL` no cambia:** la app lo usa para todas sus llamadas al servidor, y esas funcionan con la URL corta.
- Guías del administrador y de la hoja: el enlace del panel móvil (`?action=admin`) ahora va con el dominio, y se explica por qué.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-webapp-links.cjs`, nuevo en `verify`:
  - el botón genera exactamente el enlace con dominio que David confirmó que abre;
  - una URL que ya trae el dominio no cambia;
  - el API sigue con la URL corta;
  - ningún componente abre una página con `API_BASE_URL`.
- Defecto introducido a propósito (volver a la URL corta en el botón): detectado.

**Despliegue:** solo frontend (push a `main`). No toca Apps Script.

## **#A92 — Dashboard de costos: etiquetas y cifras en lenguaje simple**
**Fecha:** 2026-10-08 · **Reportado por:** David · **Estado:** Corregido, en `main`

**Síntoma:** en *Ahorro observado* las columnas **Canal** y **Vuelo** no se entendían, ni siquiera con la nota al pie. Tampoco *"Por tiquete"*, *"% del cotizado"* ni *"Más barato en Google"*. David pidió revisar todo el dashboard: etiquetas claras, datos fáciles de leer, bien organizados y **sin llenarlo de recuadros de texto**.

**Causa raíz:** las etiquetas nacieron de los nombres internos del cálculo (canal, vuelo, prudente, probable, embudo, método) y de las columnas de la hoja (`COSTO COTIZADO PARA VIAJE`, `TOTAL FACTURA 2`, `RESERVADO`), no de la pregunta que responde cada cifra.

**Fix (solo `server/CostsDashboard.html`; las cuentas no cambian):**
- **Ahorro observado:** columnas *Valor cotizado*, *Precio más barato en Google*, *Diferencia*, *Diferencia por tiquete* y *% de ahorro sobre lo cotizado*. Canal y Vuelo pasan a un grupo **«¿De dónde sale la diferencia?»**: *Comprando la misma aerolínea* (con el precio de esa aerolínea en Google debajo) y *Cambiando de vuelo o aerolínea*. Se quitó la nota al pie. La ruta, el tipo de viaje y los tiquetes van debajo de la solicitud. Indicadores: *Diferencia típica por viaje / por tiquete* («la menor: …») y *% de ahorro típico*.
- **Proyección:** *Prudente* y *Probable* se reemplazan por un **Rango** («$6,4 M – $22,2 M»: de solo con la misma aerolínea a todo el ahorro). La tabla muestra *Ahorro proyectado*, *% de lo gastado* y *Rango*; el gráfico queda con una sola serie (el rango sale al pasar el dedo). Controles en palabras: *Cómo calcular* («Ahorro típico por tiquete», «El menor ahorro por tiquete»…), *Ahorro a contar* («Solo con la misma aerolínea»), *Restar maleta por tiquete*, *Viajes que siguen el ahorro*. La frase principal dice *"En un mes promedio, entre $X (solo con la misma aerolínea) y $Y (todo el ahorro)"*.
- **Volumen:** grupos *Solicitudes (por mes en que se pidieron)*, *Compradas (por mes de compra)*, *Cambios que costaron más*, *Días entre la compra y el vuelo*.
- **Comparador:** *Valor cotizado*, *Precio más barato en Google*, *Precio con la misma aerolínea*. El *¿Cómo se lee?* queda cerrado y más corto. La fila ya no repite el precio al cotizar (está en el detalle). Si el rastreo no ha corrido, el aviso reemplaza el *"Funcionando"* en vez de aparecer junto a él.
- **Variación cotizado vs facturado:** se quitó el recuadro amarillo con nombres de columnas; queda una línea bajo el título. *Diferencia total* (facturado − cotizado), *Diferencia promedio por viaje*, contadores *Se pagó más de lo cotizado / Se pagó menos / Igual*, gráfico *Los 20 viajes con más diferencia entre lo cotizado y lo facturado*, columna *Diferencia %*.
- **Presupuesto:** *Δ vs ppto* → **Disponible** (lo mismo que dice el indicador de arriba; en rojo si se pasó). *RESERVADO sin factura* → *comprado, aún sin factura*. Sin *YTD* ni paréntesis dobles en el periodo.
- **Pie:** en palabras (*"N solicitudes con costo · no cuentan …"*), sin los aciertos de caché.

**Verificado:**
- `npm run verify` en verde (las cuentas de la proyección y del comparador no cambiaron).
- Capturas con los datos del 8-oct en escritorio y en celular (390 px): el dashboard completo, sin errores en la consola.

**Despliegue:** pegar `server/CostsDashboard.html` en Apps Script y crear una versión nueva del web app. No cambia la app ni `Code.gs`.

## **#A93 — Dashboard de costos: cada estimación dice cómo se calculó**
**Fecha:** 2026-10-08 · **Reportado por:** David · **Estado:** Corregido, en `main`

**Síntoma:** David necesita explicar y defender las cifras estimadas (el rango de la proyección, el ahorro proyectado, el ejecutado estimado…) y poder repetirlas a mano. El dashboard las mostraba sin decir cómo se calcularon: *"solo estoy mostrando una cifra que no puedo sustentar… no es verificable"*. Pidió una explicación breve en cada lugar: cómo se hizo y por qué ese método.

**Causa raíz:**
- La proyección no se podía repetir con lo que se veía. Su tabla mostraba viajes, tiquetes y gasto de **todos** los viajes comprados (también internacionales y costos simbólicos), pero el ahorro solo se calcula sobre los viajes nacionales con costo. Además, el tope por viaje (nadie ahorra más que el mayor % visto) no aparecía en ningún lado.
- El ejecutado estimado, el % de variación y el % del comparador (que se mide sobre el precio de Google, no sobre lo cotizado) no decían de dónde salían.
- El indicador «Diferencia promedio por viaje» en realidad era el % sobre el total cotizado.

**Fix (solo `server/CostsDashboard.html`; las cifras no cambian):**
- **Un *¿Cómo se calcula?* arriba de cada sección con cifras derivadas**, cerrado por defecto y de una o dos frases por concepto:
  - Presupuesto (debajo de los filtros): qué se cuenta, ejecutado real, ejecutado estimado y por qué, presupuesto y periodo, disponible y % usado, top de viajeros.
  - Variación: qué se cuenta, cotizado, facturado, diferencia y mediana.
  - Comparador: ahora incluye la *Diferencia* y aclara que su % es sobre el precio de Google.
  - Proyección: volumen, ahorro observado, ahorro proyectado con sus valores reales (ahorro típico y tope), **la cuenta del último mes en pesos**, año, rango, por qué así y supuestos. Este texto se arma con el cálculo vigente: cambia con el método elegido, la maleta y los viajes que siguen el ahorro.
- **Proyección verificable:**
  - `saProject` guarda cada paso de la cuenta: base, antes del tope, maleta y recorte del tope.
  - La tabla muestra los viajes, tiquetes y gasto que de verdad se proyectan; su subtítulo dice cuáles.
  - Al pasar el cursor por el ahorro de un mes se ve su cuenta. Ejemplo con la base del 8-oct: *"145 tiquetes × $200.074 = $29.010.730; el tope recorta $122.171 en 3 viajes → $28.888.559"*.
  - El CSV trae esos pasos por mes (columna *Cuenta*) y los parámetros con el valor usado y el tope.
- Variación: el indicador se llama **«Diferencia en %»** (*sobre el total cotizado · mediana por viaje*). *Igual* vuelve a significar exactamente igual.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-savings-analysis.cjs`, 4 comprobaciones nuevas (40 en total):
  - la cuenta de cada mes, paso a paso, da la misma cifra;
  - el valor y el tope usados son los correctos;
  - el texto de la cuenta cuadra con la cifra.
- Cuenta probada con cada método: por tiquete, como % del cotizado, por viaje, valor fijo, con maleta y viajes que siguen el ahorro, y con un valor por tipo de viaje.
- Capturas con la base del 8-oct en escritorio y celular.

**Despliegue:** pegar `server/CostsDashboard.html` y crear una versión nueva del web app. No cambia la app ni `Code.gs`.

## **#A94 — Registrar reserva: hotel reservado y su canal de compra**
**Fecha:** 2026-10-08 · **Pedido por:** Laura (área de viajes), aprobado por David · **Estado:** Desplegado (8-oct, noche)

**Pedido:** Laura propuso incluir el nombre del hotel en *Registrar compra / reserva* cuando aplique. David agregó el canal de compra del hotel (Aviatur, directo u otra agencia). Así queda la trazabilidad de los hospedajes para analizarlos más adelante; por ahora el análisis sigue enfocado en los vuelos.

**Cambio:**
- **Bloque *Hotel (nombre y canal)*** en *Registrar reserva*, solo si la solicitud lleva hospedaje.
  - Viene con el hotel que pidió el viajero; Laura lo cambia si reservó otro y elige el canal.
  - Es obligatorio al *Confirmar reserva y enviar*. Con *Guardar sin enviar* puede quedar para después (si se cambió, debe estar bien).
  - Si al final no hubo hotel (lo quitó el aprobador o es un apartamento corporativo), se marca *No se reservó hotel*.
  - Al corregir una reserva, solo se valida si se cambió.
  - En **solo hospedaje** reemplaza al bloque de compra: su canal es también el de la solicitud (`CANAL DE COMPRA`), así que no hay dos campos de canal. No ofrece *No se reservó hotel*.
- **Columnas nuevas al final:** `HOTEL RESERVADO` (en mayúsculas y sin tildes, como el formulario de solicitudes) y `CANAL DE COMPRA HOTEL` (*Aviatur*, *Directo*, *Otra agencia* o *No se reservó*). `NOMBRE HOTEL` no se toca: sigue siendo el que pidió el viajero, para poder comparar. Las crea el menú 12 o el sistema la primera vez.
- **Regla gemela:** `normalizeHotelPurchase` (`utils/purchase.ts`) ↔ `_normalizeHotelPurchase_` (`Code.gs`). Nombre obligatorio de hasta 120 caracteres, solo letras, números, espacios y `. , & ' / ( ) # -`; no puede empezar por un signo (evita fórmulas en la hoja).
- **`setPurchaseInfo`** recibe `hotelName` y `hotelChannel`:
  - el hotel solo se toca si viene `hotelChannel`;
  - sin `channel`, guarda solo el hotel (útil al corregir una reserva antigua sin aerolínea);
  - valida todo antes de escribir: un hotel inválido no deja la compra a medias.
- El detalle de la solicitud muestra *Hotel: …* a los administradores.

**Compatibilidad de despliegue:**
- *App nueva + servidor anterior:* la app solo muestra el bloque si el servidor manda `purchaseHotelChannel`, así que no aparece y todo sigue igual.
- *Servidor nuevo + app anterior:* la app anterior no manda el hotel y el servidor no lo toca.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-purchase-info-rules.cjs` ahora prueba la aerolínea, el canal y el hotel:
  - 22 casos de hotel en los que la app y el servidor coinciden;
  - 34 verificaciones de guardado en la hoja: la app anterior no crea ni borra el hotel; aerolínea, canal y hotel juntos o solo el hotel; *no se reservó*; solo hospedaje; errores sin escritura a medias; la solicitud trae el hotel;
  - 10 casos del formulario y de la precarga.
- El modal se revisó en cuatro casos: vuelo con hotel, solo hospedaje, vuelo sin hotel y servidor anterior. También con una captura con los estilos de la app.

**Despliegue:**
1. Pegar `server/Code.gs` en Apps Script y crear una versión nueva del web app.
2. El frontend ya quedó publicado con el push. Mientras no se publique el `Code.gs`, el bloque no aparece.
3. Opcional: menú 12 para crear las columnas. Si no, se crean con la primera reserva que traiga hotel.

---

## **#A95 — Tarifa del tiquete según el manual COM-P-02 y comparador «peras con peras»**
**Fecha:** 2026-10-08 · **Pedido por:** reunión «Doge Supply Chain» del 8-oct (Yurani, Juan Camilo y David) · **Estado:** Desplegado (8-oct, noche: `Code.gs`, `CostsDashboard.html`, `Rastreo.gs` y frontend `bab13c9`)

**Pedido:**
- Yurani: la comparación con Google debe hacerse con la tarifa real de compra (básica, clásica o flexible), no contra la más barata, porque el viajero puede necesitar maleta: *«peras con peras»*. Además, la tarifa no se está registrando bien en la hoja.
- David: que la plataforma le indique a Laura qué tarifa comprar, que permita excepciones con justificación, que todo quede registrado para la trazabilidad y que el comparador use esa tarifa si la API lo permite.

**Qué dice el manual (COM-P-02 v07, página 2):** la tarifa se elige por las noches del viaje.

| Opción | Noches | LATAM | Avianca | Clic | Satena |
|---|---|---|---|---|---|
| TIPO 1 | 0 a 1 | Basic | Basic | VeLigera | Z0Basic |
| TIPO 2 | 2 a 5 | Light | Classic | VeEcono | Z0Econo |
| TIPO 3 | 6 o más | Full | Classic | VePreferencial | Z0Flexi |

El manual dice «más de 6» para la opción 3; los viajes de 6 noches no caen en ningún rango y se tratan como TIPO 3 (Yurani: *«la tres es de 6 días»*).

**Qué permite la API (SerpApi, pruebas del 8-oct, 5 búsquedas):**
- En rutas nacionales de Colombia, Google **no trae las tres tarifas por separado**: las opciones de compra solo traen la más barata de cada vendedor, sin nombre de tarifa. No se pueden pedir «las tres tarifas» de una vez.
- Sí se puede pedir el **equipaje** con el parámetro `bags` (maletas de mano). En Avianca cambia la tarifa: AV 9368 pasó de $265.270 (Basic) a $339.050 (Classic, con maleta de mano y de bodega).
- En LATAM y Wingo el precio no cambia con `bags`. En Wingo es correcto (su tarifa básica incluye maleta de mano); en LATAM, Google puede mostrar la Basic aunque no la incluya.
- Google no deja pedir maleta de bodega: en TIPO 3 (LATAM Full) el precio de Google queda por debajo.

**Cambio:**
- **Regla gemela** `utils/fare.ts` ↔ `Code.gs`:
  - noches = regreso − ida; sin regreso, las noches de hotel;
  - TIPO por noches y nombre de la tarifa en cada aerolínea del manual;
  - es excepción si la tarifa elegida tiene otro nombre que la recomendada (en Avianca, TIPO 2 y 3 son la misma Classic: no es excepción); fuera del manual cuenta el número;
  - la excepción pide una justificación de 10 a 500 caracteres.
- **Confirmar costos:** bloque *Tarifa del tiquete (manual COM-P-02)* con la recomendada preseleccionada, el equipaje de cada opción y *¿Por qué otra tarifa?* si se elige otra. Obligatorio en vuelos; solo hospedaje no lo lleva.
- **Registrar reserva:** el mismo bloque como *Tarifa comprada*, precargado con lo de Confirmar costos. Obligatorio al registrar; al corregir o al guardar sin enviar, solo se valida y se guarda si se cambió (una reserva antigua no queda con la recomendada sin que nadie la eligiera). Se guarda con `setPurchaseInfo`.
- **Cargar opciones:** un aviso con la tarifa a cotizar y su nombre en cada aerolínea.
- **Detalle de la solicitud:** la tarifa y su equipaje según el manual (*Tarifa: TIPO 2 · Classic (equipaje de mano 10 kg y bodega 23 kg)*). La ve también el viajero, porque le dice qué equipaje lleva. Los administradores ven además la recomendada y el motivo de una excepción.
- **Maleta de bodega** (lo pide el manual; David lo aprobó el 8-oct): casilla *¿Lleva maleta de bodega?* en el formulario de solicitud, solo en vuelos y una vez por solicitud (también en multidestino y en las solicitudes de cambio).
  - Columna `MALETA DE BODEGA` al final (`SI` / `NO`; vacía = solicitud anterior, no se preguntó). Solo se escribe si el formulario manda la clave `checkedBaggage`.
  - Se ve en el detalle (*Maleta de bodega: Sí / No*), en el aviso de *Cargar opciones* y en el bloque de tarifa de Laura, con las tarifas que la incluyen (LATAM Full, Avianca Classic, Clic; Satena no).
  - La recomendación sigue siendo la del manual por noches. Si Laura elige una tarifa que incluye bodega por esa razón, el motivo se propone solo (*«El viajero pidió maleta de bodega en la solicitud.»*, editable); si elige una que no la incluye, se le avisa.
- **Hoja:** la tarifa va en la columna de siempre, `TIPO DE COMPRA DE TKT` (`TIPO 1/2/3`). Columnas nuevas al final: `TARIFA RECOMENDADA` (la calcula el servidor, nunca el navegador), `TARIFA NOMBRE` y `TARIFA JUSTIFICACION`. Las crea el menú 12 o el sistema la primera vez.
- **Rastreo (`Rastreo.gs`):**
  - busca con el equipaje de la tarifa registrada: TIPO 1, sin maleta; TIPO 2 o 3, una maleta de mano por pasajero;
  - si la tarifa aún no está registrada, usa `TARIFA RECOMENDADA` y, si tampoco está, busca sin maleta;
  - si la tarifa cambia después de una búsqueda, repite esa búsqueda una sola vez;
  - cada fila de `COMPARATIVO PRECIOS` guarda `TARIFA` y `MALETA DE MANO`.
- **Dashboard de costos:**
  - **Selector *Comparar*:** *Con la misma tarifa* (por defecto) o *Todas las búsquedas*. Con la misma tarifa, solo cuentan los viajes cuya búsqueda tiene el equipaje de su tarifa. Los que no tienen tarifa o se buscaron con otro equipaje se muestran con *no cuenta: …*.
  - El resumen trae la otra vista como referencia.
  - Cada viaje muestra su tarifa y si se buscó con o sin maleta. El detalle muestra la tarifa, la recomendada y el motivo de la excepción.
  - El CSV agrega seis columnas de tarifa.
  - *Proyección de ahorro* tiene el mismo selector (*Viajes comparados*). Por defecto la muestra es solo la misma tarifa.
  - Los *¿Cómo se calcula?* explican la regla y sus límites.

**Compatibilidad de despliegue:**
- *App nueva + servidor anterior:* la app solo muestra la tarifa si el servidor manda `fareRecommended`, así que no aparece y todo sigue igual.
- *Servidor nuevo + app anterior:* la app anterior no manda `fareOption` y el servidor no exige ni toca la tarifa. Una clave `fare` enviada por un cliente siempre se descarta.
- *Dashboard nuevo + rastreo anterior:* las búsquedas sin la columna `MALETA DE MANO` cuentan como hechas sin maleta, que es como se hicieron.
- *Rastreo nuevo + `Code.gs` anterior:* las columnas nuevas de `COMPARATIVO PRECIOS` se ignoran.
- *Formulario nuevo + servidor anterior:* la casilla de bodega aparece, pero el servidor anterior no la guarda (no se pierde nada más). Por eso conviene pegar el `Code.gs` antes del push.

**Verificado:**
- `npm run verify` en verde.
- `tools/check-fare-rules.cjs` (nuevo):
  - 61 casos en los que la app y el servidor coinciden: noches, TIPO, nombres, Avianca 2 = 3, aerolíneas fuera del manual, regreso con otra aerolínea y justificación;
  - 21 verificaciones de guardado en la hoja: la recomendada la calcula el servidor; sin `fareOption` no se toca nada; un `fare` del cliente se descarta; solo hospedaje; errores sin escritura a medias; maleta de bodega (qué se escribe y qué lee la app);
  - el equipaje de cada tarifa según el manual (qué tarifas incluyen bodega).
- `tools/check-price-tracking.cjs` (sección 5d) verifica:
  - las maletas por tarifa y pasajeros;
  - que sin maleta no se manda `bags`;
  - que la segunda pasada no repite y que, si cambia la tarifa, se repite una sola vez;
  - la tarifa en el dashboard, `sameFare` y `fareCounts`;
  - que una búsqueda con otro equipaje no cuenta.
- `tools/check-savings-analysis.cjs`: 5 comprobaciones de la muestra por tarifa y de la vista con un `Code.gs` anterior.
- **Capturas:** dashboard con la base real del 8-oct (3 viajes, ninguno con tarifa: el titular lo dice y remite a *Todas las búsquedas*) y con una variante con tarifas. Modales con la recomendada, con una excepción y con el error.

**Despliegue:**
1. Pegar `server/Code.gs` y `server/CostsDashboard.html` en Apps Script y crear una versión nueva del web app.
2. En el proyecto aparte «Equitel · Rastreo de precios»: reemplazar el archivo **Rastreo** con `tools/comparador-precios/apps-script/Rastreo.gs`. `Nucleo` no cambia.
3. Push del frontend (después del paso 1, para que la casilla de bodega se guarde desde el primer momento).
4. Opcional: menú 12 para crear las columnas.

**Revisión antes de desplegar (8-oct, tres revisiones independientes: servidor, dashboard y rastreo, y app).** Nada bloqueante. Se corrigió:
- **Comparador:** una búsqueda nueva que fallara (p. ej. la repetida con maleta sin resultados) tapaba la anterior que sí trajo precio, y el viaje se quedaba sin precio de Google. Ahora se guardan todas por momento y se muestra la más reciente que salió bien con el equipaje de la tarifa (`_ptPickSnap_`, también en el detalle). Prueba nueva en `check-price-tracking.cjs`, que falla sin el arreglo.
- **Privacidad:** la recomendada y el motivo llegaban al navegador del solicitante, aunque no se mostraran. Ahora el servidor los manda vacíos a quien no es administrador (`_hideFareInternals_` en `getMyRequestsLite`, `getRequestsByEmail` y `getRequestById`). La tarifa comprada y su nombre sí le llegan.
- **Regla gemela:** con la ida en una aerolínea del manual y el regreso en otra que no está (Avianca + Wingo), no se pedía motivo. Ahora en la de fuera del manual cuenta el número, y el nombre guardado incluye los dos tramos (*Classic (ida) y TIPO 3 (regreso)*).
- **Corregir reserva:**
  - si cambia la aerolínea de una tarifa ya registrada, la tarifa se revisa y se guarda otra vez;
  - en reservas anteriores a este cambio la tarifa aparece en *Seleccione…*, en vez de la recomendada como si ya estuviera registrada.
- **`setPurchaseInfo`:** escribe la tarifa antes que la aerolínea y el hotel. Si la hoja la rechazara, no queda nada a medias. Se revisó la columna `TIPO DE COMPRA DE TKT` en el export del 8-oct: no tiene lista desplegable, y sus valores ya son `TIPO 1/2/3`.
- **Detalles del dashboard:**
  - el conteo separa *sin tarifa registrada* de *con tarifa pero sin precio de Google todavía*;
  - la tarjeta de viajes cuenta con la misma base en todas sus cifras;
  - el CSV de la proyección dice qué viajes se usaron.
- **Prueba con la base real del 8-oct** (servicios de Google simulados, nada sale del PC):
  - se crean solicitudes con la app actual y con la nueva, también solo hospedaje;
  - se confirman costos sin tarifa (app actual) y con tarifa;
  - una tarifa sin motivo se rechaza, una tarifa «falsa» enviada desde el navegador se descarta y un solicitante no puede ponerla;
  - se registra la reserva;
  - se leen las 635 solicitudes.

**Pendiente / límites:**
- Los viajes ya cotizados antes de este cambio no tienen tarifa y no entran en *misma tarifa*; aparecen en *Todas las búsquedas*.
- LATAM TIPO 2 y todo TIPO 3 quedan por debajo en Google (ver arriba).
- Diferencia con el manual: para tiquetes internacionales pide aprobación del CEO; la plataforma acepta CEO o CDS. Se queda así: David, 8-oct, *«eso lo decidimos en su momento»*. Ver [docs/manual-com-p-02.md](docs/manual-com-p-02.md).

---

## **#A96 — «Failed to fetch dynamically imported module» al crear una solicitud**
**Fecha:** 2026-10-08 · **Reportado por:** Laura (le pasó a Weimar a las 12:37 p. m.) · **Estado:** Corregido y publicado

**Síntoma:** al dar *Crear solicitud* aparecía *«Failed to fetch dynamically imported module: …/assets/EmailGenerator-D9QkH1JV.js»*. La solicitud no se creaba. Le pasaba a cualquiera que tuviera la app abierta desde antes de la última publicación.

**Causa raíz:**
- Desde la Etapa 1.6 de las optimizaciones (`e3b5b24`, 27-abr-2026), el formulario cargaba el generador del correo **bajo demanda** (`await import('../utils/EmailGenerator')`), justo al enviar.
- Vite lo pone en un archivo aparte, con un nombre que cambia cuando cambia el resto de la app (`EmailGenerator-<hash>.js`).
- Cada push a `main` reemplaza **todos** los archivos del servidor, así que el archivo con el nombre anterior desaparece.
- Una pestaña abierta antes de la publicación pide el nombre viejo. El servidor (`serve -s`) responde con la página principal en vez de un error, y el navegador falla al recibir HTML donde esperaba código.
- El 8-oct hubo dos publicaciones que cambiaron la app: 10:35 (#A91) y 12:28 (#A94). El error de las 12:37 fue de una pestaña abierta antes de las 12:28.
- **No era el servidor ni la hoja:** quien recargaba la página podía crear solicitudes. Producción lo confirmó: el archivo vigente (`EmailGenerator-CHBQuqHQ.js`) respondía bien y el viejo devolvía HTML.

**Fix:**
- El formulario importa el generador del correo **de forma normal**. La app vuelve a ser un solo archivo JavaScript, y enviar una solicitud ya no descarga nada. Una pestaña vieja puede enviar aunque se haya publicado otra versión.
- `public/assets/EmailGenerator-CHBQuqHQ.js` es una copia del archivo que producción usaba al corregir. Las pestañas abiertas con esa versión siguen pudiendo enviar después de esta publicación. Se puede borrar en unos días (se borró el 14-oct, seis días y dos publicaciones después).
- **Prevención:** `tools/check-single-bundle.cjs`, dentro de `npm run verify` (después del build), falla si:
  - el código vuelve a usar `import()` o `React.lazy`;
  - la compilación trae más de un `.js` propio.

  Se probó que detecta el `import()` de la versión anterior.

**Verificado:**
- `npm run verify` en verde, con la verificación nueva.
- La app compilada arranca en el navegador.
- Servida localmente, la copia del archivo anterior responde como JavaScript.

**Despliegue:** push a `main`. No toca Apps Script.

**Refuerzo en el servidor (va con el próximo `Code.gs`):** en la revisión de todo lo que corre al crear una solicitud, lo único que podía fallar para todos *después* de escribir la fila era el contador diario de solicitudes (`_recordCreateRequest_`, en Script Properties). Ahora un fallo ahí solo deja un aviso en el registro: la solicitud ya quedó creada y el usuario no ve un error. Los correos ya estaban protegidos.

**Qué hacer con quien tenga el error:** recargar la página (F5). Quien abrió la app antes de las 12:28 del 8-oct necesita recargar una vez; a partir de esta versión no vuelve a pasar.

---

## **#A97 — Comparador: tarifa por noches, qué tan comparable es cada viaje y dos precios por vuelo**
**Fecha:** 2026-10-09 · **Pedido por:** David · **Estado:** Implementado en el dashboard de costos y el rastreo. La app de Laura no cambia: no hay autorización de Yurani.

**Pedido:**
1. Ver qué porcentaje de los viajes es TIPO 1. En esos viajes lo más barato de Google sí es la tarifa del manual, así que se puede sugerir y medir el ahorro con exactitud. En TIPO 2 y 3, decir claramente que el precio de Google puede no ser el de la tarifa a comprar.
2. Si un mismo vuelo aparece con varios precios, deducir de ahí las tarifas de la aerolínea.

**Qué se encontró:**
- **Histórico (base del 8-oct, 421 viajes comprados):**
  - nacionales: TIPO 1 = 44 % de los viajes y 39 % del gasto; TIPO 2 = 45 % y 51 %; TIPO 3 = 11 % y 10 %;
  - en los de ida y vuelta, TIPO 1 = 29 %.
- **Un precio por vuelo.** Google devuelve un solo precio por vuelo (0 repetidos en 59 y 63 resultados de SerpApi y en 161 de Ignav). Los precios distintos de un vuelo están en sus opciones de compra y son de distintos vendedores (Avianca, Despegar, eDreams…), no de distintas tarifas. La idea 2, tal como se planteó, no es posible.
- **Lo que sí se puede: buscar el mismo vuelo con otro equipaje.** Prueba del 9-oct, Bogotá–Medellín, 2 búsquedas:
  - Avianca sube de Basic a Classic: +$73.780 en 25 de 25 vuelos;
  - JetSMART suma la maleta (+$83.300);
  - LATAM y Wingo no cambian;
  - Clic solo aparece con maleta.

**Cambio:**
- **`Code.gs` (solo funciones del dashboard):**
  - `_ptFare_`: sin tarifa registrada, compara con la que corresponde por noches (`basis: 'recomendada'`).
  - `_ptQuality_` y `_ptRefAirlines_`: cada viaje queda *exacta*, *aproximada* o *no comparable*, con su porqué.
  - `summary.exact`: solo las comparaciones exactas. `fareCounts` cuenta exactas, aproximadas y por noches.
  - El detalle trae `otherLevel`: la búsqueda del otro equipaje.
  - El análisis de ahorro trae la columna `tarifa` (TIPO por noches).
- **`Rastreo.gs`:**
  - Sin tarifa, busca con el equipaje de la que corresponde por noches.
  - Nueva propiedad `DOS_NIVELES` (`compra` por defecto): al comprar, busca también el otro equipaje. Es 1 consulta más por tramo.
- **`CostsDashboard.html`:**
  - *Comparar*: con la tarifa del manual / solo comparaciones exactas / todas las búsquedas.
  - Cada viaje lleva una etiqueta (✓ exacta, ≈ aproximada, ✗ no comparable) con el porqué.
  - El detalle muestra «Precio de cada vuelo sin maleta y con maleta de mano», con lo que se deduce (Avianca: Basic → Classic; LATAM: Google no la distingue).
  - Volumen por TIPO y un indicador «Viajes TIPO 1».
  - Proyección: *Viajes a proyectar: solo TIPO 1* y *Viajes comparados: solo exactas*.
  - Metodología y CSV actualizados.

**Compatibilidad:**
- *Dashboard nuevo + `Code.gs` anterior:* sin `summary.exact` el selector vuelve a «con la tarifa del manual»; sin `quality` no hay etiquetas.
- *`Code.gs` nuevo + rastreo anterior:* todo funciona, pero sin los dos precios por vuelo y con los viajes sin tarifa buscados sin maleta (salen «no comparable» si son TIPO 2 o 3).
- La app de Laura no cambia.

**Verificado:**
- `npm run verify` en verde.
- `check-price-tracking.cjs`:
  - la tarifa por noches y la calidad por aerolínea (8 casos);
  - los dos equipajes al comprar y que la segunda pasada no repite;
  - que con `DOS_NIVELES = no` no hay búsqueda extra;
  - que el detalle trae el otro nivel.
- `check-savings-analysis.cjs`: la columna `tarifa`, la muestra «solo exactas» y «solo TIPO 1», y la proyección solo TIPO 1 (49 comprobaciones).
- Capturas con la base real del 8-oct más las dos búsquedas reales de hoy: los 3 viajes del estudio salen «no comparable», porque son TIPO 2 y se buscaron sin maleta.

**Despliegue:**
1. Pegar `server/Code.gs` y `server/CostsDashboard.html` y crear la versión nueva del web app.
2. En el proyecto «Equitel · Rastreo de precios», reemplazar **Rastreo** por `tools/comparador-precios/apps-script/Rastreo.gs`.
3. En el dashboard, *⟳ Actualizar datos*.

No hay push: la app no cambia.

**Cupo:** quedan 187 búsquedas este mes. Con el ritmo del estudio alcanza hasta el 21-oct; si no, `DOS_NIVELES` = `no` en las propiedades del proyecto del rastreo.

## **#A98 — Comparador: los dos precios de un vuelo, del mismo momento, y la lectura de cada viaje en palabras**
**Fecha:** 2026-10-09 · **Pedido por:** David (*"Procede con todo lo que haya que corregir o mejorar para que la info sea lo más clara posible"*) · **Estado:** Implementado en el dashboard de costos y el rastreo. La app de Laura no cambia.

**Síntoma (análisis de SOL-000633, Bogotá–Medellín, TIPO 2, Avianca):**
- La tabla «Precio de cada vuelo sin maleta y con maleta de mano» juntaba una búsqueda sin maleta del 8-oct (2:45 p. m.) con una con maleta del 9-oct (10:13 a. m.). La diferencia mezclaba el cambio de precio de casi 20 horas con el efecto de la maleta.
- Cuando el vuelo con maleta salía más barato (porque el precio bajó entre una búsqueda y otra), la tabla decía «mismo precio».
- Clic salía como comparación **exacta** en TIPO 2, pero Google trae su tarifa más baja (VeLigera) y el manual pide VeEcono (TIPO 2) o VePreferencial (TIPO 3).
- Para entender el viaje había que leer cuatro tablas: no había una conclusión en palabras.

**Causa raíz:**
- El rastreo (#A97) buscaba el otro equipaje una sola vez por momento. Si después repetía la búsqueda principal (por ejemplo, porque cambió la tarifa), el par quedaba de días distintos. El detalle tomaba la búsqueda del otro equipaje más reciente, no la más cercana a la que se muestra.
- `ptDeduce` solo distinguía «sube» de «no sube».
- `_ptQuality_` contaba a Clic con las aerolíneas que, con maleta, traen la tarifa del manual.

**Fix:**
- **`Rastreo.gs`:** guarda la hora de la última búsqueda de cada equipaje. Si la del otro equipaje tiene más de 3 horas frente a la principal (`RP_PAR_MS`), la repite una vez para tener el par del mismo momento. No hay más consultas cuando el par ya está junto.
- **`Code.gs`:**
  - `_ptBuildDetail_`: el otro equipaje es la búsqueda **más cercana en el tiempo** a la que se muestra.
  - `_ptQuality_`: Clic queda **aproximada**, con su porqué. Si el viajero pidió maleta de bodega, solo la Classic de Avianca es exacta en TIPO 2 y 3; el resto queda aproximada, porque Google no deja pedir bodega.
- **`CostsDashboard.html`:**
  - Los dos precios se comparan solo si las búsquedas tienen 3 horas o menos de diferencia. Si no, se dice de cuándo es cada una y que el rastreo la repite mientras el viaje siga por comprar.
  - Resumen por aerolínea en cada tramo: *«Avianca: con maleta sube en 23 de 23 vuelos (lo típico, +$73.780: de Basic a Classic)»*, *«LATAM: mismo precio en 16 de 16 (Google no distingue sus tarifas)»*, *«Clic: solo aparece con maleta»*.
  - Un vuelo más barato con maleta dice *«con maleta sale $X más barato»*, nunca «mismo precio».
  - Recuadro **«Qué dice esta comparación»** en el detalle de cada viaje, con hasta seis líneas:
    - lo cotizado frente a la misma aerolínea en Google;
    - si la diferencia con lo más barato sale de cambiar de aerolínea;
    - el aeropuerto: en Medellín, Clic y Satena operan desde Olaya Herrera;
    - la bodega: con maleta de mano, Wingo, JetSMART y LATAM no la traen y la Classic de Avianca sí;
    - la anticipación, si se buscó con menos días de los que pide la política;
    - qué tan comparable es y por qué.
  - Leyenda, selector *Comparar* y metodología de la proyección: Clic sale de las exactas y se agrega la regla de la bodega pedida.

**Compatibilidad:**
- *Dashboard nuevo + `Code.gs` anterior:* funciona igual; el par puede ser el más reciente en vez del más cercano, y el dashboard igual lo descarta si tiene más de 3 horas.
- *`Code.gs` nuevo + rastreo anterior:* sin pares nuevos. Los viajes con el par de otro día muestran la nota en vez de la tabla.
- La app de Laura no cambia.

**Verificado:**
- `npm run verify` en verde.
- `check-price-tracking.cjs`:
  - Clic aproximada y dice qué tarifa pide el manual;
  - bodega pedida: Wingo aproximada, Avianca exacta, TIPO 1 aproximada;
  - una búsqueda del otro equipaje de 20 h antes se repite una sola vez (luego nada nuevo);
  - el detalle empareja la búsqueda más cercana (10 min), no la más reciente.
- Capturas con las búsquedas reales del 9-oct:
  - par del mismo momento: resumen por aerolínea y tabla;
  - par de 19 horas: la nota en lugar de la tabla;
  - recuadro «Qué dice esta comparación» en un viaje Avianca TIPO 2.

**Despliegue:**
1. Pegar `server/Code.gs` y `server/CostsDashboard.html` y crear la versión nueva del web app.
2. En el proyecto «Equitel · Rastreo de precios», reemplazar **Rastreo** por `tools/comparador-precios/apps-script/Rastreo.gs`.
3. En el dashboard, *⟳ Actualizar datos*.

No hay push: la app no cambia.

**Cupo:** como mucho, una consulta más por tramo de cada viaje que tenga el par de otro momento, y solo mientras siga por comprar.

---

## **#A99 — Dashboard de costos: cifras que se pueden presentar y nombres claros**
**Fecha:** 2026-10-13 · **Pedido por:** David (*"Revisa el dashboard de hoy, dime si los datos te cuadran… y si los ahorros proyectados que muestra son factibles, porque me parecen bastante altos"*; luego *"Aprobado implementar, y haz las etiquetas, encabezados de columnas etc lo más claros posibles"*) · **Estado:** Implementado en `CostsDashboard.html`. `Code.gs` y la app de Laura no cambian.

**Revisión del 13-oct, con la base exportada ese día:**
- **Los datos cuadran con la hoja:** 409 viajes en avión, 752 tiquetes, $359,9 M en tiquetes; TIPO 1, 2 y 3 = 171, 185 y 53; $111,8 M en TIPO 1.
- **La proyección de ahorro no se podía presentar** ($187,9 M al año):
  - salía de 6 comparaciones TIPO 2, todas aproximadas;
  - multiplicaba la mediana por tiquete por todos los tiquetes;
  - el tope era el **máximo** % observado, así que recortaba poco (247 de 377 viajes llegaban al tope).
- **La vista anual contaba el presupuesto de enero a marzo** ($184,9 M), meses en que la plataforma no existía (arrancó el 27-mar). El % usado del año quedaba artificialmente bajo.
- **La variación cotizado vs facturado** tenía en los extremos errores de carga (facturas de más del doble o de menos de la mitad de lo cotizado), y el promedio dependía de ellos.
- **Los % del comparador iban sobre el precio de Google** (*«cotizado 37 % más que Google»*) y los del resto del dashboard sobre lo cotizado: dos bases distintas para la misma pregunta.
- Varias etiquetas eran internas: *Ejecutado real*, *Ejecutado estimado*, *Sobre-ejecutado*, *% del ejecutado*.

**Fix (`CostsDashboard.html`):**
- **Proyección de ahorro:**
  - Arranca en lo más prudente: *% de ahorro típico sobre lo cotizado*, *Solo comparaciones exactas*, *Solo TIPO 1* y 50 % de los viajes.
  - **Sin al menos 15 comparaciones exactas (`SA_MIN_EXACT`) no hay cifra al año.** El titular dice *«Todavía no se proyecta un ahorro al año»*, un aviso dice que es un ejercicio y no una estimación, y la fila *Equivalente a un año* no aparece.
  - El tope por viaje es la **mediana** del % observado, no el máximo.
  - El rango (misma aerolínea – todo) usa el mismo método que la cifra principal.
  - Sin proyección, la gráfica se oculta (quedaba vacía con un eje de «$0 $1»).
  - La tabla *Cotizado frente a facturado* deja fuera los viajes para revisar la carga y lo dice debajo.
  - El CSV anota cuántas comparaciones exactas hay.
- **Vista anual desde abril de 2026** (`DASH_FIRST_YEAR`/`DASH_FIRST_MONTH`):
  - presupuesto, gasto, solicitudes y gráficas de 2026 cuentan de abril a diciembre (*Presupuesto abr–dic*);
  - la gráfica mensual no dibuja presupuesto de enero a marzo y lo explica;
  - nueva tarjeta **Usado a la fecha**: el gasto frente al presupuesto de abril al mes en curso;
  - 2027 en adelante, el año completo.
- **Variación cotizado vs facturado:**
  - una factura de más del doble o de menos de la mitad de lo cotizado se marca **«revisar la carga»** (`varNeedsReview`), se lista arriba y no entra en totales ni en la gráfica (sí en la tabla, resaltada);
  - la cifra principal es la **diferencia típica por viaje** (mediana), con la del total al lado.
- **Todos los % sobre lo cotizado:** *«en Google, 27 % menos que lo cotizado»* (o *«que lo facturado»* en lo ya comprado).
- **Nombres:**
  - *Facturado*, *Comprado sin factura*, *% del gasto*, *Por encima del presupuesto*, *Presupuesto del año / abr–dic*;
  - columnas *Valor cotizado*, *Diferencia (facturado − cotizado)*, *% sobre lo cotizado*, *Precio más barato en Google*, *Lo cotizado frente a Google*, *% del gasto en tiquetes*, *Rango: misma aerolínea – todo*;
  - *Gasto sin presupuesto* y la vista mensual dicen *gasto*, no *ejecución*.

**Compatibilidad:** solo cambia el HTML; lee los mismos payloads del `Code.gs` desplegado (#A98). La app de Laura no cambia.

**Verificado:**
- `npm run verify` en verde.
- `check-savings-analysis.cjs` (56 comprobaciones):
  - el tope por mediana;
  - 2026 desde abril y 2027 completo;
  - presupuesto a la fecha;
  - `varNeedsReview`;
  - los % de `ptVerdict` sobre lo cotizado y lo facturado;
  - `SA_MIN_EXACT`.
- Capturas con la base del 13-oct:
  - **Anual:** *Presupuesto abr–dic* $590,6 M, 65,2 % usado; *Usado a la fecha* 81,6 % de $471,7 M.
  - **Variación:** 30 solicitudes para revisar la carga; diferencia típica +1,1 % y +4,4 % en el total de las otras 333.
  - **Proyección:** 0 de 15 comparaciones exactas, así que sin cifra al año.
  - **Cotizado frente a facturado:** +8 % en 199 viajes, sin los 9 para revisar.

**Despliegue:**
1. Pegar `server/CostsDashboard.html` y crear la versión nueva del web app.
2. En el dashboard, *⟳ Actualizar datos*.

El push solo guarda el código en GitHub: la app no cambia.

---

## **#A100 — Aprobación del CFO por incumplir la política: anticipación y tarifa superior**
**Fecha:** 2026-10-14 · **Pedido por:** Yurani (13-oct: *"TODOS los tiquetes que no se soliciten dentro de la política… NO SE PROCESAN hasta que Alejandro apruebe"*) y Alejandro Gómez (CFO, 13-oct: *"Toda desviación de la política deberá ser aprobada directamente por mí… antes de la compra"*, desde el 19-oct). Diseño de David (14-oct). · **Estado:** Implementado; pendiente desplegar.

**Problema:** fuera de plazo se pide el 54 % de los viajes (informe del 13-oct). La plataforma solo marcaba la solicitud: el área de viajes la gestionaba igual y el tiempo empezaba a correr. Además, el servidor confiaba en la marca de anticipación que mandaba el navegador. No había forma de que el CFO aprobara antes de la compra, ni para la anticipación ni para una tarifa superior a la del manual.

**Solución:**
- **Anticipación** (8 días nacional, 30 internacional; vuelos y solo hospedaje). Una solicitud nueva de un solicitante que no cumple se crea en `PENDIENTE_APROBACION_POLITICA`:
  - El servidor recalcula la anticipación con la fecha de ida (`_policyLeadCheck_`) y corrige `VIOLACION POLITICA`.
  - El formulario pide una justificación obligatoria (10 a 500 caracteres), que se guarda en `JUSTIFICACION ANTICIPACION`. Una pestaña con la app anterior crea igual, sin justificación.
  - El solicitante recibe un correo **[EN ESPERA DE APROBACIÓN]**. El área de viajes no recibe nada.
  - **El área de viajes no la ve:** `getAllRequests*` la filtra en el servidor, y queda fuera de métricas, del dashboard de costos y de los recordatorios. El API rechaza cualquier gestión sobre ella (`_assertNotPolicyHold_` en dispatch).
  - **Quién aprueba:** el mismo responsable del presupuesto excedido (`budgetApproverEmail` / `budgetApproverName` del dashboard de costos). Cambiarlo allí lo cambia para las dos reglas, y los enlaces del anterior dejan de servir.
  - `procesarAprobacionesPolitica` (disparador cada 2 h, creado a mano en Activadores; el menú 13 da los pasos) le manda un resumen **solo en horario laboral** (`isWorkingHour`, como los demás resúmenes; David: *"no quiero estarlo molestando en fines de semana"*): una fila por solicitud (quién la pidió, quién viaja, ruta, fechas, cuándo, con cuánta anticipación y la justificación), con **Aprobar / Rechazar** al lado. Los enlaces van firmados (`policy_decision`) y abren una página para confirmar, con un comentario opcional.
  - **Aprobada:** pasa a `PENDIENTE_OPCIONES` y le llega al área de viajes como nueva (**[APROBADA POR EXCEPCIÓN]**, con copia al solicitante). Las métricas cuentan desde `policyApproved`.
  - **Rechazada o vencida** (7 días o pasó la fecha del viaje): `DENEGADO` con «No se aprobó la excepción por incumplimiento de la política de anticipación». Solo se avisa al solicitante. Nada se borra.
  - Lo que crea un **administrador** (registro de viajes ya comprados) no queda en espera, pero se marca. No aplica a solicitudes de cambio.
  - **El área de viajes las ve solo en un botón aparte**, «⏳ En espera de preaprobación (N)» (`getPolicyHeldRequests`, `PolicyHeldPanel`). Es de solo lectura y dice que no cumplen la política y no se gestionan. Nunca aparecen en la lista principal.
  - **Multidestino** (David, 14-oct: *"si el solicitante no puede hacer el primer viaje, pues no va a poder hacer los otros"*):
    - si cualquier tramo no cumple, todos los tramos esperan, enlazados en `GRUPO MULTIDESTINO`;
    - el formulario manda la llave y la marca del grupo, y el servidor además pone en espera un tramo si otro del mismo viaje ya espera;
    - en el resumen el viaje es una fila y una decisión cubre todos los tramos (aprobar, rechazar o vencer);
    - el solicitante recibe un solo correo por viaje.
- **Tarifa superior a la del manual** (TIPO mayor que el recomendado y con otro nombre):
  - Al confirmar costos se marca `REQUIERE APROB TARIFA` y la aprobación pide el voto del CFO. Usa el mismo rol `BUDGET_OVERRUN` y la columna `APROBADO PRESUPUESTO`: un voto cubre los dos motivos (`_requiresCfoVote_` en los 3 puntos del motor). Los avisos separan presupuesto (`budgetExceeded`) y tarifa (`requiresFareApproval`).
  - Antes de comprar (`APROBADO`), `setPurchaseInfo` no deja subir la tarifa por encima de la aprobada. Solo `SKIP_APPROVAL_ALLOWED` (Yurani y David) puede hacerlo. Corregir una reserva ya registrada sí se permite.
- **Aviso a los solicitantes** (pedido de David, 14-oct): hasta el 25-oct, al entrar ven una ventana con las reglas nuevas y deben tocar **«Entendido»**. La constancia (fecha y correo) queda en la hoja `CONSTANCIA AVISOS`, nunca en Script Properties.
- **Interruptor:** `policyApprovalEnabled: false` en la configuración del dashboard apaga las reglas. El menú 14 muestra las solicitudes en espera, quién aprueba y cuántas personas leyeron el aviso.

**Compatibilidad:**
- *Frontend nuevo + backend anterior:* `getFormBootstrap` no trae `policyApproval` → el formulario funciona como antes, sin justificación ni ventana.
- *Backend nuevo + pestaña con la app anterior:*
  - la solicitud queda en espera, sin justificación;
  - el panel del área de viajes no la recibe, porque el filtro está en el servidor;
  - el solicitante la ve con el estado sin traducir hasta recargar.
- Las solicitudes ya creadas no cambian. La marca de tarifa solo se pone en confirmaciones de costos posteriores al despliegue.

**Verificado:**
- `npm run verify` en verde.
- Nuevo `tools/check-policy-approval.cjs` (hoja sintética, sin correos reales):
  - anticipación en el servidor;
  - espera, justificación y avisos;
  - lo creado por un administrador;
  - filtro del área de viajes y bloqueos del API;
  - resumen ordenado por urgencia;
  - aprobar, rechazar, segundo clic, enlace manipulado, enlace de otra solicitud y aprobador cambiado;
  - vencimiento por 7 días y por fecha, y aprobar con el viaje ya pasado;
  - el resumen solo en horario laboral;
  - multidestino: espera de todo el viaje (también por un tramo ya en espera), una fila en el resumen, aprobar libera los 3 tramos, rechazar y vencer deniegan todos con un solo correo, y lo que crea un administrador no espera;
  - la lista de solo lectura (solo administradores);
  - anular una en espera;
  - disparador sin duplicar y, sin el permiso `script.scriptapp`, el menú 13 da los pasos para crearlo a mano y el 14 sigue funcionando;
  - métricas desde la aprobación;
  - tarifa: marca, motor de aprobación (el área sola no basta, con el voto del CFO queda APROBADO), bloqueo al registrar la compra;
  - interruptor;
  - aviso y su constancia.
- Ajustados `check-purchase-info-rules` y `check-fare-rules` (nuevo parámetro de `setPurchaseInfo`).

**Despliegue (en este orden):**
1. Apps Script: pegar `server/Code.gs` y guardar.
2. Correr el **menú 12** (crea las columnas nuevas, también `GRUPO MULTIDESTINO`).
3. Crear el activador del resumen **a mano**, con la misma cuenta de los demás activadores: editor de Apps Script → Activadores → + Agregar activador → `procesarAprobacionesPolitica`, implementación Principal, según tiempo, temporizador por horas, cada 2 horas. El menú 13 muestra estos pasos.
4. Crear la versión nueva del web app.
5. Push del frontend (la ventana del aviso y la justificación).
6. Revisar con el menú 14.

Rollback: versión anterior del web app. Las solicitudes en espera quedarían con su estado: aprobarlas a mano o apagar con `policyApprovalEnabled: false` antes.

**Ajuste al desplegar (14-oct, menú 13):** en producción el menú 13 falló con *«Los permisos especificados no son suficientes para llamar a ScriptApp.getProjectTriggers»*. El manifiesto del proyecto (`appsscript.json`) declara sus permisos y no incluye `script.scriptapp`, el que permite crear activadores desde el código. No se agregó: cambiar los permisos obliga a reautorizar el proyecto en producción y pone en riesgo los recordatorios y el respaldo diario (ver la sección de IA de `CLAUDE.md`). Los recordatorios ya se habían creado a mano por la misma razón. Ahora el menú 13 intenta crearlo y, si no puede, muestra los pasos para crearlo en Activadores. El menú 14 deja de fallar y remite a Activadores, y quitar el activador también explica cómo borrarlo a mano. El resumen, las decisiones y el formulario nunca usaron ese permiso.

### Ajuste del 15-oct: el aviso a los solicitantes no tiene fecha de fin
**Pedido de David:** *«me preocupa que una persona no entre de aquí al 25 y después, cuando vaya a entrar, el aviso ya no aparezca y diga que no fue informada»*.

**Cambio:**
- `_policyNoticeFor_` ya no mira la fecha (se quitó `POLICY_NOTICE_UNTIL`; `until` llega vacío). La ventana sale a cada solicitante hasta que toca **«Entendido»** y queda su constancia en `CONSTANCIA AVISOS`, entre cuando entre. No sale a los administradores ni con las reglas apagadas.
- **Si la constancia no se guarda,** la ventana ya no se cierra en silencio (#A49). Muestra el error y deja tocar «Entendido» otra vez; también ofrece «Continuar sin guardar», para no bloquear a nadie si el servidor falla. Sin constancia, el aviso vuelve a salir la próxima vez que la persona entre.
- El menú 14 dice que el aviso sale hasta que cada uno lo acepte, y cuántas constancias hay.

**De paso:** `check-policy-approval` fallaba desde el 15-oct, porque la solicitud de ejemplo se creaba con el reloj real y la prueba fija «hoy» en el 14-oct (la anticipación daba un día menos). El reloj de `Code.gs` en la prueba también queda en ese día.

**Verificado:**
- `npm run verify` en verde.
- La prueba del aviso ahora comprueba que el 26-oct y meses después sigue saliendo a quien no lo ha leído, y que no vuelve a quien lo aceptó.

**Despliegue:**
1. Pegar `Code.gs` y crear la versión nueva del web app **antes del domingo 25-oct**. Si no, el 26-oct deja de salir hasta que se pegue.
2. Push del frontend (el error al guardar la constancia).

Los dos funcionan con el otro lado en su versión anterior.

---

## **#A101 — Informe mensual de cumplimiento de la política, automático el primer día hábil**
**Fecha:** 2026-10-14 · **Pedido por:** Alejandro Gómez (CFO, correo del 13-oct a los gerentes: *"este informe, con los cuadros de honor y deshonor, se publicará cada mes"*) y David (14-oct: que le llegue solo a Alejandro el primer día hábil del mes siguiente, con toda la información de los informes que él adjuntó). Decisiones de David del 14-oct. · **Estado:** Desplegado el 14-oct; ajuste de la tarifa por mes de compra pendiente de pegar.

**Problema:** el informe del 13-oct (presentación de 13 láminas y Excel) se armó una sola vez, a mano, con la base exportada. Nada en la plataforma lo generaba ni lo enviaba, y Alejandro se comprometió con los gerentes a publicarlo cada mes. Su presentación además anuncia que el indicador entra en la revisión operativa mensual de cada unidad.

**Solución (`Code.gs`, sección #A101):**
- **Cuándo:** la pasada de `procesarAprobacionesPolitica` (cada 2 h, el activador de #A100) llama a `_mrMaybeSendMonthly_`.
  - Desde el **primer día hábil del mes** (`_mrFirstBusinessDay_`, festivos de Colombia con `_psHolidaysCO_`) y en horario laboral (`isWorkingHour`), envía **una vez** el informe del mes anterior.
  - El primero es el de octubre de 2026: sale el **martes 3-nov** (el lunes 2 es festivo, Todos los Santos).
  - Si esa pasada no corre, sale en la siguiente del mismo mes.
  - La constancia queda en la hoja oculta `INFORMES ENVIADOS`. Sin activador nuevo: el proyecto no puede crearlos desde el código (#A100). Nada en Script Properties.
- **Para quién:** quien aprueba en la configuración del dashboard (`budgetApproverEmail`, hoy Alejandro), con copia a Yurani y David (`MR_CC`, sin duplicar si uno de ellos es quien aprueba).
- **Qué trae** (lo mismo de la presentación del 13-oct):
  - las tres cifras del mes (pedidos fuera de plazo, comprados a tiempo, 0–1 noche en tarifa superior) frente al mes anterior;
  - nacional e internacional, medianas, pedidos a tiempo comprados tarde;
  - lo que pasó por el CFO (#A100): aprobadas, rechazadas, vencidas, en espera y tarifas superiores;
  - tendencia de 6 meses, unidades del mes (con su % de los últimos 3 meses);
  - cuadro de honor (≥ 4 viajes, ≤ 20 % fuera), cuadro de deshonor (≥ 4 viajes, ≥ 60 % fuera, con «pedidos por otro») y «quién pide fuera de plazo», los tres con los **últimos 3 meses**;
  - compras registradas después de hacerse, tarifa por duración y «Cómo se calculó».
  - Adjuntos: el mismo contenido en **PDF** (conversión HTML→PDF de Apps Script, sin permisos nuevos) y un **CSV** con el detalle de cada solicitud del mes (separador `;`, con BOM para Excel, **sin cédulas**). El `.xlsx` necesitaría `script.external_request` (#A62), así que no se usa.
- **Reglas** (las del 13-oct):
  - solo vuelos `RESERVADO` o `PROCESADO`, por el **mes de la solicitud** (decisión de David);
  - las modificaciones y lo registrado después de comprar (`SOLO POR TRAZABILIDAD`) no cuentan para la anticipación;
  - a tiempo = 8 días nacional / 30 internacional, desde la solicitud o desde la compra;
  - la tarifa sale **solo** de `TIPO DE COMPRA DE TKT`, nunca del texto del viajero (el informe del 13-oct la infería de agosto a octubre; desde el 8-oct la plataforma la registra).
  - La tendencia se recalcula en cada informe: lo pedido a fin de mes y comprado después aparece en la fila de su mes al mes siguiente.
- **Menú 15 (prueba):** pide un mes y envía ese informe **solo a quien lo corre**, sin copia ni constancia; dice cuándo sale el próximo automático. El menú 14 muestra el próximo envío y el último enviado.

**Compatibilidad:** solo lee la hoja de solicitudes; no cambia estados ni columnas. La única escritura es la hoja `INFORMES ENVIADOS`. El frontend no cambia. Si `budgetApproverEmail` falta, no se envía y queda un aviso en el registro.

**Verificado:**
- `npm run verify` en verde.
- Nuevo `tools/check-monthly-report.cjs` (hoja sintética, sin correos reales):
  - primer día hábil con festivos (3-nov-2026, 4-ene-2027);
  - cifras del mes y del anterior; modificaciones, registros posteriores, solo hospedaje, anuladas, en trámite y pruebas fuera;
  - tarifa solo registrada (también `TIIPO`);
  - CFO por decisión;
  - tendencia, unidades, cuadros y «quién pide» con ventana de 3 meses;
  - correo, CSV sin cédulas y adjuntos;
  - envío: no antes de octubre, no en festivo, no fuera de horario, una sola vez, ponerse al día, constancia convertida en fecha por Sheets, aprobador cambiado;
  - la pasada de cada 2 h lo envía;
  - menú 15 (solo a quien lo corre, mes vacío, mes mal escrito);
  - menú 14.
- **Con la base real del 13-oct** (en local, sin publicar) da exactamente las cifras de la presentación de Alejandro:
  - 375 viajes y 203 fuera de plazo (54 %);
  - 121 de 362 compras a tiempo (33 %);
  - medianas de 7, 1 y 6 días; 44 de 165 pedidos a tiempo comprados tarde;
  - nacional 48 % e internacional 20 %;
  - 18 registros posteriores y 33 modificaciones;
  - la tendencia mes a mes (sep: 82 viajes, 33 %).

**Despliegue:**
1. Va en el mismo pegado de `server/Code.gs` de #A100. El menú 15 aparece al recargar la hoja.
2. Probar con el menú 15 (por ejemplo, septiembre).

No necesita versión nueva del web app por sí solo, ni push del frontend: corre en el activador.

Rollback: versión anterior de `Code.gs`. Para frenar un envío sin tocar código, agregar a mano en `INFORMES ENVIADOS` una fila con `Cumplimiento de la política de viajes` en INFORME y el mes (`'2026-10`) en MES.

### Desplegado (2026-10-14)
David pegó `Code.gs` y creó el activador `procesarAprobacionesPolitica` (uno solo, cada 2 h). La prueba del menú 15 salió bien.

### Ajuste del 14-oct: la tarifa cuenta en el mes de la compra
**Pregunta de David:** el informe del 3-nov ¿trae todas las tarifas que se eligieron en octubre?

**No del todo.** La tarifa se contaba, como todo lo demás, en el mes de la **solicitud**. Por eso quedaban por fuera dos casos:
- una solicitud pedida a fin de mes y comprada después del primer día hábil, por ejemplo mientras espera la aprobación del CFO, no salía en ningún cuadro de tarifa: tampoco en el del mes siguiente, porque se pidió en el anterior;
- `_mrFares_` dejaba por fuera lo registrado después de comprar. Esa exclusión no estaba documentada: la regla era solo para la anticipación. En la base del 13-oct escondía SOL-000640, TIPO 2 en un viaje de 1 noche.

**Cambio (decisión de David):**
- el cuadro de tarifa y la tercera cifra del resumen cuentan las compras **hechas en el mes** (`buyMonth`, de `FECHA DE COMPRA DE TIQUETE`), incluidas las registradas después;
- la anticipación sigue por mes de solicitud;
- el CSV trae lo pedido **o** comprado en el mes, con dos columnas nuevas: *Cuenta en la anticipación del mes* y *Cuenta en la tarifa del mes*;
- el correo lo explica en el cuadro de tarifa y en «Cómo se calculó». En octubre agrega que la plataforma registra la tarifa desde el 8-oct (`MR_FARE_SINCE`).

**Verificado:**
- `check-monthly-report` con tres casos nuevos:
  - pedida en septiembre y comprada en octubre: entra en octubre;
  - pedida en octubre y comprada en noviembre: entra en noviembre;
  - registrada después: entra en la tarifa y no en la anticipación.
- Si se vuelve a contar por mes de solicitud, la prueba falla en 3 puntos.
- Con la base del 13-oct, octubre da 5 compras con tarifa: de 0 a 1 noche, 3 de 3 en superior (SOL-000635, 638 y 640); de 2 a 5 noches, 2 en la del manual. Las 12 compras de octubre sin tarifa son anteriores a la noche del 8-oct.

**Despliegue:** pegar `server/Code.gs` y guardar. No necesita versión nueva del web app ni otro activador: el informe corre en el activador, que usa el código guardado.

---

## **#A102 — Valor pagado en «Registrar reserva» y la corrección ya no cambia la fecha de compra**
**Fecha:** 2026-10-14 · **Pedido por:** David (*"sería bueno poner ahí el valor"*), con la pregunta abierta desde el 7-oct de tener el precio real sin esperar las facturas. Decisión de David: **opcional**. · **Estado:** Desplegado (frontend el 14-oct; `Code.gs` y `CostsDashboard.html` el 21-oct, con #A103).

**Problema:**
- Entre la compra y la factura pasan semanas. Mientras tanto, el dashboard de costos cuenta lo cotizado («Comprado sin factura»), aunque el área de viajes ya sabe cuánto pagó.
- Las columnas `VALOR PAGADO A AEROLINEA Y/O HOTEL` y `VALOR PAGADO A AVIATUR Y/O IVA` no sirven para eso: son el valor y el IVA de la **factura 1** y se llenan después del viaje.

**Solución:**
- **Dos columnas nuevas al final:** `VALOR COMPRA TIQUETES` y `VALOR COMPRA HOTEL` (las crea el menú 12, o el sistema la primera vez que hacen falta).
  - Pesos enteros con las reglas de #A79: con o sin puntos de miles; 0 vale; cualquier otro valor, mínimo $10.000.
  - Vacío = no se registró.
- **«Registrar reserva»:** bloque *Valor pagado (opcional)*.
  - Tiquetes en viajes con vuelo; hotel si hubo hotel (también en solo hospedaje).
  - Al lado, lo cotizado como referencia.
  - Vacío no bloquea. Un valor mal escrito avisa antes de guardar.
- **Validación en los dos lados:** gemelo `normalizePaidValue` (`utils/money.ts`) ↔ `_normalizePaidValue_` (`Code.gs`).
- **Guardado:** viaja en `setPurchaseInfo` (`paidTickets` / `paidHotel`).
  - Solo se toca la clave presente: una app anterior no lo borra; `''` lo borra.
  - Solo hospedaje no guarda valor de tiquetes.
  - Un valor inválido no deja nada a medias.
- **Quién lo ve:** la app solo muestra el bloque si el servidor manda la clave `purchasePaidTickets`. Al solicitante le llega vacío (`_hideFareInternals_`). El detalle se lo muestra a los administradores (*Valor pagado: …*).
- **Dashboard de costos:** «Comprado sin factura» usa lo pagado si está y, si no, lo cotizado, por separado para tiquetes y hotel (`_csComputeRowExecuted_`). Los textos del filtro, de la tarjeta, de *¿Cómo se calcula?* y del CSV lo dicen.
  - El estimado se marca con claves que empiezan por `_` (`_estimado`, `_estimadoConPagado`), y el conteo de facturas las ignora.
  - Antes era una sola clave, `_estimadoFromCotizado`.

**Error encontrado de paso: corregir una reserva cambiaba la fecha de compra.**
- **Causa:** la app no recibía la fecha guardada. El campo *Fecha de compra* de «Corregir reserva» arrancaba con la de hoy, y `amendReservation` la escribía.
- **Efecto:** en la base del 13-oct, 24 de las 26 reservas corregidas tienen como fecha de compra el día de la corrección.
- **16 cambiaron de fecha:** SOL-000100, 107, 202, 230, 249, 270, 435, 465, 494, 495, 516, 526, 527, 545, 552 y 635.
- **4 cambiaron de mes**, y con eso su mes en el dashboard y su «comprado a tiempo»: SOL-000100 y 107 (de abril a mayo), 249 (de junio a julio) y 495 (de septiembre a octubre).

**Arreglo:**
- `mapRowToRequest` manda `purchaseDate` (`AAAA-MM-DD`), y el modal arranca con esa fecha (también en una reserva parcial). Con un servidor anterior sigue la de hoy.
- Al corregir, si solo cambió la compra (aerolínea, canal, tarifa, hotel o valor pagado) y nada de la reserva (PNR, tarjeta, fecha, archivos ni nota), se guarda con `setPurchaseInfo` y **no se llama a `amendReservation`**. No se reescribe la fecha ni se envía al viajero un correo de corrección por un dato que no ve. El aviso antes de guardar lo explica.
- **Las 16 fechas no se tocan desde el código.** La fecha real de compra no se guardó en ningún lado. La mejor pista es la del registro de la reserva (`EVENTOS_JSON`), pero Laura pudo haber escrito otra. Si se quieren corregir, que el área de viajes confirme cada una y la corrija a mano en la hoja (*sugerir y que una persona confirme*).

**Compatibilidad:**
- **App nueva con servidor anterior:** no hay clave, no hay bloque; la fecha y la corrección funcionan como antes.
- **Servidor nuevo con app anterior:** no manda el valor pagado, nada se borra, y la corrección sigue enviando correo.

**Verificado:**
- `npm run verify` en verde.
- `check-cost-rules`: 14 casos del valor pagado; los dos lados coinciden.
- `check-purchase-info-rules` (hoja en memoria):
  - columnas al final;
  - solo el valor pagado, sin tocar la compra;
  - app anterior sin la clave;
  - vacío borra solo el que viene;
  - inválido sin escritura a medias;
  - solo hospedaje;
  - la app lo recibe y el solicitante no;
  - `purchaseDate`;
  - el dashboard con y sin valor pagado, y hotel en 0;
  - lo estimado no cuenta como factura.
- **En la app real** (Vite contra `Code.gs` con datos ficticios, Chrome sin pantalla):
  - el bloque aparece y rechaza $5.000;
  - «Corregir reserva» muestra la fecha guardada (9-oct, no la de hoy);
  - guardar solo el valor pagado pide confirmación sin correo, deja $612.400 en la hoja, la fecha y el PNR iguales, y **0 correos**.

**Despliegue:**
1. Pegar `server/Code.gs` y `server/CostsDashboard.html`.
2. Menú 12 (crea las dos columnas; opcional, se crean solas al primer uso).
3. Crear la versión nueva del web app.
4. Push del frontend.

En cualquier orden funciona, pero el bloque solo aparece cuando están los dos lados.

**Rollback:** frontend = revert; backend = versión anterior del web app. Las columnas nuevas pueden quedarse.

---

## **#A103 — «Cambiar mi viaje»: cambios de viaje simplificados, con su costo visible**
**Fecha:** 2026-10-19 · **Pedido por:** Yurani (15-oct); reglas de David (15-oct); prototipo aprobado por Yurani (19-oct, con las propuestas de la §9 de [docs/plan-cambios-de-viaje.md](docs/plan-cambios-de-viaje.md)). · **Estado:** Desplegado el 2026-10-21.

**Problema:**
- Los viajeros no usaban el cambio de la plataforma: el botón estaba escondido en el detalle y abría el formulario completo. Pedían los cambios por correo o por teléfono, sin trazabilidad.
- Con un tiquete comprado, la hija del cambio llevaba el costo del viaje entero y la original se anulaba: no se veía cuánto costaba **el cambio**. Yurani vio la «jugada» de pedir Basic y agregar la maleta después: el viaje salía casi al doble y nadie lo notaba.

**Solución (viajero):**
- **Botón grande 😕 «¿Necesita cambiar su viaje?»** en el panel y **«😕 Cambiar mi viaje»** en el detalle. Formulario corto: fechas, horas, destino y equipaje (varios a la vez), resumen antes / ahora y motivo obligatorio (10 a 500 caracteres).
- **Plazo:** hasta las 5:00 p. m. del día hábil anterior al vuelo; si ese día es sábado, 12:00 m. Domingos y festivos de Colombia no cuentan. La fecha nueva también tiene que dar tiempo. Con el viaje en curso solo se cambia el regreso. Después del plazo, el portal dice a quién escribir (`ADMIN_EMAIL`).
  - Gemelo `utils/changeWindow.ts` ↔ `_changeDeadline_` / `_tripChangeWindow_`.
- Bajo cada fecha, el día elegido en palabras («Miércoles 4 de noviembre»; «(no cambia)» si es la misma) y bajo cada hora, la de antes. Nunca «Hoy:», que se leía como la fecha de hoy (David, 20-oct, al probar en el entorno local).
- Aviso de la maleta pedida después de comprar, en el formulario, el correo y el detalle. En el formulario de solicitudes, una línea junto a la casilla de la maleta: *«agregarla después cuesta el cambio y la diferencia de tarifa»*.
- **Aviso del sistema nuevo** en el panel del viajero y en el del área de viajes, hasta tocar «Entendido» (por navegador).
- **Explicación al tocar el botón la primera vez** (David, 20-oct): ventana corta *«Así se cambia un viaje ahora»* (dónde se pide, el plazo, el costo si ya está comprado, el tiquete actual sigue valiendo). «Entendido, continuar» deja la constancia en `CONSTANCIA AVISOS` con el aviso `cambios-de-viaje-2026-10` (el mismo `ackPolicyNotice` de #A100, que ahora acepta los dos ids) y no vuelve a salir, entre desde donde entre; «Ahora no» la deja para la próxima. Solo solicitantes. Si la constancia no se guarda, lo dice y deja reintentar o seguir.

**Solución (servidor):**
- Acción `requestTripChange`: el navegador manda **solo lo que cambia**. El servidor arma la hija desde la fila de la original y la crea con el mismo `requestModification` de siempre (dueño, estados, un cambio vivo #A63). La OT de la original se copia tal cual.
  - La hija lleva `CAMBIO PEDIDO (JSON)` (v: 1): antes / ahora, tipos, si el tiquete estaba comprado, lo que costó el viaje (lo pagado #A102 o lo cotizado) y la compra de la original.
  - Lo escribe solo el servidor (variables por ejecución); un cliente no lo puede inyectar.
  - Las anticipaciones de #A100 no aplican a los cambios: su regla es el plazo.
- **Tiquete ya comprado:** la hija lleva **solo el costo del cambio** (penalidad + diferencia de tarifa + hotel; columna `PENALIDAD CAMBIO`). La original **no se anula**: al registrar la reserva del cambio queda «Cambiada» (`REEMPLAZADA POR`) y su costo sigue contando. No se puede anular ni volver a cambiar; se cambia la vigente.
  - Presupuesto: no se excluye la original.
  - Cadena de Suministro: se mide con el viaje con el cambio (original + cambio > $1.200.000).
  - Estadísticas de compra, proyección de ahorro y comparador de precios: un cambio comprado no es una compra de tiquetes nueva.
  - El rastreo de precios (`Rastreo.gs`) no lo busca en Google.
- **Sin comprar:** se cotiza de nuevo y la original se anula al aprobarse, como antes. Las hijas de antes (sin JSON) siguen igual.
- **Todo cambio pasa por el aprobador**, aunque cueste $0. Correo **APROBACIÓN DE CAMBIO** con qué cambia, el motivo, lo que costó el viaje, el costo del cambio, la penalidad y el viaje con el cambio.
- El área de viajes registra cambios a nombre del viajero **sin plazo** (queda quién lo registró), con enlace al formulario completo.

**Solución (área de viajes y control):**
- *Revisar cambio*: lo de antes y lo de ahora, **lo que ya se compró** (PNR, aerolínea, canal, tarifa, valor pagado, tarjeta, archivos) y un **mensaje para la agencia** con botón de copiar. Botón «ACEPTAR Y COTIZAR».
- *Confirmar costos* en modo cambio: Penalidad y cargos, Diferencia de tarifa y Hotel, con el viaje original, el cambio y el total al lado.
- *Registrar reserva*: la compra de la original como punto de partida.
- **Control** (aprobado por Yurani):
  - *Métricas → 🔄 Cambios* (filtros, totales, por unidad, CSV);
  - sección **Cambios de viaje** del dashboard de costos (cada líder ve solo sus unidades; filtro en el servidor, en caché);
  - sección «Cambios de viaje» del informe mensual.
- Al solicitante no le llegan la penalidad, lo pagado ni la tarjeta (`_hideFareInternals_`).

**Error encontrado de paso:** `ReservationModal` proponía la fecha de compra en UTC (`toISOString`): después de las 7 p. m. quedaba el día siguiente (SOL-000633, 637 y 638; en 637 la compra quedaba después del vuelo). Ahora es la fecha de Bogotá; los mínimos de fecha del formulario de solicitudes, la del navegador.

**Compatibilidad:**
- **App nueva con servidor anterior:** sin la clave `tripChange` en el bootstrap, todo sigue con el formulario de siempre.
- **Servidor nuevo con app anterior:** el formulario completo sigue funcionando (`requestModification` sin JSON = reglas de antes).
- Las columnas nuevas (`CAMBIO PEDIDO (JSON)`, `PENALIDAD CAMBIO`, `REEMPLAZADA POR`) las crea el menú 12 o el sistema la primera vez.

**Verificado:**
- `npm run verify` en verde, con el chequeo nuevo `tools/check-trip-change.cjs`:
  - plazo igual en la app y en el servidor día por día de 2026 a 2031, y la ventana en más de 100 días a cinco horas distintas;
  - dueño, motivo, que algo cambie, un cambio vivo, plazo (el área de viajes sin plazo), fecha nueva, solo el regreso, viaje terminado, destino de la lista, solo hospedaje, OT de antes;
  - JSON no inyectable;
  - penalidad (decimales, mayor que el costo), presupuesto, Cadena de Suministro;
  - correo al aprobador;
  - la original comprada no se anula y queda «Cambiada»; la no comprada y los cambios de antes, como siempre;
  - cambio sobre un cambio;
  - estadísticas, control de cambios, dashboard por unidad (permisos, sin correos), informe y lo que ve el viajero.
- **Entorno de prueba local** (`npm run prueba:local`, nuevo: el build de producción contra `Code.gs` real con la base exportada del 19-oct; correos a una bandeja local, nunca enviados):
  - recorrido completo por la API: pedir el cambio, aceptar, cotizar con penalidad, aprobar desde el botón del correo, registrar la reserva con PDF; la original queda «Cambiada»;
  - en Chrome real: aviso, botón, lista con el plazo de cada viaje, formulario, aviso de la maleta, confirmación; panel de Laura, *Revisar cambio*, *Confirmar costos*; dashboard de costos. Sin errores de JavaScript.

**Despliegue:**
1. Pegar `server/Code.gs` y `server/CostsDashboard.html` (incluyen #A104).
2. Pegar `tools/comparador-precios/apps-script/Rastreo.gs` en el proyecto aparte del rastreo.
3. Menú 12 (opcional: las columnas se crean solas).
4. Crear la versión nueva del web app.
5. Push del frontend.

Cualquier orden funciona: el botón nuevo aparece cuando están los dos lados.

**Rollback:** frontend = revert; backend = versión anterior del web app (las hijas creadas siguen el flujo de antes y las columnas pueden quedarse).

---

## **#A104 — Comparador de precios: la cifra de ahorro solo con lo comprado y comparaciones exactas**
**Fecha:** 2026-10-19 · **Pedido por:** David (*«está arrojando 5.700.000 de ahorro… garantiza que sean reales… comparando tarifas equivalentes… cuando el vuelo es de 2 o 3 personas»*). · **Estado:** Desplegado el 2026-10-21, con #A103 (`Rastreo.gs` pegado en el proyecto aparte).

**Auditoría (base del 19-oct, 662 solicitudes, 60 búsquedas):**
- La cifra que vio David ($5,77 M a las 9:16 a. m.; $6,06 M a las 10:45) era el titular por defecto («Con la tarifa del manual»).
- **La aritmética estaba bien:** Google se busca con el mismo número de pasajeros y su precio es el total del grupo (SOL-000658, 3 pasajeros: $7.028.160 por los tres; SOL-000652, 2 pasajeros, Clic en Google $722.110 frente a $715.928 pagados). Ida y regreso bien sumados, solo directos a ±2 h, todo en pesos.
- **No era «lo que nos podríamos haber ahorrado»:**
  - el 46 % era de viajes sin comprar (esperando aprobación o compra), y había uno denegado;
  - el 44 % eran comparaciones aproximadas (LATAM, Clic, TIPO 3, bodega), donde Google muestra una tarifa más barata que la del manual;
  - un solo viaje internacional de 3 pasajeros, sin comprar y con el cotizado cambiado después de la búsqueda, ponía el 27 %;
  - se usaba lo cotizado de hoy, no lo pagado;
  - solo $1,04 M era con la misma aerolínea: el resto exigía cambiarse de aerolínea (Wingo, JetSMART) y, en SOL-000652, de aeropuerto (Olaya Herrera frente a Rionegro).

**Arreglo (servidor, `_ptBuildTracking_`):**
- Lo **denegado o anulado** no se compara.
- Cada viaje dice si está **comprado** (RESERVADO o PROCESADO) y con qué se compara:
  - búsqueda al comprar: **lo pagado** (#A102) o, si no se registró, lo cotizado;
  - sin comprar: **los costos vigentes** que dejó el área de viajes (David, 20-oct; al principio era lo cotizado en el momento de la búsqueda, y la primera cotización de Miami, después corregida, sumaba $3 M que no eran reales).
  - El % va sobre eso (#A99).
- Totales nuevos de **lo comprado** con búsqueda al comprar: `purchased`, `purchasedSameFare`, `purchasedExact`.
- **«Exacta» exige el mismo producto:** si se pidió una hora y Google no tenía vuelo a ±2 h, o si la referencia tiene escala, es aproximada (`_ptProductGap_`). El aeropuerto de Medellín no cuenta: **Rionegro y Olaya Herrera son el mismo destino** (David, 20-oct; la primera versión lo marcaba aproximado).
- Se quitó `possibleSavings` (sumaba solo los viajes a favor): la diferencia siempre es neta.

**Arreglo (dashboard):**
- Por defecto: **«Solo comparaciones exactas»** + casilla nueva **«Solo viajes ya comprados»** (marcada).
- **El titular dice:** «En N viajes ya comprados con comparación exacta, se pagaron $A y lo más barato en Google sumaba $B: $C menos (P % de lo pagado). Con la misma aerolínea…».
  - Aviso de muestra pequeña con menos de 15.
  - Lo no comprado en una línea aparte, fuera del total.
- Tarjeta «Diferencia con Google» con la misma aerolínea al lado.
- Leyendas corregidas: el % es sobre lo pagado o cotizado; qué búsqueda se usa; Clic «no apareció en esta búsqueda».
- Cada viaje muestra lo que se compara y, en su lectura, las horas entre la búsqueda y la compra.
- La muestra de la **proyección** usa solo lo comprado y lo pagado.

**Cifra con la base del 19-oct** (con el aeropuerto de Medellín como un solo destino):
- **5 viajes ya comprados** con comparación exacta:
  - se pagaron $3.518.462 y en Google había $2.508.705: **$1.009.757 menos (28,7 %)**;
  - **con la misma aerolínea (4 con dato), $89.384 (3,2 %)**.
- **Todos los rastreados, comprados o no, contra lo cotizado por el área de viajes** (lo que pidió David el 20-oct), tarifa con tarifa:
  - TIPO 1 (sin maleta), 6 viajes: $1.350.270 (30,5 %); con la misma aerolínea, $159.509 (4,6 %);
  - TIPO 2 con maleta de mano, frente a lo más barato de Avianca (Classic), JetSMART o Wingo, que son las aerolíneas en que Google muestra el precio con maleta: 9 viajes, Google **$358.497 más caro** (−5,5 %); Google más barato en 6;
  - con bodega o TIPO 3 nacional, frente a Avianca Classic: 4 viajes, Google $716.474 más caro;
  - todos los nacionales, 19 viajes: **$275.299 (2,0 %)**; Miami (3 pasajeros): $1.641.342, y con LATAM, la misma aerolínea, $112.011.
- Es un indicio, no una cifra para proyectar: #A99 pide 15 comparaciones exactas. La cuenta de pasajeros estaba bien.

**Pendiente, sin código (decisión del 21-oct):** si el estudio sigue, repetir la búsqueda al registrar la compra cuando la última tiene más de 6 h. Hoy se busca al quedar APROBADO, a veces días antes de comprar (SOL-000647: 47 h). Cuesta búsquedas de SerpApi.

**Verificado:**
- `check-price-tracking`: comprado, lo pagado, cotizado vigente, denegado fuera, totales de lo comprado, % sobre lo pagado, hora y escala (el aeropuerto de Medellín no cuenta).
- `check-savings-analysis`: por defecto exactas y comprados; la muestra solo con lo comprado y lo pagado; servidor anterior sin la casilla.
- **Con la base real** (`Code.gs` y el JavaScript del dashboard en el entorno local y en Chrome): el titular da la cifra de arriba.

**Despliegue y rollback:** con #A103 (`Code.gs` y `CostsDashboard.html`). Un dashboard nuevo con un `Code.gs` anterior no muestra la casilla y sigue como antes.

---

## **#A105 — Las fechas siempre se ven y se escriben día/mes/año**
**Fecha:** 2026-10-21 · **Pedido por:** David (*«ninguna persona debería ver las fechas en un formato diferente, ni debería tener que ingresarlas tampoco en un formato diferente… y que en el Google Sheets se registren correctamente»*). · **Estado:** Desplegado el 2026-10-21, con #A103.

**Síntoma:**
- El campo de fecha del navegador (`<input type="date">`) se ve con el formato del idioma del computador. Con Chrome en inglés salía `10/21/2026` (mes/día/año), por ejemplo en *Registrar reserva*, y se escribía en ese orden.
- Dos cifras en pesos del detalle dependían del idioma del navegador (`toLocaleString()` sin `'es-CO'`): el aviso de Cadena de Suministro y los costos confirmados podían salir con comas. El aviso traía el tope escrito como `$1,200,000`.
- La fecha de *Soportes* (`toLocaleDateString()`) también dependía del idioma.

**Causa raíz:** el campo nativo de fecha no deja elegir el formato; lo decide el navegador.

**Arreglo:**
- **`components/DateInput.tsx`**, un campo propio que reemplaza los 10 campos de fecha de la app:
  - formulario (tramos, ida, regreso, fecha de nacimiento);
  - «Cambiar mi viaje»;
  - *Registrar reserva* (fecha de compra);
  - los filtros *Desde/Hasta* de Métricas y de *Compras y costos*.
- **Cómo funciona:**
  - se ve y se escribe `DD/MM/AAAA`, y las barras se ponen solas (`04112026` → `04/11/2026`);
  - el botón del calendario abre el del navegador (`showPicker`), que queda invisible y solo sirve para elegir;
  - el navegador no deja enviar una fecha que no existe (31/02) ni una fuera del mínimo o el máximo, y dice por qué (*«La fecha no puede ser antes del 21/10/2026.»*).
  - El valor que entra y sale sigue siendo `AAAA-MM-DD`, así que el servidor, la hoja y el resto de la app no cambian.
- **Panel móvil y sidebar** (`AdminMobile.html`, `AdminSidebar.html`): `attachDmyDateField('f_fechaNac')` hace lo mismo en la fecha de nacimiento. El campo original queda oculto con el valor `AAAA-MM-DD`, así que la lectura y el guardado no cambian.
- **Pesos y fechas del detalle y de *Soportes*:** con `'es-CO'` (y `America/Bogota`), y el tope escrito como `$1.200.000`.
- **Notas de trazabilidad en `OBSERVACIONES`** (reserva parcial, etapa saltada, reversión a selección, aprobación saltada, corrección de costos): la hora va `dd/MM/yyyy HH:mm`. Antes iba `yyyy-MM-dd HH:mm`. Son texto: nada las lee de vuelta y las anteriores se quedan como están.

**Google Sheets:** ya estaba bien y no se tocó.
- Revisado en la base del 19-oct: `FECHA IDA` (662), `FECHA VUELTA` (505), `FECHA SOLICITUD` (653) y `FECHA DE COMPRA` (471) son fechas de verdad, no texto. Ningún día pasa de 31, así que ninguna quedó con día y mes al revés.
- Cómo se ven en la hoja lo decide el formato de la columna, no la app.
- La columna de fecha de aprobación de «aprobación saltada» se sigue escribiendo `AAAA-MM-DD HH:mm`, que la hoja entiende igual con cualquier configuración regional. Cambiarla podía invertir día y mes.

**Lo que queda igual:** los campos de hora (`type="time"`) siguen el idioma del navegador (7:00 a. m. o 07:00). Son horas, no fechas, y se leen igual.

**Verificado:**
- `npm run verify` en verde.
- **Prueba de punta a punta en la app real**: entorno local con `Code.gs` y la base del 19-oct, en Chrome **en inglés** (`en-US`), donde antes salía mes/día/año.
  - **Formulario:**
    - escribir `10112026` muestra `10/11/2026` y el calendario queda igual;
    - lo elegido en el calendario se ve `12/11/2026`;
    - una fecha pasada y el 31/02 no pasan, con su mensaje.
  - **«Cambiar mi viaje»:** el regreso escrito `15/11/2026` llega al servidor como `2026-11-15` (día y mes en su lugar).
  - **Registrar reserva:** la fecha de compra se ve `21/10/2026`.
  - **Panel móvil:** la fecha de nacimiento guardada se ve `25/07/1990`; escribir `03111985` guarda `1985-11-03`.
  - Sin errores de JavaScript.
- `check-gas-syntax`, `check-trip-change`, `check-policy-approval` y `check-invoice-review` en verde.

**Despliegue:**
- **Frontend:** con el push.
- **`Code.gs`, `AdminSidebar.html` y `AdminMobile.html`:** pegar con los de #A103.
- **En cualquier orden:** ningún lado depende del otro.

**Rollback:** revert del commit; backend = versión anterior del web app.

---

## **#A106 — «Cambiar mi viaje»: primero la plataforma; después del plazo, a quién llamar**
**Fecha:** 2026-10-22 · **Pedido por:** Yurani (22-oct, sobre las preguntas 6 y 8 de [docs/plan-cambios-de-viaje.md](docs/plan-cambios-de-viaje.md): *«la teoría es que cada usuario lo pida desde su perfil»*; *«colocar el teléfono de Lau y el de Diego por si no responde Lau»*) y David (*«que se incentive al usuario a utilizar la plataforma por sobre todas las cosas»*; que los roles y teléfonos se puedan cambiar sin tocar código). · **Estado:** Desplegado el 2026-10-22 (Apps Script por David; frontend `51ae8de`, revisión `00218` de Cloud Run).

**Problema:**
- Después del plazo, la app solo mostraba el correo del área de compras. Yurani pidió los celulares de Laura y, si no responde, de Diego.
- El texto no insistía en que todo cambio se pide por la plataforma. El aviso de Laura decía «si un cambio le llega por correo, regístrelo», lo que invitaba a seguir pidiendo por fuera.

**Solución:**
- **Tabla en MISC** con `CONTACTO CAMBIOS · CORREO`, `· NOMBRE` y `· CARGO`, como la de accesos al dashboard (#A76): encabezados buscados por nombre en las filas 1 a 3, una fila por persona en el orden en que se llama, máximo 3.
  - **El celular sale de la columna `Celular` de USUARIOS** (#A74), para que se corrija en un solo lugar. Si alguien no tiene uno válido, se muestra su correo.
  - **Menú 16. Contactos para cambios de viaje:** crea la tabla la primera vez con Laura Molina (área de compras, `compras.equitel@…`) y Diego Caballero (director de compras, `directorcompras@…`), muestra el mensaje que ve el viajero y avisa qué falta (correo fuera de USUARIOS, sin celular, sin nombre o cargo, más de 3).
  - **Caché** de 10 minutos en `CacheService` (no Script Properties), para no leer MISC y USUARIOS en cada inicio de sesión. El menú 16 la limpia.
  - **Sin tabla, o si no se puede leer:** el correo del área de compras, como antes.
- **Servidor:**
  - el bootstrap manda `tripChange.contacts` (nombre, cargo, celular, correo);
  - el error de plazo vencido dice «Si es urgente, llame a Laura Molina (área de compras), 313 325 1690; si no responde, a Diego Caballero (director de compras), …».
- **App, viajero:**
  - el aviso del panel y la explicación de la primera vez dicen que los cambios se piden ahí, «ya no por correo, teléfono ni WhatsApp», y que si escribe o llama le pedirán que lo haga por la plataforma;
  - arriba de la lista de viajes, una línea con lo mismo;
  - los teléfonos aparecen **solo cuando ya no se puede pedir el cambio** (un recuadro debajo de la lista y en el aviso «No se puede pedir este cambio»), en orden y se pueden tocar para llamar (`tel:`).
- **App, área de compras:**
  - el aviso del panel dice que, dentro del plazo, le pida al viajero que lo haga en la plataforma, y que registre el cambio solo si ya pasó el plazo y es urgente;
  - en «Solicitar Cambio», si el viajero todavía está en plazo, un recuadro amarillo lo dice y hasta cuándo. No bloquea: sugiere, y la persona decide.
- **Los dos avisos del panel vuelven a salir una vez** con el texto nuevo (llaves `…_v2`).
- **De paso:** se quitó el doble punto en «5:00 p. m..» y «12:00 m..» en el mensaje de plazo vencido (servidor y app), en «Puede pedir el cambio hasta…» y en el aviso de la fecha nueva.

**Datos (copia del 19-oct):**
- Laura tiene en USUARIOS el 313 325 1690, el mismo que dio Yurani.
- Diego tiene el 310 245 1569, y Yurani dio el 323 295 8507: **hay que actualizarlo en USUARIOS** antes de que se muestre.

**Compatibilidad:**
- **App nueva con servidor anterior:** no llega `contacts` y se muestra el correo, como antes.
- **Servidor nuevo con app anterior:** la app ignora `contacts` y sigue con el correo. El error de plazo vencido ya trae los teléfonos.

**Verificado:**
- `npm run verify` en verde.
- `check-trip-change`, contactos:
  - sin tabla, lista vacía y el correo;
  - el menú crea la tabla al lado (con una columna libre) sin tocar lo demás, y no la duplica;
  - la app recibe los contactos en orden con el celular de USUARIOS (también cuando Sheets lo da como número);
  - el error de plazo vencido trae los dos teléfonos y sin doble punto;
  - sin celular se muestra el correo y el menú lo avisa;
  - máximo 3;
  - con un encabezado suelto, el menú no adivina.
- **En la app real** (entorno local con `Code.gs` y la copia del 19-oct, Chrome; el entorno crea la tabla como el menú 16):
  - aviso del panel y explicación con «ni WhatsApp» y los teléfonos (enlace `tel:`);
  - un viaje que sale hoy aparece como vencido, con un solo recuadro de a quién llamar, en orden;
  - el servidor rechaza el cambio con el mensaje y los teléfonos;
  - Laura ve el aviso nuevo y, en «Solicitar Cambio» de un viaje en plazo, el recuadro amarillo;
  - sin errores de JavaScript.

**Despliegue:**
1. Actualizar el celular de Diego en USUARIOS a 323 295 8507 (sidebar *Gestionar Usuarios* o panel móvil).
2. Pegar `server/Code.gs`.
3. Correr el **menú 16** y revisar el mensaje.
4. Crear la versión nueva del web app.
5. Push del frontend.

En cualquier orden funciona; sin el paso 3, se sigue mostrando el correo.

**Rollback:** frontend = revert; backend = versión anterior del web app. La tabla de MISC puede quedarse.

---

## **#A107 — No existe un «área de viajes»: es el área de compras**
**Fecha:** 2026-10-22 · **Pedido por:** David (*«Laura no es del área de viajes… el área de viajes no existe… Laura es parte de compras y ella debe aparecer de esa manera»*). · **Estado:** Desplegado el 2026-10-22 (Apps Script por David; frontend `51ae8de`, revisión `00218` de Cloud Run).

**Problema:** la app, los correos, el dashboard de costos, el sidebar, el panel móvil y las guías decían «el área de viajes» (y a veces «equipo de viajes» o «Analista de viajes»): unas 340 veces. Ese equipo no existe; Laura es del área de compras.

**Arreglo:**
- **Texto que ve la gente:** se reemplazaron «área de viajes» → «área de compras», «equipo de viajes» → «equipo de compras» y «Analista de viajes» → «Analista de compras».
  - **Dónde:** pantallas de la app; correos y mensajes de `Code.gs`; `CostsDashboard.html`, `AdminSidebar.html` y `AdminMobile.html`; guías de usuario, de administrador y de la hoja (con sus PDF); la presentación de impacto; las dos infografías (PDF reimpresos, mismas páginas) y el correo introductorio.
  - **También en:** comentarios, pruebas, planes y CLAUDE.md, para que nadie lo vuelva a escribir.
- **Se queda igual:** «Gestión de Viajes» y «Sistema Viajes Equitel» (el nombre de la plataforma y del remitente) y «grupo de viajes» (un conjunto de viajes). Las entradas anteriores de este diario conservan el nombre de su momento.
- **Contactos para cambios (#A106):** el cargo de Laura en la tabla del menú 16 es «Área de compras».
- `Rastreo.gs` (proyecto aparte) solo cambió en comentarios: **no hay que volver a pegarlo**.

**Verificado:**
- `npm run verify` en verde (las pruebas usan los textos nuevos).
- 0 menciones en la app compilada, en `Code.gs` ni en las tres páginas del servidor; 0 en los PDF de las guías.
- En la app real (entorno local, Chrome): los textos de «Cambiar mi viaje» dicen «Laura Molina · Área de compras», sin errores de JavaScript.

**Despliegue:** con #A106: pegar `Code.gs`, `CostsDashboard.html`, `AdminSidebar.html` y `AdminMobile.html` → menú 16 → versión nueva del web app → push del frontend.

---

## **#A108 — Revisión de seguridad del 22-oct: Node 24, `serve` con dependencias corregidas y Chart.js verificado**
**Fecha:** 2026-10-22 · **Pedido por:** David (revisión urgente de las vulnerabilidades publicadas en octubre). · **Estado:** Desplegado el 2026-10-22 (Apps Script por David; frontend `51ae8de`, revisión `00218` de Cloud Run). Informe completo: [docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md).

**Hallazgos que afectaban:**
- **La imagen de Cloud Run usaba `node:20-alpine` sin versión fija.** Node 20 no tiene soporte desde abril de 2026 y no recibe la corrección del 20/21-oct (10 CVE, entre ellos CVE-2026-111497, Brotli).
- **`serve` 14.2.6 (la última) fija `compression` 1.8.1**, con una denegación de servicio (GHSA-vc2v-76pw-4v95). Además se instalaba global, sin lockfile, así que ningún arreglo del lockfile llegaba a producción.
- **`npm audit`:** 6 avisos (5 altos). Además de compression: brace-expansion y fast-uri, en producción dentro de `serve`; vite 6.4.3 y source-map-js, de desarrollo.

**Arreglo:**
- **Dockerfile:**
  - `node:24.22.1-alpine` en las dos etapas;
  - en la imagen final, `serve` se instala con `npm ci --omit=dev --ignore-scripts` desde el lockfile y arranca con `./node_modules/.bin/serve`.
- **`package.json`:**
  - `overrides` con versiones exactas: compression 1.8.2, brace-expansion 1.1.21, fast-uri 3.1.8, source-map-js 1.2.2. No se usaron versiones de hace pocos días;
  - `vite` 6.4.4;
  - `allowScripts` solo para esbuild (npm 11 bloquea los demás).
- **`CostsDashboard.html`:** Chart.js 4.4.1 con SRI, usando `dist/chart.umd.js` del paquete oficial (jsDelivr lo sirve igual).
- **`MIGRACION.md`:** Node 24 y npm 11.

**No aplica:** Next.js, React Server Components, la librería de envío de correo, sharp, PHP y PostgreSQL. Ningún paquete comprometido está en el lockfile, y los 236 vienen del registro oficial con integridad.

**Verificado:**
- `npm audit` en 0 (todo y solo producción).
- Node 24.22.1 de nodejs.org con SHA256 y firma válidos.
- `npm run verify` en verde con Node 24. Con Node 20 también instala y compila.
- Las dos etapas del Dockerfile, reproducidas con Node 24: compila, sirve, gzip con compression 1.8.2.
- La app en el entorno local con Node 24: pantallas del viajero y de Laura, dashboard de costos con Chart.js verificado y panel móvil, sin errores de JavaScript ni correos.

**Pendiente (David):**
1. Autorizar el push.
2. ~~Confirmar que Cloud Build usa el Dockerfile~~: confirmado con `gcloud` el 22-oct. El activador corre `docker build .`, y la construcción del 21-oct (la que sirve hoy) usó `node:20-alpine` y `serve` global.
3. Node 24.22.1 en el PC y el Mac.
4. Python 3.14.9 en el PC.
5. Revisar los permisos del manifiesto de Apps Script.

Claude, desde el 30-oct: fijar markdown-it 14.3.3.

**Despliegue:** pegar `CostsDashboard.html` (ya hace falta por #A107) → push del frontend (lo construye Cloud Build con Node 24). Si la construcción falla, Cloud Run sigue con la versión anterior.

**Rollback:** revert del commit; el `CostsDashboard.html` anterior.

---

## **#A109 — Cambio de un viaje con la reserva guardada por partes: ya no se trata como «sin comprar»**
**Fecha:** 2026-10-22 · **Pedido por:** David (caso de Laura con SOL-000659: *«que el sistema ya sepa que ella ya hizo una compra parcial»*). · **Estado:** Implementado; pendiente desplegar.

**Síntoma (SOL-000659 → SOL-000667):**
- Laura compró el tiquete el 21-oct (LATAM por Aviatur, $515.848) y lo guardó con «Guardar sin enviar» mientras llegaba el hotel. La solicitud quedó en APROBADO.
- Al día siguiente la viajera pidió un cambio con «Cambiar mi viaje», y la plataforma lo trató como «Aún sin comprar»:
  - se cotizaría como un viaje nuevo, sin penalidad;
  - la original **se anularía al aprobarlo**, y con ella el tiquete ya pagado.

**Causa raíz:** para #A103, «comprado» era solo `STATUS = RESERVADO`. La reserva por partes (#A57) deja la solicitud en APROBADO con el PNR y los archivos de la reserva, y nadie la miraba. No es raro:
- **Uso:** desde agosto, 79 de 669 solicitudes (1 de cada 8) pasaron por «Guardar sin enviar».
- **Duración:** la mayoría se completa el mismo día, pero 20 tardaron más de un día y 9 más de tres (hasta 6).
- **Hotel:** 69 de las 79 llevaban hotel, que suele llegar después.

**Arreglo:**
- **«Comprado» = RESERVADO, o APROBADO con un archivo de reserva guardado.**
  - Validador gemelo: `_tripChangeHasSavedReservation_` / `_tripChangeIsBought_` (`Code.gs`) ↔ `hasSavedReservation` / `isTripBought` (`utils/changeWindow.ts`).
  - `requestTripChange` crea el cambio como de tiquete comprado, con `parcial: true` y lo que se compró (PNR, aerolínea, lo pagado).
  - El viajero ve «TIQUETE COMPRADO» y «El tiquete ya está comprado» (el cambio tiene costo).
  - El correo al área de compras avisa que la reserva está por partes.
- **Antes de cotizar, el área de compras confirma lo que se compró** (decisión de David: *sugerir y que una persona confirme*):
  - **Qué ve Laura:** en «Revisar Cambio» un aviso amarillo, «ACEPTAR Y COTIZAR» desactivado y el botón **«Confirmar lo que se compró de SOL-…»**.
  - **Qué hace el botón:** abre «Registrar reserva» de la original en un modo especial: sin correo al viajero, sin «Guardar sin enviar», con el PNR y lo pagado ya puestos. Si el hotel no se alcanzó a reservar, se marca «No se reservó hotel» (el hotel de las fechas nuevas va en el cambio).
  - **Al confirmar:** la original queda RESERVADO y se puede aceptar el cambio.
  - **En el servidor:** `_tripChangeBeforeStudy_` no deja pasar a estudio (ni desde la app ni desde el enlace del correo) mientras la original siga por partes.
  - **Al aceptar:** pone al día el JSON del cambio (comprado, la compra confirmada, lo pagado, `compraConfirmada`). Así también se arreglan los cambios pedidos antes de este arreglo, como SOL-000667, sin denegarlos ni pedirlos de nuevo.
- **Nunca se anula una original con lo comprado:** si al aprobar un cambio la original sigue en APROBADO con la reserva guardada (p. ej. se guardó después de aceptar el cambio), no se anula y queda una nota para revisarla.
- **Dashboard de costos** (los dos van juntos con la reserva por partes):
  - **«No se reservó hotel» = $0 de hotel** mientras llega la factura. Antes seguía sumando el hotel cotizado y, con el cambio, el hotel contaba dos veces.
  - **La copia guardada del cálculo de cada fila** (en Drive) ahora se rehace también si cambia lo pagado (#A102) o el canal del hotel. Antes, corregir solo el valor pagado no se veía hasta que cambiara otra cosa de la fila.

**Verificado:**
- `npm run verify` en verde. `tools/check-trip-change.cjs` cubre:
  - «comprado» igual en la app y en el servidor;
  - el cambio de una reserva por partes y su correo;
  - que no deje aceptarlo sin confirmar, y que confirmar no mande correo al viajero;
  - el JSON al día al aceptarlo, el caso SOL-000667 y que la original no se anula;
  - «No se reservó hotel» = $0 y la copia guardada que se rehace.
  
  Probado al revés: si se quita el arreglo, fallan.
- **Entorno local con la base del 22-oct (el caso real):** se abrió SOL-000667 como Laura y se confirmó lo comprado de SOL-000659 (PNR, LATAM, $515.848, «No se reservó hotel», sin correo). Quedaron:
  - SOL-000659 en RESERVADO;
  - SOL-000667 en cotización como cambio de tiquete comprado (original $515.848, pagado).
  
  Además, un viaje de PRUEBA1 guardado por partes sale como «TIQUETE COMPRADO» en «Cambiar mi viaje». Sin errores de JavaScript; el único correo fue el de siempre al aceptar un cambio («CAMBIO EN ESTUDIO»).

**Despliegue:** pegar `Code.gs` → versión nueva del web app → push del frontend, en ese orden y seguidos. **Desplegado el 22-oct** con #A110: David pegó `Code.gs` y
`CostsDashboard.html` y publicó la versión nueva; el frontend `0d71592` es la revisión `00220` de Cloud Run (build `8e6c19e7`, SUCCESS).
- **Con el servidor nuevo y la app vieja:** el servidor no deja aceptar el cambio y pide confirmar la reserva desde un botón que aún no existe. Por eso el push va enseguida.
- **Con la app nueva y el servidor viejo:** confirmar funciona, pero el cambio no se pone al día.
- **Dashboard:** la primera vez que se abra recalcula todas las filas, una sola vez.

**Rollback:** versión anterior del web app + revert del commit.

---

## **#A110 — Dashboard de costos: excluir a mano un viaje atípico del ahorro y la respuesta en una frase**
**Fecha:** 2026-10-22 · **Pedido por:** David, después de la reunión del 22-oct con Yurani (*«si hay la posibilidad de omitir o como manualmente descartar una solicitud para que no cuente hacia el ahorro… la de Francisco, que va para Miami… es anormal»*; *«garantiza que el dashboard de costos… esté mostrando las cifras de forma clara»*). · **Estado:** Implementado; pendiente desplegar.

**Síntoma:**
- **Miami pesa más de la mitad de la cifra.** El comparador mostraba $2.792.291 en 8 viajes ya comprados con comparación exacta, y $1.576.644 eran de un solo viaje atípico: Bogotá–Miami, 3 pasajeros (SOL-000658). No había forma de sacarlo; en la reunión se restó a mano y salió mal ($1,4 M en vez de $1.215.647).
- **La cifra se leyó al revés.** La frase del comparador ya decía que con la misma aerolínea Google era más caro, pero iba en medio de un párrafo. En la reunión se leyó como «se pagaron 2.792».

**Arreglo:**
- **«Excluir del ahorro»**, en el detalle de cada viaje del comparador:
  - **Quién:** solo las mismas personas que ven el comparador (`COSTS_VARIANCE_ALLOWED`: Yurani, Diego y David), con un motivo obligatorio de 10 a 300 caracteres.
  - **Dónde queda:** en la columna nueva `EXCLUIDA DEL AHORRO` (motivo · quién · fecha; la crea el sistema al final la primera vez) y en OBSERVACIONES.
  - **Qué cambia:** el viaje sigue en la lista, marcado «no cuenta: excluido a mano del ahorro», pero sale de todos los totales del comparador y de la muestra de la proyección de ahorro.
  - **Qué ve el titular:** cuál viaje no cuenta, por qué y cuánto daría con él.
  - **Deshacer:** «Volver a contar».
  - **En el servidor:** la acción `setSavingsExclusion` (`adminOnlyActions`, de escritura: lock e invalidación de la caché del dashboard). Valida antes de tocar la hoja.
- **La respuesta arriba, en una frase:** por ejemplo, *«Con la misma aerolínea, lo pagado está a la par de Google o por debajo: la diferencia sale de volar otra aerolínea u otro vuelo.»* Si con la misma aerolínea Google tenía más de 5 % menos, dice cuánto.
- **Arreglo de paso:** al recargar el comparador, un viaje abierto quedaba en «Cargando el detalle…». Pasaba también con «Actualizar datos». Ahora se cierran y se vuelven a pedir al abrirlos.
- **CSV:** columna «Excluido del ahorro».

**Verificado:**
- `npm run verify` en verde.
- `tools/check-price-tracking.cjs` cubre:
  - permisos (Laura y otros no pueden) y motivo obligatorio;
  - que un pedido inválido no toque la hoja y que la solicitud exista;
  - que el viaje siga en la lista y no sume en ningún total;
  - la columna y la nota en observaciones;
  - que al volver a contarlo los totales queden como antes.
  
  Probado al revés: sin el filtro, falla.
- **Entorno local con la base del 22-oct, en Chrome:** el titular abre con la frase. Al excluir Miami queda en 7 viajes y $1.215.647, dice «Con él, la diferencia sería $2.792.291» y la proyección no lo usa. Al volver a contarlo, regresa a $2.792.291. Sin errores de JavaScript; observaciones guarda las dos constancias.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` → versión nueva del web app. Va junto con #A109. **Desplegado el 22-oct** (revisión `00220`).
Falta que David excluya el viaje a Miami (SOL-000658) con su motivo.
- **Con el `Code.gs` viejo:** el botón responde «Acción desconocida» y nada cambia.
- **Con el `CostsDashboard.html` viejo:** no hay botón, y los totales igual excluyen lo marcado.

**Rollback:** versión anterior del web app. La columna puede quedarse vacía.

---

## #A111 — «Cambiar mi viaje» no dejaba cambiar el hospedaje

**Reportado por:** Laura, 27-oct-2026 (chat), sobre **SOL-000668**: hay que pasar de hotel a Airbnb porque en Pereira no hay hoteles disponibles, «pero no les permite realizar la modificación porque las opciones que les salen es como si fuera vuelo».

**Síntoma:** en una solicitud de **solo hospedaje**, «Cambiar mi viaje» solo ofrecía *Fechas* y *Ciudad*. No había forma de cambiar **dónde se hospeda**, que era justo lo que necesitaban. Encima, los avisos hablaban de vuelos («El tiquete aún no se ha comprado», «La ida ya voló», «para ese vuelo el plazo era»), que es lo que Laura describe como «como si fuera vuelo». El viajero quedaba sin salida: el enlace al formulario completo solo lo ven los administradores.

**Causa raíz:** el flujo de #A103 se diseñó alrededor del vuelo. `TRIP_CHANGE_KEYS` no incluía `hotelName`, así que el hospedaje **no era un campo cambiable** en ninguna solicitud — ni de solo hospedaje ni de vuelo + hotel. `requestTripChange` copiaba `hotelName` de la padre tal cual. Las etiquetas de solo hospedaje estaban resueltas a medias: las fechas y la ciudad sí, pero los avisos de compra y de plazo no.

**Fix (el hospedaje es un cambio más, en las dos clases de solicitud):**
- `TRIP_CHANGE_KEYS` + `hotelName`; `_normalizeTripChanges_` lo valida (debe incluir hospedaje, no vacío, máx. 200, normalizado a mayúsculas) y lo reporta como tipo **Hospedaje**.
- `requestTripChange` lleva el hospedaje actual en `parentVals` y escribe el nuevo en `data.hotelName`; guarda `soloHospedaje` en el JSON del cambio.
- `_tripChangeRows_` dice «Entrada/Salida al hotel» y «Ciudad del hospedaje» cuando es solo hospedaje, y agrega la fila **Hospedaje**.
- También se puede cambiar **con el viaje en curso** (modo `return`): es cuando más se necesita, como en este caso.
- `TripChangeModal`: botón **Hospedaje** (visible si la solicitud ya incluye hospedaje: solo hospedaje **o** vuelo + hotel), campo de texto con el actual a la vista, y los avisos de compra, de viaje en curso y del paso final ahora hablan de reserva y no de tiquete cuando es solo hospedaje.
- Guardarropa de consistencia: una solicitud de solo hospedaje siempre admite el cambio aunque una fila vieja tenga «REQUIERE HOSPEDAJE» en No — si no, el formulario lo ofrecería y el servidor lo rechazaría.

**Qué NO cambia:** agregar hospedaje donde la solicitud no lo tenía sigue siendo una solicitud nueva (cambia costo y flujo). Cambiar pasajeros, también.

**Lo que apareció al probarlo (mismo #A111):** el correo que le llega al aprobador de un cambio de **solo hospedaje** decía «El tiquete ya está comprado. El cambio tiene costo (penalidad y diferencia de tarifa)» y mostraba el PNR y la aerolínea, que ahí no existen. `_tripChangeEmailHtml_` ahora dice «El hospedaje ya está reservado… (penalidad del hotel)» y muestra el hotel con su canal; sin reservar, «El hospedaje aún no se había reservado». Es el mismo síntoma que reportó Laura («como si fuera vuelo»), un paso más allá: en el correo.

**Verificado:** `npm run verify` en verde (incluye `check:trip-change`), `tsc`, build y un solo archivo JavaScript. Además, **entorno local con el `Code.gs` real sobre una copia de la base del 22-oct** (499 solicitudes), por el API, no por la unidad de prueba:
- **Solo hospedaje** (SOL-000498, el caso de Laura): el viajero cambia «HOTEL DE PRUEBA» → «AIRBNB EL POBLADO»; la hija queda con el hospedaje nuevo, `tipos: ["Hospedaje"]` y `soloHospedaje: true`; el correo dice **CAMBIO DE HOSPEDAJE** y no habla de tiquetes.
- **Vuelo + hotel** (solicitud creada por el camino real): cambia solo el hospedaje, **sin tocar fechas ni horas**, `soloHospedaje: false`, y el correo muestra «Hospedaje · HOTEL CARIBE · APARTAMENTO CORPORATIVO EQUITEL».
- **Vuelo sin hotel** (SOL-000497): rechazado con «Esta solicitud no incluye hospedaje. Para agregarlo, pida una solicitud nueva.»
- De paso quedaron ejercitados el plazo (#A103/#A106: un viaje que sale mañana ya venció y ofrece los teléfonos de Laura y Diego), el viaje en curso (solo el regreso o el hospedaje), el límite de 10 solicitudes/día y el único cambio vivo por solicitud (#A63).

**Despliegue:** pegar `Code.gs` → versión nueva del web app; el frontend sale con el push. **Orden indiferente:** con el `Code.gs` viejo el botón existe pero el servidor responde que no puede cambiar ese campo; con el frontend viejo, nada cambia.

---

## #A112 — La hora del viaje, siempre en 24 h («hora militar»)

**Pedido por:** Yurani, 27-oct-2026 (chat), a partir de un caso real: Don Simón escribió **«6.22»** queriendo decir las **18:22**, no puso «pm», y el área de compras cotizó un vuelo a las **6 de la mañana**. «Hora militar y ya.»

**Síntoma:** el campo de hora era un `<input type="time">`. Con Chrome en inglés muestra el reloj de 12 horas con a. m./p. m., y el viajero que escribe rápido elige la mitad del día equivocada sin notarlo. La hora viajaba bien (`HH:MM` de 24 h), pero **lo que la persona veía y escribía no era lo que creía**. Es el mismo problema de las fechas de #A105 (`mes/día/año` en inglés), en la hora.

**Causa raíz:** el control nativo decide su formato según el idioma del navegador, no según el de la app. No hay manera de forzarle 24 h.

**Fix — `components/TimeInput.tsx`, gemelo de `DateInput` (#A105):**
- Campo de texto visible `HH:MM (24 h)`, con los dos puntos automáticos, máximo 5 caracteres y validación propia: *«Escriba la hora en formato de 24 horas, por ejemplo 18:30 para las 6:30 de la tarde.»*
- Debajo, la hora **en palabras** («Son las 6:22 de la tarde»): el viajero confirma de un vistazo que no se equivocó de mitad del día. Es la red de seguridad que faltaba en el caso de Don Simón.
- El botón del reloj abre una **lista propia de horas** (cada 15 minutos, `18:30 · 6:30 de la tarde`), que se cierra al tocar afuera o con Escape y se abre hacia arriba si el campo está en la mitad de abajo de la pantalla. Entra y sale `HH:MM` de 24 h: **el contrato con el backend no cambia**.
  - *Primero* ese botón abría el selector nativo (como el calendario de `DateInput`) y **no hacía nada** (David, 27-oct). Dos razones para no insistir: `showPicker()` sobre un `<input type="time">` solo lo atienden las versiones recientes de Chrome y, cuando abre, con el navegador en inglés muestra justamente las 12 horas con a. m./p. m. que este campo viene a evitar. Ya no queda ningún `<input type="time">` en la app, ni escondido.
- Reemplaza los tres `<input type="time">` del formulario (ida, regreso y cada tramo del multidestino) y los dos de «Cambiar mi viaje».
- `_tripChangeRows_` (servidor) y `TripChangeInfo` (app) muestran la hora en 24 h: lo que el aprobador lee en el correo es «07:00 → 18:22», nunca «7:00 a. m. → 6:22 p. m.».

**Qué NO cambia:** lo guardado en la hoja (`HORA LLEGADA VUELO IDA` / `VUELTA` siguen en `HH:MM`), el plazo de los cambios y sus mensajes en palabras («hasta las 5:00 p. m. del día hábil anterior»), que son prosa y se leen mejor así.

**Verificado:** `npm run verify` en verde y, en el entorno local con el `Code.gs` real, un cambio de hora de punta a punta sobre un viaje real: se guarda `07:00 → 18:22` en el JSON del cambio y **el correo del aprobador muestra «Hora del vuelo de ida · 07:00 · 18:22»**, sin a. m. ni p. m. en ninguna parte del cuadro. Lo construido (`dist/`) trae el campo nuevo.

**Despliegue:** el frontend sale con el push (es donde está el campo). `Code.gs` solo cambia cómo se *muestra* la hora en el correo del cambio: pegarlo y crear versión nueva cuando se despliegue #A111. **Orden indiferente:** con el `Code.gs` viejo la hora llega igual (24 h) y el correo la muestra como antes.

---

## **#A113 — Dashboard de costos completo, solo para ver, para quien David decida (Juan Camilo)**
**Fecha:** 2026-10-28 · **Pedido por:** David, después de la reunión del 28-oct con Juan Camilo Pineda (*«que ciertas personas que yo determine puedan acceder al dashboard y lo puedan ver tal como yo lo veo como administrador… por el momento solo Juan Camilo»*; Alejandro Gómez quizá después). · **Estado:** Desplegado el 28-oct.

**Síntoma:**
- Juan Camilo pidió seguir el ahorro de los tiquetes mes a mes, pero no podía ver el dashboard. Lo que pedía (variación, comparador de precios, proyección) era solo para Yurani, Diego y David, y además había que ser administrador.
- La tabla de accesos de MISC daba unidades, no esas secciones (decisión de #A78). Hacerlo administrador le daba toda la plataforma: gestionar solicitudes y ver datos de los pasajeros.

**Arreglo:**
- **Valor nuevo en la tabla de accesos de MISC: `COMPLETO`** en la columna de la unidad (`COSTS_ACCESS_FULL`). David lo administra desde la hoja, sin tocar el código (su decisión del 28-oct: *«no me parece bien dejarlo fijo en el código»*). Hoy: `jcpineda@equitel.com.co | COMPLETO`. Mayúsculas, tildes y espacios no importan, como en las unidades.
- **Por qué es seguro en la hoja:** quien puede editar MISC ya ve todos los datos de la base, así que darse `COMPLETO` no le muestra nada nuevo. Lo que sí cambia algo sigue en el código: excluir viajes del ahorro (`COSTS_VARIANCE_ALLOWED`, #A110) y saltar la aprobación (#A77). `TODAS` sigue dando solo las unidades.
- **Qué ve:** el dashboard como un administrador: todas las unidades, la variación, los cambios de viaje, el comparador de precios con el detalle de cada viaje y la proyección.
- **Qué no:**
  - no excluye viajes del ahorro (#A110), ni ve el botón;
  - no ve ni cambia la configuración;
  - en la plataforma sigue siendo solicitante.
- **En el servidor:**
  - `_csResolveAccess_` le da todas las unidades con el rol `FULL_VIEWER`.
  - `_canReadCostsVariance_` = la lista fija de la variación o `COMPLETO` en MISC; abre la variación, el comparador y el detalle. Si la tabla falta o no se puede leer, nadie más entra (falla cerrado, como #A76).
  - Esas tres acciones salieron de `adminOnlyActions`: su lista las revalida en `dispatch` y otra vez dentro de cada función.
  - Excluir sigue en `adminOnlyActions` y con `_canViewCostsVariance_`.
  - El dashboard recibe `canExclude`.
- **En la pantalla:** sin el botón «Excluir del ahorro» para quien solo mira; un viaje excluido sigue diciendo «No cuenta en el ahorro» con su motivo. Las etiquetas «Prueba · solo administradores» ahora dicen «Acceso restringido».
- **Menú 9** acepta `COMPLETO` (no lo marca como unidad mal escrita), explica qué da y avisa si se le pone a un analista o superadmin: a Laura, por ejemplo, le mostraría la variación y el comparador (#A84: no los ve). **Menú 10** lista a quienes tienen `COMPLETO` y avisa si no están en USUARIOS (sin eso no pueden entrar).

**Verificado:**
- `npm run verify` en verde.
- `tools/check-price-tracking.cjs`:
  - sin fila en MISC, Juan Camilo no lo ve; con ` completo ` (minúsculas y espacios) lo ve igual que David, con el detalle;
  - un líder de su unidad, ni con `TODAS`, no lo ve;
  - el menú 9 acepta `COMPLETO` y avisa si se le pone a un analista;
  - excluir le responde «Esta acción requiere permisos de administrador»;
  - Laura sigue sin verlo.
- `tools/check-savings-analysis.cjs`:
  - todas las unidades (de la misma caché que David), la variación (rol `FULL_VIEWER`) y el comparador;
  - `canExclude` y `canConfig` en falso; la configuración, no;
  - David sí excluye y Laura no.
- **Entorno local con la base del 22-oct, en Chrome, entrando como Juan Camilo:**
  - ve las 18 unidades, la variación, los cambios de viaje, el comparador y la proyección;
  - no tiene configuración ni «Excluir del ahorro»;
  - como David, todo sigue igual;
  - sin errores de JavaScript.

**Numeración:** se hizo como #A111 en el PC Linux mientras otra sesión (27-oct) usaba #A111 y #A112 para el cambio de hospedaje y las horas en 24 h; al combinar las dos ramas el 28-oct quedó como #A113 (y el arreglo del calendario como #A114).

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` → versión nueva del web app → en MISC, debajo de los encabezados de la tabla de accesos, la fila `jcpineda@equitel.com.co | COMPLETO` → revisar con el menú 9. No hay cambios de frontend. El `Code.gs` es el de `main` después de combinar las ramas: trae también #A111 y #A112. Juan Camilo entra por el enlace del dashboard de costos con su correo y su PIN del portal.
- **Con el `Code.gs` viejo y la fila puesta:** el menú viejo diría que `COMPLETO` no es una unidad y Juan Camilo entraría sin ver datos. Por eso la fila va después de la versión nueva.
- **Con el `CostsDashboard.html` viejo:** vería el botón «Excluir del ahorro», pero el servidor no lo deja.

**Rollback:** versión anterior del web app.

---

## **#A114 — El botón del calendario no abría en el sidebar de Sheets (ni en el panel móvil)**
**Fecha:** 2026-10-28 · **Reportado por:** David (al crear un usuario desde el sidebar de administración: *«no desplegó el calendario… garantiza que siempre se pueda desplegar»*). · **Estado:** Desplegado el 28-oct.

**Síntoma:** en el sidebar de la hoja, el botón del calendario junto a la fecha de nacimiento no hacía nada. Había que escribir la
fecha a mano. En la app sí abría.

**Causa raíz:** desde #A105 la fecha se escribe en un campo de texto (DD/MM/AAAA) y el calendario del navegador queda en un campo
`type="date"` oculto, que el botón abría con `showPicker()`. El sidebar de Sheets y las páginas del web app (panel móvil, dashboard)
corren dentro de un iframe de otro dominio (`googleusercontent.com` dentro de `docs.google.com` o `script.google.com`), y ahí Chrome
bloquea `showPicker()` con `SecurityError`. El respaldo (`focus()` sobre un campo invisible de 2 px sin clics) tampoco abre nada. La app
corre en su propia página y por eso sí funcionaba. Comprobado en Chrome: el mismo código en una página normal abre el calendario y
dentro de un iframe de otro dominio lanza `SecurityError`.

**Arreglo:** el campo de fecha nativo, invisible, va **encima del botón** (30 × 30 px) y su ícono de calendario se estira sobre todo el
campo (`::-webkit-calendar-picker-indicator` con `position: absolute` y 100 %). El clic o el toque de la persona cae en el control nativo
del navegador y lo abre sin `showPicker()`, en cualquier iframe. Con el teclado, Enter en el botón intenta `showPicker()` y, si está
bloqueado, deja el cursor en el campo de texto para escribir la fecha.
- `attachDmyDateField` en `AdminSidebar.html` y `AdminMobile.html` (el panel móvil tenía el mismo problema).
- `DateInput` de la app (todos sus campos de fecha) y `index.css`, para que funcione igual en todas partes (también en navegadores sin
  `showPicker()`).
- `npm run verify` revisa que el campo nativo siga encima del botón y con el ícono estirado (`tools/check-birthdate-rules.cjs`).

**Verificado:**
- Chrome sin ventana, con el `AdminSidebar.html` y el `AdminMobile.html` reales dentro de un iframe de otro dominio: **antes**, el clic
  caía en el dibujo del botón y la fecha quedaba vacía; **ahora** cae en el campo nativo, abre el calendario y la fecha queda
  (`28/10/2026`). Igual tocando con el dedo (emulación de celular).
- La app en el entorno local (formulario de nueva solicitud, como solicitante), en su página y dentro de un iframe de otro dominio: el
  calendario abre y la fecha queda en DD/MM/AAAA. El ícono se ve igual. Sin errores de JavaScript.
- `npm run verify` en verde; con el `AdminSidebar.html` anterior, la comprobación nueva falla.

**Despliegue:** push del frontend (app) + pegar `AdminSidebar.html` y `AdminMobile.html` en el editor de Apps Script → versión nueva del
web app (el sidebar toma el archivo al guardar; el panel móvil, con la versión nueva). Cada parte funciona sola.

**Rollback:** revert del commit (app); versión anterior del web app y el `AdminSidebar.html` anterior.

---

## **#A115 — Rastreo de precios continuo y con el historial de precios de Google**
**Fecha:** 2026-10-28 · **Pedido por:** Juan Camilo Pineda en la reunión del 28-oct con David (*«yo sí seguiría pagando la API solamente para saber el tema de tarifas»*; David extiende SerpApi al plan de 1.000 búsquedas al mes cuando se acaben las actuales). · **Estado:** Desplegado el 29-oct.

**Contexto:**
- El estudio de precios (#A84) corrió del 7 al 21-oct y quedó en «TERMINADO»: para seguir había que mover `FIN_ESTUDIO` a mano.
- Cada respuesta de Google trae `price_insights.price_history`: el precio más barato de esa búsqueda, día por día, unos 60 días
  atrás. El rastreo no lo guardaba. Con él se mide cuánto subió el precio entre la solicitud y la compra sin gastar búsquedas.
- Con el seguimiento continuo la pestaña `COMPARATIVO PRECIOS` crece (unas 300 búsquedas al mes) y el rastreo la leía entera cada 15
  minutos, incluidos los vuelos de cada búsqueda.

**Arreglo (proyecto aparte, `Rastreo.gs`; `Nucleo` no cambia):**
- **Seguimiento continuo:** `activarRastreo` ya no pone fecha de fin y quita una que ya pasó, así basta ejecutarla para reactivar el
  rastreo. `FIN_ESTUDIO` queda opcional (una fecha futura se respeta). `INICIO_ESTUDIO` se conserva (7-oct).
- **Historial de Google por tramo:** cada tramo de `TRAMOS` guarda `hist` = `{ d: primer día, p: [precio de cada día] }` (días sin
  precio en `null`; la fecha llega en segundos o en milisegundos). Unos 500 caracteres por tramo. Sin `price_history` en la respuesta,
  el tramo queda igual. No cambia el formato (`RP_FORMATO` sigue en 3): no se repite ninguna búsqueda.
- **Lectura más liviana:** `rpLeerHechas_` lee solo las seis columnas que necesita (no `TRAMOS`).
- **Plataforma (`Code.gs`):** `_ptPriceRise_` saca de esos historiales lo más barato el día de la solicitud y el día de la búsqueda
  al comprar (sumando los tramos, como el comparador). Si un día falta, toma el siguiente de la solicitud o el anterior de la compra
  (hasta 2 y 3 días). Cada viaje del comparador trae `priceRise` y `purchaseMonth`. El historial completo solo va en el detalle de un
  viaje: en la lista se quita. El detalle dice «Precio en Google mientras se gestionaba: … subió $X en N días».
- El estado del comparador dice «seguimiento continuo desde el 7-oct».

**Cupo:** el estudio gastó 124 consultas en 2 semanas (25 viajes), unas 280 al mes. Con el plan gratis (250) se detiene solo en la
reserva de 15 («SIN CUPO») hasta que se renueve; con el plan de 1.000 sobra. El tope diario sigue en 40.

**Verificado:**
- `tools/check-price-tracking.cjs`:
  - `activarRastreo` deja el inicio y no pone fin;
  - con una fecha de fin vencida, la quita y vuelve a buscar; una futura se respeta;
  - cada tramo guarda su historial (61 días, el día sin precio en `null`; también con la fecha en milisegundos);
  - sin `price_history`, el tramo queda igual.
- En la plataforma: SOL-1 (ida y regreso) sube de $700.000 a $720.000 en 10 días. Si el día de la solicitud no tiene precio, se toma
  el siguiente. Una solicitud de antes del historial queda sin dato. La lista no lleva el historial y el detalle sí.
- Entorno local con una copia de la base del 22-oct y un historial de prueba: el detalle de SOL-000659 dice «subió $1.193 (menos de
  1 %) en 2 días». En esa copia las compras se hicieron entre 0 y 5 días después de la solicitud (lo típico, 1 día).

**Despliegue:** en el proyecto aparte, pegar `Rastreo.gs` (archivo **Rastreo**) y ejecutar **activarRastreo** una vez. En la plataforma,
pegar `Code.gs` → versión nueva del web app. Orden indiferente: con el `Code.gs` viejo, el historial se guarda y no se usa; con el
`Rastreo.gs` viejo, el comparador sigue igual y «mes a mes» deja vacías las filas del historial.

**Rollback:** `desactivarRastreo` en el proyecto aparte; versión anterior del web app.

---

## **#A116 — «Mes a mes»: este mes frente a los anteriores y el promedio**
**Fecha:** 2026-10-28 · **Pedido por:** Juan Camilo Pineda en la reunión del 28-oct (*«comparemos este mes con el mes pasado, con el mes
antepasado y cuánto fue el promedio»*, también el ahorro de comprar la tarifa del manual: *«si se va un día tiene que ser la tarifa…»*). ·
**Estado:** Desplegado el 29-oct.

**Arreglo:** pestaña nueva **🗓️ Mes a mes** del dashboard de costos, para quienes ven el comparador (`_canReadCostsVariance_`, hoy Yurani,
Diego, David y Juan Camilo). Sale de la tabla del análisis y de los viajes del comparador que ya llegan (#A89): ninguna llamada aparte;
todo se calcula en el navegador y respeta la empresa y la unidad de arriba.
- **Arriba, la respuesta:** viajes, gasto y costo por tiquete del último mes frente al promedio, el % en la tarifa del manual y, si hay,
  la diferencia con Google.
- **Cuatro recuadros:**
  - costo por tiquete;
  - en la tarifa del manual;
  - comprados a tiempo;
  - frente a Google.

  Cada uno muestra el mes y el promedio; los porcentajes se comparan en puntos.
- **La tabla, por mes de compra, con el promedio al final:**
  - **Compras:** viajes, tiquetes, gasto y costo por tiquete, y por tiquete en viajes de 0 a 1 noche y de 2 o más.
  - **Tarifa del manual:** compras con tarifa registrada; en la tarifa del manual o una menor; con una superior; viajes de 0 a 1 noche
    comprados en TIPO 1.
  - **Anticipación de la compra:** comprados a tiempo y días típicos entre la compra y el vuelo.
  - **Frente a Google:** ya comprados, comparación exacta, sin los excluidos a mano (#A110): lo pagado, Google, la diferencia neta y con
    la misma aerolínea.
  - **Precio en Google mientras se gestionaba:** la subida típica y sumada, del historial de #A115.
- **Controles:** «Hasta» (cualquier mes) y «Meses» (los últimos 3, 6 o desde abril). Exportar CSV con números sin formato.
- **Mismas reglas del informe mensual (#A101):** «superior» = tarifa comprada mayor que la del manual por noches; «a tiempo» = 8 días o
  más entre la compra y el vuelo (30 internacional), sin modificaciones ni lo registrado después de comprar. El promedio divide conteos
  y pesos entre los meses, y los % y costos por tiquete entre el total de su base. El *¿Cómo se calcula?* lo dice (#A93).
- **`Code.gs`:** la tabla del análisis (`SA_COLUMNS`) suma al final `tarifaComprada`, `pagadoTiquetes` y `aTiempo`. Con un dashboard
  anterior no cambia nada; con un `Code.gs` anterior, esas filas salen vacías y el recuadro lo dice.

**Verificado:**
- `tools/check-savings-analysis.cjs` (77 comprobaciones): las columnas nuevas con la hoja sintética, y las cuentas de «mes a mes» con
  un caso hecho a mano. El caso cubre: lo pagado si se registró, costo simbólico fuera del gasto, superior, TIPO 1 en TIPO 1, a tiempo,
  mediana de días, Google solo exactas y compradas, sin excluidos, la subida típica y sumada, el promedio de 2 meses, las celdas en
  palabras y el CSV.
- Entorno local, base del 22-oct, como Juan Camilo:
  - octubre (hasta el 22): 37 viajes, 71 tiquetes, $37,7 M; $530.627 por tiquete (13 % más que el promedio de agosto a octubre,
    $470.804);
  - en la tarifa del manual, 74 % (promedio 69 %); viajes de 0 a 1 noche en TIPO 1, 50 %;
  - comprados a tiempo, 27 % (promedio 26 %);
  - frente a Google, 8 viajes ya comprados, $2,8 M más caro (20 %; incluye Miami, SOL-000658, sin excluir en esa copia); con la misma
    aerolínea, $444.607 más barato;
  - «Hasta», «Meses» y el filtro por empresa funcionan; un líder no ve la pestaña. Sin errores de JavaScript.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` → versión nueva del web app.

**Rollback:** versión anterior del web app.

---

## **#A117 — Dashboard de costos por pestañas, más liviano y usable en celular**
**Fecha:** 2026-10-28 · **Pedido por:** David (*«se me hace que ya está demasiado largo… que hayan pestañas al principio del dashboard…
lo más eficiente y rápido posible»*). · **Estado:** Desplegado el 29-oct.

**Síntoma:** todas las secciones iban una debajo de otra: buscar algo era «dispendioso», y al cargar se dibujaban todas (8 gráficas y las
tablas grandes) aunque se viera solo la primera. En celular, la tarjeta de filtros pegada arriba ocupaba casi toda la pantalla y los
botones del encabezado se salían por la derecha.

**Arreglo (`CostsDashboard.html`):**
- **Pestañas al final de la tarjeta de filtros:** 📅 Año · 🎯 Periodo (Q4, o Sep–Oct si es bimestral) · 📆 Mes · 🗓️ Mes a mes · 📊 Cotizado
  vs facturado · 🔄 Cambios de viaje · 🔎 Comparador de precios · 📈 Proyección de ahorro. Se ve una sección a la vez. El *¿Cómo se
  calcula?* del presupuesto y los botones de exportar van con Año, Periodo y Mes.
- **Quién ve qué no cambia:** las pestañas restringidas aparecen cuando el servidor entrega su dato. A quien no las ve, nunca le aparecen
  (un líder: Año, Periodo, Mes y Cambios). El periodo anual no tiene pestaña (repetiría Año).
- **Más rápido sin perder la carga en paralelo (#A89):** los datos se siguen pidiendo todos a la vez, así cambiar de pestaña no espera
  al servidor. Lo que cambió es el dibujo: solo se dibuja la pestaña que se ve. Las demás quedan marcadas y se dibujan al abrirlas, también
  después de cambiar un filtro.
- **Recuerda la pestaña** de la última visita en esa pestaña del navegador (`sessionStorage`). Vuelve a ella cuando llega su dato, salvo
  que la persona ya haya elegido otra. Al salir se borra lo cargado por la persona anterior.
- **Celular:** las pestañas pasan a la línea siguiente (todas a la vista), la tarjeta de filtros no se queda pegada arriba y los botones
  del encabezado bajan de línea. Sin desborde a 390 px de ancho.
- **Imprimir (PDF)** imprime la pestaña que se ve.
- **`Code.gs`, comparador:** los tramos de cada búsqueda (con los vuelos y, desde #A115, el historial) se leen solo para las búsquedas
  que se usan, la última de cada viaje y momento (`_ptHydrate_`). Antes se leían todas, y con el seguimiento continuo crecen unas 300
  al mes. La respuesta es la misma.

**Verificado:**
- `npm run verify` en verde.
- Chrome sin ventana, entorno local con la base del 22-oct:
  - Juan Camilo ve las 8 pestañas y arranca en Año con solo esa sección;
  - solo se dibujan las gráficas de Año;
  - cada pestaña se ve sola y se dibuja al abrirla (periodo, mes, variación, cambios, comparador, proyección);
  - al filtrar por empresa, la pestaña abierta se redibuja;
  - al recargar, vuelve a «Mes a mes»;
  - un líder ve solo Año, Periodo, Mes y Cambios;
  - en celular, sin desborde y nada fuera de la pantalla.
- La prueba de #A113 (Juan Camilo solo para mirar, David con «Excluir del ahorro» y configuración), adaptada a las pestañas, sigue en
  verde. Sin errores de JavaScript.

**Despliegue:** pegar `CostsDashboard.html` (y `Code.gs`, para la lectura liviana) → versión nueva del web app.

**Rollback:** versión anterior del web app.


---

## **#A118 — Avisos a los aprobadores: confirmación, decisión final y quién decidió (caso SOL-000695)**
**Fecha:** 2026-10-29 · **Reportado por:** Alejandro Gómez (correo a David, 29-oct: *«ya estaba aprobada, pero seguían llegando los
recordatorios… el sistema solo dice "Decisión Previa Detectada", sin indicar si quedó aprobada o denegada»*) y David (*«es una regla
básica de la aplicación… trabajen eso urgentemente»*). · **Estado:** Desplegado (`Code.gs` pegado por David; confirmado el 5-nov).

**Qué pasó con la SOL-000695** (Simón García, Medellín → Bogotá, 15 al 19-nov; base del 29-oct):
- 1:55 p. m. del 28-oct: el área de compras confirma costos ($528.868). La unidad ya había pasado el presupuesto de octubre: se le pide
  el voto a Simón (es su propio aprobador de área) y a Alejandro (presupuesto). 1:56 p. m.: Simón aprueba.
- Mientras faltaba el voto de Alejandro, el recordatorio le escribía cada 2 horas, **sin esperar nada**: el primero pudo salir a los
  pocos minutos del correo original.
- 4:40 p. m.: Yurani **salta la etapa de aprobación** («los internacionales están comprados»). Desde la regla de mayo, saltar la etapa
  no le avisaba a nadie: el último correo de Alejandro seguía diciendo «APROBACIÓN REQUERIDA».
- 6:09 p. m.: se compra (Avianca, JJQNSS). Después de las 4:40 ya no salió ningún recordatorio (solo se recuerda en
  `PENDIENTE_APROBACION`).
- Al abrir su enlace, Alejandro vio «**Usted** ya había registrado una decisión (Fecha: **Desconocida**)»: no fue él, y la fecha se
  perdía porque la marca del salto (`Sí (ETAPA SALTADA por …)`) no tiene el formato `Sí_correo_fecha`.

**Causa raíz:** ningún flujo le avisaba a un aprobador que su voto ya no hacía falta (salto de etapa, aprobación por otro, denegación,
anulación), quien votaba solo veía la página del enlace, la página de decisión previa asumía que la casilla era de quien abría el
enlace, y el recordatorio no tenía tiempo mínimo. Además, la lista de a quién recordar se armaba aparte de la de a quién se le pidió el
voto: en un viaje internacional se le seguía recordando a Gerencia General aunque Cadena de Suministro ya hubiera aprobado (basta uno),
y si el solicitante era el CEO o el director CDS se les recordaba a personas a las que nunca se les pidió.

**Arreglo (`Code.gs`):**
- **Confirmación a quien vota** (por el enlace del correo o desde la app): qué quedó registrado, qué falta y «cómo va cada aprobación»,
  en el mismo hilo del correo de aprobación. También para el CFO cuando decide una **excepción a la política** (#A100).
- **Aviso de decisión final**, una sola vez (`EVENTOS_JSON.approvalClosedNotice`), a cada aprobador al que se le pidió el voto, menos a
  quien decidió y al solicitante (que tiene su propio aviso): aprobada, **etapa saltada** (quién, cuándo y su justificación), denegada
  (quién y el motivo) o anulada estando en aprobación. A quién se le pidió el voto queda en `EVENTOS_JSON.approvalRequested`; en las
  solicitudes anteriores se usa la regla de hoy. Si «Confirmar costos» saltó la aprobación sin pedírsela a nadie, no se avisa a nadie.
- **La página del enlace dice qué se decidió, quién y cuándo**: «Yurani Prieto saltó la etapa de aprobación el 28/10/2026 16:40… Motivo:
  … Ya no se necesita su aprobación. Estado actual: Aprobada y comprada». «Usted» solo si fue esa persona. Con la solicitud denegada o
  anulada, el enlace ya no guarda el voto (antes lo guardaba sobre una solicitud muerta).
- **Coaprobadores:** se registra quién votó (`Sí_b@…`), no la lista completa, para poder nombrarlo.
- **Recordatorios:** el primero después de **2 horas laborales** (`APPROVAL_FIRST_REMINDER_MIN`); a quién, con la misma regla del
  correo de aprobación (`_approvalAskedFor_`) y solo si su voto todavía hace falta (`_approvalRolePending_`).
- La decisión vive en una sola función (`_applyApprovalDecision_`, antes dentro de `processApprovalFromEmail`), y la del CFO en
  `_applyPolicyDecision_`: las usan el enlace y la app (#A119). Las reglas de aprobación no cambiaron.
- Ninguno de estos correos cambia el flujo: si falla un envío, la decisión ya quedó.

**Verificado:**
- `npm run verify` en verde, con la prueba nueva `tools/check-approvals.cjs`:
  - el caso SOL-000695 completo;
  - confirmaciones, aviso final una sola vez, coaprobadores, denegada, anulada y salto en «Confirmar costos»;
  - el recordatorio a los 30 minutos (no sale) y a las 2 h 10 min (sale);
  - internacional con Cadena de Suministro aprobada, y solicitante CEO.
  La prueba falla si se quita el aviso del salto, la espera o la regla internacional. `check-policy-approval` ahora también exige la
  confirmación al CFO.
- Entorno local con la base del 29-oct: la 695 en el historial de Alejandro dice quién saltó la etapa, cuándo y por qué. Al aprobar la
  SOL-000698 le llegan la confirmación a Yurani y el aviso final a Juan Camilo (aprobó antes como área); al aprobar la 699, la
  confirmación con «Falta: Aprobador de Área (RONCANCIO FUERTE YESID)».

**Despliegue:** pegar `Code.gs` → versión nueva del web app. No cambia columnas ni activadores. Funciona con la app de hoy.

**Rollback:** versión anterior del web app.

---

## **#A119 — «Mis aprobaciones»: lo pendiente, el historial y aprobar desde la app**
**Fecha:** 2026-10-29 · **Pedido por:** Alejandro Gómez (*«una vista o un Sheet con todas las solicitudes y su estado: aprobadas,
denegadas y pendientes de mi respuesta»*) y David (29-oct: *«un botón en la barra superior… mis aprobaciones… todo lo que tienen
pendiente de aprobar y el historial… quién ya aprobó y a qué horas… que las pudieran aprobar desde ese mismo lugar»*, siempre que no
afecte la rapidez, la seguridad ni traiga errores). · **Estado:** Desplegado (frontend `fc73695`, revisión `00226` de Cloud Run, 29-oct; `Code.gs` confirmado el 5-nov).

**Qué hace:**
- **Botón MIS APROBACIONES** en la barra de arriba, solo para quien aprueba algo (aparece en el directorio como aprobador, es Gerencia
  General, Cadena de Suministro o quien aprueba el presupuesto y las excepciones). Muestra cuántas esperan su voto. No sale con el
  formulario de solicitud abierto.
- **Por aprobar:** cada solicitud con:
  - el viaje y quién viaja, quién la pidió, empresa, unidad y centro de costo;
  - el costo, tiquetes y hotel, y la tarifa;
  - por qué necesita su aprobación: internacional, más de $1.200.000, presupuesto excedido, tarifa superior o fuera de la política;
  - la nota de presupuesto, el motivo del viaje, lo que eligió el viajero y las opciones;
  - **cómo va cada aprobación**: quién aprobó y a qué hora, a quién le falta.

  **Aprobar** o **Denegar** ahí mismo, con comentario opcional, con la misma función que el enlace del correo. Para el CFO, también las
  excepciones a la política de anticipación (anticipación, justificación y vencimiento).
- **Historial** (las 100 más recientes): qué decidió la persona y cómo terminó cada solicitud, con el detalle de cada aprobación.

**Seguridad y rapidez:**
- El servidor decide qué filas ve cada persona (solo donde es o fue aprobadora) y **con qué rol vota**. La app solo manda el ID y
  «aprobar» o «denegar»; quien no es aprobador recibe un error y no cambia nada.
- Sin cédulas, fechas de nacimiento ni celulares. El motivo de una tarifa superior solo le llega a quien vota por ella (el CFO). Las
  imágenes de opciones, solo con dirección `https`.
- Una lectura de la hoja por consulta. Se pide al entrar (para el número), al abrir el panel, al decidir y con «Refrescar»; no está
  en el sondeo de 30 s. El arranque de sesión solo agrega un sí/no (`approvals.isApprover`), que sale del directorio que ya carga.
- `decideMyApproval` toma el candado adentro, como el enlace del correo, e invalida el caché del dashboard de costos (#A89).
- Si la consulta falla, el panel lo dice y deja reintentar (#A49).

**Verificado:**
- `npm run verify` en verde. `tools/check-approvals.cjs` cubre:
  - la lista por persona: área, CFO y quien no aprueba (vacía), sin cédulas;
  - pendiente e historial, el detalle de cada aprobación y solo imágenes `https`;
  - aprobar dos veces;
  - que quien no es aprobador no puede decidir, y que la excepción solo la decide el CFO.
- Chrome sin ventana con el entorno local y la base del 29-oct:
  - Alejandro ve el botón con 1 pendiente (la excepción de la SOL-000700, con su justificación);
  - su historial tiene 120 solicitudes, con la 695 y el salto de etapa;
  - aprueba desde la app y el contador queda en 0;
  - Yurani en celular (390 px), sin desborde, con sus 2 pendientes y las imágenes de las opciones;
  - sin errores de JavaScript.
- Tiempo en el entorno local: ~0,3 s para quien más filas tiene (Yurani, 198 en su historial).

**Despliegue (orden):** primero pegar `Code.gs` → versión nueva del web app (incluye #A118). Después el push del frontend.
- Frontend nuevo con el servidor anterior: el arranque no trae `approvals` y el botón no aparece.
- Servidor nuevo con el frontend anterior: la clave sobra y todo sigue igual.

**Rollback:** frontend = revert del commit; servidor = versión anterior del web app.

---

## **#A120 — «Cambiar mi viaje» sin tiquete comprado: se cambia todo el viaje (caso SOL-000714)**
**Fecha:** 2026-11-05 · **Reportado por:** Laura Molina · **Estado:** Desplegado (`Code.gs` pegado por David y frontend `089205d`, 5-nov).

**Síntoma:** la SOL-000714 (Bogotá–Apartadó, ida el 5-nov, regreso el 14-nov) estaba APROBADA y el tiquete no se había comprado,
porque el viajero iba a confirmar si había que mover las fechas. El 5-nov el solicitante quiso cambiarlas y la app le dijo «La ida ya
voló. Puede cambiar el regreso»: no lo dejó mover la ida.

**Causa raíz:** la regla del plazo (#A103) tomaba «la fecha de ida ya llegó» como «la ida ya voló» y pasaba a «solo el regreso». Eso
vale con el tiquete comprado. Sin tiquete nadie ha volado, y la regla no lo distinguía.

**Fix:** `_tripChangeWindow_` (Code.gs) y su gemelo `tripChangeWindow` (`utils/changeWindow.ts`) reciben si el tiquete está comprado (la
regla de #A109: RESERVADO, o APROBADO con la reserva guardada por partes).
- **Sin comprar:** se cambia todo el viaje mientras no haya terminado (como se pidió). Si la fecha de ida ya no da tiempo (pasó su
  plazo, o es hoy o antes), el cambio tiene que traer una **ida nueva** que sí dé tiempo; el área de compras, una de hoy en adelante. El
  servidor lo exige (`newDeparture`) y el formulario lo explica antes de enviarlo.
- **Comprado:** todo igual que antes (#A103).
- Un viaje sin comprar que ya terminó sigue sin poderse cambiar: es una solicitud nueva.

**Verificado:**
- `npm run verify` en verde. `tools/check-trip-change.cjs` compara las dos reglas, comprado y sin comprar, del 25-sep-2026 al 10-ene-2027.
  También prueba el caso del 5-nov:
  - sin ida nueva, error;
  - con ida que da tiempo, se crea;
  - la ida nueva sin tiempo, error;
  - el área de compras con la ida del pasado, error, y con la de hoy, sí;
  - viaje terminado, error.
- Entorno local con la exportación del 5-nov:
  - Mateo (solicitante de la 714) ve «El tiquete aún no se compró: puede cambiar todo el viaje con una fecha de ida nueva» y el
    formulario le deja cambiar la ida;
  - el servidor rechaza el cambio sin ida nueva y acepta la ida del viernes 6 (antes de las 5:00 p. m. del jueves).

**Despliegue (orden):** primero pegar `Code.gs` → versión nueva del web app; después el push del frontend.
- Frontend nuevo con el servidor anterior: el formulario deja elegir la ida, pero el servidor responde «solo se puede cambiar el
  regreso». No cambia nada.
- Servidor nuevo con el frontend anterior: todo como antes.
- El mismo día, el área de compras puede registrar el cambio a nombre del viajero sin plazo, aun sin esta corrección.

**Rollback:** frontend = revert del commit; servidor = versión anterior del web app.

---

## **#A121 — Semáforo de cada solicitud: cuándo pasó por cada etapa, cuánto tomó en horas reales y a quién le tocaba**
**Fecha:** 2026-11-05 · **Pedido por:** Yurani Prieto (caso SOL-000707: *«4 + 8 + 3 + 6 son 3 días… el cambio le vale más que comprar
otro»*) y David (*«un pequeño semáforo arriba de cada solicitud… cuándo pasó por una etapa… a quién le correspondía… horas reales, no
laborales… que todo el mundo pueda revisar en el detalle de su solicitud a qué corresponde la demora»*). Modelo: el semáforo de
etapas de Cotizador 2.0. · **Estado:** Desplegado (`Code.gs` pegado por David y frontend `089205d`, 5-nov).

**Qué hace:**
- **Detalle de cada solicitud** (solicitante y administradores), arriba:
  - la **etapa actual**: qué está pasando, a quién le toca, desde cuándo y cuánto **lleva**;
  - el semáforo con una marca por etapa: verde ✓, roja con su número (la actual), gris (falta), ✕ donde se denegó o se anuló;
  - debajo de cada etapa: a quién le tocaba, la fecha y la hora en que pasó y **cuánto tardó** desde la anterior;
  - los votos, con lo que tardó cada aprobador desde que se le pidió;
  - **quién tuvo la solicitud más tiempo**: solicitante, área de compras, aprobadores y CFO, con su %.
- **Etapas:** solicitud creada → excepción a la política (si la hubo) → cambio aceptado (en un cambio) → opciones cargadas → opción
  elegida → costos confirmados → aprobada → tiquetes comprados (o hospedaje reservado).
- **Horas reales, de calendario** (noches y fines de semana cuentan), en hora de Colombia, fecha día/mes/año y 24 h (#A105, #A112).
- **Métricas → Tiempos del flujo:**
  - promedios y tiempos por solicitud en horas reales (antes laborales);
  - debajo de cada tiempo, cuándo terminó la etapa;
  - al tocar una fila se abre el mismo semáforo;
  - el ciclo total cuenta desde que se pidió (incluye la espera de la excepción);
  - en un cambio, la cotización cuenta desde que se aceptó;
  - se quitaron los avisos «+1d».
- Los recordatorios y el escalamiento siguen en horas laborales.

**Cómo:**
- El servidor arma las horas de cada etapa (`_stageInfo_`) y las manda en `getRequestById` (el detalle) y en `getMetrics`. Salen de
  `EVENTOS_JSON` y de las casillas de los votos (la misma regla de «Mis aprobaciones», `_approvalTrail_`).
- Los nombres salen de USUARIOS. Sin cédulas, fechas de nacimiento ni celulares.
- La app ordena y cuenta con `utils/stageTimeline.ts` (componente `StageTimeline`).
- Eventos nuevos: `changeStudied` y `changeRejected` (cuándo el área de compras aceptó o rechazó un cambio). En los cambios de antes no
  quedó esa hora: su cotización se mide desde la solicitud, con la nota «Incluye la revisión del cambio».
- El caché de Métricas pasa a la versión 2 (`METRICS_CACHE_VERSION`): la primera vez que se abra recalcula todas las solicitudes. Se
  quitó `_businessDaysBetween_`, que ya no usaba nadie.

**Verificado:**
- `npm run verify` en verde. `tools/check-approvals.cjs` usa las horas reales de la SOL-000714 (exportación del 5-nov):
  - etapas y estados;
  - lo que tomó cada una (6 h 56 min la excepción, 50 min las opciones, 8 min la elección, 9 min los costos, 27 min la aprobación);
  - «lleva» en la compra;
  - quién la tuvo más tiempo;
  - el voto con su tiempo.

  Además prueba una denegada (se cierra en la aprobación, con quién y cuándo), una anulada por el solicitante, el formato de horas y
  fechas, y que Métricas trae horas reales y la línea de tiempo.
- Entorno local con la exportación del 5-nov:
  - el detalle de la 714 como Laura;
  - Métricas con la 707 abierta: el solicitante tardó 22 h 18 min en elegir y la aprobación 20 h 51 min;
  - el detalle como Mateo en celular (390 px): sin desborde y abre mostrando la etapa actual;
  - sin errores de JavaScript.
- El entorno de prueba (`tools/entorno-prueba/servidor.cjs`) pasa las fechas de la copia al contexto de `Code.gs`. Antes, las fechas de
  jueves y martes se leían vacías, solo en el entorno.

**Despliegue (orden):** primero pegar `Code.gs` → versión nueva del web app; después el push del frontend.
- Frontend nuevo con el servidor anterior: el detalle no trae las etapas y el semáforo no sale. Métricas sigue en horas laborales hasta
  pegar el `Code.gs`.
- Servidor nuevo con el frontend anterior: las claves sobran y todo sigue igual, salvo que Métricas ya muestra horas reales.

**Rollback:** frontend = revert del commit; servidor = versión anterior del web app.

---

## **#A122 — Librerías al día (fast-uri, vite, markdown-it)**
**Fecha:** 2026-11-05 · **Pedido por:** David (revisión de cada proyecto, #A108) · **Estado:** Desplegado (frontend `089205d`, 5-nov).

- `fast-uri` 3.1.8 → **3.1.9** (`overrides`): cuatro avisos moderados; viene dentro de `serve`, el servidor de la imagen de producción.
  3.1.9 salió el 19-oct.
- `vite` 6.4.4 → **6.4.5**: el aviso (`server.fs.deny`) solo afecta el servidor de desarrollo. Salió el 21-oct.
- `markdown-it` **14.3.3** fija como dependencia de desarrollo (pendiente desde el 30-oct, [docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md)):
  la usa `npm run build:guia` y antes se instalaba al vuelo sin versión. Salió el 16-oct. Sus dependencias tienen más de dos semanas.

**Verificado:** `npm audit` y `npm audit --omit=dev`: 0 vulnerabilidades. `npm run verify` en verde.

**Despliegue:** el push. Cloud Build construye la imagen con el lockfile (`npm ci --omit=dev`).

## **#A123 — Cada paso guarda cuándo y quién: la aceptación del cambio, la reserva por partes, el cierre y las anulaciones**
**Fecha:** 2026-11-05 · **Pedido por:** David (*«no se registra cuándo se aceptó un cambio… garantiza que todos los pasos, así sea una
solicitud de cambio o de solo hospedaje, estén bien medidos, y si se da info se almacena»*) · **Estado:** Desplegado el 2026-11-05 (David pegó `Code.gs` y publicó la versión nueva del web app; frontend `3ef72b7`, revisión `00228` de Cloud Run, bundle `index-DwgyBinb.js`).

**Síntoma:** en el semáforo de SOL-000707 (cambio de SOL-000705) el paso «Cambio aceptado» decía «sin hora registrada».

**Causa raíz:** la hora en que el área de compras acepta un cambio (`changeStudied`) se empezó a guardar con #A121, hoy. Los cambios
aceptados antes no la tienen: el sistema solo cambiaba el estado y enviaba el correo. Revisando todos los caminos, tampoco quedaban:
- la hora de la anulación automática de la original cuando se aprueba su cambio;
- la reserva guardada por partes (#A109);
- el cierre (PROCESADO).

Tampoco se sabía quién hizo cada paso (solo quién confirmó los costos, #A86). Y la anulación que pide el viajero desde el correo de
consulta quedaba como si la hubiera hecho el área de compras.

**Fix (`server/Code.gs`):**
- `_recordEvent_`: todo evento `…By` guarda `{ email, at }` la primera vez (como `costConfirmedBy`).
- Quién: `optionsUploadedBy`, `selectionMadeBy` (el viajero, o el área de compras por trazabilidad), `changeStudiedBy`, `changeRejectedBy`,
  `reservationDraftSavedBy`, `reservationRegisteredBy`, `closedBy` y `cancelledBy`. `costConfirmedBy` ahora también si solo llega el hotel.
- Cuándo: `reservationDraftSaved` (al guardar por partes), `closed` (al cerrar) y `cancelledByChange` (original anulada por su cambio
  aprobado). La anulación desde el correo de consulta guarda `cancelledByUser` (`anularSolicitud(…, { byRequester: true })`).
- Al revertir a selección se borra `selectionMadeBy` con `selectionMade`.
- `_stageInfo_` entrega `changeStudiedBy`, `optionsBy`, `selectionBy`, `selectionTrace`, `purchaseBy`, `draftSaved`, `draftBy`, `closed` y
  `closedBy` (solo nombres de USUARIOS, sin correos ni cédulas); la anulación dice quién la hizo y cuándo.
- Métricas (caché versión 3): `timeToChangeReviewMinutes` (pedido → aceptado) y `timeToPolicyMinutes` (pedido → aprobada por el CFO),
  sus promedios, y «Revisión de cambios» en el desempeño del área de compras.

**Fix (app):**
- El semáforo (`utils/stageTimeline.ts`, `StageTimeline.tsx`):
  - dice quién hizo cada paso del área de compras y del CFO;
  - en un cambio de antes del 5-nov, que esa hora no se guardaba;
  - en la compra, si la reserva se guardó por partes y cuándo;
  - en la elección, si fue solo trazabilidad o la registró otra persona;
  - al final, cuándo se cerró y quién.
- Métricas: columna «Aceptar» (cambio o CFO) y tarjetas «Excepción política» y «Aceptar cambio».

**Los cambios de antes del 5-nov no se pueden reconstruir con la hoja:** esa hora no quedó en ninguna columna. La única fuente sería la
fecha del correo «CAMBIO EN ESTUDIO» en los enviados de la cuenta del web app (no se hizo: es leer el correo y lo decide David).

**Verificado:**
- `tools/check-approvals.cjs` (dentro de `npm run verify`) recorre los caminos reales por `dispatch`: aceptar un cambio, cargar opciones,
  la elección del viajero, la trazabilidad, la reserva por partes, el cierre, la anulación por el área de compras, desde el correo y por un
  cambio aprobado, y Métricas (240 y 416 min).
- Entorno local con la base del 5-nov: SOL-000707 explica la hora que falta; un cambio pedido por Mateo y aceptado por Laura muestra
  «MOLINA ORTIZ LAURA CRISTINA» y su hora. Sin errores en la página.

**Despliegue (orden):** primero pegar `Code.gs` → versión nueva del web app; después el push del frontend.
- Con el frontend anterior, los datos nuevos se guardan y no se muestran.
- Con el servidor anterior, el semáforo se ve como hoy.
- La primera vez que se abra Métricas recalcula todo.

## **#A124 — Aviso de versión nueva: la app pide recargar cuando se publica otra**
**Fecha:** 2026-11-05 · **Pedido por:** David (Yurani no veía un cambio ya publicado porque no había recargado la página) ·
**Estado:** Desplegado el 2026-11-05 (frontend `3ef72b7`, revisión `00228`; `version.json` en producción con `buildId` `2026-11-05T22:20:04.832Z`, el mismo del bundle).

**Síntoma:** después de cada push la app abierta sigue con la versión vieja hasta que la persona recarga, y nada se lo dice.

**Fix:**
- `vite.config.ts`: cada compilación lleva un identificador (`__APP_BUILD_ID__`; al principio la hora de la compilación, desde el ajuste de
  abajo un hash del contenido) y publica el mismo en `dist/version.json`.
- `components/UpdateBanner.tsx` (montado en `index.tsx`) pide `/version.json` sin caché cada 5 minutos y cada vez que la persona vuelve a
  la pestaña. Si el del servidor es otro, muestra abajo «Hay una versión nueva de la plataforma» con «Actualizar ahora» (recarga) y «Más
  tarde» (lo esconde 30 minutos).
- No recarga sola: quien esté llenando una solicitud perdería lo escrito. Solo en producción (`npm run dev` no tiene `version.json`).
- La app sigue siendo un solo archivo JavaScript (#A96): `version.json` es un archivo fijo que se pide con `fetch`.
- `tools/check-single-bundle.cjs` falla si falta `version.json` o si no coincide con la versión que lleva la app.

**Verificado:** entorno local, en el navegador:
- con la misma versión no aparece;
- después de recompilar en el mismo directorio, aparece al volver a la pestaña;
- «Más tarde» lo esconde;
- al recargar no vuelve;
- sin errores en la página.

`npm run verify` en verde.

**Despliegue:** el push. Las pestañas abiertas desde antes de este push no tienen el aviso: esta vez hay que recargarlas a mano. Desde
la siguiente publicación, el aviso sale solo.

**Ajuste del 5-nov (después de desplegar), pedido de David:** la versión era la hora de la compilación, así que cualquier push, aunque
solo cambiara documentación, hacía salir el aviso a todos sin que la app hubiera cambiado.
- Ahora la versión sale del contenido de lo que se publica: un hash SHA-256 (32 caracteres) del JavaScript y el CSS de `dist/`, sin el
  HTML ni `version.json`. La app se compila con un marcador fijo del mismo largo; el plugin de `vite.config.ts` mide lo publicado y después
  cambia el marcador por el resultado y escribe `version.json`. Si no encuentra el marcador, la compilación falla.
- **Verificado:** dos compilaciones del mismo código dan la misma versión (`24f98bfc…`); un cambio solo en `index.css` o solo en un
  componente da otra; al deshacerlo vuelve la primera. `npm run verify` en verde.
- **Desplegado el 5-nov:** frontend `f5e3cfb`, revisión `00229` de Cloud Run; `version.json` en producción `0da95c59…`, la misma que lleva
  `index-hlB1Vjlr.js` (sin el marcador). Es distinta de la local porque el build de la imagen apunta al API de producción. Este push sí
  mostró el aviso una vez (la versión pasó de la hora al hash); desde ahí, solo cuando cambia la app.

## **#A125 — Métricas → Aprobaciones: qué se decidió en cada solicitud, quién aprobó, quién denegó y por qué**
**Fecha:** 2026-11-06 · **Pedido por:** Yurani (*«¿yo puedo ver en algún lado lo que Alejandro niega?… vi 4 tiquetes que tenían pendiente
aprobado por Alejo a Querétaro pero no los veo que hayan pasado»*) y David (*«solicitud por solicitud quién la aprobó y quién la denegó y cuál
fue el resultado… y cuando le doy clic, me muestra los tiempos»*) · **Estado:** Desplegado el 2026-11-06 (David pegó `Code.gs` y publicó la versión nueva del web app; frontend `f948924`, bundle `index-D4Ap0G2E.js`, `version.json` `36452dc7…`, el mismo del bundle).

**Síntoma:** Alejandro denegó el 6-nov entre las 9:23 y las 9:25 las excepciones a la política de SOL-000731, 732, 733 y 734 (dos a Querétaro,
dos a Bogotá; viaje internacional pedido con 7 días). Quedaron en DENEGADO, pero Yurani no las encontraba:
- En Métricas la casilla «Excluir Denegadas» viene marcada, así que no salían.
- En el panel principal solo aparecen con el filtro **Denegado**.
- En ningún lugar se veían juntas las decisiones de una persona ni el motivo.

**Causa raíz:** no había una vista de decisiones. El semáforo (#A121) ya traía quién votó y cuándo, pero no el motivo ni el comentario de quien
aprobó, y solo se veía abriendo cada solicitud.

**Fix:**
- `Code.gs` (`_stageInfo_`):
  - `end.reason`: el motivo de la denegación o de la anulación, el mismo que le llegó al solicitante. Sale de la última nota de
    OBSERVACIONES: `[DENEGACIÓN - …]` (aprobador o CFO, con su comentario), `[CAMBIO DENEGADO]` o `[ANULACIÓN …]`.
  - `approvals[].comment` y `policy.comment`: el comentario opcional de quien aprobó (COMENTARIOS APROBADORES).
  - `METRICS_CACHE_VERSION = 4`: Métricas recalcula todo la primera vez.
- `utils/approvalLog.ts` arma una fila por solicitud con alguna decisión de aprobación o votos pendientes: resultado (aprobada, denegada,
  esperando votos, en trámite, anulada), quién aprobó, quién denegó o a quién le falta, el motivo y la hora. Sale de la misma línea de tiempo:
  no hay otra regla de «quién votó» (#A118). También cuenta cuántas aprobó y denegó cada persona.
- `components/ApprovalsLogPanel.tsx`: pestaña **✅ Aprobaciones** en Métricas.
  - Tarjetas por resultado que filtran, «Quién decidió» con un botón por persona (las 8 con más decisiones y «Ver todas»), y búsqueda.
  - La tabla: solicitud, resultado, aprobó, denegó o falta, motivo o comentario. Al tocar una fila se abre el semáforo con los tiempos.
  - Pide `getMetrics` sin excluir nada (ni denegadas, ni anuladas, ni las de antes de los eventos).
  - Las que esperan la excepción del CFO siguen solo en «En espera de preaprobación» (#A100).
- El semáforo del detalle también muestra el motivo debajo de «Denegada»/«Anulada» y el comentario de cada voto y del CFO.
- `utils/datePresets.ts`: los rangos de fecha de Métricas, compartidos por las dos pestañas.

**Verificado:**
- `tools/check-approvals.cjs`, sobre la hoja simulada:
  - motivo de la denegación desde la app, de la excepción denegada por el CFO (caso SOL-000732, con su comentario), del cambio no aceptado y
    de la anulación manual; sin motivo cuando no se escribió;
  - comentario del aprobador y del CFO;
  - filas de Aprobaciones: aprobada, denegada, cambio no aceptado, en trámite, esperando votos; lo que no pasó por aprobación no sale;
    conteo y filtro por persona; orden por fecha de decisión.
- Entorno local con la exportación del 6-nov (744 solicitudes), últimos 30 días:
  - 92 solicitudes: 79 aprobadas, 12 denegadas y 1 anulada;
  - Alejandro: 28 aprobadas y 7 denegadas;
  - con «Alejandro» y «Denegada» salen SOL-000738, 734, 732, 733, 731, 649 y 644, cada una con su motivo;
  - al tocar SOL-000732 se abre el semáforo («La denegó: Alejandro Gómez de Greiff · 06/11/2026 09:24 · 17 h 35 min después de pedirla»);
  - sin errores en la página.
- `npm run verify` en verde.

**Despliegue:** se puede en cualquier orden.
- Con el frontend nuevo y el servidor anterior, la pestaña funciona igual, pero sin el motivo ni los comentarios.
- Con el servidor nuevo y el frontend anterior, no se ve nada distinto.
- Orden recomendado: pegar `Code.gs` → versión nueva del web app → push del frontend. La primera vez que se abra Métricas recalcula todo.

## **#A126 — La ida vencida sin tiquete comprado ya no sale como «ABANDONADA»: se puede cambiar**
**Fecha:** 2026-11-09 · **Pedido por:** Laura (*«¿hay posibilidad de que actives en la plataforma este viaje?… el sábado Mateo intentó solicitar
el cambio pero no lo dejó»*, caso SOL-000714) y David · **Estado:** Desplegado el 2026-11-09 (frontend `ec02c20`, bundle `index-CDbX_v6C.js`, `version.json` `32e48215…`, el mismo del bundle).

**Síntoma:**
- SOL-000714 (Mateo Rodríguez, Bogotá–Apartadó) está APROBADO, con ida el 5-nov y regreso el 14-nov, y sin tiquete comprado.
- En los dos paneles salía gris y con la etiqueta «ABANDONADA», que hace pensar que ya no sirve.
- Laura pidió «activarlo» para cambiar las fechas.

**Causa raíz:** el viaje sí se podía cambiar desde #A120. Sin tiquete comprado nadie ha volado, y se cambia todo el viaje con una ida nueva mientras el
regreso no haya pasado. Lo comprobé con la exportación del 9-nov en el entorno local:
- Como Mateo: el formulario explica que la ida ya no da tiempo, y con ida el 12-nov el cambio se crea.
- Como Laura: lo registra a su nombre sin plazo.
- Lo que no se podía era la etiqueta: «ABANDONADA» se calculaba solo con «la fecha de ida ya pasó y no está reservada», sin mirar si el viaje seguía
  vivo.
- Por qué no lo dejó el sábado no queda en la hoja (un intento rechazado no se guarda). Lo más probable es una de dos: cambió solo el regreso y dejó la
  ida del 5-nov, o eligió una ida para el lunes después de las 12:00 m. del sábado. En los dos casos la app dice el motivo.

**Fix:**
- `pastDepartureState` (en `TripChangeModal.tsx`, junto a `tripChangeEligibility`) usa la misma regla que el botón «Pedir un cambio»:
  - `changeable`: sin tiquete comprado (#A109), sin cambio en curso y con el cambio permitido.
  - `changing`: ya tiene un cambio en curso.
  - null: de verdad abandonada, o no aplica.
- `UserDashboard` y `AdminDashboard`:
  - con `changeable` muestran **IDA VENCIDA · SE PUEDE CAMBIAR** (ENTRADA en solo hospedaje), sin el gris;
  - con `changing`, **CAMBIO EN CURSO**;
  - si no, «ABANDONADA» como antes.
- El texto al pasar el mouse dice cómo pedirlo: el viajero con «Pedir un cambio»; el área de compras con «Solicitar Cambio» en el detalle.
- No cambia la regla de qué se puede cambiar. Un viaje que ya terminó del todo sigue sin poderse cambiar: es un viaje nuevo, con su anticipación y, si
  hace falta, la aprobación del CFO (#A100).

**Verificado:**
- `tools/check-trip-change.cjs`, 11 casos:
  - se puede cambiar: SOL-000714, todavía eligiendo opción y solo hospedaje;
  - no: reserva por partes, comprado, viaje terminado, solo ida vencida, ya cambiado y esperando al CFO;
  - cambio en curso: con un cambio por revisar; con el cambio denegado, se puede pedir otro.
- Entorno local con la exportación del 9-nov:
  - Mateo ve SOL-000714 en color con «IDA VENCIDA · SE PUEDE CAMBIAR»;
  - en el panel del área de compras (filtro APROBADO), igual;
  - de las 753 solicitudes, es la única con la ida vencida sin cerrar;
  - sin errores en la página.
- `npm run verify` en verde.

**Despliegue:** el push (solo frontend). Para SOL-000714: Laura abre la solicitud → «Solicitar Cambio» → fechas nuevas (ida de hoy en adelante) →
la acepta en «Revisar Cambio».

## **#A127 — El área de compras registra una ida que ya pasó; al viajero se le dice que la fecha ya pasó**
**Fecha:** 2026-11-09 · **Pedido por:** Laura y David (*«no permite solicitar el cambio… mira lo que sale, corrige urgente»*, caso SOL-000714) ·
**Estado:** Desplegado el 2026-11-09 (David pegó `Code.gs` y publicó la versión nueva del web app; frontend `e9c4c97`, bundle `index-DHHp0z2b.js`, `version.json` `fa3b259e…`, el mismo del bundle).

**Síntoma:**
- Mateo pidió el cambio de SOL-000714 con ida el **domingo 8-nov** (motivo: «no había tiquete disponible para la fecha de ida inicial») el lunes 9-nov.
- La app respondió «La fecha nueva (domingo 8 de noviembre) ya no da tiempo: para ese vuelo el plazo era el sábado 7 de noviembre a las 12:00 m.».
- Laura tampoco podía registrarlo: para el área de compras la ida nueva tenía que ser de hoy en adelante (#A120).

**Causa raíz:**
- La regla funcionó, pero el mensaje confundía y no había salida.
- El plazo de un vuelo del domingo es el sábado a las 12:00 m. (día hábil anterior). Por eso el sábado en la tarde ya no lo dejó, y hoy la fecha ya
  pasó.
- La salida prevista (#A106) es que el área de compras lo registre a nombre del viajero, sin plazo. Pero #A120 le exigía una ida de hoy en adelante,
  así que tampoco podía registrar el viaje que de verdad se hizo (el viajero salió el 8-nov).

**Fix:**
- `Code.gs` (`requestTripChange`) y `TripChangeModal.tsx`:
  - El área de compras puede poner una ida que ya pasó si el viaje no ha terminado (el regreso es de hoy en adelante). Si con esas fechas el viaje ya
    terminó, el mensaje dice que es una solicitud nueva. Solo ida y ya pasada: no.
  - Al viajero, una fecha que ya pasó se le dice así: «ya pasó: elija una de hoy en adelante que dé tiempo. Si ya viajó ese día, el área de compras
    lo registra a su nombre». En la app sale debajo el recuadro de a quién llamar (Laura y, si no responde, Diego).
  - Cuando vence el plazo, el mensaje del servidor también dice a quién llamar.
- El viajero sigue sin poder pedir una fecha cuyo plazo ya pasó: eso lo registra el área de compras (#A106).

**Verificado:**
- `tools/check-trip-change.cjs`: viajero con una ida que ya pasó (el mensaje nuevo y a quién llamar); área de compras con la ida de ayer (se crea,
  sin comprar, registrada por el administrador); con un viaje que ya terminó (no, y lo dice); la ida de hoy, como antes; el plazo vencido dice a quién
  llamar.
- Entorno local con la exportación del 9-nov, SOL-000714 con ida el 8-nov:
  - Mateo ve el mensaje nuevo y el recuadro con Laura (313 325 1690) y Diego (323 295 8507);
  - Laura lo registra y queda SOL-000754 en PENDIENTE_ANALISIS_CAMBIO, del 08-11-2026 al 14-11-2026.
- `npm run verify` en verde.

**Despliegue:** primero pegar `Code.gs` → versión nueva del web app (sin eso Laura no puede registrar la ida del 8-nov); después el push del frontend
(el mensaje nuevo a Mateo y el formulario de Laura sin el error). Con el frontend nuevo y el servidor anterior, Laura ve el formulario sin error, pero
el servidor responde «ya pasó».

---

## **#A128 — Soporte del costo al confirmar costos: quien aprueba ve cuándo se confirmó, cuánto y la evidencia**
**Fecha:** 2026-11-18 · **Pedido por:** Yurani (vía David: *«que ella tenga la posibilidad de cargar un soporte cuando confirma ese costo… para que
no haya dudas de por qué Laura registró un costo particular»*) ·
**Estado:** Desplegado el 2026-11-18 (David pegó `Code.gs` y publicó la versión nueva del web app; frontend `5c5441a`, bundle `index-Bx3CpPRY.js`,
`version.json` `d5080b75…`, el mismo del bundle).

**Síntoma:**
- Laura confirma el costo en un momento y la aprobación puede llegar días después, cuando el vuelo ya subió de precio.
- Quien aprueba (o el viajero) ve un valor sin saber cuándo se cotizó ni de dónde salió, y queda la duda de por qué Laura puso ese valor.

**Causa raíz:**
- No era un error: la plataforma no guardaba la evidencia del precio en el momento de la confirmación.
- La hora existía solo en `EVENTOS_JSON` (`costConfirmed`, para Métricas), sin la evidencia y fuera de la vista de quien aprueba.

**Fix:**
- **«Confirmar costos»** (`CostConfirmationModal.tsx`, `CostEvidence.tsx`): bloque *Soporte del costo (opcional)* debajo del total.
  - Laura **pega el pantallazo con Ctrl+V** en cualquier parte de la ventana, lo arrastra o elige el archivo.
  - Acepta imágenes o PDF, hasta 10 MB cada uno y máximo 5. Ve las miniaturas y puede quitarlas.
  - Si pega texto en un campo de costo, se pega normal. Con el cursor en un campo y texto en el portapapeles gana el texto: las celdas
    copiadas de Excel traen también una imagen y no deben volverse un soporte.
  - Los archivos se suben **al confirmar** (si cancela, no queda nada en Drive). Si un archivo falla, no se confirma nada; al reintentar, no se
    vuelve a subir lo que ya subió.
- **Servidor** (`Code.gs`):
  - `uploadCostEvidence`: solo administradores, solo imágenes o PDF y solo con la solicitud en PENDIENTE_CONFIRMACION_COSTO. Guarda en la carpeta
    de la solicitud con el prefijo `SoporteCosto_<ID>_<hora>_` y enlace de solo lectura, como las imágenes de las opciones (#A18).
  - Al confirmar, la app manda solo los IDs. `_normalizeCostEvidence_` revisa que existan, no estén en la papelera y sean de esta solicitud, y
    descarta cualquier `costEvidence` que mande el cliente.
  - Cada confirmación (con o sin soporte, también con una app anterior) queda en la columna nueva `SOPORTE COSTO (JSON)`: cuándo, quién, cuánto y los
    archivos. Si se vuelve a confirmar (p. ej. después de revertir a selección), se agrega otra y se muestra la última.
- **Dónde se ve** el recuadro: *«[Nombre] (área de compras) confirmó este costo el miércoles 18 de noviembre de 2026 a las 10:32 · hace 3 días. Las
  tarifas cambian con los días: este es el valor de ese momento.»*, con las miniaturas y los enlaces.
  - **Correo de aprobación y sus recordatorios** (misma plantilla), antes de APROBAR / DENEGAR.
  - **«Mis aprobaciones»**: lo pendiente y el historial.
  - **Detalle de la solicitud**: para el viajero y los administradores.
- A la app llega el **nombre** de quien confirmó (de USUARIOS), nunca su correo (#A123). Sin nombre en USUARIOS dice «El área de compras».
- El menú 12 también crea la columna; si no se corre, se crea sola en la primera confirmación.

**Verificado:**
- `tools/check-cost-evidence.cjs` (nuevo, dentro de `npm run verify`):
  - subir: solo administradores, imágenes y PDF (no zip ni Excel), solo en confirmación de costos, en la carpeta de la solicitud con su prefijo;
  - confirmar: cuándo, quién (Laura de USUARIOS, no lo que mande la app) y cuánto, archivos sin repetir;
  - correo y recordatorio con la fecha en 24 h, la miniatura y los enlaces antes de los botones;
  - la app sin el correo de quien confirmó, también en las filas lite, para el viajero y en «Mis aprobaciones»;
  - rechaza IDs de otra solicitud, en la papelera, inválidos, que no vienen en lista o más de 5, sin cambiar nada;
  - sin soportes y con una app anterior igual queda cuándo y quién; otros cambios de estado no registran nada;
  - reconfirmar suma otra y muestra la última;
  - textos de la app (fecha, «hace X», tipos de archivo).
- Entorno local con la exportación del 9-nov, SOL-000746:
  - Laura adjuntó un PDF con el selector y pegó un pantallazo con Ctrl+V; el diálogo dice «Soporte del costo: 2 archivos (…)»;
  - la solicitud pasó a aprobación;
  - el correo al aprobador, el detalle del viajero y «Mis aprobaciones» del aprobador muestran el recuadro.
- `npm run verify` en verde.

**Despliegue:** sirve en cualquier orden. Lo recomendado: pegar `Code.gs` → versión nueva del web app → push del frontend.
- **Servidor nuevo + app anterior:** cada confirmación ya guarda cuándo y quién, y el correo dice «No se adjuntó soporte».
- **App nueva + servidor anterior:** el bloque no aparece (la app lo muestra solo si el servidor manda `costEvidence`) y todo funciona como antes.
- No hay que correr ningún menú.

---

## **#A129 — Después del plazo, el viajero puede alargar el viaje; lo aprueba también el CFO**
**Fecha:** 2026-11-19 · **Pedido por:** David y Yurani (casos SOL-000777 y SOL-000782 de Mateo Rodríguez: *«se les extendió la reparación…
deben poder solicitar el cambio… la protección contra abusos sería que pida la aprobación»*) ·
**Estado:** Desplegado el 2026-11-19 (David pegó `Code.gs` y publicó la versión nueva del web app; frontend `d351d12`, bundle `index-Cbzb_Rtx.js`,
`version.json` `ae2b5991…`, el mismo del bundle).

**Síntoma:**
- Dos técnicos en Quibdó (SOL-000777, del 17 al 19-nov; SOL-000782, del 18 al 19-nov; tiquetes comprados) no alcanzaron a terminar la
  reparación y tenían que quedarse un día más.
- Mateo no podía pedir el cambio: el regreso era hoy y el plazo (#A103) venció ayer a las 5:00 p. m. La plataforma solo le mostraba a quién
  llamar.
- Yurani creía que el cambio estaba esperando a Alejandro, pero ni siquiera se había podido pedir.

**Causa raíz:**
- La regla de #A103 no tenía salida para el viajero después del plazo: solo el área de compras podía registrarlo a su nombre (#A106).
- Un cambio **no** pasaba por el CFO: lo aprueba el aprobador de área (en el equipo de Mateo, el mismo Mateo). Alejandro solo votaba si se
  excedía el presupuesto o la tarifa superaba la del manual (#A100).

**Fix:**
- **Regla nueva** (`utils/changeWindow.ts` ↔ `_tripChangeWindow_`, gemelas): después del plazo, con el tiquete comprado y el regreso de hoy en
  adelante, el viajero puede pedir **solo alargar el viaje**: un regreso más tarde (otra fecha, u otra hora el mismo día) y, si hace falta,
  otro hospedaje. Nada más (ni la ida, ni el destino, ni el equipaje).
  - Las ventanas devuelven `late: true`; `isLaterReturn` ↔ `_tripChangeIsLaterReturn_` decide si el regreso es más tarde.
  - Sin tiquete comprado sigue #A120.
  - El área de compras sigue sin plazo y sin marca.
- **Servidor** (`requestTripChange`):
  - rechaza lo que no alarga, diciendo cuándo venció el plazo y a quién llamar;
  - no exige que la fecha nueva «dé tiempo»;
  - marca el cambio con `fueraDePlazo: { limite, hora }` en `CAMBIO PEDIDO (JSON)` (lo escribe solo el servidor).
- **Aprobación:** un cambio con esa marca pide también el voto del CFO, con el mismo rol y la misma columna del presupuesto y la tarifa
  (`_requiresCfoVote_` y `mapRowToRequest`; un voto cubre todo). Lo apaga el mismo interruptor de la política (`policyApprovalEnabled`).
- **Avisos:**
  - en «Cambiar mi viaje», qué se puede y quién aprueba;
  - en el correo al área de compras: «Pedido después del plazo… Es urgente»;
  - en el correo de aprobación: «CAMBIO PEDIDO DESPUÉS DEL PLAZO»;
  - en «Mis aprobaciones»: «Cambio pedido después del plazo»;
  - en el recuadro del cambio y en la fila de aprobación del detalle;
  - al enviar, la ventana le pide al viajero que llame al área de compras para que lo gestione ese mismo día.
  - si Laura abre «Solicitar Cambio» en uno de estos viajes, la ventana le dice que el viajero puede pedir él mismo alargar el viaje (así vota el
    CFO) y que ella lo registre solo si es otro cambio y es urgente.

**Verificado:**
- `tools/check-trip-change.cjs`:
  - la ventana en la app y en el servidor, día por día de 2026 a 2031;
  - los casos de hoy, el regreso más tarde y los rechazos (ida, equipaje, regreso más temprano, solo hotel);
  - el área de compras sin marca;
  - de punta a punta: el voto del área no basta, el de Alejandro sí, y «Mis aprobaciones» dice por qué vota;
  - con la política apagada, no vota el CFO.
- `check-approvals` y `check-policy-approval` siguen en verde.
- Entorno local con la exportación del 19-nov, entrando como Mateo:
  - SOL-000777 y SOL-000782 aparecen con «solo puede alargar el viaje»;
  - un regreso más temprano da aviso; equipaje y destino quedan deshabilitados;
  - el regreso del 20-nov se envió (SOL-000794);
  - Laura lo aceptó y confirmó el costo, y el correo de aprobación llegó a Mateo, a Alejandro y a Yurani (Cadena de Suministro, por el viaje más
    el cambio), todos con el aviso.
- `npm run verify` en verde.

**Despliegue:** primero pegar `Code.gs` → versión nueva del web app; después el push del frontend.
- **App nueva + servidor anterior:** la app ofrece el cambio, pero el servidor lo rechaza con el mensaje del plazo de siempre.
- **Servidor nuevo + app anterior:** la app sigue sin ofrecerlo.
- No hay menú que correr.

---

## **#A130 — El procedimiento en dos hojas y los manuales dentro del portal, por rol**

**Fecha:** 2026-11-20 · **Pedido por:** David (*«un manual de procedimiento… puede ser en una infografía… que quede alojado en la
plataforma… que sea posible tanto para los administradores como para los usuarios ver cómo funciona el proceso de solicitud de
tiquetes en cada uno de los casos puntuales»*, con acceso según el rol) · **Estado:** en `main`, pendiente de push.

**Síntoma:**
- No existía un documento que mostrara el **proceso completo de un vistazo**. Las guías lo explican bien, pero en 500 líneas: nadie
  que no use la plataforma a diario se las lee, y al director de compras no se le puede mandar eso.
- Los manuales vivían solo en `docs/` del repo: David los enviaba uno por uno por correo. Quien no los tuviera a mano no sabía dónde
  buscarlos, y nada garantizaba que la copia que alguien guardó fuera la vigente.
- La guía del administrador mezclaba la operación de Laura con lo técnico (activadores, propiedades del script, funciones del editor),
  así que no se podía publicar tal cual.
- Dos cosas desactualizadas en la guía del usuario: decía «el área de viajes», que no existe desde #A107, y su pie decía abril aunque
  el contenido ya traía lo de noviembre.

**Causa raíz:** el plan de manuales en la app existía desde el 14-oct ([docs/plan-manuales-en-app.md](docs/plan-manuales-en-app.md))
pero estaba sin desarrollar, y nunca se había escrito el procedimiento como una sola pieza.

**Fix:**

1. **Infografía del procedimiento** (`docs/infografia-procedimiento.html` → `.pdf`), dos hojas carta horizontal:
   - *Hoja 1 — el camino:* los seis que intervienen (viajero, jefe directo, área de compras, CFO, Gerencia General y Cadena de
     Suministro, la plataforma) y los **8 pasos** con quién actúa, qué se necesita y el detalle que más sorprende en cada uno; abajo,
     tres avisos clave (**la aprobación no está al principio**, el viajero solo interviene tres veces, todo queda registrado) y los
     nombres de los estados.
   - *Hoja 2 — los casos:* según el viaje (ida y vuelta, solo ida, solo hospedaje, multidestino), cuándo hace falta otra aprobación
     (fuera de plazo, internacional, más de $1.200.000, presupuesto excedido, tarifa superior), los cambios (dentro del plazo, con y
     sin tiquete comprado, fuera de plazo con el voto del CFO, y a quién llamar cuando ya no se puede) y cómo se detiene una solicitud
     (anulada, denegada, sin respuesta, en consulta).
   - El HTML es la fuente y no tiene `<script>` ni emojis: los íconos son SVG escritos a mano, porque los emojis no se imprimen igual
     en todos los equipos. El PDF lo genera `npm run build:guia` (aquí, con WeasyPrint: en este Mac no hay Chrome).
2. **Botón «Ayuda» en el encabezado** (`components/HelpMenu.tsx`, montado en `Layout.tsx`): abre un panel con los manuales **del rol**
   — solicitante: procedimiento, guía del usuario y tarifas; aprobador: además la suya; administrador: además área de compras y hoja
   de cálculo. Va por el **rol real**, no por la vista: un analista que está mirando su dashboard de usuario sigue teniendo las suyas.
   Cada manual tiene «Abrir» (HTML) y «PDF», y se abren en otra pestaña.
3. **`public/manuales/` con nombre fijo**, publicado por `npm run build:guia`. No van dentro del JavaScript (#A96) ni en un `iframe`
   (la CSP lo prohíbe). Al tener nombre fijo, un enlace no se rompe al publicar otra versión.
4. **La guía del administrador se separó en dos:** `docs/guia-area-compras.md` (operación: ciclo de vida, trabajo del día a día,
   SUPERADMIN, usuarios, validaciones, panel móvil sin la URL, métricas y problemas frecuentes), que **se publica**; y
   `docs/guia-administrador.md`, que queda como **guía técnica** (arquitectura, hojas, activadores, Script Properties, funciones del
   editor, respaldo, despliegue) y **no se publica**. El corte no perdió ni una línea: se verificó que las 770 del original quedaran
   repartidas entre las dos.
5. **`tools/check-manuales.cjs`**, dentro de `npm run verify`: lo publicado es **byte a byte** lo que está en `docs/` (nadie publica
   una guía vieja por olvidar `build:guia`), no hay nada fuera de la lista permitida (ni la guía técnica ni los planes), ningún HTML
   trae `<script>` y el panel «Ayuda» ofrece exactamente lo que existe — ni enlaces rotos ni archivos huérfanos.
6. **Guías al día:** «área de viajes» → «área de compras» en la guía del usuario (#A107), pies de página al 2026-11-20 y enlace a la
   infografía desde la guía del usuario, la de la hoja de cálculo y el README de `docs/`.

**Qué NO cambia:** el backend. Es solo frontend y documentos: **no hay que pegar `Code.gs`** ni crear versión nueva del web app.

**Lo que esto no es:** control de acceso. Todo lo que está en `public/` lo puede abrir cualquiera que tenga el enlace; el filtro por
rol es comodidad. Por eso la guía técnica y `manual-com-p-02.md` no se publican.

**Verificado:** `npm run verify` en verde con el chequeo nuevo, que **falla cuando debe** (se comprobó al revés: con una guía
desactualizada y con un archivo de más en la carpeta). La infografía se revisó página por página sobre el PDF ya generado: dos hojas,
sin nada recortado. Los 10 archivos llegan a `dist/manuales/`.

**Despliegue:** solo el push del frontend. **Orden indiferente:** el backend no participa.

---

## **#A131 — Dashboard de costos: de qué está hecho el % del presupuesto, lo cargado a OT aparte y una barra en vez de la torta**
**Fecha:** 2026-11-23 · **Pedido por:** Yurani (19-nov: *«¿este valor tiene en cuenta los tkts que van a OT?… podemos sacar cuánto en
total se ha pagado en viajes reales por uden y cuáles son cargados a OT y cuáles CC»*) y David (*«que si tomo un pantallazo sea
autoexplicativo… con 135.8 % no es claro que ya se pasó del 100 %, porque es una torta»*) ·
**Estado:** Desplegado el 2026-11-23 (David pegó `Code.gs` y `CostsDashboard.html` y publicó la versión nueva del web app; el repo en
`539ea68`).

**Síntoma:**
- La captura de Yurani (POTENCIA (GDM - P&M), abril a diciembre) mostraba una torta con 135,8 % sin decir que ya se había pasado del 100 %
  ni de qué estaba hecho ese porcentaje.
- La torta «Distribución del gasto por unidad» no tenía nombres (solo al pasar el cursor) y, con una unidad filtrada, era un anillo de un
  solo color.
- No había forma de ver cuánto se cargó a órdenes de trabajo (OT): se descartaba sin sumar.

**Causa raíz:**
- Lo de OT se excluía bien del presupuesto (regla del 21-may con Yurani), pero el servidor lo saltaba sin sumarlo en ningún lado; solo
  contaba cuántas solicitudes.
- Una torta no puede mostrar más del 100 % ni las partes de un porcentaje.

**Fix:**
- **Servidor** (`_csBuildData_`): lo de OT (número válido: empieza por OT y tiene un dígito) se suma **aparte** en su unidad
  (`monthlyOtReal` / `monthlyOtEstimated`, `otRequests` con el número de la OT). Lo que se compara con el presupuesto no cambia.
  - Una unidad con viajes solo a OT también aparece.
  - Valen los mismos filtros (unidad, empresa, líder, «comprado sin factura»).
  - La llave de la caché pasa a `getData2`, para que nadie vea una respuesta guardada sin lo de OT.
- **Dashboard** (`CostsDashboard.html`), en las vistas anual, de periodo y de mes:
  - **Barra del presupuesto** en vez de la torta:
    - el % grande y una frase («⚠ Se pasó del presupuesto en $X (Y % más)» o «✓ Queda disponible…»);
    - la barra con la línea negra del presupuesto (100 %) y su monto, y lo que se pasó rayado en rojo;
    - debajo, cada parte con su % del presupuesto (facturado + comprado sin factura = % usado), el presupuesto y lo que se pasó o
      queda;
    - lo que no suma (OT y unidades sin presupuesto) y los filtros con la hora de los datos. Así una captura se explica sola.
  - **Cada unidad frente a su presupuesto** (anual), en vez de la torta por unidad: una fila por unidad con su barra, la línea del 100 %
    alineada, cuánto se pasó o queda y lo de OT. De la que más se pasó a la que menos; al final, las unidades sin presupuesto.
  - **Tarjeta «Cargado a OT · no suma»** con el monto y los viajes.
  - **Tabla por unidad:** encabezado en dos niveles («Contra el presupuesto de la unidad (centro de costo)» / «Cargado a OT · no suma»),
    columnas Gasto y Total de los viajes, fila de total y nota al pie. La empresa va debajo de la unidad para que quepa completa.
    El detalle de cada unidad lista aparte los viajes a OT con su número.
  - **Colores:** azul para el gasto (oscuro facturado, claro sin factura; validados para daltonismo), negro para el presupuesto, rojo
    solo para lo que se pasó, siempre con ícono y texto. Antes lo facturado era rojo.
  - El CSV trae lo de OT y el total de los viajes; el detalle dice a qué se carga cada viaje. El «¿Cómo se calcula?» explica la barra, OT
    y el total de los viajes.
  - Con un `Code.gs` anterior, el dashboard nuevo no muestra lo de OT y todo lo demás funciona.

**Verificado:**
- `tools/check-costs-ot.cjs` (nuevo, en `npm run verify`), con hoja sintética:
  - servidor: OT aparte por mes, con el número; la unidad solo con OT; «OT pendiente» no es OT; anulada fuera; filtros y líder;
  - navegador: vistas anual, de periodo y de mes, y con un servidor anterior no se muestra lo de OT;
  - la barra con las partes que suman el %, por debajo y por encima del presupuesto;
  - las unidades ordenadas por lo que se pasaron.
- Entorno local con la exportación del 19-nov:
  - las cifras de siempre no cambian (presupuesto $598.251.192, 85,6 %);
  - lo de OT: **89 viajes, $93.767.784**, que no suman;
  - POTENCIA: 130,1 %, se pasó en $48.868.182, y tiene $6.541.701 en OT (9 viajes);
  - las unidades que más se pasaron: POTENCIA, INGENERGIA ($15,9 M), ADM INVENTARIOS ($11,0 M) y ADM AUDITORIA ($4,5 M);
  - capturas en escritorio (1400 px) y celular (400 px) sin cruces de texto; la tabla cabe completa; sin errores en la consola.
- `npm run verify` en verde.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` en Apps Script → versión nueva del web app. No hay menú que correr. El push solo
lleva la prueba y los documentos (la app no cambia: no sale el aviso de versión nueva).
- **Dashboard nuevo + `Code.gs` anterior:** sin lo de OT, todo lo demás igual.
- **`Code.gs` nuevo + dashboard anterior:** el anterior ignora lo de OT; sus cifras no cambian.

**Después (23-nov):** Yurani lo revisó y primero pidió volver a la vista anterior («más visual; acá toca leer la letra pequeña»), con un
selector para elegir OT o centro de costo. Se empezó y no se publicó: al rato se arrepintió y se queda con esta vista.

---

## **#A132 — Reporte en Excel de una unidad desde el dashboard de costos, y el dashboard suma las facturas 4 a 6**
**Fecha:** 2026-11-24 · **Pedido por:** Yurani (chat con David: *«se podría sacar un reporte en Excel para que ellos de ese valor nos
pongan… qué pagó fábrica, o qué nos reconocen después vía descuentos o NC… solo para lo de POTENCIA»*) y David (*«directamente desde la
plataforma… todas las solicitudes de viaje de una unidad de negocio que aportaron al presupuesto… quién viajó, destino, origen, fechas,
costos… lo más segregados posible… facturados y los cotizados como pendientes… regenerable… para potencia como para cualquier otra
unidad»*; la idea es que la unidad justifique sus vuelos sin OT) · **Estado:** Desplegado el 24-nov (David pegó `Code.gs` y
`CostsDashboard.html` y publicó la versión nueva). La primera descarga en producción se quedó en «Armando el reporte…»; la segunda bajó en
unos 10 segundos. No se supo la causa (en local tarda medio segundo con la base del 24-nov); #A133 hace el botón más robusto.

**Síntoma:**
- POTENCIA se pasó del presupuesto (130,1 % con la base del 19-nov) y no había cómo entregarle, viaje por viaje, de qué está hecho ese
  gasto para que diga qué pagó la fábrica, qué le reconocen o qué va a una OT. El CSV del dashboard solo trae solicitud, solicitante,
  fecha de compra, estado y valor.
- Al revisar las cifras: **la factura 4 no se sumaba**. La configuración del dashboard tenía tres facturas y la hoja tiene columnas para
  seis; cinco viajes ya tenían una cuarta (SOL-000479, 553, 557, 559 y 568: $3.053.129).

**Causa raíz:**
- No existía un reporte detallado por unidad: el dashboard solo mostraba agregados y el detalle mínimo.
- `_csDefaultConfig_` listaba las facturas 1 a 3, y una configuración guardada (Script Property) reemplaza a la de por defecto. La revisión
  de facturas por cerrar (#A83) sí sumaba de la 2 a la 6; el dashboard, la variación y el resto no.

**Fix:**
- **Facturas 4 a 6:** `_csDefaultConfig_` las trae (`_csExtraInvoices_`), y `_csLoadConfig_` le agrega a una configuración guardada las que
  le falten, por su columna de total (`_csWithAllInvoices_`), sin tocar lo demás. La caché por fila se recalcula sola (la configuración es
  parte de su llave). Así suman en el dashboard, la variación, la regla del presupuesto excedido y el reporte.
- **Servidor:** `getCostsUnitReport` (acción nueva, `costsDashboard_getUnitReport`) llama a `_csBuildData_` con `{ detail: true }`: las
  mismas cuentas del dashboard, y cada viaje (los que suman y los de OT) con su detalle (`_csReportDetail_`):
  - fechas de solicitud, compra, ida y regreso; tipo (viaje, cambio o cambio de un tiquete comprado) y la original;
  - origen, destino, nacional o internacional; pasajeros por nombre y cuántos; solicitante; centro de costos, sede;
  - motivo del viaje (OBSERVACIONES sin las notas del sistema `[…]`), qué se cambió, anticipación y su justificación;
  - aerolínea, canal, tarifa, PNR, hotel y su canal, noches, penalidad del cambio;
  - cada factura con su número, fecha, valor e IVA (la 1: lo pagado a la aerolínea o el hotel y el cargo de Aviatur con su IVA);
  - el valor que suma y de dónde sale: facturado, pendiente con lo pagado al comprar, pendiente con lo cotizado o $0.
  - Lo cotizado y lo pagado al comprar solo van a quien ve la variación (`_canReadCostsVariance_`, #A78). Un líder solo recibe sus
    unidades (#A76). Nunca cédulas, fechas de nacimiento, celulares ni tarjetas. Sin caché: se pide al descargar.
- **Dashboard:** tarjeta **«📊 Reporte en Excel de una unidad»** en las pestañas Año, Periodo y Mes (unidad, meses de compra desde y
  hasta; año y empresa de los filtros). Arma un **.xlsx de verdad en el navegador**, sin librerías (un ZIP sin comprimir con sus XML y
  su CRC), con cinco hojas:
  - **Resumen:** facturado, pendiente (pagado y cotizado), sin factura, total, presupuesto y %, lo de OT; lo que escribe la unidad (fórmulas
    sobre la hoja de viajes); por mes de compra; por unidad (si son todas); cómo leer el reporte.
  - **Viajes que suman:** una fila por viaje con todo lo anterior, encabezado fijo y filtros, totales con `SUBTOTAL`, y **columnas
    amarillas** para la unidad (¿A qué OT corresponde?, Valor que pagó la fábrica, Valor reconocido con descuento o nota crédito,
    Justificación) más el **valor neto** calculado.
  - **Facturas** (una fila por factura), **Por pasajero** (el valor de cada viaje en partes iguales, como el top de viajeros) y
    **Cargados a OT (no suman)**.
- **Guía del área de compras** §8.4.

**Verificado:**
- `tools/check-unit-report.cjs` (nuevo, en `npm run verify`), con hoja sintética:
  - la factura 4 suma, también con una configuración guardada de tres;
  - las cuentas del reporte son las del dashboard; el detalle de cada caso (facturado con tres facturas, pendiente pagado y cotizado,
    cerrado sin factura, cambio de tiquete comprado, OT);
  - líder sin lo cotizado y sin otras unidades; sin acceso, error; ninguna cédula, fecha de nacimiento, celular ni tarjeta;
  - el .xlsx: ZIP con el CRC de cada archivo, XML bien formado, las cinco hojas, totales, columnas amarillas y fórmulas.
- Entorno local con la exportación del 19-nov:
  - POTENCIA, abril a diciembre: **171 viajes, $212.875.100** (igual al dashboard): facturado $176.468.242 (145), pendiente con lo
    pagado $31.320.852 (18), con lo cotizado $5.086.006 (6), 2 cerrados sin factura; 131,2 % de $162.234.288; OT $6.541.701 (9);
  - todas las unidades: 466 viajes, $582.076.416, 86,1 %, OT $93.767.784 (89), igual al dashboard;
  - el archivo abre en LibreOffice (recalcula las fórmulas con los mismos totales) y en openpyxl; capturas de la hoja Resumen;
  - descarga real desde el dashboard en Chrome (escritorio y celular): «Listo: Viajes que suman - POTENCIA (GDM - P&M) - abr a nov 2026.xlsx».
- `npm run verify` en verde.

**Cambio en las cifras:** con la factura 4, POTENCIA sube $1.772.630 (SOL-000553, 557 y 559: de 130,1 % a 131,2 %), ENERGIA PROYECTOS
$877.072 (SOL-000568) y ADM INVENTARIOS Y BODEGA $403.427 (SOL-000479). El total del año pasa de 85,6 % a 86,1 %.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` en Apps Script → versión nueva del web app. No hay menú que correr. El push lleva
la prueba y los documentos (la app no cambia: no sale el aviso de versión nueva).
- **Dashboard nuevo + `Code.gs` anterior:** el botón muestra un error (Apps Script no encuentra `costsDashboard_getUnitReport`); nada más cambia. Por eso se pegan los dos juntos.
- **`Code.gs` nuevo + dashboard anterior:** sin la tarjeta; las cifras ya suman la factura 4.

---

## **#A133 — Centro de costos de otra unidad: el viajero dice a qué unidad pertenece, carga el viaje a la que paga y la aprueba también su responsable**
**Fecha:** 2026-11-24 · **Pedido por:** Yurani, por medio de David (*«que puedan elegir su unidad de negocios, la unidad a la que
pertenecen, pero que puedan marcar otro centro de costos… que sea muy claro… los primeros que me aparezcan son los de mi unidad… debajo los
de otras unidades… un aviso… quedaría la anotación… impactaría a la unidad de negocio dueña de ese centro de costos… las aprobaciones
dependan de ese centro de costos: mi aprobador normal y adicionalmente el aprobador que se encarga de esos centros de costos»*). Decisiones
de David del 24-nov: la unidad de cada persona en una columna de USUARIOS que se prellena y revisa Yurani; un responsable por unidad en
una tabla de MISC; una unidad sin responsable no ofrece sus centros de costos. · **Estado:** Desplegado el 24-nov (David pegó `Code.gs` y
`CostsDashboard.html`, agregó a Yurani como responsable de las unidades ADM y FACTURACION ADMON, corrió los menús 18 y 17 —652 personas con
unidad, 117 sin ella— y publicó la versión nueva; frontend `443a492`). Infografía para Yurani: `docs/infografia-otra-unidad.pdf` (una hoja);
la del procedimiento suma el caso «Paga otra unidad».

**Síntoma:**
- El formulario dejaba elegir cualquier unidad y después un centro de costos de esa unidad. Quien viajaba para otra unidad elegía esa
  unidad como si fuera la suya: no quedaba registrado de qué unidad era el viajero y la otra unidad no se enteraba ni aprobaba nada (el
  aprobador era siempre el del primer pasajero, #A68).

**Causa raíz:**
- La plataforma no sabía a qué unidad pertenece cada persona: el `Centro de Costo` de USUARIOS es un código de RR. HH. (`20101`,
  `2040302`…) que no coincide con los de «CDS vs UDEN» (`101`, `201`, `401`…; `102` es GARANTIAS en uno y bodega en el otro). No son dos
  centros pegados: es otra numeración.
- No había a quién pedirle el voto por una unidad: en el historial cada centro de costos lo aprueban los jefes de cada viajero (el 201 de
  POTENCIA, seis personas distintas), no un responsable de la unidad.

**Fix:**
- **Datos:**
  - Columna `Unidad de negocio` al final de USUARIOS, leída por nombre (#A68). El **menú 17** la propone sin pisar nada: por el historial de
    la persona (al menos 2 solicitudes y el 80 % en una unidad) o por su código de RR. HH. (el 85 % de las solicitudes de ese código, al menos
    3). Con la base del 24-nov: 553 de 769 personas; 216 sin datos claros eligen su unidad en el formulario.
  - Tabla `RESPONSABLE UNIDAD · UNIDAD DE NEGOCIO / · CORREO` en MISC. El **menú 18** la crea con los líderes de la tabla de accesos al
    dashboard de costos (#A76; no `TODAS` ni `COMPLETO`) y la revisa. Con la base del 24-nov: 10 filas para 7 unidades (POTENCIA, las tres
    de energía, INGENERGIA, COMAP, LAP y CPK). Las 22 restantes (todas las ADM, MYFAL, PROLUB, FACTURACION ADMON) quedan sin responsable.
- **Al crear (`_ouPlan_`, también en los cambios):** el servidor decide con USUARIOS, «CDS vs UDEN» y la tabla, nunca con lo que mande el
  navegador:
  - la unidad del viajero: la de USUARIOS del primer pasajero; si no tiene, la que eligió (`travelerUnit`, clave nueva del formulario);
  - la unidad que paga (`UNIDAD DE NEGOCIO`): la dueña del centro de costos (el 1901 es de dos; si el viajero es de una, es la suya);
  - si es otra: `UNIDAD DEL VIAJERO`, `APROBADOR OTRA UNIDAD` (los responsables, sin el viajero ni quien pide) y la nota `[OTRA UNIDAD]`
    en OBSERVACIONES. Sin responsable registrado, la solicitud no se crea y dice por qué; un cambio de un viaje ya cargado allá sí pasa.
- **Aprobación:** rol nuevo `OTHER_UNIT` («Responsable de la unidad del centro de costos»), columna `APROBADO OTRA UNIDAD`. Entra en la
  misma regla de siempre: a quién se le pide (`_approvalAskedFor_`, al final: si la persona ya vota con otro rol, ese voto lo cubre,
  `_ouEffective_`), el enlace firmado (solo para los responsables de esa solicitud), la aprobación completa, la denegación, recordatorios,
  avisos de decisión final, «Mis aprobaciones», la línea de tiempo, saltar la etapa y `reevaluarAprobacionPendiente`. El correo al
  aprobador trae el recuadro **🏷️ CENTRO DE COSTOS DE OTRA UNIDAD**.
- **Formulario:** «Unidad de negocio del viajero» (fija si está en USUARIOS) y «Centro de costos al que se carga el viaje», con los de su
  unidad primero y debajo un grupo por cada otra unidad **con responsable**. Al elegir uno de otra unidad, aviso morado con quién más
  aprueba; la barra de presupuesto y la cadena de aprobación son las de la unidad que paga. Regla gemela `utils/otherUnit.ts` ↔
  `_ouPlan_`. Con un servidor anterior (sin `otherUnitCharges` en `getFormBootstrap`) el formulario sigue igual que antes. Ya no sale la
  unidad «-» (la fila VARIOS de «CDS vs UDEN»).
- **Detalle y «Mis aprobaciones»:** el recuadro, *Unidad que paga* y *Unidad del viajero*, y la fila del voto de la unidad.
- **Reporte en Excel (#A132):** columna «Unidad del viajero (si es de otra unidad)». El botón dice los segundos que lleva y, si Google no
  responde en 5,5 minutos, lo dice y se puede volver a intentar; la respuesta viaja como texto (`{ success, json }`) y queda en
  «Ejecuciones» cuánto tardó.
- **Entorno de prueba:** después de sembrar los viajes de prueba corre lo mismo que los menús 18 y 17.
- **Guías:** usuario (§2.6, quién aprueba, «Mis aprobaciones», §9.8), área de compras (§3.16 y §8.4), hoja de cálculo (USUARIOS, MISC,
  columnas, menús 17 y 18) y la técnica.

**Verificado:**
- `tools/check-other-unit.cjs` (nuevo, en `npm run verify`), con hoja sintética: la tabla y su revisión; al crear, la unidad de USUARIOS
  manda (también con un formulario anterior o si el navegador dice otra), sin unidad registrada vale la elegida, la unidad que paga es la
  dueña, espacios raros en el nombre, VARIOS, el 1901, el viajero o quien pide nunca vota por su viaje, unidad sin responsable (error y
  ninguna fila; el cambio sí pasa); el voto pedido, el correo, un enlace ajeno, aprobado, denegado, cubierto por el voto de jefe, saltado,
  recordatorios, «Mis aprobaciones» (también decidir) y la línea de tiempo; el menú 17 (historial, código, vacías, mal escritas, sin pisar);
  y el formulario igual que el servidor en 88 combinaciones.
- Entorno local con la exportación del 24-nov y Chrome: Víctor Agudelo (ENERGIA POSTVENTA) ve su unidad fija, sus 12 centros de costos y
  debajo los de CPK, ENERGIA PROYECTOS, INGENERGIA, COMAP, LAP y POTENCIA; al elegir el 201 sale el aviso y Simón García en la cadena.
- `npm run verify` en verde, con las pruebas de aprobaciones, política, cambios y reporte de antes sin cambios.

**Despliegue:** pegar `Code.gs` y `CostsDashboard.html` → Guardar → **menú 18** (revisar la tabla: agregar o cambiar responsables) →
**menú 17** (propone y pregunta antes de escribir) → versión nueva del web app. Push del frontend antes o después.
- **Frontend nuevo + `Code.gs` anterior:** el formulario sigue como antes (no llega `otherUnitCharges`).
- **`Code.gs` nuevo + frontend anterior:** el servidor aplica la regla con la unidad de USUARIOS: un viajero que elija como suya otra
  unidad igual queda marcado y con el voto extra; si esa unidad no tiene responsable, ve el error que explica por qué. Sin aviso previo en
  el formulario: por eso conviene publicar los dos el mismo día.
- **Antes de correr los menús:** sin columna ni tabla, nadie tiene unidad registrada ni hay responsables: todo funciona como hoy.
- Rollback: versión anterior del web app; las columnas nuevas se quedan (nadie más las lee).

**Pendiente (sin código):** que Yurani revise la tabla de responsables (¿quién aprueba por las unidades administrativas, MYFAL y PROLUB?) y
complete la unidad de las 216 personas sin datos claros. El panel «Gestionar usuarios» todavía no muestra la unidad: se corrige en la hoja.

**Ajuste del 24-nov (David, después de correr los menús 18 y 17: *«para los que no tienen uden, les podemos poner la uden de su aprobador
habitual? es lo lógico»*):** el menú 17 tiene un tercer camino, **por el aprobador** (el primero de la columna H de USUARIOS): la unidad de
las demás personas que aprueba (al menos 2 con unidad y el 80 % en una) o, si casi nadie de su equipo la tiene, la del propio aprobador; en
cascada. Medido con la exportación de las 11:39 sobre quienes ya tenían unidad: la unidad propia del aprobador coincide en el 96 % (465 de
483) y falla con la alta gerencia, que aprueba directores de varias unidades; el equipo del aprobador, en el 99 % (484 de 488); la regla
combinada, que no reparte la unidad de un aprobador con un equipo mixto, en el 99 % (495 de 500). Propone 99 personas más (CPK 41, ENERGIA
PROYECTOS 24, INGENERGIA 15, LAP 9…) y quedan 117: las aprueban unas 12 personas que tampoco tienen unidad (Alejandro Gómez 29, Yurani 21,
John Deyver Campos 14, Yina Machado 8…); si se les escribe la unidad y se vuelve a correr el menú, se completan sus equipos. El menú muestra
cuántas propone por cada camino, por unidad y aprobador, y a quién aprueban las que quedan. Revisión de la exportación: la columna quedó en
la O de USUARIOS con 553 personas y ninguna mal escrita; la tabla de responsables en MISC Q:R con sus 10 filas. Ana Elvira Ochoa
(`aochoa@`) tiene dos filas en USUARIOS con su correo: «OCHOA PACHECO ANA ELVIRA (Latam)» y «ANA KREMER (avianca)» (cédula 318846610);
la plataforma muestra la primera. Prueba en `tools/check-other-unit.cjs` (equipo, aprobador, cascada y equipo mixto).

**Ajuste del formulario (24-nov, David: *«el flujo de llenado no se altere… que se vea lo del presupuesto sin importar en qué orden se
llene… la unidad de negocio que se toma en cuenta siempre va a ser la del primer pasajero… preguntar a qué unidad pertenece una primera
vez… y ya después no se debe poder cambiar»*; no contar los viajes como acompañante en el menú 17):**
- **Arriba, como siempre:** «Unidad de Negocio» y «Centro de Costos» son a los que se carga el viaje, con la barra de su presupuesto debajo
  de la unidad (se ve apenas se elige la unidad, sin depender del pasajero). La unidad del primer pasajero se marca en la lista (*· unidad
  del viajero*). Ya no hay lista agrupada ni unidad fija arriba: con el primer pasajero más abajo, el orden de llenado lo confundía.
- **En el bloque del primer pasajero:** su unidad registrada o, si no la tiene, la pregunta **una sola vez** («¿A qué unidad de negocio
  pertenece …?», `passengerUnit`). El servidor la guarda en USUARIOS al crear la solicitud (`_ouSaveUserUnit_`, solo celdas vacías: después
  no se cambia desde el formulario) y deja `[UNIDAD REGISTRADA]` en OBSERVACIONES; el correo al aprobador trae **🆕 UNIDAD REGISTRADA POR
  PRIMERA VEZ** para que su jefe vea si está bien, y el detalle y «Mis aprobaciones» lo dicen. `travelerUnit` de la primera versión del
  formulario se sigue aceptando sin guardarse.
- **El aviso de otra unidad** sale arriba (junto al centro de costos) y junto al primer pasajero: se ve en el orden en que se llene. En rojo
  si la unidad que paga no tiene responsable (el formulario no deja enviar y el servidor tampoco).
- **VARIOS** de otra unidad también cuenta como otra unidad (antes no pedía el voto).
- Responsables: David decide que **Yurani responde por las unidades administrativas** (las ADM y FACTURACION ADMON; las 19 personas con
  viajes en varias unidades casi nunca viajan). Se agregan a mano en la tabla de MISC. MYFAL y PROLUB siguen sin responsable.
- Verificado: la prueba (unidad registrada y guardada una vez, una inventada no se guarda, `travelerUnit` no se guarda, VARIOS, aviso en el
  correo, la regla gemela con la unidad elegida) y en el entorno local con Chrome: Víctor (llenando arriba primero) y Andrea Murillo, sin
  unidad (llenando el pasajero primero: registra ADM MERCADEO y carga a POTENCIA), con los dos avisos, la barra del presupuesto y Simón en la
  cadena; la solicitud se creó, su unidad quedó en USUARIOS y una segunda solicitud no la cambió. Bloqueo con ADM GENERAL sin responsable.

---

## **#A134 — «Cambiar mi viaje»: regresar a otra ciudad**
**Fecha:** 2026-11-24 · **Pedido por:** Laura (chat con David, caso SOL-000801: *«El señor Simón requiere que le realice un cambio en el
itinerario de regreso: quiere que sea de Bogotá a Pereira. ¿Cómo lo puedo ajustar en la plataforma?»*; la solicitud estaba aprobada y sin
comprar) y David (*«hazlo para darle esa solución a Laura»*). · **Estado:** Desplegado el 24-nov (frontend `6570c9b` en producción a las 12:49;
David pegó `Code.gs` y publicó la versión nueva). Laura había guardado la reserva de SOL-000801 por partes, así que su cambio sigue la regla de
tiquete comprado (#A109): confirmar lo que se compró, cotizar solo el costo del cambio y la original no se anula.

**Síntoma:** la plataforma no tenía cómo decir que el regreso llega a otra ciudad. «Cambiar mi viaje» cambia fechas, horas, destino, equipaje y
hotel, y un viaje Medellín → Bogotá → Pereira solo se arma como multidestino al crear la solicitud. La salida era anular y crear de nuevo.

**Causa raíz:** el viaje de ida y vuelta asume que el regreso llega al origen (CIUDAD DESTINO → CIUDAD ORIGEN); no había dónde guardar otra ciudad.

**Fix:**
- Columna nueva `CIUDAD REGRESO` (al final; la crea el sistema la primera vez): vacía = regresa al origen. Solo la escribe un cambio armado en el
  servidor (`requestTripChange`), nunca un dato del navegador.
- «Cambiar mi viaje» tiene la opción **«Regreso a otra ciudad · Hoy regresa a …»** (vuelos con regreso; también con el viaje en curso; no después
  del plazo, que solo deja alargar el viaje, #A129). La ciudad se elige de la lista; regresar al origen no es un cambio; si es de otro país, el viaje
  queda internacional. El cambio la guarda en `CAMBIO PEDIDO (JSON)` (`campos.returnCity`) y la fila «Ciudad de regreso» sale en el antes y el ahora
  (app, «Revisar Cambio», correo, Métricas → Cambios). Un cambio posterior la conserva.
- Se ve en el detalle («Regresa a …»), los paneles del analista y del viajero, «Mis aprobaciones», los correos (resumen y aprobación) y el
  reporte en Excel de una unidad (destino «… (regresa a …)»).
- Rastreo de precios (`Rastreo.gs`, proyecto aparte): el tramo de regreso se busca hacia esa ciudad, y con ella no se busca el tiquete redondo
  internacional.

**Verificado:** `tools/check-trip-change.cjs` (regreso a otra ciudad registrado por el área de compras, el antes y el ahora, el correo, el mismo
origen no es un cambio, ciudad fuera de la lista, otro país = internacional, solo de ida y solo hospedaje no, otro cambio la conserva, el navegador
no la pone en una solicitud nueva) y `npm run verify` en verde. En el entorno local con la exportación del 24-nov y Chrome: Laura abre SOL-000801,
«Solicitar Cambio» → «Regreso a otra ciudad» → PEREIRA; se crea el cambio (Medellín → Bogotá, regresa a Pereira) y al aceptarlo queda en
«buscar opciones», como todo cambio sin tiquete comprado.

**Despliegue:** pegar `Code.gs` → versión nueva del web app; push del frontend. Opcional: pegar `Rastreo.gs` en el proyecto aparte (sin él, el
rastreo de ese viaje busca el regreso al origen).
- **Frontend nuevo + `Code.gs` anterior:** la opción se ve, pero el servidor responde «No cambió nada»: publicar los dos el mismo día.
- **`Code.gs` nuevo + frontend anterior:** sin la opción; nada más cambia.

**Para Laura (SOL-000801):** en el detalle, «Solicitar Cambio» → «Regreso a otra ciudad» → PEREIRA, motivo → Enviar; después «Revisar Cambio» →
aceptar y cotizar. Sigue el flujo de un cambio sin comprar: opciones nuevas, selección, costos y aprobación (Simón y, si POTENCIA sigue por
encima del presupuesto, Alejandro); al aprobarse, la SOL-000801 se anula sola.


## **#A135 — Responsables de cada unidad y unidad de cada persona desde la gestión de usuarios; el panel móvil hace todo lo del sidebar**
**Fecha:** 2026-11-25 · **Pedido por:** David (*«que se pueda cambiar el responsable de cada unidad de negocio… que el sistema muestre
fácilmente quién es el responsable en este momento y que se pueda cambiar desde ahí… que sugiera a las personas que más han aprobado viajes en
esa unidad»*; *«que también permita editar… su unidad de negocio»*; *«quisiera que esa aplicación móvil tuviera la capacidad de modificar todo
lo que ya se puede modificar en la sidebar… la función principal fuera crear usuarios»*). Ese día Yurani pidió a Diana Hernández como
responsable de POTENCIA y quitar a Ana Ochoa (se pensiona); David lo cambió a mano en MISC. · **Estado:** **Desplegado el 2026-11-28**
(David pegó `Code.gs` y `AdminSidebar.html` y publicó la versión nueva del web app, junto con #A136 y #A137).

**Síntoma:**
- La tabla de responsables de cada unidad (#A133) solo se cambiaba escribiendo en MISC: había que saber la fila, la columna y el correo exacto, y
  no se veía quién aprueba de verdad los viajes de cada unidad.
- La unidad de una persona (columna `Unidad de negocio` de USUARIOS) solo se corregía a mano en la hoja.
- El panel móvil (`AdminMobile.html`) solo creaba usuarios: editar, borrar un PIN, reemplazar un aprobador o revisar duplicados exigía el
  computador.

**Causa raíz:** #A133 dejó la tabla y la columna para que las administrara el menú 18 y el menú 17; el sidebar y el panel móvil no las conocían.
El panel móvil era una página aparte, con su propia copia del formulario de crear.

**Fix:**
- **Unidad de cada persona:** campo «Unidad de negocio» en el formulario de usuario (lista de «CDS vs UDEN»; al editar solo se guarda si se
  cambió; si la escrita no es una unidad, se avisa en rojo), la unidad debajo de cada persona en la lista y en la búsqueda, y en Ed. Masiva el
  filtro «Sin unidad» y la acción «Cambiar unidad de negocio». El servidor solo escribe la etiqueta de «CDS vs UDEN»
  (`_usuarioUnitFromPayload_`; clave presente = se toca, como la fecha de nacimiento y el celular).
- **Pestaña «Unidades»** (sidebar y móvil): cada unidad con sus responsables (o «Sin responsable: no recibe viajes de otras unidades»), los viajes
  de los últimos 6 meses, quién más los aprobó y el último cambio. «Cambiar» abre la unidad: quitar, agregar de las sugeridas (las personas de
  USUARIOS que más aprobaron sus viajes como aprobador de área, sin cambios de viaje ni viajes cargados desde otra unidad) o buscar a cualquiera;
  hasta 5. Guardar pide confirmación y reescribe solo las dos columnas de la tabla en MISC (las demás filas en su orden; lo demás de MISC no se
  toca) y deja constancia en la hoja oculta `CAMBIOS RESPONSABLES` (fecha, quién, unidad, antes, ahora).
- **Quién puede cambiar responsables:** da poder de aprobar, así que va en una lista fija (`OU_RESPONSABLES_EDIT_ALLOWED`: Yurani y David, como
  saltar la aprobación, #A77) y además administrador. Los demás administradores ven la pestaña sin «Cambiar». En el sidebar el servidor usa
  `Session.getActiveUser()`, nunca `getEffectiveUser()` (en el web app es el dueño del script: P0 de la reunión del 10-sep).
- **Panel móvil = el sidebar:** `?action=admin` sirve `AdminSidebar.html` con `data-mode="mobile"`: inicio de sesión con correo y PIN de
  administrador, barra con «Cerrar sesión», letra y campos para el celular, y al entrar el formulario «Nuevo usuario». Cada llamada va por
  `gsRun()` → `mobileAdmin_run`, que valida la sesión y solo deja las funciones del sidebar (`_adminMobileApi_`). La lista llega sin fechas de
  nacimiento ni celulares; los de cada persona se piden al abrirla (`_usuariosGetUserDetail_`, privada: solo por `mobileAdmin_run`). Se borró `AdminMobile.html`; si alguien abre el
  enlace con un `AdminSidebar.html` anterior, sale un aviso, nunca el sidebar sin inicio de sesión.
- De paso: las listas de sede y empresa del sidebar repetían sus opciones en cada recarga; ahora se llenan una sola vez.

**Verificado:**
- `tools/check-user-admin.cjs` (nuevo, en `npm run verify`):
  - la unidad al crear, editar y en masa (no se escribe una que no existe; sin la clave no se toca);
  - las sugerencias (ventana, cambios, otra unidad, externos, denegadas);
  - quién puede cambiar (lista fija + administrador, sidebar sin respaldo en el dueño del script, móvil con el correo de la sesión);
  - la tabla reescrita sin tocar tarjetas, sedes ni accesos, y la constancia;
  - el panel móvil (página, aviso con el HTML anterior, sesión, funciones no permitidas, lista sin datos personales);
  - que toda llamada del sidebar existe también en el móvil.
- `npm run verify` en verde.
- Entorno local con la exportación del 24-nov y Chrome a 390 px:
  - David entra con PIN, crea una persona con unidad y abre a Diana Hernández (llegan su fecha y su celular);
  - en «Unidades», POTENCIA sugiere a Diana (28 viajes), Francisco Amézquita (20) y Simón (15); cambiarlos pide confirmación y deja «Último cambio»;
  - Ed. Masiva «Sin unidad» lista 117 personas y cambia una;
  - Laura (compras) ve la pestaña sin «Cambiar»;
  - un token vencido vuelve al ingreso y un correo que no es administrador no entra.
- A 300 px (sidebar de Sheets), la misma página sin el ingreso ni la barra.

**Despliegue:** pegar `Code.gs` y `AdminSidebar.html` → Guardar → **versión nueva del web app** (el panel móvil es el web app). Borrar
`AdminMobile.html` del proyecto de Apps Script (ya no se usa; si se queda, no pasa nada). Sin cambios en el frontend.
- **`Code.gs` nuevo + `AdminSidebar.html` anterior:** el sidebar de la hoja sigue como antes; el panel móvil muestra «se está actualizando».
- **`AdminSidebar.html` nuevo + `Code.gs` anterior:** el sidebar abre, pero la unidad y la pestaña «Unidades» fallan: pegar los dos juntos.

---

## **#A136 — Con orden de trabajo, la política de anticipación no detiene la solicitud**
**Fecha:** 2026-11-28 · **Pedido por:** Yurani Prieto por Alejandro Gómez (*«Alejandro ya se cansó de aprobar los viajes fuera de los
8 días, entonces por fa para que todos los que tengan OT (que es lo que los clientes van a pagar) que los deje avanzar sin problema,
sin aprobado»*) · Diseño de David el 28-nov ·
**Estado:** **Desplegado el 2026-11-28** (frontend `2688d2c`, build `a6311d89`; David pegó `Code.gs` con #A135 y #A137 y publicó la
versión nueva del web app).

**Síntoma:**
Desde #A100 (14-oct) toda solicitud pedida con menos de 8 días (30 internacional) queda en `PENDIENTE_APROBACION_POLITICA` hasta que
el CFO la apruebe. Los viajes que se cargan a una **orden de trabajo** los paga el cliente, no el presupuesto de la organización, y
aun así paraban igual: Alejandro terminó aprobando, una por una, excepciones que no eran de su presupuesto.

**Causa raíz:**
La exención por OT ya existía, pero solo para el dinero: `_esOTValida_` saca la solicitud del presupuesto de la unidad y de pedirle el
voto al responsable del presupuesto (`_requiresBudgetOverrun_`, acuerdo con Yurani del 21-may). La regla de anticipación (#A100) se
escribió aparte y nunca miró la OT.

**Fix:**
- **Servidor** (`_planPolicyHold_`): con **OT válida** la solicitud nueva no espera. La OT se mira ya **normalizada** con la compuerta
  estricta de #A66 (`OT-<EE><CCC>-<NÚMERO>`): un texto que empiece por «OT» no exime y, además, no deja crear la solicitud. En
  multidestino la OT es la misma en todos los tramos (el formulario tiene un solo campo): o se eximen todos, o espera el viaje entero.
  Lo que crea un administrador y las solicitudes de cambio siguen como estaban.
  - Interruptor: `POLICY_WORK_ORDER_EXEMPT` (hoy `true`). En `false` y pegando `Code.gs`, todo vuelve a como estaba — el formulario se
    entera solo, porque lo recibe en `policyApproval.workOrderExempt`.
- **Lo que no cambia, a propósito** (David: *«no quiero que la gente sienta que poniendo órdenes de trabajo pueden pedir los viajes
  cuando quieran, porque de pronto creamos espacio para fraude»*):
  - queda **marcada fuera de política** (`VIOLACION POLITICA = SI`) y **cuenta igual en el informe mensual** de cumplimiento (#A101);
  - el formulario **sigue pidiendo la justificación** obligatoria y la guarda en `JUSTIFICACION ANTICIPACION`;
  - el recuadro ámbar se ve **igual**: lo único distinto es que dice *«Esta solicitud **puede** necesitar la aprobación de Alejandro
    Gómez»* en vez de *«necesita»*, y al pie *«Queda guardada con la solicitud y la lee … si la revisa»*. El «puede» es cierto: el voto
    del CFO por **tarifa superior** (#A95) y por un **cambio después del plazo** (#A129) sigue aplicando.
  - **En ninguna guía ni infografía publicada se dice que la OT exime.** Allí la anticipación quedó redactada como *«puede quedar en
    espera»* y el formulario explica cuál es el caso de cada quien. La regla completa está en
    [docs/guia-administrador.md §5.1](docs/guia-administrador.md), que es la única guía que **no** se publica (#A130).
- **Las que ya estaban esperando** (David eligió que se suelten solas): `_policyReleaseExempt_` corre en cada pasada de
  `procesarAprobacionesPolitica`, **antes** de denegar las vencidas, así una con OT que ya cumplió los 7 días se suelta en vez de
  denegarse por una regla que ya no la cubre. No se suelta la que ya pasó su fecha de viaje: esa vence como siempre. En multidestino se
  sueltan juntos los tramos y solo si **todos** tienen OT.
  - La columna `APROBACION CFO ANTICIPACION` **queda vacía a propósito** («vacía = no necesitó aprobación»): escribir algo allí la haría
    contar como una decisión que nadie tomó, en el informe mensual, en el semáforo y en «Mis aprobaciones». La constancia va en
    `EVENTOS_JSON` (`policyOtExempt`, `policyApproved` y `policyDecision: {decision: 'exempt'}`), y los tiempos del área de compras
    cuentan desde que se soltó, igual que con una aprobación del CFO.
  - Le llega al área de compras como solicitud nueva, con copia al solicitante, con el rótulo **[EN GESTIÓN]**: *«no requirió la
    aprobación de la excepción»*, sin decir por qué.
  - **Semáforo** (`_stageInfo_` + `utils/stageTimeline.ts`): la etapa se llama **«No requirió la excepción»**, resuelta y **sin nombre
    de aprobador** — nunca se inventa quién la aprobó.
- **Menú 14** dice si la regla está encendida y qué significa.

**Verificado:**
- `tools/check-policy-approval.cjs` (ampliado, en `npm run verify`), sobre la hoja sintética:
  - con OT fuera de plazo no espera, pero queda marcada, con su justificación y con la OT canónica; la columna del CFO vacía; le llega
    al área de compras y al solicitante no se le avisa de ninguna espera; evento `policyOtExempt` y no `policyHold`;
  - `OT 1234` y `OTROS GASTOS 5` no eximen y no crean nada; `ot-cubta 110256` sí;
  - internacional con OT y multidestino con OT (aunque el navegador mande `policyGroupHold`): ninguno espera;
  - lo que crea un administrador no deja constancia de exención (nunca esperaba);
  - la que ya esperaba y tiene OT se suelta en la pasada, la que no tiene OT sigue esperando, y la que tiene OT con el viaje ya pasado
    se deniega como siempre;
  - el semáforo la da por resuelta, con hora y sin aprobador;
  - el interruptor en `false` la vuelve a dejar esperando y tampoco suelta nada;
  - el formulario: usa la misma compuerta de la OT, solo muestra el texto si el servidor anuncia la regla, pide la justificación en los
    dos casos y dice «puede necesitar».
- Las tres comprobaciones nuevas se probaron **al revés** (apagando la regla, quitando la pasada que suelta y devolviendo el texto del
  formulario): fallan 14, 6 y 1 comprobación respectivamente.
- `npm run verify` en verde.

**Despliegue:** pegar `Code.gs` → Guardar → **versión nueva del web app**. Va junto con #A135 (`Code.gs` + `AdminSidebar.html`). No hay
menú que correr y no se crean columnas. El frontend sale con el push.
- **Frontend nuevo + `Code.gs` anterior:** el servidor no manda `workOrderExempt`, el formulario dice «necesita» como siempre y las
  solicitudes con OT siguen esperando. Nada se rompe.
- **`Code.gs` nuevo + frontend anterior:** las solicitudes con OT dejan de esperar, pero el formulario dice «necesita»: el aviso promete
  una espera que no ocurre. Es el único orden incómodo, y dura lo que tarde el push (el frontend se despliega solo al subir a `main`).

---

## **#A137 — Con orden de trabajo no se le pide nada al CFO: tampoco la tarifa superior ni el cambio después del plazo**
**Fecha:** 2026-11-28 · **Pedido por:** David, el mismo día de #A136, al revisarlo (*«cuando tiene OT una solicitud, no debe pedir que
Alejandro apruebe nada. Porque si hay sobrecostos, se le van a cargar a la OT y eso lo paga el cliente. Y si hay cambios fuera de plazo,
también va a tener sobrecostos y eso también lo aprueba el cliente»*) ·
**Estado:** **Desplegado el 2026-11-28** (frontend `bb3b4b5`, build `0a251a42`; mismo pegue de `Code.gs` que #A135 y #A136).

**Síntoma:**
#A136 sacó la anticipación, pero al CFO le seguían llegando dos cosas de viajes con OT: la **tarifa superior a la del manual** (#A95) y
el **cambio pedido después del plazo** (#A129). Media solución: Alejandro seguía aprobando viajes que no son de su presupuesto.

**Causa raíz:**
La exención por OT se había escrito motivo por motivo. `_requiresCfoVote_` recibía la OT, pero solo se la pasaba a
`_requiresBudgetOverrun_`; los otros dos sumandos (`_fareCfoFlagSet_`, `_tripChangeLateNeedsCfo_`) la ignoraban. Y `mapRowToRequest`
repetía la cuenta por su lado, con el mismo hueco.

**Fix:**
- **Una sola compuerta:** `_requiresCfoVote_` devuelve `false` si la OT exime (`_policyWorkOrderExempt_`). Cubre el motor de aprobación
  (`processApprovalFromEmail`), a quién se le pide el voto (`_approvalAskedFor_`), los recordatorios y «Mis aprobaciones».
- **`mapRowToRequest`:** `requiresFareApproval` y `lateChangeNeedsCfo` quedan en `false`, y **`policyApproverName` queda vacío**. De ese
  campo cuelgan todos los avisos de la app, así que se apagan solos: el de la tarifa en *Confirmar costos* y *Registrar reserva*
  (`FareFields`), el «lo aprueba también…» del cambio (`TripChangeInfo`, `TripChangeModal`) y el del correo de aprobación. **Regla para
  lo que venga:** una pantalla que nombre al CFO se gatea con `policyApproverName`, no con la configuración.
- **Compute-on-read, como el presupuesto (#A66):** `REQUIERE APROB TARIFA` y `fueraDePlazo` se siguen escribiendo — miden lo que pasó y
  alimentan el informe mensual (#A101). Lo único que la OT quita es el voto.
- **Dos efectos que había que atender para no dejar a nadie esperando:**
  - `_assertFareChangeAllowed_` (no subir la tarifa por encima de la aprobada antes de comprar) no aplica con OT: nadie aprobó una
    tarifa, así que el bloqueo mandaba al área de compras a pedir una aprobación que no iba a llegar.
  - La nota `[TARIFA]` de OBSERVACIONES, que lee el viajero, ya no dice «Requiere la aprobación de …» cuando hay OT; solo deja la
    constancia de que la tarifa es superior a la del manual.
- `TripChangeModal` dejó de decir «lo aprueba también quien aprueba las excepciones» cuando el servidor no manda a nadie.
- En las guías publicadas y la infografía, la tarifa y el cambio tarde quedaron como *«lo puede aprobar el CFO»* / *«cuando hace
  falta»*, y el detalle de la solicitud dice a quién se le pidió el voto. **Igual que en #A136, en nada publicado se dice que la OT
  exime**: está solo en [docs/guia-administrador.md §5.1](docs/guia-administrador.md).

- **Destrabar las que quedaron esperando solo su voto** (David, al revisar: *«todo lo que involucre a Alejo como aprobador por costos o
  fechas e incluya OT debe quedar libre y destrabado»*). El motor de aprobación solo recalcula cuando alguien vota, así que una
  solicitud con OT que ya tenía el voto del jefe y esperaba únicamente al CFO se habría quedado quieta para siempre.
  `_policyUnblockWorkOrders_` corre en cada pasada de `procesarAprobacionesPolitica`, dentro del mismo candado, y reevalúa esas
  solicitudes con `reevaluarAprobacionPendiente` — **la misma cuenta del motor**, que avanza a APROBADO con el aviso de siempre.
  - **A nadie se le salta el turno:** si falta cualquier otro voto (el jefe, Gerencia General, Cadena de Suministro, el responsable de
    la otra unidad), no hace nada.
  - Es idempotente y se queda como red: después del despliegue no debería encontrar nada, porque el voto del área ya completa la
    aprobación por sí solo.

**Lo que hay que saber (David, dicho al entregar; él decidió seguir):** en un cambio pedido después del plazo, el voto del CFO era la
**protección cuando el aprobador de área es la misma persona que pide** (caso Mateo, #A129), no solo un control de costo. Con OT ya no
hay segundo par de ojos. Si algún día importa, la vuelta corta es volver a pedir el voto solo cuando quien pide es su propio aprobador.

**Verificado:**
- `tools/check-policy-approval.cjs` (ampliado):
  - `_requiresCfoVote_`: la OT lo quita por los tres motivos, y sin OT la tarifa y el cambio tarde lo siguen pidiendo;
  - con OT, la tarifa superior **se marca igual** (`REQUIERE APROB TARIFA = SI`) pero la nota no promete una aprobación, el detalle no
    pide el voto y `policyApproverName` llega vacío;
  - con OT, un cambio marcado `fueraDePlazo` se registra (`lateChange = true`) pero no pide el voto;
  - el motor de aprobación: con OT y las dos marcas puestas, **el voto del jefe basta** y la solicitud queda APROBADO;
  - con OT, `setPurchaseInfo` registra una tarifa más alta que la aprobada sin bloquear (sin OT sigue bloqueando, sección 9);
  - el modal del cambio y el bloque de tarifa solo nombran al CFO si el servidor manda a quién;
  - **la OT le quita a Alejandro el sombrero de CFO, nunca el de jefe directo:** con OT, si él es el aprobador de área de quien viaja,
    se le sigue pidiendo su voto (y solo ese, `NORMAL`), sin su voto no se destraba nada y con su voto la solicitud queda APROBADO;
  - **destrabar:** con OT y el voto del jefe puesto se avanza sola a APROBADO en la pasada; sin OT sigue esperando; con OT y **sin** el
    voto del jefe no se mueve; la segunda pasada no vuelve a tocar nada y el interruptor apagado tampoco destraba.
- Probado al revés: quitar la compuerta de `_requiresCfoVote_` rompe 3 comprobaciones; quitarla de `mapRowToRequest`, 2; quitar la
  pasada que destraba, 2; y destrabar sin mirar los demás votos rompe la que comprueba que no se le salta el turno a nadie.
- `npm run verify` en verde.

**Despliegue:** pegar `Code.gs` → versión nueva del web app, junto con #A135 (`AdminSidebar.html`) y #A136. El frontend sale con el push.
- **Frontend nuevo + `Code.gs` anterior:** el servidor sigue mandando a quién aprueba, así que todo se ve y se comporta como hoy.
- **`Code.gs` nuevo + frontend anterior:** los avisos ya no nombran a nadie (el campo llega vacío) y la aprobación no espera al CFO; el
  único texto que quedaría raro es el del panel del área de compras al registrar un cambio tarde, que diría «quien aprueba las
  excepciones» en vez del nombre. Dura lo que tarde el push.

---

## **#A138 — Medición del uso: tiempo activo por tarea y solicitud, nivel de cada persona, catálogo de tareas y procesos automáticos (entrega 1)**
**Fecha:** 2026-11-30 · **Pedido por:** David. Lo trajo la sesión del reporte diario, con el plan común para todas sus apps
(ReporteDiario, `informes/logros-H2-2026/medicion-proximo-semestre.md`). David aprobó el plan en esta sesión y decidió:
- dos entregas;
- el reporte va en Métricas, solo para administradores;
- el detalle por persona lo ven solo Yurani, Diego y David;
- sin encuestas: *«solo mediciones con lo que hay hoy»*;
- y, más tarde: *«a partir de hoy idealmente podamos empezar a tomar medidas»*.

**Estado:** en `main`, pendiente de pegar en Apps Script.

**Síntoma:**
Al llenar los logros del semestre 2, el uso de la plataforma salió medido, pero los minutos no:
- los 150 → 20 min de la analista los declaró ella en abril;
- los 8 a 12 correos por solicitud son de la presentación de junio.

La plataforma solo guardaba la hora de cada paso, y solo la primera vez. Eso es espera, no trabajo. Tampoco tenía el nivel de cada persona (el formato separa operativos de directivos), no contaba las vistas ni las descargas del dashboard, y en noviembre el rastreo de precios no dejó rastro de por qué no buscó.

**Causa raíz:**
Nada registraba el tiempo de trabajo. El cupo de SerpApi agotado no escribe fila: solo sobrescribe el estado de la última corrida.

**Fix (entrega 1):**
- **Tiempo activo** (`utils/workTime.ts`, `useWorkTask` en cada pantalla, y `MED` en el dashboard de costos):
  - cuenta solo con la pestaña a la vista y actividad (mouse, teclado, toque o desplazamiento) en el último minuto;
  - el tiempo va a la pantalla de encima: el panel, el detalle de una solicitud o la ventana abierta sobre él;
  - envía cada 5 min, al ocultar la pestaña y al cerrar sesión. La llamada sale antes del primer `await`, para que alcance a salir con la sesión de ahora;
  - si el envío falla, lo reintenta en el siguiente; si el servidor no mide, se apaga.
- **`logWork`:**
  - no está en `isWriteAction`: no toma el candado general ni invalida la caché del dashboard (#A89);
  - escribe con `appendRow` en la hoja oculta `REGISTRO USO`;
  - la persona es la de la sesión, el nivel sale de USUARIOS y el rol de la tarea;
  - las tareas están en una lista cerrada (`MED_TASKS`); las de administrador se ignoran si quien las manda no lo es;
  - topes: 30 min por entrada, 1 h y 20 entradas por envío, 12 envíos por minuto y persona;
  - el número de solicitud se limpia.
- **Aviso** (`MeasurementNoticeModal`, y una barra en el dashboard de costos):
  - dice qué se mide, qué no, quién ve el detalle y que se guarda 13 meses (Ley 1581 de 2012);
  - **no se mide a nadie sin su «Entendido»**: constancia `medicion-uso-2026-12` en CONSTANCIA AVISOS, que el servidor también revisa;
  - sale después del aviso de la política, si está pendiente.
- **Errores evitados:** cuenta, sin guardar el dato, lo que el formulario no dejó pasar: ciudad, fechas, OT, fecha de nacimiento, celular, pasaporte, unidad sin responsable, y el costo mal digitado en *Confirmar costos*.
- **Nivel** (`OPERATIVO` o `DIRECTIVO`):
  - va en la columna `Nivel` al final de USUARIOS, por nombre;
  - en Gestionar Usuarios hay un campo, el filtro «Sin nivel» y la acción en Ed. Masiva. En el panel móvil sale igual, porque es el mismo sidebar;
  - el **menú 19** lo propone sin pisar nada:
    - directivo = Gerencia General, Cadena de Suministro, CFO y los líderes y responsables de MISC;
    - operativo = quien no aprueba los viajes de nadie;
    - los demás jefes directos quedan para que los decida un administrador.
- **Catálogo** `MEDICION TAREAS` (lo crea el menú 19):
  - una fila por tarea, con los minutos de antes, su fuente (cronometrado, declarado, estimado o sin dato) y de dónde salen;
  - la única tarea con dato es la solicitud completa del área de compras: 150 min antes y 5 min fuera de la app, declarados por la analista en abril;
  - lo edita un administrador en la hoja.
- **Procesos automáticos:** los seis activadores conservan su nombre y corren su cuerpo dentro de `_medRun_`, que:
  - devuelve lo mismo;
  - escribe una fila en `REGISTRO PROCESOS` si el activador atendió algo o falló;
  - vuelve a lanzar la falla.

  Los recordatorios ahora devuelven cuántos correos enviaron.
- **Rastreo de precios** (`Rastreo.gs`): conteo por mes en la fila `CONTEO POR MES` de su pestaña de estado:
  - corridas;
  - búsquedas OK, con error, sin resultados y sin aeropuerto;
  - fallas transitorias;
  - paradas por cupo, por tope diario o por clave inválida.

  Sigue escribiendo solo sus dos pestañas.
- **Interruptor:** la propiedad `MEDICION_ACTIVA = false` apaga todo sin pegar código.

**Lo que no se puede medir** (dicho a la sesión del reporte):
- el «antes» de la analista, porque el proceso por correo ya no existe;
- el trabajo fuera de la app;
- julio a noviembre;
- el voto desde el botón del correo: esa página no se instrumenta, por #A53 y la firma #A5. Se cuentan los votos.

**Verificado:**
- `tools/check-measurement.cjs`, nuevo en `npm run verify`, comprueba:
  - el aviso y la constancia;
  - en `logWork`: los topes, los permisos, la limpieza, el nivel, el rol, que no toma el candado y el interruptor;
  - en `_medRun_`: que devuelve lo mismo, que registra la falla y la vuelve a lanzar, y que un registro roto no rompe el activador;
  - los seis activadores;
  - el nivel al crear, al editar (solo si viene la clave), en la edición masiva y en la propuesta, que no pisa nada;
  - el catálogo, que no toca lo escrito;
  - que **toda tarea que usan la app y el dashboard existe en el servidor**;
  - el contador de la app con un reloj simulado: pantalla de encima, un minuto sin actividad, pestaña oculta, equipo dormido, tandas de 20, reintento y apagado;
  - el conteo por mes del rastreo.
- Se rompieron a propósito los topes, la regla de administrador y el minuto de inactividad, y la prueba falló en cada caso.
- `npm run verify` en verde.
- **Entorno local** (`npm run prueba:local`, el `Code.gs` real sobre la exportación del 24-nov):
  - como viajero, el aviso salió después del de la política; tras el «Entendido», al cerrar sesión se enviaron 32 s de `panel_solicitante` y quedaron guardados;
  - como área de compras: 10 s de `panel_compras` y 28 s de `revisar_solicitud` de SOL-000816;
  - al volver a entrar, el aviso no salió;
  - en el dashboard de costos: el aviso, el «Entendido», 19 s y una vista de `dashboard_costos`, y una descarga de CSV;
  - el botón de la barra se veía blanco sobre amarillo y se corrigió.

**Despliegue:**
- Push a `main`. El frontend sin el `Code.gs` nuevo no muestra el aviso ni mide: el arranque no trae `measurement`.
- Pegar `Code.gs`, `CostsDashboard.html` y `AdminSidebar.html` → Guardar → **versión nueva del web app** → **menú 19** (catálogo, hojas y propuesta de nivel).
- **Cualquier orden funciona:**
  - un dashboard o un sidebar nuevos con un `Code.gs` anterior no miden, y el nivel no se guarda;
  - un `Code.gs` nuevo con la app anterior registra los procesos y nada más.
- `Rastreo.gs` va aparte, en su proyecto, cuando se quiera.
- **Rollback:** la versión anterior del web app, o `MEDICION_ACTIVA = false`.

**Sigue (entrega 2):**
- el cierre mensual `METRICAS MES`, con las columnas del estándar, calculado el día 1 en la pasada de `procesarAprobacionesPolitica` y que no se borra;
- el reporte en Métricas, para administradores: por mes, nivel, rol y tarea, horas liberadas, pesos con tarifas editables, errores evitados, procesos, y CSV y .xlsx; el detalle por persona, solo `MED_DETAIL_ALLOWED`;
- el borrado del detalle a los 13 meses.

---

## **#A139 — Sin orden de trabajo, a conciencia: el formulario pregunta y quien no la pone lo confirma**
**Fecha:** 2026-12-03 · **Pedido por:** Yurani y David (2-dic), por el caso SOL-000826 ·
**Estado:** **Desplegado el 2026-12-03** (frontend build `2b6e2c3a`; David pegó `Code.gs` y publicó la versión nueva del web app con el
visto bueno de Yurani).

**Síntoma:**
- Oscar pidió un viaje Bogotá–Rionegro (3 al 6-dic, servicio en Arclad) que se le cobra al cliente, y no escribió la OT.
- La solicitud quedó esperando la excepción por anticipación. Con OT no habría esperado (#A136).
- Alejandro la aprobó a mano y escribió a toda la organización: *«las excepciones en las que el tiquete se le cobra al cliente las
  apruebo de manera automática, siempre que se indique… el número de la OT»*. Le pidió a Yurani un correo masivo a GDM, Postventa e
  Ingeniería.
- Yurani: *«la regla ya está creada… pero se hacen los mks»*.
- David: *«que si no va con OT ellos tengan que chequear una cajita… que quede constancia que se les pidió que la pusieran… no nos sale
  rentable contratar a alguien que los persiga»*.

**Causa raíz:**
La OT era un campo opcional más del formulario. Dejarlo vacío no costaba nada en el momento, y no quedaba ningún rastro de si fue
olvido o decisión.

**Fix:**
- **Formulario** (`components/WorkOrderPrompt.tsx`, `RequestForm.tsx`): con la OT vacía, al tocar *Crear Solicitud* sale **«¿Este viaje se
  le cobra a un cliente?»**. Va al final, cuando todo lo demás ya pasó, para que no aparezca y luego otro error.
  - **Escribir la OT** y *Agregar y enviar*. Se valida con la misma compuerta del campo (#A66).
  - **Marcar «Confirmo que este viaje no se le cobra a ningún cliente y que no tiene orden de trabajo»** y *Enviar sin OT*. El botón no se
    activa sin la casilla. Es una afirmación en primera persona sobre lo que importa (que se le cobre a un cliente), no un «no tengo OT»
    que se marca por salir del paso.
  - **Volver al formulario** no borra nada: se puede ir a conseguir el número. La ventana lo dice.
  - El texto dice lo que pasa sin OT, con las palabras de David: el costo va al presupuesto de la unidad y *«podría tener retrasos»*.
  - No pregunta en los cambios de viaje (traen la OT de la original). Sí le pregunta al área de compras cuando registra un viaje.
  - Al cerrarse la ventana el envío sigue solo, en el render siguiente (`setFormData` no se ve dentro del mismo manejador).
- **Servidor** (`_planNoWorkOrderDeclaration_`): la constancia la escribe el servidor, con el correo de la sesión, nunca lo que mande el
  navegador. Columna `DECLARACION SIN OT` (`SI · correo · d/M/aaaa H:mm`). Si la columna no se puede crear, va en OBSERVACIONES con
  `[SIN OT DECLARADO]` y se sigue leyendo.
  - **El servidor también lo exige:** con la clave `noWorkOrderDeclared` presente y sin OT, rechaza la solicitud si no viene en `true`.
  - Sin la clave (una pestaña con la app anterior) crea como antes, sin constancia.
  - El formulario solo pregunta si el arranque trae `workOrderPrompt`: con un `Code.gs` anterior no pregunta, así no promete una
    constancia que no se guarda.
- **Dónde se ve la constancia:** a la app llega el nombre de quien confirmó, nunca su correo (como en #A128).
  - en el detalle, junto a la OT: «Sin OT — … confirmó el … que no se le cobra a ningún cliente»;
  - en el resumen de los correos (`_getFullSummary`), que es lo que lee el aprobador;
  - en «Mis aprobaciones»;
  - en el resumen de excepciones del CFO.

  Si un viaje claramente de un cliente llega con esa confirmación, se nota en el momento de aprobar.
- **Medición (#A138):** `detenido_ot_falta` cuenta las OT que se escribieron gracias a la pregunta (error evitado).
- **Las guías ahora lo dicen abiertamente** (David, 3-dic, después del correo a la organización). Antes, por la reserva de #A136, la
  anticipación decía «puede quedar en espera». Ahora la guía del usuario, la del área de compras y la infografía dicen que **sin OT** la
  solicitud fuera de plazo espera a Alejandro y él puede negarla, que con la OT del cliente no espera, y que sin OT la tarifa superior y
  el cambio tarde también los aprueba él. De paso se corrigió una frase falsa desde #A137: la guía del usuario decía que con OT la
  aprobación de Alejandro «se puede pedir más adelante, antes de que se compre». Con OT nunca se le pide.
  - **Queda igual el recuadro del formulario con OT:** sigue diciendo «puede necesitar la aprobación de…» y «puede requerir… antes de que
    se compre». Desde #A137 eso tampoco es cierto, porque con OT no se le pide nada al CFO. Cambiarlo toca la app; queda para cuando
    David lo apruebe.
- **Menú 12** crea también la columna.

**Verificado:**
- `tools/check-policy-approval.cjs` (sección 14), con la hoja sintética:
  - con la app anterior se crea igual y sin constancia;
  - sin OT y sin confirmar se rechaza, no se crea nada y lo explica; un `'true'` en texto tampoco sirve;
  - confirmado, se crea con la constancia y el correo de la sesión, aunque el navegador mande otro;
  - el detalle trae el nombre y nunca el correo;
  - con OT no queda constancia, aunque venga la casilla;
  - si la crea el área de compras, la constancia es a su nombre;
  - el correo del aprobador dice «Sin OT» y quién lo confirmó, y con OT no lo dice;
  - fuera de plazo y sin OT espera como siempre, y el resumen del CFO y «Mis aprobaciones» muestran la constancia;
  - la constancia guardada en OBSERVACIONES se lee igual;
  - la medición está en el catálogo;
  - el formulario pregunta solo con `workOrderPrompt`, no en los cambios, no envía sin respuesta y manda la clave en los dos envíos;
  - la ventana valida con la misma compuerta y no deja «Enviar sin OT» sin la casilla.
- **Probado al revés:**
  - si el servidor no exige la confirmación, fallan 2 comprobaciones;
  - si el correo no la muestra, falla 1;
  - si el servidor guarda el correo que manda el navegador, fallan 3.
- `npm run verify` en verde.
- **No se vio la ventana en un navegador:** en el Mac no hay Chrome y el entorno local necesita la exportación de la hoja. Usa las mismas
  clases que las demás ventanas de la app.

**Despliegue:** push a `main` y pegar `Code.gs` → Guardar → **versión nueva del web app**. No hay menú que correr: la columna se crea
sola la primera vez (o con el menú 12).
- **Frontend nuevo + `Code.gs` anterior:** el arranque no trae `workOrderPrompt`, así que el formulario no pregunta. Todo sigue como hoy.
- **`Code.gs` nuevo + frontend anterior:** la app anterior no manda la clave. El servidor crea como antes, sin constancia, hasta que cada
  quien recarga (sale el aviso de versión nueva, #A124).

---

## **#A140 — Con orden de trabajo, el asunto de los correos lo dice**
**Fecha:** 2026-12-03 · **Pedido por:** David, para cumplir lo que pidió Alejandro el 2-dic (*«las excepciones en las que el tiquete se le
cobra al cliente las apruebo de manera automática, siempre que en el asunto o la descripción de la solicitud se indique que el tiquete se
cobra al cliente y el número de la OT»*) · **Estado:** **Desplegado el 2026-12-03**, con #A139.

**Síntoma:** la OT solo aparecía dentro del correo, en una fila de «Detalles del caso». Desde la bandeja de entrada, quien aprueba no
sabía si el viaje se le cobraba a un cliente.

**Fix:** `getStandardSubject` le agrega, pegado al ID, **el número de la OT entre corchetes** cuando la solicitud tiene una OT válida
(`_esOTValida_`, la misma que exime del presupuesto). Ejemplo: `Solicitud de Viaje SOL-000826 [OT-CUBTA-110256] - oscar@… - Equitel BOGOTA`.
- **Solo el número** (David, 3-dic): la primera versión decía además «SE COBRA AL CLIENTE», y David lo quitó porque no está seguro de
  que toda OT se le cobre a un cliente.
- Va pegado al ID y no al final, para que se vea en la bandeja aunque Gmail corte el asunto.
- **Todos** los correos de la solicitud arman el asunto con esa función: el de aprobación, los recordatorios, los avisos de decisión y
  los del solicitante y el área de compras. Así el hilo de Gmail sigue siendo uno.
- Sin saltos de línea y con tope de 40 caracteres, porque una OT vieja puede traer cualquier texto.
- **Efecto de una sola vez:** en una solicitud con OT que ya tenía correos antes del despliegue, el siguiente correo abre un hilo nuevo
  (cambió el asunto).

**Verificado:**
- `tools/check-policy-approval.cjs` (sección 15):
  - con OT, el asunto exacto;
  - sin OT, con «N/A» o vacío, el de siempre;
  - solo hospedaje e internacional conservan lo suyo;
  - una OT con salto de línea no rompe el encabezado;
  - el correo real de aprobación (`sendApprovalRequestEmail`) lleva la marca.
- Probado al revés: sin la marca fallan 3 comprobaciones.
- `npm run verify` en verde.

**Despliegue:** pegar `Code.gs` → versión nueva del web app, con #A139. No hay menú que correr. El frontend no cambia por esto.

## **#A141 — Registrarse con pasaporte, y el número de pasaporte de quien tiene cédula**
**Fecha:** 2026-12-04 · **Pedido por:** Laura, por David (*«hay usuarios que no tienen número de cédula porque son extranjeros, sino que
tienen pasaporte… que todo funcionara igual… se indicaría que esa persona no tiene almacenado el número de cédula»*, y *«que una persona que
tenga el número de cédula registrado también tenga su número de pasaporte… así como lo hemos hecho con la fecha de nacimiento»*)
· **Estado:** **desplegado el 4-dic** (David pegó `Code.gs` y `AdminSidebar.html` y publicó la versión nueva; después, el push del
frontend).

**Síntoma:** la plataforma solo aceptaba números en la cédula: el formulario, el sidebar y el servidor (`_sanitizeCedula_`) borraban las
letras. Un extranjero sin cédula colombiana no se podía registrar con su pasaporte (las letras desaparecían), y el número de pasaporte de
quien sí tiene cédula no se guardaba en ningún lado: Laura se lo tenía que pedir a cada viajero para comprar un tiquete internacional.

**Causa raíz:** la cédula es la identidad de la persona en todo el sistema (columna A de USUARIOS, `CÉDULA PERSONA 1…5`, el aprobador de
cada quien en la columna G, la carpeta de su pasaporte en Drive) y se normalizaba a solo dígitos en 26 lugares del servidor y 3 de la app.

**Fix:**
- **Un solo normalizador, con letras:** `_sanitizeCedula_` (y su gemelo `normalizeDocId`, `utils/document.ts`) deja mayúsculas, letras y
  números. Con una cédula da lo mismo que antes: **ninguna cédula guardada tiene letras** (base del 1-dic: 1.530 en USUARIOS, 907 en
  solicitudes), así que nada de lo que ya existe cambia.
- **USUARIOS (por nombre, al final, se crean la primera vez):** `Tipo Documento` (`PASAPORTE`, vacía = cédula) y `Numero Pasaporte`
  (opcional, de quien tiene cédula). Con pasaporte, la columna A **es** el pasaporte: todo lo demás (aprobador, directorio, carpeta del
  pasaporte, «Mis aprobaciones») funciona igual.
- **Gestión de Usuarios (sidebar y panel móvil):** «Tipo de documento» (*Cédula de ciudadanía* / *Pasaporte (no tiene cédula colombiana)*);
  con pasaporte el campo acepta letras y se llama «Número de pasaporte». «Número de pasaporte (opcional)» para quien tiene cédula (al
  editar, solo se guarda si se toca). El servidor valida: pasaporte de 5 a 20 letras y números con al menos un número; una cédula con letras
  se rechaza. Un sidebar anterior (sin la clave `tipoDocumento`) sigue igual que antes.
- **Formulario:** «Cédula o pasaporte». Un pasajero del directorio trae su tipo; un externo con letras es pasaporte, y uno solo con números
  tiene la casilla «Es un pasaporte: el pasajero no tiene cédula colombiana». En un viaje **internacional**, a quien viaja con cédula y no
  tiene el número guardado se le ofrece «Número de pasaporte» (**opcional**, como el celular): registrado → una vez en USUARIOS (nunca
  reemplaza uno guardado; eso se hace en Gestión de Usuarios); externo → solo en la solicitud.
- **La solicitud:** `TIPO DOCUMENTO PASAJEROS (JSON)` `{documento: "PASAPORTE"}` lo calcula el servidor (el de un registrado sale de USUARIOS,
  nunca del navegador) y `PASAPORTES PASAJEROS (JSON)` guarda el de los externos con cédula. Un pasaporte va en una celda con formato de
  texto (`_docIdNeedsText_`, en la solicitud y en la columna A de USUARIOS, como la fecha y el celular), para que Sheets no convierta
  «0012345» ni «1E5» en número.
- **Quién ve qué:** el rótulo «Pasaporte: AB123456 · sin cédula colombiana» lo ve cualquiera que vea la solicitud (detalle, correos, bloque
  de pasaportes). El **número de pasaporte** de quien tiene cédula, **solo los administradores**, en el detalle junto a la fecha de
  nacimiento y el celular (`getRequestById`, #A71). El directorio y `getBirthdateStatus` solo dicen el tipo y **si** lo tiene; la lista del
  panel móvil no lo trae (se pide al abrir a la persona).
- «Cambiar mi viaje» conserva el tipo de documento de cada pasajero en la solicitud del cambio.

**Lo que no cubre:** solo cédula y pasaporte (una cédula de extranjería es numérica: hoy se registra como cédula; agregar el tipo es corto si
se pide). Cambiar el documento de alguien que **aprueba** a otros no cambia la columna G de ellos, igual que cambiar una cédula hoy: se usa
«Reemplazar». Las cargas de RR. HH. (menús 3, 7 y 8) siguen cruzando por cédula.

**Verificado:**
- `tools/check-document-rules.cjs` (nuevo, en `npm run verify`, 151 comprobaciones):
  - los gemelos dan lo mismo y una cédula queda igual que con la regla de antes;
  - corre `Code.gs` sobre una hoja sintética: crear, editar y listar usuarios con pasaporte, el directorio, el aprobador, la consulta del
    formulario, el plan de la solicitud, que no se reemplace un número guardado, la fila de la solicitud y el detalle de administradores;
  - el número nunca sale en el directorio, en la consulta del formulario, en la solicitud que recibe cualquiera ni en la lista móvil.
- `tools/check-user-admin.cjs`: el detalle móvil trae el pasaporte y la lista no.
- `npm run verify` en verde.
- De punta a punta en `npm run prueba:local` (exportación del 1-dic, app de producción y `Code.gs` real):
  - un usuario creado con pasaporte desde el panel móvil queda «PE0123456» en la columna A, sin apóstrofo; un pasaporte de 3 letras se rechaza;
  - una solicitud internacional con ese usuario de primer pasajero (el formulario dice «Registrado con pasaporte»), un externo con letras, uno
    solo con números con la casilla marcada y otro con cédula guarda los cuatro tipos bien;
  - el número opcional de PRUEBA1 quedó una vez en USUARIOS; el detalle del administrador lo muestra y el del solicitante no lo trae.

**Despliegue:**
- **Primero** pegar `Code.gs` y `AdminSidebar.html` → versión nueva del web app. No hay menú que correr: las columnas se crean solas la
  primera vez que hacen falta.
- **Después** el push del frontend.
- Las dos combinaciones funcionan:
  - Con el servidor nuevo y la app de antes, el formulario sigue borrando letras y no ofrece el número: todo igual que hoy.
  - Con la app nueva y el servidor de antes, no se ofrece el número (no llega `hasPassportNumber`), y un pasaporte con letras perdería las
    letras en el servidor. Por eso, primero el servidor.
- **Hecho el 4-dic, en ese orden.** Falta avisarle a Laura: «Tipo de documento» en Gestión de Usuarios y, en los viajes internacionales,
  el número de pasaporte opcional en el formulario y en el detalle.

## **#A142 — Otra nacionalidad: una fila aparte por pasaporte, con el mismo correo**
**Fecha:** 2026-12-09 · **Pedido por:** Laura (chat con David, 9-dic: *«que relacionen desde la creación de la solicitud la nacionalidad…
la señora Ana, dependiendo la aerolínea, viaja con 2 nacionalidades»*; *«sería tipo de documento y nacionalidad»*). Decisión de David
(9-dic): solo cédula o pasaporte (*«lo que se solicita en un viaje es la cédula si es nacional o el pasaporte si es internacional»*;
nada de PPT ni cédula de extranjería) y **lo más simple**: una fila aparte en USUARIOS por cada pasaporte extra, como ya se hacía con
Ana, *«sin que nos complique la gestión»*. · **Estado:** **desplegado el 9-dic** (David pegó `AdminSidebar.html` y publicó la versión
nueva del web app).

**Síntoma:** para registrar a alguien con otra nacionalidad se crea una segunda fila en USUARIOS con su otro pasaporte y **el mismo
correo** (así está Ana desde antes). Pero Gestión de Usuarios no dejaba guardar: «⚠️ Este correo ya está registrado» apagaba el botón
Guardar. Tampoco dejaba **editar** ninguna de las dos filas de Ana, porque cada una encuentra a la otra por el correo. Y «Duplicados» la
mostraba como un error que alguien podría «arreglar» borrando la fila.

**Causa raíz:** el chequeo de duplicados del panel (`checkDuplicates`) bloqueaba cualquier correo repetido. El servidor no lo impide
(`usuarios_create` y `usuarios_update` solo bloquean el documento repetido), y la plataforma ya funciona con dos filas del mismo correo:
- el ingreso y el PIN usan la **primera** fila con ese correo (`_findIntegranteRowByEmail_`), y la nueva queda al final;
- el pasajero se busca por su documento, así que al escribir el número del otro pasaporte sale esa fila, con su nombre;
- las notificaciones van al correo de la fila, que es el mismo.

**Fix (solo `server/AdminSidebar.html`, el sidebar y el panel móvil):**
- **Correo repetido permitido solo si una de las filas es un perfil con pasaporte** (esta fila, o todas las otras con ese correo): el
  aviso pasa a ser informativo («Este correo ya está en otra fila: queda como otro perfil de la misma persona, con su pasaporte»), y
  Guardar queda activo. Entre filas con cédula sigue bloqueando, y el documento repetido también.
- **«Duplicados»** saca de la lista y del contador esos grupos (`isPassportProfileGroup`), y dice cuántos hay: «no es un duplicado».
- Sin columna de nacionalidad: la nacionalidad va entre paréntesis al final del nombre («ANA KREMER (ESTADOS UNIDOS)»); la solicitud
  ya dice «Pasaporte: … · sin cédula colombiana» desde #A141. Si aparecen más casos, el siguiente paso sería una columna «Nacionalidad»
  que solo cambien los administradores (medio día).

**Lo que no cubre, a propósito:** PPT y cédula de extranjería (David: no le interesan), varios pasaportes en una misma fila y un campo de
nacionalidad que llene quien pide el viaje.

**Verificado:**
- `tools/check-document-rules.cjs` (162 comprobaciones) ejecuta las funciones reales del panel con un DOM mínimo:
  - el perfil con pasaporte puede repetir el correo, con aviso y sin bloqueo;
  - dos filas con cédula y el mismo correo siguen bloqueadas, y el documento repetido también;
  - la fila con cédula de quien tiene perfil con pasaporte se puede editar;
  - «Duplicados» no cuenta al perfil con pasaporte y sí a dos filas con cédula.
- En la hoja de producción (9-dic, solo lectura), el único caso es Ana: dos filas con el mismo correo («(Latam)» y «(avianca)»). Las demás
  filas con paréntesis dicen «(EXTERNO)».
- `npm run verify` en verde.

**Despliegue:** pegar `AdminSidebar.html` en el editor de Apps Script y guardar: el sidebar de la hoja lo toma de inmediato. Para el panel
móvil, crear la versión nueva del web app. No toca `Code.gs` ni el frontend: el push no cambia la app (`version.json` igual).
Después, en la segunda fila de Ana: *Pasaporte*, el nombre como sale en ese pasaporte y la nacionalidad entre paréntesis.
- **Hecho el 9-dic.** David pegó `AdminSidebar.html` y creó la versión nueva; el panel móvil publicado ya trae `isPassportProfileGroup` y el
  aviso nuevo (verificado en la página pública). David le mandó a Laura el mensaje con #A141 y #A142. Ajustar la segunda fila de Ana le
  toca a Laura.

## **#A143 — Lectura de facturas: «Validar valores» lee el PDF y el área de compras registra**
**Fecha:** 2026-12-09 · **Pedido por:** Yurani, por David (4-dic: *«que las facturas que vaya cargando Laura a la plataforma sean leídas…
que el sistema vaya detectando qué valores tienen y los vaya registrando en las columnas correspondientes… haciendo el desglose con
impuestos y demás»*). Decisiones de David (4-dic):
- conceptos por separado y visibles en la hoja, porque la contadora revisa desde ahí y no es administradora;
- con el clic de Laura: *«le dé clic a validar valores, le aparezcan los valores de cada factura y ella rectifique, de forma que no sea a
  ciegas»*.

Plan y medición: [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md). · **Estado:** **aprobado por Yurani y Laura en la reunión
del 11-dic** («Revisión Facturas Tiquetes»: *«lo lanzo así como está como una versión uno»* — *«sí, sí»*). Laura lo usa desde ese día. En la
reunión se leyó bien una factura real de hotel ($360.000 + $68.400 = $428.400, confirmada por Laura); un pantallazo (imagen) no se lee: no
tiene texto (§6 del plan). Infografía: `docs/infografia-lectura-facturas.pdf`. **Desplegado el 11-dic:** frontend `cd073036` y `Code.gs` pegado
por David con versión nueva del web app (verificado: publica `getInvoiceRegister`, `getInvoicePdf` y `registerInvoices`). La etapa 2 (leer de la carpeta de Aviatur y asociar cada factura a su
solicitud) está en §9 del plan.

**Síntoma:** el área de compras escribía a mano en la hoja cada factura (número, fecha, valor, IVA y total; seis espacios por solicitud),
copiándola del PDF que ya había subido a «Soportes». Con 907 facturas escritas desde abril, se colaban errores: por ejemplo, SOL-000437
tiene una factura de hotel de $499.800 escrita como $840.818. Además, en septiembre cambió el reparto de los tiquetes: el cargo de
Aviatur pasó a sumarse al valor.

**Causa raíz:** no había cómo leer las facturas. Las de Aviatur (89 %) son PDF con texto que genera Crystal Reports, pero la plataforma no
sale a internet (#A62), y la app no carga librerías bajo demanda (#A96) ni dependencias nuevas sin necesidad (#A108).

**Fix:**
- **Lector en el navegador, sin librerías ni IA:**
  - `utils/pdfText.ts` saca el texto con `DecompressionStream` y la tabla `ToUnicode` de cada página (Crystal cambia los códigos de las
    letras en cada página y repite los nombres de las fuentes). También lee cadenas hexadecimales, códigos de dos bytes y `ObjStm`.
  - `utils/invoiceReader.ts` entiende el formato de Aviatur: número (sin guion, como lo escribe Laura), fecha de expedición (o de
    vencimiento), «Total Factura» y cada línea (también si el nombre AVIATUR no sale en el texto, por el formato): tiquete (tarifa, IVA, tasa aeroportuaria, otros impuestos), hotel (valor, IVA) y cargo de
    Aviatur («CAT Resolución Aerocivil…» y su IVA). Une los números que Crystal parte («112 .290,00»).
  - **Nunca adivina:** si los conceptos no suman el total, no propone nada. Sin el rótulo «Total Factura», vale el total impreso solo si es
    igual a la suma de los conceptos.
- **«Validar valores»** (`components/InvoiceValidationModal.tsx`):
  - en «Soportes», al terminar de subir un PDF («¿Validar ahora los valores de las facturas?») o con el botón **🧾 Validar valores**;
  - una ficha por PDF sin registrar, con todo editable y «Registrar como factura n»;
  - valida con la regla gemela antes de dejar registrar;
  - lo que no se pudo leer (otro proveedor, escaneado) se escribe ahí mismo;
  - en la lista de soportes, cada PDF registrado dice en qué factura quedó.
- **Servidor:**
  - `getInvoiceRegister` (las seis facturas, los PDF y en cuál quedó cada uno; reconoce también los escritos a mano por el nombre del
    archivo);
  - `getInvoicePdf` (solo un PDF que esté en `SOPORTES (JSON)` de esa solicitud);
  - `registerInvoices`, bajo el candado. Valida cada factura con `_normalizeInvoice_` (gemelo de `utils/invoice.ts`), que el PDF sea de la
    solicitud y que el número no esté en esta ni en otra («245-153345» = «245153345»). Usa solo espacios vacíos: uno con cualquier
    celda escrita, aunque sea solo la fecha, cuenta como ocupado.
  - Las tres son solo para administradores. Quién registra sale de la sesión.
- **En la hoja:**
  - valor = tarifa o valor del hotel; la columna de siempre = total − valor;
  - cuatro columnas nuevas por factura: `DESGLOSE F<n> IVA`, `· TASAS E IMPUESTOS`, `· CARGO AVIATUR` y `· IVA CARGO AVIATUR`. Se
    crean la primera vez, con su nota;
  - la constancia en `LECTURA FACTURAS (JSON)`: espacio, PDF, quién, cuándo, lo leído, lo guardado y si se corrigió (`edited`);
  - el evento `invoicesRegisteredBy`.
- **Medición:** la tarea `registrar_facturas`, para comparar con el tiempo de escribirlas a mano.

**Hoteles con consumos:** el valor es todo lo que cobra el hotel (alojamiento y consumos) y el impuesto al consumo va en «tasas e
impuestos». Antes, a mano, el consumo iba en la columna del IVA. Laura puede corregirlo en la ficha antes de registrar.

**Lo que no cubre, a propósito:**
- otros proveedores y PDF escaneados (se escriben en la misma ficha);
- notas crédito;
- corregir una factura ya escrita (se hace en la hoja, como siempre);
- leer en lote lo ya subido desde «Facturas por revisar» (cada solicitud se valida desde su «Soportes»).

**Verificado:**
- `tools/check-invoice-reader.cjs` (nuevo, en `npm run verify`):
  - la regla gemela da lo mismo en los dos lados;
  - el lector, con PDF sintéticos al estilo Crystal: códigos cambiados por página, la fuente puesta en un bloque anterior, TJ con
    espaciado, hexadecimal y dos páginas. Casos: tiquete con cargo, hotel, número partido y total sin rótulo, uno que no suma, otro
    proveedor, sin texto y un archivo que no es PDF;
  - `Code.gs` sobre una hoja sintética: el registro, leer solo PDF de la solicitud, el siguiente espacio libre, cada concepto en su
    columna, nunca sobrescribir (tampoco una factura con solo la fecha), repetidas aquí, en otra solicitud y en el mismo envío,
    estados, constancia, evento, solo administradores y bajo el candado;
  - la app: sin `type="number"` ni `type="date"`, sin cargas bajo demanda.
- **Con facturas reales** (`tools/lector-facturas/`, lector de la app, 9-dic): de las 700 facturas de Aviatur registradas con su PDF se
  alcanzaron a bajar 100, porque la red a Drive iba lenta (unos 20 segundos por archivo).
  - **Propone 98.** No propone 2: una no trae el número en el texto (pide completarlo) y en otra los conceptos no suman el total.
  - **De las 98, 89 quedan idénticas** a lo que escribió Laura (valor, IVA y total). **El lector nunca propuso un total distinto del que
    dice el PDF.**
  - Las demás son diferencias de lo escrito a mano o de convenciones:
    - 2 totales distintos de lo escrito: SOL-000098, un error de digitación de $100 de lo escrito a mano; SOL-000091, una factura de hotel
      de $905.114 de la que se registró la mitad en esta solicitud (repartida entre dos);
    - 6 hoteles con una línea de consumos («Impuesto al Consumo»): Laura sumaba ese consumo a la columna del IVA; el lector deja su base en
      el valor y el impuesto en «tasas e impuestos»;
    - 1 tiquete escrito con otro reparto (el total de la aerolínea en el valor);
    - en 3 la fecha escrita no es la del PDF (una tenía el número de factura en la columna de la fecha).
  - Se arreglaron con esta medición: números partidos («112 .290,00»), total sin rótulo y facturas de Aviatur cuyo nombre no sale en el
    texto. Antes, el prototipo en Python, con 60 facturas: total exacto en 51 de 56 leídas.
- **De punta a punta** en `npm run prueba:local` con Chrome (exportación del 9-dic):
  - en SOL-000836 (RESERVADO) se subieron una factura sintética con un número nuevo y una real ya registrada en otra solicitud;
  - el aviso al subir y «Validar valores» leyeron las dos en el navegador, y la real salió con sus cifras;
  - registrar las dos se detuvo: «La factura 245151680 ya está registrada en SOL-000014»;
  - sin la real, la nueva quedó como factura 1, con cada concepto en su columna y la de siempre = $139.748.
- `npm run verify` en verde.

**Despliegue:**
- Pegar `Code.gs` y crear la versión nueva del web app. Después, el push del frontend. No hay menú que correr: las columnas se crean
  solas.
- Las dos combinaciones funcionan:
  - servidor nuevo con la app de antes: no cambia nada;
  - app nueva con el servidor de antes: «Soportes» no muestra el botón, porque `getInvoiceRegister` no existe.
- Después: avisarle a Laura (guía del área de compras §3.5) y a la contadora (columnas `DESGLOSE F<n> …`).

---

## **#A144 — Facturas de la carpeta de Aviatur: la plataforma propone su solicitud y el área de compras confirma (etapa 2 de #A143)**

**Fecha:** 2026-12-11 · **Pedido por:** Yurani y Laura en la reunión «Revisión Facturas Tiquetes» del 11-dic, al aprobar la versión 1.
- Laura: *«no sé si lo de la factura se pueda desde el archivo que te compartí»*.
- Yurani: *«que lea la factura y de una vez la cargue a la carpetica»*.

**Diseño de David (11-dic):**
- usar la barra que ya existe arriba del panel, *«para no crear más ruido en el dashboard»*;
- mostrar qué solicitudes tienen facturas que *«potencialmente les pueden pertenecer, pero que no es seguro»*;
- abrirlas con los enlaces a las facturas para que Laura revise;
- que pueda quitarlas, elegir otras de la carpeta o subir el PDF;
- y que el sistema lea y registre.

· **Estado:** construido y probado en la rama `wip/a144-facturas-carpeta-aviatur`. **Espera la aprobación de Yurani y Laura**: infografía
`docs/infografia-asociar-facturas.pdf` y prototipo interactivo. Plan y medición: [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md) §9.

**Síntoma:** con la versión 1, Laura todavía baja cada PDF de la carpeta donde se lo dejan («Facturas Aviatur» en Drive), busca la
solicitud, lo sube en «Soportes» y toca «Validar valores».

**Causa raíz:** la plataforma no conocía esa carpeta ni tenía cómo saber de qué solicitud es cada factura. **Sí puede saberlo:** las
facturas de Aviatur traen la reserva y la cédula del pasajero.
- El tiquete trae `-Reserva: JMMHN6`.
- El hotel trae `Voucher : 32203898` y la estadía.
- Laura escribe en «No RESERVA» el PNR **y también el voucher del hotel**.

**Medición (11-dic, `tools/lector-facturas/medir_asociacion.py`).** Con las 451 facturas de la carpeta, de agosto a diciembre, y las
381 de Aviatur que Laura ya había registrado (la respuesta correcta):
- **por la reserva** encuentra el 69 % y **no se equivocó nunca**;
- **por la cédula y las fechas**, otro 23 %, pero se equivocó en 9 de 89 (viajeros frecuentes con dos viajes cercanos);
- el 8 % no la encuentra.

**Fix:**
- **`utils/invoiceMatch.ts`** (nuevo) saca de la factura la reserva, el voucher, las cédulas, los pasajeros y la estadía, y propone la
  solicitud en este orden:
  1. misma reserva: un código está en «No RESERVA»;
  2. misma cédula y fechas: la estadía cae en el viaje, o la factura sale cerca de la compra y del viaje;
  3. ninguna.
  Si dos empatan, las propone las dos. Nunca registra.
- **`utils/aviaturInbox.ts`** (nuevo) lee cada PDF una vez por sesión, con el mismo lector de #A143, en el navegador, y lo agrupa:
  - con su solicitud;
  - por confirmar;
  - sin solicitud segura.
  Guarda en el equipo los «No es de esta solicitud».
- **Servidor** (`Code.gs`, solo administradores, sin internet ni permisos nuevos: `DriveApp` ya se usaba):
  - `getAviaturInbox`: lista los PDF de la carpeta y sus subcarpetas, de a 40 carpetas por búsqueda, con 10 minutos de caché. Solo
    trae los modificados desde `AVIATUR_INVOICES_FROM` (2026-12-01). Quita los ya asociados (constancia), los ocultados y los que se
    llaman como una factura registrada. Devuelve también las claves registradas: la app descarta las que, leídas, ya estaban
    registradas con otro nombre.
  - `getAviaturInvoicePdf`: entrega el PDF solo si está dentro de la carpeta.
  - `linkAviaturInvoices`:
    1. valida todo antes de copiar, con `registerInvoices(..., { dryRun: true })`: estado, repetidas, sumas, espacios;
    2. copia el PDF a la carpeta de la solicitud, con el número de la factura como nombre, y lo agrega a `SOPORTES (JSON)` con
       `fromFolder`;
    3. registra, con la constancia `source: 'carpeta'`, `folderFileId` y `match`.
    La carpeta de Aviatur no se toca.
  - `omitAviaturInvoice`: oculta, con su motivo, en la hoja oculta `FACTURAS CARPETA OMITIDAS`.
  - La carpeta se cambia con la propiedad `AVIATUR_INVOICES_FOLDER_ID`.
- **App:**
  - **La barra de «Listas para cerrar»** suma *«📥 De la carpeta de Aviatur: N por registrar»* y, al abrirla, las tres listas.
    «Facturas por revisar» marca *«📥 N facturas en la carpeta»* en la solicitud que las tiene.
  - **`AviaturLinkModal.tsx`** (nuevo, igual a «Validar valores»; los campos salen de `InvoiceFieldsEditor.tsx`, que ahora comparten
    las dos) muestra:
    - el resumen de la solicitud;
    - «Abrir el PDF»;
    - el motivo de la propuesta (verde por reserva, marcada; ámbar por cédula, **sin marcar**: Laura la confirma);
    - «No es de esta solicitud»;
    - «＋ Agregar otra factura de la carpeta», con buscador;
    - «Asociar y registrar».
  - **«Soportes»** suma *«📥 Tomar facturas de la carpeta de Aviatur»*.
  - Tarea de medición `asociar_facturas`.

**Lo que no cubre, a propósito:**
- No registra nada solo: con 9 errores de 89 por cédula, la confirmación es de Laura (regla 7).
- No mueve ni borra nada en la carpeta de Aviatur.
- No muestra lo anterior al 1-dic: Laura ya lo registró a mano.
- Una solicitud PROCESADO se propone, pero no deja registrar, como en #A143.

**Verificado:**
- `npm run verify` en verde. `check-invoice-reader.cjs` pasa de 108 a 155 comprobaciones:
  - la regla con textos como los reales (PNR, LATAM partido, voucher, cédula de relleno, dos viajes empatados);
  - el servidor sobre una carpeta de Drive simulada: bandeja, fuera de la carpeta, no PDF, PROCESADO y repetida sin copiar nada,
    copia a los soportes, constancia, dos veces no, ocultar, sin acceso;
  - el cableado de la app.
- Prototipo con la app real y un servidor simulado, recorrido en Chrome: segura, por confirmar, a mano, ocultar, desde «Soportes» y
  la hoja.
- **La regla de la app es la medida:** `medir_asociacion.py` ahora corre `utils/invoiceMatch.ts` y la compara con el prototipo en
  Python. Con 68 facturas reales (la red móvil del 11-dic no dejó bajar las 451 otra vez) dio **0 propuestas distintas**.

**Despliegue (cuando se apruebe):**
1. Unir la rama a `main` y correr `npm run verify`.
2. David pega `Code.gs` y crea la versión nueva del web app; después, el push.

Las dos combinaciones funcionan:
- con el servidor de antes, la barra no muestra la carpeta («Acción desconocida») y «Soportes» no ofrece el botón (`folderInbox`);
- con la app de antes, no cambia nada.

La cuenta con la que corre el web app debe poder leer la carpeta: hoy está compartida con David. Después, avisarle a Laura (guía del
área de compras §3.5, «Facturas que llegan a la carpeta de Aviatur»).
