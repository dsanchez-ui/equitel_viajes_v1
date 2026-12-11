# Equitel Viajes — Guía de Proyecto para Claude

> Este archivo viaja con el repo y Claude Code lo lee automáticamente en cualquier
> máquina. Es la memoria portable del proyecto. Para el detalle histórico de cada
> bug y decisión, ver [BUG_REPORT.md](BUG_REPORT.md) (#A1–#A100) — es el diario real
> del proyecto y la fuente de verdad sobre por qué las cosas son como son.
>
> Para instalar el proyecto en una máquina nueva, ver [MIGRACION.md](MIGRACION.md).
>
> **Si esta sesión corre en macOS:** [MIGRACION.md §0](MIGRACION.md) dice **Hecho (20-nov-2026)** — Node 24.22.1, `npm ci`,
> `npm run verify` y SSH revisados. Lo único que sigue pendiente, y es de David, son las actualizaciones del sistema.

## Qué es

Plataforma web de gestión de viajes corporativos de la Organización Equitel
(Colombia). Los empleados solicitan viajes, sus jefes aprueban por correo, y el
equipo de compras (analista) gestiona opciones de vuelo/hotel, costos y reservas.
**Está en producción y en uso diario real.** Cualquier cambio afecta a gente que
está viajando.

**Stack:** React 19 + TypeScript + Tailwind 4 + Vite 6 en el frontend; Google Apps
Script como backend (web app pública); Google Sheets como base de datos; Drive para
archivos; Gmail para notificaciones.

## Reglas de trabajo (importantes)

1. **No hacer `git push` sin informar antes** qué se cambió y con evidencia de que
   el flujo operativo queda intacto. **Un push a `main` despliega el frontend a
   producción** (ver Mapa de despliegue).
2. **Verificar siempre antes de proponer un push:** `npm run verify` (typecheck +
   sintaxis del backend + paridad del validador de OT + reglas de fecha de
   nacimiento, de celular, de documento (cédula o pasaporte), de costos, de aerolínea/canal y de tarifa + estadísticas de compra +
   facturas por cerrar y por revisar + lectura de facturas + aprobación del CFO por la política + informe mensual +
   rastreo de precios + velocidad y análisis de ahorro + cambios de viaje + avisos a los aprobadores, «Mis aprobaciones» y la línea de tiempo + soporte del costo + desglose del presupuesto con OT + reporte en Excel de una unidad + centros de costos de otra unidad + administración de usuarios y panel móvil + enlaces con dominio + medición del uso + manuales publicados + build + un solo archivo JavaScript con su `version.json`). Debe salir en verde.
   Para probar la app tal cual quedará, antes del push: `npm run prueba:local -- --base "<exportación .xlsx>"`
   (entorno local con el `Code.gs` real y una copia en memoria; ningún correo sale; ver `tools/entorno-prueba/README.md`).
3. **Revisión de bugs y seguridad al final** de cada cambio, no al principio.
4. Al cerrar un cambio relevante, **agregar su entrada `#Axx` a `BUG_REPORT.md`**
   siguiendo el formato existente (síntoma, causa raíz, fix, verificado, despliegue).
5. Los commits van **en inglés** con prefijo conventional (`fix:`, `feat:`, `chore:`).
   Todo el UI y la documentación van **en español**. **Las respuestas a David, siempre en
   español**, también los avisos entre pasos y el reporte final (David, 9-nov: *«siempre repórtame en
   español»*). Los commits van a nombre de David (el `git config` del repo es el correcto).
6. **Un cambio que altera lo que una persona ve actualiza su guía en el mismo commit** (#A130) y corre `npm run build:guia`.
   `npm run verify` comprueba que lo publicado en `public/manuales/` es lo que está en `docs/`, pero no puede saber si el `.md`
   quedó al día: eso se revisa al escribir la entrada de `BUG_REPORT.md`.
7. **Sugerir y que una persona confirme.** Cuando algo cambiaría estados en producción
   (cerrar, aprobar, anular), David prefiere que el sistema lo muestre en una bandeja o aviso y
   que el área de compras lo confirme con el flujo de siempre (#A83: *"es más seguro"*). Si de
   verdad conviene automatizar, preguntar antes de construirlo. **Un permiso de solo ver** se da en
   una tabla de MISC (como `COMPLETO`, #A113), no en una lista fija del código; lo que cambia datos o da
   poder (saltar aprobación, excluir del ahorro) sí va en listas fijas.
8. **`git fetch` antes de elegir el siguiente `#Axx`, antes de un push y antes de pedirle a David que pegue
   `Code.gs`.** David trabaja desde el Mac, el PC Linux y otras sesiones: el 28-oct dos sesiones usaron los
   mismos números, y un `Code.gs` armado sin lo que subió la otra borraría eso en producción al pegarlo.
9. **Subir lo verificado al menos cada 2 horas** (David, 9-oct), aunque sea solo documentación: así lo
   último queda en la nube y no solo en un equipo. Nunca trabajo a medias a `main` (despliega); eso va en
   una rama `wip/…` (ver [MIGRACION.md §3](MIGRACION.md)).
10. **Al terminar cada trabajo, actualizar el traspaso y subirlo** (David, 1-dic-2026; la misma regla en todos sus proyectos). El
    traspaso es «Para retomar», al final de este archivo:
    - en qué quedó cada frente;
    - qué le toca a quién y con qué fecha;
    - por dónde arrancar.

    Lo que el agente aprende y solo queda en su memoria o en la conversación no viaja al otro equipo: va aquí o en `BUG_REPORT.md`.
    Si el push lleva cambios de la app, antes va la regla 1.

## Cómo se corre en local

```bash
npm install          # regenerar SIEMPRE por máquina — ver MIGRACION.md
npm run dev          # servidor de desarrollo, puerto 3000
npm run verify       # typecheck + sintaxis backend + OT + fecha nac. + celular + documento/pasaporte + costos + compras + aerolínea/canal + tarifa + facturas por cerrar + lectura de facturas + aprobación del CFO + informe mensual + rastreo de precios + caché y análisis de ahorro + cambios de viaje + aprobaciones y línea de tiempo + soporte del costo + desglose con OT + reporte de unidad + centros de costos de otra unidad + administración de usuarios + medición del uso + manuales + build + un solo .js y version.json  ← antes de cualquier push
npm run prueba:local -- --base "/ruta/exportación.xlsx"   # entorno de prueba local: app de producción + Code.gs real sobre una copia; correos a una bandeja local
npm run build        # build de producción a dist/
npm run build:guia   # regenera los PDF de docs/ (requiere Chrome instalado)
```

**Cuidado con el backend al que apuntas.** `VITE_API_BASE_URL` decide contra qué
deployment de Apps Script corre la app:

| Archivo | Apunta a | Gana en `npm run dev` |
|---|---|---|
| `.env.local` | deployment de **PRUEBA** | **Sí** (Vite prioriza `.local`) |
| `.env` | deployment de **PRODUCCIÓN** | No, si existe `.env.local` |
| default en `constants.ts` | producción | Solo si no hay ninguna env var |

Si necesitas pegarle a producción desde local, renombra `.env.local`. Si no estás
seguro de contra qué estás corriendo, revísalo antes de probar cualquier escritura.

## Mapa de despliegue (crítico)

| Qué | Cómo se despliega | ¿Automático? |
|---|---|---|
| **Frontend** | `git push` a `main` → Cloud Build → Cloud Run | **SÍ — el push despliega** |
| **Backend (`server/Code.gs`)** | Pegar el archivo en el editor de Apps Script → Guardar → **crear versión nueva** del web app | No, 100% manual |
| **Sidebars (`server/*.html`)** | Igual que Code.gs, pegar en el editor | No, manual |
| **Migraciones de hoja** | Ejecutar la función de migración a mano desde el editor o el menú | No, manual |

El activador de Cloud Build (`rmgpgab-sistematiquetesequitel-us-west1-dsanchez-ui-equitel-rxk`, proyecto `gen-lang-client-0192295875`)
construye con el **`Dockerfile`** (`docker build .` → push → `gcloud run services update sistematiquetesequitel`, us-west1); verificado
con `gcloud` el 22-oct (solo lectura, pasar `--project`: no hay proyecto por defecto). El trigger de Cloud Build está configurado del lado de GCP (no hay GitHub Actions
en el repo). **Crear la versión nueva del web app conserva el `WEB_APP_URL`** — no
cambia la URL, así que el frontend no necesita reconfigurarse.

**Orden seguro de despliegue:** los cambios se diseñan para ser compatibles en
ambos sentidos (frontend nuevo + backend viejo, y viceversa). Cuando un cambio
toca los dos lados, documentar explícitamente el orden y qué pasa en cada
combinación — así se ha hecho en #A58, #A63 y #A64.

**Rollback:** frontend = revert del commit; backend = seleccionar la versión
anterior del web app (~30 s).

## Flujo de negocio (ciclo de vida de una solicitud)

1. El **solicitante** entra con su correo + PIN → crea la solicitud.
2. **Validación automática de política**: 8 días de anticipación para nacional,
   30 para internacional. Si no cumple, se marca `policyViolation` (no bloquea).
3. El **aprobador de área** (jefe directo, según la hoja `USUARIOS`) aprueba o
   rechaza desde un link firmado en el correo. Puede dejar un **comentario
   opcional**, que prima sobre la selección del usuario (#A58).
4. **Escalamiento automático** — se pide aprobación adicional cuando aplica:
   - Viaje internacional o costo alto → CEO y/o Dirección de Cadena de Suministro.
   - La solicitud haría exceder el presupuesto de la unidad → aprobador de
     presupuesto (#A64).
   - El viaje se carga a un centro de costos de otra unidad → el responsable de
     esa unidad (#A133).
5. El **analista** sube imágenes de las opciones de vuelo/hotel.
6. El **solicitante** revisa las imágenes y describe **por escrito** cuál eligió.
7. El **analista** confirma los costos finales (tiquetes + hotel).
8. El **analista** registra la reserva (PNR, documento de confirmación).
9. **Post-viaje:** se suben los soportes (facturas, recibos).
10. Estado final: **PROCESADO**.

### Estados (`RequestStatus`)

`PENDIENTE_APROBACION` → `PENDIENTE_OPCIONES` → `PENDIENTE_SELECCION` →
`PENDIENTE_CONFIRMACION_COSTO` → `APROBADO` → `RESERVADO` → `PROCESADO`

Terminales alternos: `DENEGADO`, `ANULADO`. Especial: `PENDIENTE_ANALISIS_CAMBIO`
(hay una solicitud de modificación en curso).

### Roles (`UserRole`)

`REQUESTER` · `ANALYST` (equipo de compras / admin) · `APPROVER` · `SUPERADMIN`
(puede saltar etapas y revertir a selección).

## Decisiones de negocio vigentes (no se deducen del código)

- **No existe un «área de viajes»** (#A107, David, 22-oct): Laura es del **área de compras**. En pantallas, correos, dashboard,
  sidebar, panel móvil y guías se dice «área de compras» (o el nombre de la persona), nunca «área de viajes» ni «equipo de viajes».
  «Gestión de Viajes» / «Sistema Viajes Equitel» es el nombre de la plataforma y se queda. Las entradas viejas de BUG_REPORT
  conservan el nombre de su momento.

- **Las opciones de vuelo/hotel son imágenes, no datos estructurados.** Es una
  decisión de seguridad deliberada: obliga al solicitante a describir su selección
  por escrito y evita aprobar un viaje con un solo clic. No "mejorar" esto.
- **Archivos de reserva en `ANYONE_WITH_LINK`** (#A18). Decisión explícita de David
  (2026-04-20): se necesita para que proveedores y pasajeros externos accedan al
  PNR. No cambiar a `DOMAIN_WITH_LINK`.
- **No se puede exceder el presupuesto en ningún mes** (#A64, decisión de David).
  La regla de aprobación usa **la ventana más estricta** entre el periodo
  configurado (`budgetPeriodMonths`, hoy 3 = trimestre) y el mes en curso.
- **Máximo 5 pasajeros** por solicitud; **máximo 5 tramos** en multidestino;
  **máximo 10 creaciones/día** por solicitante (rate limit).
- El backend **no valida nombres de empresa** — se guardan como texto libre.
  Empresas del grupo: **Cumandes** (antes "Cummins", renombrada abril 2026),
  **Equitel**, **Ingenergía**, **LAP**. Las solicitudes históricas siguen diciendo
  "Cummins" y así se quedan.
- Solo una **solicitud de cambio viva** por solicitud (#A63).
- **Orden de Trabajo con formato `OT-<EE><CCC>-<NÚMERO>`** (ej. `OT-CUBTA-110256`),
  validado por estructura y no por lista cerrada de códigos, solo en solicitudes
  nuevas. El campo sigue siendo opcional (#A66).
- **Fecha de nacimiento:** obligatoria al crear un usuario, opcional al editar,
  edad válida entre 15 y 100 años (#A68, confirmado por David el 2026-09-10).
  En solicitudes de **vuelo** es obligatoria para todo pasajero que no la tenga
  (#A70): si está registrado se guarda **una vez** en `USUARIOS` (nunca se
  sobrescribe una fecha válida); si es externo se guarda **solo en la solicitud**.
  Solo hospedaje no la pide. Si la consulta falla, el formulario pide la fecha a
  todos en vez de bloquear.
- **La fecha de nacimiento y el celular por pasajero en el detalle de la solicitud
  solo los ven los administradores** (#A71, #A74). El solicitante no: en una
  solicitud se pueden escribir cédulas ajenas. Llegan dentro de `getRequestById`
  únicamente cuando consulta un administrador (sin segunda llamada). Hacia el
  navegador del solicitante nunca sale una fecha ni un celular.
- **Celular del pasajero** (#A74, #A75): el de un registrado vive solo en `USUARIOS`
  (no se copia a las solicitudes, para que una corrección se vea de inmediato); el de
  un externo, solo en su solicitud. Se carga desde la lista de RR. HH. con el menú
  *8. Cargar celulares* (el **corporativo** si hay uno válido, si no el **personal**;
  solo registrados, no sobrescribe, enlace pedido al ejecutar). Además es un campo
  **opcional** (decisión de David) en el formulario de solicitudes (vuelos y solo
  hospedaje, a quien no lo tenga: sirve para avisar cambios o novedades), en el
  sidebar y en el panel móvil: vacío está bien, pero si se escribe debe ser un
  celular válido (10 dígitos que empiezan por 3). Nunca bloquea por estar vacío ni
  hace esperar en solo hospedaje.
- **Cédula o pasaporte** (#A141; pedido de Laura, por David, 4-dic). Quien no tiene cédula colombiana se registra **con su pasaporte**:
  `Tipo Documento` = `PASAPORTE` en USUARIOS y la columna A **es** el pasaporte (letras y números, 5 a 20, con al menos un número), así que
  aprobador, directorio y carpeta del pasaporte funcionan igual. Se elige en Gestión de Usuarios (sidebar y panel móvil); en el formulario,
  un externo con letras es pasaporte y uno solo con números tiene la casilla «Es un pasaporte». La solicitud dice «Pasaporte: X · sin
  cédula colombiana». **Un solo normalizador** (`_sanitizeCedula_` ↔ `normalizeDocId`): mayúsculas, letras y números; con una cédula da lo
  mismo que antes (ninguna guardada tiene letras). Un documento que no sea un número simple se escribe en una celda con formato de texto
  (`_docIdNeedsText_`), nunca con apóstrofo.
  - **Número de pasaporte de quien tiene cédula** (opcional, como el celular): `Numero Pasaporte` de USUARIOS. El formulario lo ofrece solo en
    viajes **internacionales** a quien no lo tiene; se guarda **una vez** (nunca reemplaza uno guardado: eso se hace en Gestión de Usuarios);
    el de un externo, solo en la solicitud (`PASAPORTES PASAJEROS (JSON)`). **Solo lo ven los administradores**, en el detalle con la fecha
    y el celular (#A71); al directorio y a `getBirthdateStatus` solo llega **si** lo tiene. El tipo de cada pasajero lo calcula el servidor
    (`TIPO DOCUMENTO PASAJEROS (JSON)`), nunca el navegador para un registrado.
  - No cubre la cédula de extranjería (numérica: se registra como cédula) ni cambia la columna G de quienes aprueba alguien al cambiarle el
    documento (se usa «Reemplazar», como con una cédula). Gemelo `utils/document.ts`; `tools/check-document-rules.cjs`.
  - **Otra nacionalidad = una fila aparte por pasaporte, con el mismo correo** (#A142; Laura y David, 9-dic, caso de Ana Ochoa).
    - La fila lleva *Pasaporte*, el nombre como sale en ese pasaporte y la nacionalidad entre paréntesis («ANA KREMER (ESTADOS
      UNIDOS)»). Quien pide escribe el número del documento con el que viaja.
    - El ingreso y el PIN usan la **primera** fila con ese correo; las notificaciones van al mismo correo.
    - El panel deja repetir el correo **solo si una de las filas es un pasaporte** (entre cédulas sigue bloqueando), y «Duplicados» no
      las cuenta.
    - **David no quiere más que esto** (*«no quiero complejizarlo más de lo estrictamente necesario»*): ni PPT ni cédula de
      extranjería, ni varios pasaportes en una fila, ni un campo de nacionalidad que llene quien pide el viaje. Si aparecen más casos,
      lo siguiente sería una columna «Nacionalidad» que solo cambien los administradores.
- **Saltar la etapa de aprobación: solo Yurani Prieto y David Sánchez** (#A77, pedido de
  Yurani, 2026-09-14). Es una lista fija en el código (`SKIP_APPROVAL_ALLOWED`) y además
  deben ser administradores. **No depende del rol superadmin**: dar superadmin a alguien
  más no le da este poder. Diego (`directorcompras`) quedó como analista. El menú
  *10. Ver administradores y permisos especiales* lo muestra.
- **La API no acepta estados arbitrarios** (#A77): `updateRequest` solo permite los
  cambios que usa la app (analista: opciones, selección por trazabilidad, confirmar
  costos; solicitante: su selección, en su solicitud y en `PENDIENTE_SELECCION`), y
  `createRequest` siempre crea en `PENDIENTE_OPCIONES`. `APROBADO`, `DENEGADO`,
  `RESERVADO`, `PROCESADO` y `ANULADO` solo llegan por su propio flujo. Nunca confiar en
  el estado que manda el cliente.
- **Dashboard de costos por unidad de negocio** (#A76, pedido de Yurani, 2026-09-14):
  analistas y superadmins ven todas las unidades; cada líder ve **solo** las unidades
  que tiene asignadas en la tabla de accesos de MISC (`TODAS` = todas); **nadie más
  entra**, ni siquiera los aprobadores (reemplaza la regla del 2026-05-11). El filtro
  se aplica en el servidor antes de sumar o contar, nunca en el navegador. Si la
  tabla falta o no se puede leer, solo entran los administradores. Se administra con
  el menú *9. Accesos al dashboard de costos*.
- **Variación cotizado vs facturado: solo Yurani Prieto, Diego Caballero y David Sánchez**
  (#A78, pedido de Yurani, 2026-09-14). Lista fija en el código (`COSTS_VARIANCE_ALLOWED`)
  y además deben ser administradores; no depende del rol ni de la tabla de MISC (`TODAS`
  no la da). Laura y apcompras dejaron de verla. El menú *10* lo muestra.
- **Dashboard de costos completo, solo para ver** (#A113, David, 28-oct): quien no es administrador y David decide
  (hoy solo Juan Camilo Pineda, `jcpineda@`; Alejandro Gómez, `agdg@`, quizá después) ve el dashboard igual que un
  administrador: todas las unidades, variación, cambios, comparador y proyección. **Solo mira**: no excluye viajes del
  ahorro ni ve ni cambia la configuración, y en la plataforma sigue siendo solicitante. **Se da en la tabla de accesos de MISC
  con `COMPLETO`** en vez de la unidad (`COSTS_ACCESS_FULL`; David no quiere una lista fija en el código); `TODAS` sigue dando solo
  las unidades. Las lecturas usan `_canReadCostsVariance_` y excluir sigue con `_canViewCostsVariance_` (lista fija). Entra con su
  correo y su PIN del portal, por el enlace del dashboard.
- **Top 10 de viajeros por costo** en las vistas anual, periodo y mensual del dashboard
  (#A78): el costo de cada viaje se reparte **en partes iguales entre sus pasajeros**
  (decisión de David). Los pasajeros llegan al navegador como ids opacos por respuesta
  (`v1`, `v2`…) con su nombre, **nunca con la cédula**, y se leen después del filtro por
  unidad: un líder solo recibe nombres de quienes viajaron en sus unidades.
- **Costos confirmados en pesos reales** (#A79, decisión de David, 2026-09-14): el modal
  "Confirmar costos" acepta pesos con o sin puntos de miles; 0 es válido (p. ej. un
  apartamento corporativo) y cualquier otro valor debe ser de al menos $10.000
  (`COST_MIN_PESOS`). El backend rechaza decimales y valores imposibles en `updateRequest`
  y recalcula el cotizado como tiquetes + hotel. **Nunca volver a un
  `<input type="number">` para dinero**: con él, `889.518` se guardaba como 889,518 pesos.
- **Soporte del costo confirmado** (#A128, pedido de Yurani, 18-nov: *«que no haya dudas de por qué Laura registró un costo»*). En
  *Confirmar costos* el área de compras puede adjuntar (**opcional**) el pantallazo o el PDF de la cotización: Ctrl+V en cualquier parte de la
  ventana, arrastrar o elegir; imágenes o PDF, 10 MB, máximo 5. Se suben **al confirmar** (`uploadCostEvidence`: solo administradores y solo en
  PENDIENTE_CONFIRMACION_COSTO, a la carpeta de la solicitud con el prefijo `SoporteCosto_<ID>_`, enlace de solo lectura como las opciones). La
  app manda solo los IDs; `_normalizeCostEvidence_` revisa que sean de esa solicitud y **arma el registro en el servidor** (nunca confiar en un
  `costEvidence` del cliente). Cada confirmación, con o sin soporte, queda en `SOPORTE COSTO (JSON)` (cuándo, quién, cuánto, archivos); se
  muestra la última. Lo ven el aprobador (correo y recordatorios, «Mis aprobaciones»), el viajero y los administradores (detalle), con la
  frase *«Las tarifas cambian con los días: este es el valor de ese momento»*. A la app llega el nombre de quien confirmó, nunca su correo.
- **Fechas siempre día/mes/año** (#A105, David, 21-oct): nadie ve ni escribe una fecha en otro orden. En la app,
  todo campo de fecha es `DateInput` (`DD/MM/AAAA` con barras automáticas y el calendario del navegador detrás de
  un botón; entra y sale `AAAA-MM-DD`). **Nunca un `<input type="date">` a la vista**: con Chrome en inglés sale
  mes/día/año. En el panel móvil y el sidebar, `attachDmyDateField`. `toLocaleString` / `toLocaleDateString` siempre con
  `'es-CO'`. En la hoja las fechas ya son fechas de verdad: no se cambia cómo se guardan. **El calendario se abre con el
  clic de la persona sobre el campo nativo invisible que va encima del botón** (#A114): en el sidebar de Sheets y en el web
  app la página corre en un iframe de otro dominio y ahí `showPicker()` falla (`SecurityError`); nunca volver a un campo
  nativo con `pointer-events: none` que dependa de él (`npm run verify` lo revisa).
- **Estadísticas de compra de tiquetes y hospedaje** (#A80, pedido de David para comparar
  agencias, 2026-09-29): pestaña *Compras y costos* del panel de Métricas, **solo
  administradores** (`getPurchaseStats` en `adminOnlyActions`), solo agregados (sin nombres,
  cédulas ni correos). Reglas, iguales a las del reporte en Excel del 29-sep:
  - solo RESERVADO y PROCESADO
  - tiquetes = pasajeros × 2 con regreso (× 1 sin él)
  - noches-habitación = noches × pasajeros
  - costos menores a $10.000 fuera de los promedios
  - fecha = fecha de compra (o de la solicitud)
  - anticipación = ida − compra
  - festivos de Colombia calculados para cualquier año

  El costo por noche se muestra **separado para estadías de 1 a 6 noches y de 7 o más**:
  las largas tienen tarifas mucho menores y un promedio único engaña al comparar
  cotizaciones.
- **Aerolínea y canal de compra** (#A82, David, 2026-10-02): columnas `AEROLINEA` y
  `CANAL DE COMPRA` (*Aviatur*, *Directo* u *Otra agencia*). Se piden en *Confirmar costos*
  (previsto, en el mismo `updateRequest`) y en *Registrar reserva* (real, con la acción
  `setPurchaseInfo` antes de registrar). Solo hospedaje no lleva aerolínea. Regla gemela en
  `utils/purchase.ts`.
  - **Regreso con otra aerolínea** (#A85, pedido de Laura, 2026-10-06): casilla *"El regreso es
    con otra aerolínea"* en ambos modales, solo en viajes con regreso. `AEROLINEA` es la de ida;
    `AEROLINEA REGRESO` solo se llena si es distinta (vacía = la misma). Solo se toca si la clave
    viene en el payload (`purchaseReturnAirline` / `returnAirline`), así una app anterior no la
    borra; la app solo ofrece la casilla si el servidor manda `purchaseReturnAirline`.
  - **Hotel reservado y su canal** (#A94, pedido de Laura, 2026-10-08): bloque *Hotel* en *Registrar reserva*,
    solo con hospedaje. Columnas `HOTEL RESERVADO` (mayúsculas sin tildes; `NOMBRE HOTEL` sigue siendo el que pidió
    el viajero) y `CANAL DE COMPRA HOTEL` (*Aviatur*, *Directo*, *Otra agencia* o *No se reservó*). Obligatorio al
    confirmar la reserva, con la casilla *No se reservó hotel* (no en solo hospedaje, donde el bloque reemplaza al de
    compra y su canal es también `CANAL DE COMPRA`). Gemelo `normalizeHotelPurchase` ↔ `_normalizeHotelPurchase_`.
    Solo se toca si viene `hotelChannel`; la app solo muestra el bloque si el servidor manda `purchaseHotelChannel`.
  - **Valor pagado** (#A102, David, 14-oct: **opcional**): bloque *Valor pagado* en *Registrar reserva* (tiquetes; hotel si
    hubo), columnas `VALOR COMPRA TIQUETES` y `VALOR COMPRA HOTEL` (pesos, reglas de #A79; vacío = no se registró). **No es**
    `VALOR PAGADO A AEROLINEA Y/O HOTEL`, que es la factura 1. Mientras llega la factura, el dashboard lo usa en vez de lo
    cotizado. Solo administradores. Gemelo `normalizePaidValue` ↔ `_normalizePaidValue_`; la clave presente activa la regla.
  - **Corregir una reserva no cambia la fecha de compra** (#A102): el modal arranca con la guardada (`purchaseDate`). Si solo
    cambió la compra (aerolínea, canal, tarifa, hotel o valor pagado), se guarda sin `amendReservation` y sin correo al
    viajero. Antes la corrección escribía el día de hoy: 16 reservas cambiaron de fecha (4 de mes), sin corregir en la hoja.
- **Tarifa del tiquete según el manual COM-P-02** (#A95, reunión del 8-oct, aprobado por David): la
  tarifa sale de las noches del viaje: **TIPO 1** de 0 a 1 noche, **TIPO 2** de 2 a 5, **TIPO 3** de 6 o más
  (el manual dice «más de 6»; los 6 son TIPO 3). Cada aerolínea le da su nombre (Avianca: Basic, Classic,
  Classic; LATAM: Basic, Light, Full). La plataforma **recomienda y Laura decide**: se avisa al cargar
  opciones, y en *Confirmar costos* y *Registrar reserva* viene preseleccionada; otra tarifa exige una
  justificación (10 a 500 caracteres). Es excepción si cambia el nombre (Avianca 2 = 3 no lo es). Se guarda
  en `TIPO DE COMPRA DE TKT` (la columna de siempre) más `TARIFA RECOMENDADA` (la calcula el servidor),
  `TARIFA NOMBRE` y `TARIFA JUSTIFICACION`. Gemelo `utils/fare.ts` ↔ `_normalizeFare_`; la app solo muestra
  el bloque si el servidor manda `fareRecommended`, y el servidor descarta cualquier `fare` que mande un
  cliente. El detalle muestra la tarifa y su equipaje **también al viajero** (le dice qué equipaje lleva); la
  recomendada y el motivo, solo a los administradores, y el servidor no se los envía al solicitante
  (`_hideFareInternals_`). **Maleta de bodega** (David, 8-oct): casilla en el formulario,
  solo vuelos, columna `MALETA DE BODEGA` (`SI`/`NO`, vacía = no se preguntó; la clave `checkedBaggage` presente
  activa la regla). No cambia la recomendación: si Laura elige una tarifa con bodega por eso, el motivo se propone
  solo; si elige una sin bodega, se le avisa. Las reglas del manual y lo que la plataforma no cubre: [docs/manual-com-p-02.md](docs/manual-com-p-02.md).
- **Facturas listas para cerrar y por revisar** (#A83, acordado con Laura el 2026-10-01, reglas
  de David del 2026-10-02). **Ninguna solicitud se cierra sola** (David: *"es más seguro"*): el
  panel del analista las muestra y el área de compras las cierra con el cierre manual de siempre.
  No volver a un disparador que cierre.
  - **Listas para cerrar:** `RESERVADO`, **solo con el viaje terminado** (PROCESADO ya no se
    puede modificar), lo facturado **igual o mayor** que lo cotizado y **al menos un PDF de
    factura subido por cada factura escrita** (con PROCESADO ya no se pueden subir soportes
    desde la app). Facturar de más es normal; menos de $1.000 de diferencia es redondeo.
  - **Por revisar:** si falta algo, desde el día 7 después del viaje, con el motivo (faltan
    facturas o faltan PDF); el analista puede omitir el aviso (columna `AVISO FACTURAS
    OMITIDO`). Si después se completa, pasa a listas para cerrar.
  - Revisar no escribe en la hoja ni envía correos. `cierreAutomaticoPorFacturas` solo borra el
    disparador de la primera versión, si alguien lo activó.
- **Lectura de facturas: «Validar valores»** (#A143; pedido de Yurani, decisiones de David del 4-dic). En Soportes, la app **lee el PDF
  en el navegador** y el área de compras **revisa, corrige y toca «Registrar»**: nada se registra solo (regla 7). Plan y medición:
  [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md).
  - **Sin librerías, sin IA y sin salir a internet** (#A62, #A96, #A108): `utils/pdfText.ts` saca el texto con `DecompressionStream` y la
    tabla `ToUnicode` de cada página (Crystal Reports cambia los códigos de las letras en cada página). `utils/invoiceReader.ts` entiende
    el formato de Aviatur, que es el 89 % de las facturas.
  - **Nunca adivina:** si los conceptos no suman el «Total Factura», no propone nada y el área de compras escribe las cifras. Lo mismo con
    otro proveedor o un PDF escaneado. Sin el rótulo «Total Factura», vale el total impreso solo si es igual a la suma de los conceptos.
  - **Conceptos por separado** (David: la contadora revisa desde la hoja y no es administradora):
    - el valor es la tarifa de la aerolínea o el valor del hotel; el cargo de Aviatur no va ahí;
    - la columna de siempre (`VALOR PAGADO A AVIATUR Y/O IVA` / `IVA FACTURA n`) es total − valor;
    - cuatro columnas por factura dicen de qué está hecha: `DESGLOSE F<n> IVA`, `· TASAS E IMPUESTOS`, `· CARGO AVIATUR`,
      `· IVA CARGO AVIATUR`.
  - **El servidor no confía en el navegador:** `registerInvoices` (administradores, bajo el candado) valida con la regla gemela
    (`_normalizeInvoice_` ↔ `utils/invoice.ts`). Revisa que el PDF sea de la solicitud y que el número no esté registrado en esta ni en
    otra («245-153345» = «245153345»). Solo escribe espacios vacíos: corregir una factura ya escrita se hace en la hoja.
  - Solo en `APROBADO` y `RESERVADO`. Constancia en `LECTURA FACTURAS (JSON)` (lo leído y lo guardado, `edited`), evento
    `invoicesRegisteredBy` y tarea de medición `registrar_facturas`. La app solo muestra el botón si el servidor responde
    `getInvoiceRegister`.
- **Rastreo de precios de tiquetes** (#A84, estudio de ~2 semanas pedido por Alejandro Gómez;
  diseño de David del 2026-10-07): compara lo cotizado con el precio del mercado en Google
  Flights. **Es un proyecto de Apps Script aparte** (`tools/comparador-precios/apps-script/`):
  la plataforma no sale a internet (#A62) y no debe hacerlo para esto.
  - Busca cada solicitud de vuelo con ida futura **al cotizar** (`PENDIENTE_APROBACION`, costos
    confirmados desde el inicio del estudio) y **al comprar** (`APROBADO`, o `RESERVADO` hace
    menos de 6 h). Una vez por momento, cada 15 minutos. Referencia: el más barato saliendo ±2 h
    de la hora pedida (sin hora, el del día), para todos los pasajeros.
  - **Solo lee** la hoja de solicitudes y **solo escribe** sus dos pestañas ocultas. La clave
    de SerpApi vive en las propiedades de ese proyecto, nunca en la hoja ni en el repo.
  - Lo ven en el dashboard de costos las mismas personas que la variación
    (`COSTS_VARIANCE_ALLOWED`); **Laura no lo ve**, ni en la app ni en el dashboard (decisión de
    David). `getPriceTracking` en `Code.gs` solo lee.
  - **La sección habla en lenguaje simple** (#A85, David: "costo mercado no es muy claro"): se
    dice *"Más barato en Google"*, nunca "mercado"; arriba va una frase que responde la pregunta y
    un *"¿Cómo se lee?"*; las diferencias van en palabras (*"$431.444 más caro"*).
  - **Cada tramo se busca por separado** (#A86, David, 2026-10-07): la ida con su hora pedida y
    el regreso con la suya; el viaje = suma de los tramos. Internacional de ida y vuelta: también
    el tiquete redondo, y manda el menor. Nunca volver a una sola búsqueda de ida y vuelta: Google
    da un precio junto (ida + el regreso más barato que combina) que no se encuentra igual en la
    página de la aerolínea. Tocar un viaje abre su detalle (`getPriceTrackingDetail`, mismas
    personas): lo que registró el área de compras y quién (`costConfirmedBy` en `EVENTOS_JSON`,
    desde #A86), las horas pedidas y todos los vuelos de cada tramo.
  - **Para comprar y para medir** (#A87, reunión del 7-oct con Juan Camilo): cada tramo trae el
    enlace a la misma búsqueda en Google Flights (`search_metadata.google_flights_url`, solo
    direcciones de Google Flights y nunca con la clave) para ir a comprar. Junto al cotizado va lo
    **facturado** (lo ya comprado, mismas reglas que la variación); la factura no separa tiquetes y
    hotel, así que con hotel no se compara con Google.
  - **Solo vuelos directos** (#A88, David, 2026-10-07): a los viajeros no se les compran vuelos
    con escala. Si un tramo tiene directos, solo esos cuentan (a la hora, del día y misma
    aerolínea); los de escala se listan al final en gris. Si ese día no hay directos, cuentan
    los de escala. El enlace y lo facturado están **solo en el dashboard de costos**, nunca en la
    app de Laura.
  - **Misma tarifa, «peras con peras»** (#A95, reunión del 8-oct, Yurani): el rastreo busca con el
    equipaje de la tarifa registrada (TIPO 1 sin maleta; TIPO 2 y 3 con una maleta de mano por pasajero,
    `bags`) y repite una vez si la tarifa cambia. El dashboard compara por defecto **solo** los viajes
    buscados con el equipaje de su tarifa (`summary.sameFare`); *Todas las búsquedas* queda como
    referencia. Google no trae las tres tarifas por separado ni deja pedir bodega: en LATAM TIPO 2 y en
    TIPO 3 su precio queda por debajo. Nunca volver a comparar contra la más barata sin decirlo.
  - **Tarifa por noches, qué tan comparable y dos precios por vuelo** (#A97, idea de David, 9-oct; **solo el
    dashboard y el rastreo**, la app de Laura no cambia sin autorización de Yurani). Sin tarifa registrada se usa la
    que corresponde por noches (`fare.basis` = `recomendada`). Cada viaje dice si la comparación es **exacta** (TIPO 1;
    TIPO 2 con maleta en Avianca, JetSMART o Wingo; TIPO 3 solo Avianca), **aproximada** (LATAM; Clic, porque Google trae
    VeLigera; TIPO 3 fuera de Avianca; bodega pedida fuera de Avianca, #A98) o **no comparable** (otro equipaje):
    `_ptQuality_`, probada el 9-oct con dos búsquedas reales. El selector
    *Comparar* y la proyección tienen «solo comparaciones exactas»; la proyección, «solo TIPO 1». Google da **un solo
    precio por vuelo** (comprobado: ningún vuelo repetido en 59 + 63 + 161 resultados); por eso el rastreo busca también
    el otro equipaje al comprar (`DOS_NIVELES`, por defecto `compra`) y el detalle muestra los dos precios (Avianca: Basic
    → Classic; LATAM: Google no la distingue).
  - **Los dos precios, solo del mismo momento; cada viaje, en palabras** (#A98, David, 9-oct). Los dos precios de un vuelo
    se comparan solo si las búsquedas tienen **3 horas o menos** de diferencia (el rastreo repite la del otro equipaje si es
    más vieja, `RP_PAR_MS`; el detalle empareja la más cercana en el tiempo). Nunca sacar conclusiones de la maleta con
    búsquedas de momentos distintos: el precio cambia entre una y otra. El detalle de cada viaje abre con
    **«Qué dice esta comparación»**: misma aerolínea, de dónde sale la diferencia, aeropuerto (Olaya Herrera), bodega,
    anticipación y qué tan comparable es.
  - **Seguimiento continuo y con el historial de Google** (#A115; Juan Camilo y David, 28-oct: se sigue pagando SerpApi, plan de
    1.000 búsquedas al mes, para comparar mes a mes). Ya no hay fecha de fin: `activarRastreo` quita una que ya pasó y no pone otra
    (`FIN_ESTUDIO` opcional). Cada tramo guarda `hist` (el precio más barato de esa búsqueda, día por día, ~60 días; `price_history`)
    y el dashboard calcula `priceRise` (lo más barato el día de la solicitud frente al de la compra). Es lo más barato de Google, no el
    vuelo comprado: se presenta como «cuánto se movió el mercado mientras se gestionaba». El rastreo lee solo las columnas que necesita
    y el dashboard solo los tramos de las búsquedas que usa (`_ptHydrate_`): la pestaña crece unas 300 búsquedas al mes.
- **Dashboard de costos: la velocidad es el pilar** (#A89, David, 2026-10-08: *"si no es rápido,
  nadie lo va a utilizar"*). Todas las secciones se piden **en paralelo** y sus respuestas se guardan
  en **`CacheService`** (`_dashCached_`), con una llave que lleva el alcance del usuario y una versión
  de datos. `dispatch` la cambia en cada escritura, y la entrada vence a los 10 min; *⟳ Actualizar
  datos* recalcula. **Nunca guardar nada en Script Properties** (decisión de David). Toda visual
  nueva sale de un payload en caché, lee la hoja una sola vez y no encadena llamadas; los controles
  interactivos calculan en el navegador. Ver [docs/plan-analitica-ahorro.md](docs/plan-analitica-ahorro.md) §3.
- **De qué está hecho el % del presupuesto, y lo cargado a OT aparte** (#A131; Yurani y David, 19-nov: *«cuáles son cargados a OT y
  cuáles CC»*, *«que un pantallazo sea autoexplicativo»*). Lo de OT (número válido: empieza por OT y tiene un dígito, `_esOTValida_`)
  **nunca** se compara con el presupuesto, pero se suma aparte por unidad y mes (`monthlyOt*`, `otRequests` con el número) y se muestra:
  tarjeta «Cargado a OT · no suma», columnas en la tabla con «Total de los viajes» y fila de total, CSV.
  - **Yurani lo revisó el 23-nov y se queda con esta vista.** Primero pidió volver a la de antes («más visual») con un selector de OT o
    CC, y al rato se arrepintió. No volver a las tortas ni agregar ese selector sin que ella lo pida de nuevo.
  - **Nada de tortas para el presupuesto:** una torta no puede mostrar más del 100 %. Es una barra con la línea negra del presupuesto
    (100 %), lo que se pasó rayado en rojo y, debajo, cada parte con su % del presupuesto, lo que no suma y los filtros con la hora de
    los datos (`renderBudgetMeter`). La anual tiene además «Cada unidad frente a su presupuesto» (`renderUnitMeters`).
  - **Colores:** azul para el gasto (`--spend-fact` #1d4ed8 facturado, `--spend-est` #5b9cf5 sin factura, validados con el script de
    dataviz), negro para el presupuesto, rojo **solo** para lo que se pasó, siempre con ícono y texto.
- **Reporte en Excel de una unidad** (#A132; Yurani y David, 24-nov: que POTENCIA, o cualquier unidad, diga qué pagó la fábrica, qué le
  reconocen con descuento o nota crédito y qué va a una OT). Tarjeta «📊 Reporte en Excel de una unidad» en las pestañas Año, Periodo y Mes
  del dashboard de costos: unidad y meses de compra; año y empresa de los filtros. `getCostsUnitReport` usa **las mismas cuentas del
  dashboard** (`_csBuildData_` con `{ detail: true }`, que lo decide el servidor) y el navegador arma un `.xlsx` de verdad **sin librerías**
  (ZIP sin comprimir, `xlsxWorkbook`): Resumen, Viajes que suman (con las columnas amarillas para la unidad y el valor neto con fórmula),
  Facturas, Por pasajero y Cargados a OT. Lo pendiente de factura sale siempre, marcado. Mismo acceso que el dashboard; **lo cotizado y lo
  pagado al comprar solo para quien ve la variación** (#A78); nunca cédulas, fechas de nacimiento, celulares ni tarjetas. Se regenera cuando
  se quiera: no guarda nada.
  - **El dashboard suma las facturas 1 a 6** (#A132; antes solo de la 1 a la 3: la cuarta de 5 viajes, $3,05 M, no contaba).
    `_csLoadConfig_` le agrega a una configuración guardada las que le falten (`_csWithAllInvoices_`).
- **Centro de costos de otra unidad** (#A133; pedido de Yurani, decisiones de David del 24-nov). La unidad que cuenta es la del **primer
  pasajero** (la misma que decide su aprobador). «Unidad de Negocio» y «Centro de Costos» del formulario son, como siempre, **a los que se carga
  el viaje**, con la barra del presupuesto: **`UNIDAD DE NEGOCIO` es la unidad que paga** (la dueña del centro de costos; con VARIOS, la
  elegida) y ahí cuenta en presupuesto, dashboard e informes. Si no es la del primer pasajero, la solicitud queda marcada (`UNIDAD DEL VIAJERO`,
  `[OTRA UNIDAD]`, recuadro morado arriba, junto al pasajero, en el detalle y en el correo). No volver a una lista agrupada ni a fijar la unidad
  arriba: el primer pasajero va más abajo y el orden de llenado confundía (David: *«que el flujo de llenado no se altere»*).
  - **La unidad de cada persona** está en USUARIOS, columna `Unidad de negocio` (al final, por nombre). El `Centro de Costo` de USUARIOS es un
    código de RR. HH. que **no** coincide con «CDS vs UDEN». El **menú 17** la propone (historial como primer pasajero o solicitante, código de
    RR. HH. o el equipo de su aprobador; nunca los viajes como acompañante) sin pisar nada. Si falta, el formulario la pregunta **una sola vez**
    en el bloque del primer pasajero (`passengerUnit`) y el servidor la guarda (`_ouSaveUserUnit_`, solo celdas vacías); la solicitud lleva
    `[UNIDAD REGISTRADA]` y el aprobador ve «registró su unidad por primera vez». El servidor usa la de USUARIOS, nunca la que mande el navegador.
  - **Vota también el responsable de la unidad dueña** (rol `OTHER_UNIT`, columnas `APROBADOR OTRA UNIDAD` y `APROBADO OTRA UNIDAD`), además del
    aprobador de siempre. Responsables: tabla `RESPONSABLE UNIDAD · UNIDAD DE NEGOCIO / · CORREO` de MISC (**menú 18**, arranca con los líderes del
    dashboard de costos; desde #A135 se cambia en la pestaña «Unidades»). Varios por unidad: vota cualquiera. Nadie vota su propio viaje; si la persona ya vota con otro rol, ese voto lo cubre
    (`_ouEffective_`). Una sola regla de «a quién se le pide» (`_approvalAskedFor_`): correo, recordatorios, avisos, «Mis aprobaciones», línea de tiempo.
  - **Una unidad sin responsable no recibe viajes de otras**: aviso en rojo, el formulario no deja enviar y el servidor rechaza la solicitud (un
    cambio de un viaje ya cargado allá sí pasa). Yurani responde por las unidades administrativas (David, 24-nov). Gemelo `utils/otherUnit.ts` ↔
    `_ouPlan_`; la app solo cambia si el servidor manda `otherUnitCharges`.
- **Responsables y unidad desde «Gestión de Usuarios»; el panel móvil es el mismo sidebar** (#A135, David, 25-nov: *«que el sistema muestre
  fácilmente quién es el responsable… y que se pueda cambiar desde ahí»*, *«que esa aplicación móvil tuviera… todo lo que se puede modificar en
  la sidebar»*).
  - **Unidad de cada persona:** campo en el formulario de usuario, filtro «Sin unidad» y acción en Ed. Masiva. Solo la etiqueta de «CDS vs UDEN»
    (`_usuarioUnitFromPayload_`); clave `unidadNegocio` presente = se toca.
  - **Pestaña «Unidades»:** responsables de cada unidad con sugerencias (quién más aprobó sus viajes como aprobador de área, 180 días, sin cambios
    ni viajes cargados desde otra unidad). **Cambiarlos da poder: lista fija `OU_RESPONSABLES_EDIT_ALLOWED` (Yurani, David) + administrador**; los
    demás administradores solo ven. Sidebar: `Session.getActiveUser()`, **nunca** `getEffectiveUser()` (en el web app es el dueño, P0). Cada
    cambio queda en la hoja oculta `CAMBIOS RESPONSABLES`; se reescriben solo las dos columnas de la tabla.
  - **Panel móvil (`?action=admin`) = `AdminSidebar.html` con `data-mode="mobile"`** (`_adminMobilePage_`): ingreso con PIN de administrador y
    cada llamada por `gsRun()` → `mobileAdmin_run` (valida la sesión; solo las funciones de `_adminMobileApi_`). `AdminMobile.html` se borró.
    **Una llamada nueva del sidebar va en `MOBILE_FNS` y en `_adminMobileApi_`** (`tools/check-user-admin.cjs` lo exige). En el móvil la lista no
    lleva fechas de nacimiento ni celulares: se piden al abrir a la persona (`_usuariosGetUserDetail_`, privada: solo por `mobileAdmin_run`).
- **Dashboard de costos por pestañas** (#A117, David, 28-oct: *«está demasiado largo»*): Año · Periodo · Mes · Mes a mes · Cotizado vs
  facturado · Cambios de viaje · Comparador de precios · Proyección de ahorro, al final de la tarjeta de filtros. Se ve una sección a la
  vez. **Los datos se siguen pidiendo todos en paralelo** (#A89): lo que ahorra es el dibujo, porque solo se dibuja la pestaña que se ve
  (`tabsRefresh` marca las demás y se dibujan al abrirlas). Las restringidas aparecen solo cuando el servidor entrega su dato
  (`setTabAvailable`), y nunca a quien no las ve. Una sección nueva = una entrada en `TABS` y `TAB_RENDER`: no dibujar directamente al
  llegar los datos. En celular, la tarjeta de filtros no queda pegada arriba.
- **«Mes a mes»** (#A116, pedido de Juan Camilo, 28-oct: *«este mes con el mes pasado, con el mes antepasado y cuánto fue el promedio»*):
  pestaña con lo comprado, el costo por tiquete (también en TIPO 1), la tarifa del manual, la anticipación, la comparación con Google y el
  movimiento del precio en Google, por mes de compra y con el promedio. Mismo permiso que el comparador. Sale de los payloads que ya
  llegan (sin llamadas nuevas) y respeta empresa y unidad. **Mismas reglas que el informe mensual (#A101)**: «superior» = tarifa comprada
  mayor que la del manual por noches; «a tiempo» = 8 días (30 internacional) entre la compra y el vuelo, sin modificaciones ni
  trazabilidad (columnas `tarifaComprada`, `pagadoTiquetes` y `aTiempo` del análisis). Frente a Google = la cifra por defecto del
  comparador (#A104: ya comprados, exactas, sin excluidos). Promedio: conteos y pesos ÷ meses; % y por tiquete sobre el total de su base.
- **Proyección de ahorro** (#A90, pedido de Juan Camilo, 2026-10-08): sección del dashboard de costos
  con volumen de viajes, ahorro observado del comparador (partido en *comprando la misma aerolínea*
  y *cambiando de vuelo o aerolínea*) y proyección por mes con método elegible y un rango (de solo
  la misma aerolínea a todo el ahorro). Mismo permiso que el comparador. Es un
  **plan vivo**: [docs/plan-analitica-ahorro.md](docs/plan-analitica-ahorro.md), donde se anotan los
  pedidos e ideas nuevas (§9) y la bitácora (§11).
- **Todo el dashboard de costos en lenguaje simple** (#A92, David, 2026-10-08): cada cifra se nombra
  con la pregunta que responde (*Precio más barato en Google*, *Diferencia por tiquete*, *% de ahorro
  sobre lo cotizado*, *¿De dónde sale la diferencia?*, *Disponible*). En pantalla nunca nombres
  internos (*canal*, *vuelo*, *prudente*, *probable*, *embudo*) ni de columnas de la hoja
  (`TOTAL FACTURA 2`, `RESERVADO`). **No llenarlo de recuadros de texto:** una línea bajo el título
  y un *¿Cómo se calcula?* cerrado y corto.
- **Toda estimación del dashboard se puede sustentar y repetir a mano** (#A93, David, 2026-10-08: *"una cifra
  que no es verificable"* no sirve). Cada sección con cifras derivadas tiene arriba un *¿Cómo se calcula?*
  de una o dos frases por concepto: cómo se hizo y por qué ese método. Si se agrega una estimación nueva,
  va con su explicación. La proyección muestra la cuenta de cada mes en pesos (cursor y CSV, columna *Cuenta*),
  y su tabla solo cuenta lo que se proyecta.
- **Cifras que se pueden presentar** (#A99, revisión de David del 13-oct: la proyección de $187,9 M al año salía de
  6 comparaciones aproximadas):
  - **Proyección:** sin **15 comparaciones exactas** (`SA_MIN_EXACT`) no se muestra cifra al año, solo el ejercicio
    por mes con un aviso. Arranca en lo más prudente (% típico sobre lo cotizado, solo exactas, solo TIPO 1, 50 %) y
    el tope por viaje es la **mediana** del % observado, nunca el máximo.
  - **La vista anual de 2026 cuenta desde abril** (`DASH_FIRST_MONTH`): antes no existía la plataforma y su
    presupuesto bajaba el % usado. La tarjeta *Usado a la fecha* compara con el presupuesto hasta el mes en curso.
  - **«Revisar la carga»:** una factura de más del doble o de menos de la mitad de lo cotizado (`varNeedsReview`)
    se lista aparte y no entra en totales, promedios ni gráficas. La cifra principal de la variación es la
    **diferencia típica** (mediana).
  - **Todo % va sobre lo cotizado** (o lo facturado si ya se compró): *«en Google, 27 % menos que lo cotizado»*.
  - Nombres en pantalla: *Facturado*, *Comprado sin factura*, *Por encima del presupuesto*, *Valor cotizado*,
    *% sobre lo cotizado*. Nunca *ejecutado* ni *sobre-ejecutado*.
- **Toda desviación de la política la aprueba el CFO antes de la compra** (#A100, Yurani y Alejandro Gómez, 13-oct; diseño de
  David, 14-oct). Quién aprueba = el responsable del presupuesto excedido (`budgetApproverEmail` / `budgetApproverName` del
  dashboard de costos; cambiarlo allí lo cambia para todo). Interruptor: `policyApprovalEnabled: false` en esa configuración.
  - **Anticipación** (8 días nacional, 30 internacional; vuelos **y** solo hospedaje): la solicitud nueva de un solicitante
    queda en `PENDIENTE_APROBACION_POLITICA` con su justificación (obligatoria en el formulario). **El área de compras no la ve**
    (filtro en el servidor), no hay métricas, recordatorios ni dashboard hasta que se apruebe. El servidor recalcula la
    anticipación: nunca confiar en el `policyViolation` del navegador. Lo que crea un **administrador** (trazabilidad de un viaje
    ya comprado) no queda en espera, solo se marca. No aplica a solicitudes de cambio.
  - El área de compras las ve **solo** en el botón «En espera de preaprobación» de su panel (solo lectura, `getPolicyHeldRequests`),
    nunca en la lista principal. **Multidestino:** si cualquier tramo no cumple, espera todo el viaje (`GRUPO MULTIDESTINO`) y una
    decisión cubre todos los tramos.
  - El CFO recibe **un resumen cada 2 h solo en horario laboral** (`isWorkingHour`, como los demás resúmenes: nada los fines de
    semana por la tarde ni los domingos; disparador `procesarAprobacionesPolitica`, creado a mano) con una
    fila por solicitud y Aprobar / Rechazar firmados (`policy_decision`). Aprobada → `PENDIENTE_OPCIONES` (los tiempos cuentan desde
    `policyApproved`); rechazada o **vencida a los 7 días o al pasar la fecha del viaje** → `DENEGADO` con «No se aprobó la excepción
    por incumplimiento de la política de anticipación». Nunca se borra. Decisión en `APROBACION CFO ANTICIPACION`.
  - **Tarifa superior a la del manual**: `REQUIERE APROB TARIFA` al confirmar costos y el voto del CFO en la aprobación (mismo rol
    `BUDGET_OVERRUN` y columna `APROBADO PRESUPUESTO` que el presupuesto: un voto cubre los dos; `_requiresCfoVote_`). Antes de comprar
    no se sube la tarifa por encima de la aprobada (solo Yurani y David).
  - **Aviso a los solicitantes, sin fecha de fin** (David, 15-oct): la ventana sale al entrar hasta que cada persona toca «Entendido»;
    constancia en la hoja `CONSTANCIA AVISOS`. Si la constancia no se guarda, la ventana lo dice y deja reintentar (o seguir, y vuelve
    a salir en el próximo ingreso). Nunca volver a ponerle fecha de fin: nadie debe poder decir que no fue informado.
  - **Con OT válida la anticipación no detiene la solicitud** (#A136, Yurani por Alejandro, 28-nov: *«los que tengan OT, que es lo que
    los clientes van a pagar, que los deje avanzar sin problema»*). El viaje lo paga el cliente: la misma OT que ya exime del
    presupuesto (`_esOTValida_`) exime de la espera. Al crear se mira la OT **normalizada** (compuerta estricta de #A66): un texto que
    empiece por «OT» no exime. Interruptor `POLICY_WORK_ORDER_EXEMPT`. **Lo que no cambia, a propósito** (David: *«no quiero que la
    gente sienta que poniendo órdenes de trabajo pueden pedir los viajes cuando quieran… creamos espacio para fraude»*): queda marcada
    fuera de política, cuenta en el informe mensual, el formulario sigue pidiendo la justificación y el recuadro ámbar se ve igual —
    solo dice *«puede necesitar»* en vez de *«necesita»*. **Desde el 3-dic la regla se dice abiertamente** (decisión de David, después
    de que Alejandro la anunció a toda la organización y del correo de #A139): las guías y la infografía dicen que **sin OT** queda en
    espera y Alejandro puede negarla, y que con la OT del cliente no espera. Antes decían «puede quedar en espera». El detalle técnico
    sigue en [docs/guia-administrador.md §5.1](docs/guia-administrador.md). Las que ya esperaban con OT las suelta `_policyReleaseExempt_` en la pasada de cada 2 h, antes de
    denegar las vencidas; `APROBACION CFO ANTICIPACION` queda **vacía** (escribir ahí la haría contar como una decisión que nadie tomó)
    y la constancia va en `EVENTOS_JSON` (`policyOtExempt`, `policyDecision: exempt`). En el semáforo: **«No requirió la excepción»**,
    sin nombre de aprobador.
  - **Con OT no se le pide NADA al CFO** (#A137, David, 28-nov: *«si hay sobrecostos, se le van a cargar a la OT y eso lo paga el
    cliente»*): ni presupuesto (ya era así, #A66), ni **tarifa superior** (#A95), ni **cambio después del plazo** (#A129). Una sola
    compuerta: `_requiresCfoVote_` devuelve `false` con OT válida. En `mapRowToRequest` se apagan `requiresFareApproval`,
    `lateChangeNeedsCfo` y **`policyApproverName`** (queda vacío): de ese campo cuelgan todos los avisos de la app, así que una pantalla
    nueva que nombre al CFO **se gatea con `policyApproverName`**, nunca con la configuración. Las marcas se siguen escribiendo
    (compute-on-read, como el presupuesto): miden y alimentan el informe mensual; lo que la OT quita es el voto. Con OT tampoco aplica
    `_assertFareChangeAllowed_` (bloquearía esperando una aprobación que nadie va a dar) y la nota `[TARIFA]` de OBSERVACIONES no
    promete aprobación. Las que quedaron **esperando solo su voto** las destraba `_policyUnblockWorkOrders_` en la pasada de cada 2 h,
    con `reevaluarAprobacionPendiente` (la misma cuenta del motor): si falta cualquier otro voto, no hace nada. **Lo que se perdió:**
    en un cambio tarde el voto del CFO también era la protección cuando el aprobador de área es quien pide (caso Mateo); con OT no hay
    segundo par de ojos (David lo sabe y decidió seguir, 28-nov).
  - **Sin OT, a conciencia** (#A139; Yurani y David, 2-dic, caso SOL-000826: Oscar no puso la OT de un viaje que paga el cliente y
    Alejandro lo tuvo que aprobar a mano; él mismo escribió a toda la organización que con la OT las aprueba solo). Con la OT vacía,
    al enviar sale *«¿Este viaje se le cobra a un cliente?»* (`WorkOrderPrompt.tsx`): se escribe la OT, o quien crea marca *«Confirmo
    que este viaje no se le cobra a ningún cliente…»*. La constancia la escribe **el servidor con el correo de la sesión** en
    `DECLARACION SIN OT` y la ven el detalle, el correo del aprobador (`_getFullSummary`), «Mis aprobaciones» y el resumen del CFO; a
    la app llega el nombre, nunca el correo. Con la clave `noWorkOrderDeclared` presente y sin OT, el servidor rechaza si no viene en
    `true`. El formulario solo pregunta si el arranque trae `workOrderPrompt`. No pregunta en los cambios. David: *«no nos sale
    rentable contratar a alguien que los persiga»*: la responsabilidad es de quien marcó la casilla.
  - **Con OT, el asunto de todos los correos lo dice** (#A140, David, 3-dic, por lo que pidió Alejandro): `getStandardSubject` agrega
    el número de la OT entre corchetes (`[OT-CUBTA-110256]`) pegado al ID; **solo el número**, sin «se cobra al cliente» (David no
    está seguro de que toda OT lo sea). Todos los correos de la solicitud usan esa función: no armar un asunto aparte (se parte
    el hilo de Gmail).
- **Informe mensual de cumplimiento de la política** (#A101; Alejandro, 13-oct: *«se publicará cada mes»*; decisiones de David
  del 14-oct). Sale solo el **primer día hábil del mes** (festivos de Colombia; el de octubre, el martes 3-nov), en horario laboral,
  con la pasada de `procesarAprobacionesPolitica` (sin activador aparte), para quien aprueba (`budgetApproverEmail`) con copia a
  Yurani y David (`MR_CC`). Una sola vez por mes: constancia en la hoja oculta `INFORMES ENVIADOS`.
  - Mismas reglas del informe del 13-oct (verificado con la base: 375 viajes, 54 % fuera, 33 % comprado a tiempo, misma tendencia).
    Cada viaje cuenta en el **mes de la solicitud**; la tendencia se recalcula cada mes. **La tarifa cuenta en el mes de la compra**
    (David, 14-oct: cada compra sale una vez, también la registrada después de comprar). Sale solo de lo registrado, nunca del texto
    del viajero.
  - Cuadros de honor y de deshonor y «quién pide»: **últimos 3 meses**, 4 viajes o más (honor ≤ 20 % fuera; deshonor ≥ 60 %).
  - Correo + PDF + CSV del mes, sin cédulas. **Menú 15:** prueba que solo le llega a quien la corre (sin copia ni constancia).
- **«Cambiar mi viaje»: cambios de viaje simplificados** (#A103; pedido de Yurani, reglas de David del 15-oct, prototipo aprobado
  por Yurani el 19-oct). Botón grande 😕 en el panel del viajero; formulario corto (fechas, horas, destino, equipaje) y motivo.
  - **Plazo:** hasta las **5:00 p. m. del día hábil anterior al vuelo** (sábado 12:00 m.; domingos y festivos no cuentan); la fecha
    nueva también debe dar tiempo; con el viaje en curso, **solo el regreso**. El área de compras registra a nombre del viajero **sin
    plazo**. Gemelo `utils/changeWindow.ts` ↔ `_changeDeadline_` / `_tripChangeWindow_`.
  - **Sin tiquete comprado nadie ha volado** (#A120, Laura, 5-nov, caso SOL-000714): se cambia todo el viaje mientras no haya terminado;
    si la ida ya no da tiempo (`newDeparture`), el cambio trae una ida nueva que sí lo dé (el área de compras, de hoy en adelante).
    «Comprado» = la regla de #A109. Nunca volver a tomar «la fecha de ida ya llegó» como «ya voló» sin mirar si se compró.
    En los paneles, esa solicitud dice **IDA VENCIDA · SE PUEDE CAMBIAR** (o **CAMBIO EN CURSO**), no «ABANDONADA» (#A126, caso SOL-000714 del 9-nov):
    `pastDepartureState`, la misma regla del botón. Un viaje que ya terminó del todo no se cambia: es un viaje nuevo (anticipación y CFO).
    **El área de compras puede registrar una ida que ya pasó** (el viajero ya voló) si el viaje no ha terminado: regreso de hoy en adelante (#A127,
    SOL-000714). Al viajero, una fecha pasada se le dice «ya pasó» con a quién llamar; él no puede pedir fechas cuyo plazo venció.
  - **Después del plazo, solo alargar el viaje, y lo aprueba también el CFO** (#A129; David y Yurani, 19-nov, casos SOL-000777 y SOL-000782:
    los técnicos de Mateo tenían que quedarse un día más). Con el tiquete comprado y el regreso de hoy en adelante, el viajero puede pedir un
    regreso más tarde (otra fecha u otra hora el mismo día) y, si hace falta, otro hospedaje; nada más (`late` en la ventana, `isLaterReturn`
    ↔ `_tripChangeIsLaterReturn_`). El servidor marca `fueraDePlazo` en `CAMBIO PEDIDO (JSON)` y ese cambio pide el voto del CFO (mismo rol
    y columna que presupuesto y tarifa, `_requiresCfoVote_`; lo apaga `policyApprovalEnabled`). Es la protección: el aprobador de área puede
    ser el mismo que pide (Mateo). El área de compras sigue registrando sin plazo y sin esa marca.
  - El navegador manda solo lo que cambia (`requestTripChange`); el servidor arma la hija con `requestModification`. La hija lleva
    `CAMBIO PEDIDO (JSON)`, que **solo escribe el servidor** (nunca confiar en un `tripChange` del cliente).
  - **Tiquete comprado:** la hija lleva **solo el costo del cambio** (penalidad en `PENALIDAD CAMBIO` + diferencia de tarifa + hotel); la
    original **no se anula**: queda «Cambiada» (`REEMPLAZADA POR`) y su costo sigue contando. Cadena de Suministro se mide con el viaje
    con el cambio. **Sin comprar:** se cotiza de nuevo y la original se anula al aprobar, como antes. Hijas sin JSON: reglas de antes.
  - **Todo cambio pasa por el aprobador**, aunque cueste $0. Control en *Métricas → Cambios*, en la sección *Cambios de viaje* del
    dashboard de costos (líder = sus unidades) y en el informe mensual.
  - **La primera vez que el viajero toca el botón**, una explicación corta; «Entendido» deja constancia en `CONSTANCIA AVISOS`
    (aviso `cambios-de-viaje-2026-10`, mismo `ackPolicyNotice` de #A100) y no vuelve a salir en ningún equipo (David, 20-oct).
  - **Primero la plataforma** (#A106; Yurani y David, 22-oct): cada viajero pide su cambio en la app, «ya no por correo, teléfono ni
    WhatsApp». Si le escriben o llaman a Laura dentro del plazo, ella le pide que lo haga por la plataforma (la ventana se lo recuerda);
    lo registra a su nombre solo si ya pasó el plazo y es urgente. **Los teléfonos salen solo cuando ya no se puede pedir el cambio**, en
    orden: la tabla `CONTACTO CAMBIOS` de MISC (correo, nombre y cargo; **menú 16**) y el celular de la columna `Celular` de USUARIOS.
    Hoy: Laura Molina (área de compras) y, si no responde, Diego Caballero (director de compras). Si alguien cambia de rol, se cambia la
    fila; sin tabla, el correo del área de compras.
  - **Reserva por partes = tiquete comprado** (#A109, David, 22-oct, caso SOL-000659): una solicitud en APROBADO con un archivo de
    reserva guardado («Guardar sin enviar») ya tiene el tiquete comprado (gemelo `isTripBought` ↔ `_tripChangeIsBought_`). Su cambio se
    pide como de tiquete comprado y **no se puede aceptar hasta que el área de compras confirme lo que se compró** (botón en «Revisar
    Cambio», sin correo al viajero; «No se reservó hotel» si el hotel no se alcanzó a reservar). Al aceptarlo, el JSON del cambio se pone
    al día. **Nunca se anula una original con lo comprado** (cambios de «Cambiar mi viaje»; los del formulario completo siguen las reglas de
    antes). En el dashboard, «No se reservó hotel» = $0 de hotel mientras llega la factura.
  - **Regresar a otra ciudad** (#A134, caso SOL-000801 de Laura, 24-nov): opción de «Cambiar mi viaje» (vuelos con regreso, antes del plazo).
    Columna `CIUDAD REGRESO` (vacía = regresa al origen), que solo escribe un cambio armado en el servidor. Se ve en el detalle, los paneles, los
    correos y el reporte; el rastreo de precios busca el regreso hacia esa ciudad. El formulario completo y la creación no la ofrecen.
  - **Cambiar dónde se hospeda** (#A111, Laura, 27-oct, caso SOL-000668): `hotelName` es un campo cambiable más, en **solo hospedaje y
    en vuelo + hotel** (también con el viaje en curso: es cuando más se necesita). Agregar hospedaje donde no lo había sigue siendo una
    solicitud nueva. En solo hospedaje, **nada habla de vuelos**: ni los botones, ni los avisos, ni el correo al aprobador («El hospedaje
    ya está reservado… penalidad del hotel», con el hotel y su canal, nunca el PNR ni «diferencia de tarifa»).
- **Semáforo de cada solicitud** (#A121; Yurani y David, 5-nov, caso SOL-000707: *«quién se demoró… horas reales, no laborales»*).
  Arriba del detalle (solicitante y administradores) y en cada fila de **Métricas → Tiempos del flujo**: una marca por etapa con la
  fecha y la hora en que pasó, **cuánto tardó en horas reales** (de calendario: noches y fines de semana cuentan), a quién le tocaba,
  la etapa actual con «lleva X», los votos con su tiempo y **quién tuvo la solicitud más tiempo**. El servidor arma las horas
  (`_stageInfo_`, de `EVENTOS_JSON` y los votos; sin cédulas) y la app las cuenta (`utils/stageTimeline.ts`, `StageTimeline.tsx`).
  **Métricas va en horas reales**; los recordatorios y el escalamiento siguen en horas laborales. Una etapa nueva = un evento en
  `_recordEvent_`, su hora en `_stageInfo_` y su paso en `buildTimeline`.
  - **Cada paso guarda cuándo y quién** (#A123, David, 5-nov: *«si se da info se almacena»*). Todo evento `…By` guarda `{ email, at }` la
    primera vez (`optionsUploadedBy`, `selectionMadeBy`, `changeStudiedBy`, `reservationRegisteredBy`, `closedBy`, `cancelledBy`…). También
    quedan la reserva por partes (`reservationDraftSaved`), el cierre (`closed`) y la original anulada por su cambio (`cancelledByChange`). Un
    paso nuevo lleva su hora **y** su `…By`. El semáforo muestra el nombre (de USUARIOS, nunca el correo).
  - Los cambios aceptados antes del 5-nov no tienen esa hora y el semáforo lo dice; no se inventa.
  - Métricas tiene «Aceptar» (lo que tardó aceptar el cambio o la excepción del CFO) y «Revisión de cambios» en el desempeño del área de compras.
  - **Métricas → Aprobaciones** (#A125; Yurani y David, 6-nov: *«¿dónde puedo ver lo que Alejandro niega?»*): una fila por solicitud con
    resultado, quién aprobó, quién denegó o a quién le falta, y el motivo (`end.reason` y los comentarios de `_stageInfo_`); cuántas aprobó y
    denegó cada persona; al tocar una fila, el semáforo. Sale de la misma línea de tiempo (`utils/approvalLog.ts`): no armar otra regla de
    «quién votó». No excluye denegadas ni anuladas; lo que espera la excepción del CFO sigue solo en «En espera de preaprobación».
- **Aviso de versión nueva** (#A124, David, 5-nov: Yurani no veía un cambio publicado porque no había recargado). Cada compilación lleva
  `__APP_BUILD_ID__` y publica el mismo en `version.json` (`vite.config.ts`). `UpdateBanner.tsx` lo compara cada 5 minutos y al volver a la
  pestaña; si cambió, pide «Actualizar ahora». **No recarga sola**: se perdería una solicitud a medio llenar. `npm run verify` revisa que
  `version.json` coincida con la app. **La versión sale del contenido de lo que se publica (JS y CSS), no de la hora**: un push que no cambia
  la app (p. ej. solo documentación) no hace salir el aviso. Nunca volver a la hora de compilación. **El build local no sirve para
  comparar con producción:** toma `.env.local` (el backend de prueba), que `.dockerignore` deja fuera de Cloud Build, y da otra versión.
  Para saber si un push cambió la app, comparar el `version.json` de producción antes y después.
- **Las horas, siempre en 24 h** (#A112, Yurani, 27-oct: «hora militar y ya»): un viajero escribió «6.22» por las 18:22, sin «pm», y se
  cotizó un vuelo a las 6 a. m. Todo campo de hora es `TimeInput` (`HH:MM` de 24 h, con la hora **en palabras** debajo y un botón que abre
  una **lista propia de horas**, cada 15 minutos, también en 24 h; entra y sale `HH:MM`). **Nunca un `<input type="time">`**, ni siquiera
  escondido detrás del botón como el calendario de `DateInput`: el selector nativo de hora solo lo abren las versiones recientes de Chrome
  y, cuando abre, con el navegador en inglés muestra las 12 horas con a. m./p. m. que este campo viene a evitar. Es la regla gemela de
  #A105 para las fechas. Los plazos en prosa («hasta las 5:00 p. m.») se quedan como están.
- **Avisos a los aprobadores** (#A118; Alejandro y David, 29-oct, caso SOL-000695: *«es una regla básica de la aplicación»*). Quien vota
  (por el enlace o desde la app) recibe la **confirmación** de su decisión con lo que falta; con la **decisión final** (aprobada, etapa
  saltada, denegada o anulada en aprobación) a los demás aprobadores **a los que se les pidió el voto** les llega un aviso **una sola
  vez** (`approvalClosedNotice`), nunca al solicitante ni a quien decidió. Al saltar la etapa, el aviso lleva quién, cuándo y **la
  justificación** (la leen los aprobadores); si «Confirmar costos» la saltó sin pedírsela a nadie, no se avisa a nadie. El enlace viejo
  dice qué se decidió, quién y cuándo, y con la solicitud denegada o anulada no guarda el voto. **Recordatorios:** el primero después
  de 2 horas laborales, y solo a quien se le pidió el voto y todavía hace falta (`_approvalAskedFor_` + `_approvalRolePending_`: en un
  viaje internacional basta Gerencia General o Cadena de Suministro). Una sola regla de «a quién se le pide» para el correo, los
  recordatorios, los avisos y la app: no volver a armar listas aparte.
- **«Mis aprobaciones»** (#A119, propuesta de David del 29-oct a partir del pedido de Alejandro): botón en la barra de arriba **solo para
  quien aprueba algo** (`approvals.isApprover` en el arranque), con lo pendiente (aprobar o denegar ahí mismo) y el historial (100 más
  recientes), y cómo va cada aprobación. **El servidor decide qué filas ve cada persona y con qué rol vota** (`decideMyApproval` busca
  su rol; la app solo manda ID y decisión); misma función que el enlace del correo (`_applyApprovalDecision_`, `_applyPolicyDecision_`
  para las excepciones del CFO). Sin cédulas, fechas de nacimiento ni celulares; el motivo de una tarifa superior, solo al CFO. No va en
  el sondeo de 30 s.
- **Comparador de precios: la cifra que se presenta** (#A104, auditoría del 19-oct). Por defecto el dashboard compara **solo viajes ya
  comprados** (RESERVADO o PROCESADO, con la búsqueda al comprar) y **solo comparaciones exactas**, contra **lo pagado** (#A102) o, si
  no se registró, lo cotizado; al lado, lo mismo **con la misma aerolínea**. Lo no comprado va aparte, nunca en el total; lo denegado o
  anulado no se compara; lo no comprado se compara con los costos **vigentes** del área de compras. «Exacta» exige además vuelo a
  ±2 h de la hora pedida y directo; **Rionegro y Olaya Herrera son el mismo destino** (David, 20-oct). La diferencia siempre es neta
  (nunca sumar solo los viajes a favor). Con la base del 19-oct: 5 viajes comprados, $1.009.757 (28,7 %); con la misma aerolínea,
  $89.384 (3,2 %). Todos los rastreados contra lo cotizado, tarifa con tarifa: TIPO 1 $1,35 M (30,5 %); TIPO 2 con maleta frente a
  Avianca/JetSMART/Wingo, Google $358 mil más caro; nacionales en total $275 mil (2 %). Google se busca con el mismo número de
  pasajeros y su precio es el total del grupo, como lo cotizado.
- **Excluir a mano un viaje del ahorro** (#A110, David, 22-oct: el viaje a Miami de Francisco Amézquita, SOL-000658, es atípico). En el
  detalle de cada viaje del comparador, «Excluir del ahorro» con motivo obligatorio; solo `COSTS_VARIANCE_ALLOWED`. Columna
  `EXCLUIDA DEL AHORRO` (motivo · quién · fecha) + nota en OBSERVACIONES. El viaje sigue en la lista, marcado, pero no suma en ningún
  total del comparador ni en la proyección; el titular dice cuál es y cuánto daría con él. **Nunca esconder un viaje sin decirlo.**
  Cifras del cierre del estudio (base del 22-oct): 8 viajes comprados exactos $2.792.291; sin Miami 7 y $1.215.647; con la misma
  aerolínea, a la par (Google $34.501 más caro en 5). Con la tarifa del manual, 20 viajes $5.485.521: Miami $1,58 M, volar otra
  aerolínea $1,94 M, misma aerolínea $0,82 M (casi todo aproximado, LATAM) y sin dato $1,16 M. Lo cotizado por Aviatur ya trae sus
  cargos (208 vuelos sin hotel: facturado = cotizado en la mediana).
- **Los manuales viven en la app, por rol** (#A130, pedido de David del 20-nov: un procedimiento «muy fácil de leer», alojado en la
  plataforma y accesible según el rol). Botón **«Ayuda»** en el encabezado (`HelpMenu.tsx`): el solicitante ve la infografía del
  procedimiento, la guía del usuario y la de tarifas; el aprobador, además la suya; el administrador, todo, **según su rol real, no la
  vista en que esté**.
  - Los manuales **no van dentro del JavaScript** (#A96): son archivos con nombre fijo en `public/manuales/`, copias exactas de
    `docs/` que publica `npm run build:guia` y que compara byte a byte `tools/check-manuales.cjs` dentro de `npm run verify`. Se abren
    en otra pestaña (la CSP prohíbe mostrarlos dentro de la app) y no llevan `<script>`.
  - **Lo que está en `public/` lo abre cualquiera que tenga el enlace**: el filtro por rol es comodidad, no control de acceso. Por eso
    la **guía técnica del administrador no se publica** (#A130 la separó: operación → `docs/guia-area-compras.md`, que sí se publica;
    técnica → `docs/guia-administrador.md`, solo en el repo). Nunca publicar la técnica ni `manual-com-p-02.md`.
  - **La infografía del procedimiento** (`docs/infografia-procedimiento.html`, dos hojas carta horizontal) es lo que se le pasa a quien
    no usa la plataforma. El HTML es la fuente; el PDF lo genera `build:guia`. Sin emojis: no se imprimen igual en todos los equipos.
- **Medición del uso** (#A138; David, 30-nov: el informe de logros debe salir de datos medidos; plan común de todas sus apps en
  ReporteDiario, `informes/logros-H2-2026/medicion-proximo-semestre.md`). **Sin encuestas** (*«solo mediciones con lo que hay hoy»*).
  - **Tiempo activo:** cuenta solo con la pestaña a la vista y actividad en el último minuto, y va a la pantalla de encima.
    - Cada pantalla dice su tarea con `useWorkTask`; en el dashboard de costos lo hace `MED`.
    - **Una pantalla nueva lleva su `useWorkTask`, y su tarea va en `MED_TASKS`** (`npm run verify` lo exige).
  - **Nunca se guarda qué se escribe o se ve.**
  - **No se mide a nadie sin su «Entendido»:** aviso `medicion-uso-2026-12` en CONSTANCIA AVISOS.
  - **`logWork` va sin el candado general ni invalidación de la caché**, a la hoja oculta `REGISTRO USO`.
  - **El servidor no confía en el navegador:** la persona es la de la sesión, el nivel sale de USUARIOS, el rol de la tarea, las tareas están en una lista cerrada y hay topes.
  - **Nivel** `OPERATIVO`/`DIRECTIVO`: columna `Nivel` de USUARIOS. Lo propone el menú 19 y se cambia en Gestionar Usuarios.
  - **Los minutos de antes** van en el catálogo `MEDICION TAREAS`, con su fuente. Sin dato, no hay horas liberadas: nunca inventarlas.
  - **Activadores:** corren dentro de `_medRun_` y quedan en `REGISTRO PROCESOS`. Un activador nuevo se envuelve igual.
  - **El detalle por persona** lo ven solo `MED_DETAIL_ALLOWED` (Yurani, Diego y David; lista fija).
  - **El reporte va en Métricas**, solo para administradores (entrega 2).
  - **Se apaga** con `MEDICION_ACTIVA = false`.
  - **No se puede medir:** el trabajo fuera de la app, el voto desde el botón del correo (no se instrumenta esa página, #A53) ni los meses anteriores.
- **Carga masiva de fechas desde la lista de RR. HH.** (#A72, menú *7. Cargar fechas
  de nacimiento*): solo usuarios **ya registrados** (no crea usuarios), nunca
  sobrescribe una fecha válida distinta (la reporta como conflicto), y el enlace de
  la lista se pide al ejecutar: su ID **no se guarda en el código** porque la hoja
  trae datos personales.
- **Exposición de funciones vía `google.script.run` desde las páginas públicas del
  web app: descartada por decisión de David (2026-09-10).** Constancia técnica y
  verificación en [docs/plan-reunion-2026-09-10.md](docs/plan-reunion-2026-09-10.md),
  sección P0. No volver a plantearla salvo que David lo pida.

## Incidentes pasados — lecciones que no hay que revertir

Detalle completo en `BUG_REPORT.md`. Lo que importa no volver a romper:

- **#A96 — Nada de cargas bajo demanda en la app (`import()`, `React.lazy`).** Cada push a `main`
  reemplaza todos los archivos del servidor, y los archivos aparte cambian de nombre. Quien tenía la app
  abierta desde antes pedía el archivo viejo y no podía crear solicitudes («Failed to fetch dynamically
  imported module», 8-oct-2026). La app es **un solo archivo JavaScript**: `tools/check-single-bundle.cjs`
  lo verifica en `npm run verify`. `public/assets/` guarda copias de archivos de versiones anteriores para
  las pestañas abiertas; se pueden borrar unos días después.
- **#A108 — Dependencias y Node (revisión de seguridad del 22-oct, [docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md)).**
  - La imagen usa **`node:24.22.1-alpine` fija en las dos etapas**; al subirla, cambiar las dos.
  - En la imagen final **`serve` se instala desde el lockfile** (`npm ci --omit=dev`), nunca con `npm install -g`: la instalación global
    no usa los `overrides` de package.json, que corrigen lo que `serve` 14.2.6 trae fijo (compression 1.8.1).
  - No quitar los `overrides` sin correr `npm audit --omit=dev`.
  - `allowScripts` (npm 11) aprueba **solo esbuild**.
  - El dashboard carga Chart.js con **SRI** desde `dist/chart.umd.js`, nunca `.min.js`, que lo genera jsDelivr y su hash cambia.
  - No instalar versiones publicadas hace menos de dos semanas sin necesidad.
- **#A49 — Silencio en los fetches de bootstrap.** Los errores se tragaban y la app
  mostraba arrays vacíos como si fueran datos válidos. **Nunca silenciar un error de
  fetch**: hay que reintentar y avisar al usuario.
- **#A60 — La optimización "lite" casi borra datos.** Las filas de dashboard viajan
  sin `analystOptions`; pasar una fila lite a un modal que reescribe ese campo habría
  **borrado las opciones existentes**. Antes de abrir un modal que escriba, **hidratar
  la solicitud completa** con `getRequestById`.
- **#A61 — Letras de opciones duplicadas.** La siguiente letra se asigna por
  `MAX(letras usadas) + 1`, **nunca por conteo**.
- **#A53 — El botón APROBAR no abría en Chrome móvil Android** con varias cuentas
  de Google. Cuidado al tocar los links de aprobación. **Todo enlace a una página del web
  app que abre una persona va con el dominio** (`script.google.com/a/macros/equitel.com.co/…`):
  en el servidor, `WEB_APP_URL`; en la app, `webAppPageUrl()` (#A91, botón *Costos por
  Unidad*). `API_BASE_URL` queda corto solo para las llamadas del API.
- **#A5 — Links de aprobación firmados con HMAC**, con cutover per-request para no
  invalidar correos en vuelo. No romper esa compatibilidad.
- **#A62 — La integración con IA (Gemini) fue retirada.** Ver abajo.
- **`setupDatabase()` NO se debe ejecutar**: recrearía la hoja `INTEGRANTES`, que
  fue eliminada en producción. Usar las funciones de migración específicas.

## Base de datos (Google Sheets)

| Hoja | Contenido |
|---|---|
| **Nueva Base Solicitudes** | Tabla principal de solicitudes. Columnas leídas por nombre en runtime, así que el orden puede cambiar. `FECHAS NACIMIENTO PASAJEROS (JSON)` guarda `{cédula: AAAA-MM-DD}` de los pasajeros externos (#A70). `CELULARES PASAJEROS (JSON)` guarda `{cédula: celular}` de externos (#A75); la crea el menú 8 (o el sistema, la primera vez que la necesita). `AEROLINEA`, `CANAL DE COMPRA` (#A82), `AVISO FACTURAS OMITIDO` (#A83), `AEROLINEA REGRESO` (#A85, solo si el regreso es con otra aerolínea), `HOTEL RESERVADO` y `CANAL DE COMPRA HOTEL` (#A94), y `TARIFA RECOMENDADA`, `TARIFA NOMBRE`, `TARIFA JUSTIFICACION` y `MALETA DE BODEGA` (#A95; la tarifa comprada sigue en `TIPO DE COMPRA DE TKT`), `VALOR COMPRA TIQUETES` y `VALOR COMPRA HOTEL` (#A102, lo pagado al comprar; no son la factura 1), `JUSTIFICACION ANTICIPACION`, `APROBACION CFO ANTICIPACION`, `REQUIERE APROB TARIFA` y `GRUPO MULTIDESTINO` (#A100), `CAMBIO PEDIDO (JSON)`, `PENALIDAD CAMBIO` y `REEMPLAZADA POR` (#A103), `SOPORTE COSTO (JSON)` (#A128, cada confirmación de costos con su soporte), `DESGLOSE F<n> IVA` / `· TASAS E IMPUESTOS` / `· CARGO AVIATUR` / `· IVA CARGO AVIATUR` (n = 1 a 6) y `LECTURA FACTURAS (JSON)` (#A143, las crea «Validar valores» la primera vez), `DECLARACION SIN OT` (#A139, quien creó sin OT confirmó que no se le cobra a ningún cliente), `TIPO DOCUMENTO PASAJEROS (JSON)` (#A141, `{documento: "PASAPORTE"}`, lo calcula el servidor) y `PASAPORTES PASAJEROS (JSON)` (#A141, el número de pasaporte de los externos con cédula), `CIUDAD REGRESO` (#A134), y `UNIDAD DEL VIAJERO`, `APROBADOR OTRA UNIDAD` y `APROBADO OTRA UNIDAD` (#A133, las crea el sistema la primera vez) van al final; las crea el menú *12. Columnas de compra y resumen de facturas* (o el sistema, la primera vez que las necesita). |
| **USUARIOS** | Directorio de empleados y su aprobador. **Única fuente de verdad** desde 2026-04-24. ⚠️ A diferencia de la hoja principal, se lee y escribe **por posición** (PIN en la col 10, aprobadores 7–9): columnas nuevas **solo al final**. La columna `Fecha Nacimiento` (#A68) va después de las existentes y se accede **por nombre**: en producción quedó en la O (un valor suelto en N233 corrió la migración) y puede moverse a cualquier posición desde la M sin tocar código. La columna `Celular` (#A74, texto de 10 dígitos) sigue la misma regla: al final y por nombre. Igual `Unidad de negocio` (#A133, la unidad a la que pertenece, como en «CDS vs UDEN»; menú 17), que **sí** viaja al directorio (no es sensible), y `Nivel` (#A138, `OPERATIVO`/`DIRECTIVO`; menú 19), que no viaja. Ninguna de las dos viaja al directorio que recibe cada usuario. `Tipo Documento` (#A141, `PASAPORTE` o vacía = cédula; con pasaporte la columna A es el pasaporte, en celda de texto) y `Numero Pasaporte` (#A141, opcional, de quien tiene cédula; **no** viaja: solo el detalle de administradores) siguen la misma regla y las crea el sistema la primera vez. |
| ~~INTEGRANTES~~ | **Eliminada en producción (2026-04-24).** El cableado legacy sigue en el código (#A50, limpieza pendiente). |
| **MAESTROS** | Centros de costo. |
| **CDS vs UDEN** | Relación centro de costo ↔ unidad de negocio. |
| **CIUDADES DEL MUNDO** | Ciudad/país para el autocompletado. |
| **MISC** | Tarjetas de crédito (A:B), sedes (D), la tabla de accesos al dashboard de costos (#A76) la de a quién llamar después del plazo de un cambio (`CONTACTO CAMBIOS · CORREO / NOMBRE / CARGO`, #A106; la crea el menú 16, encabezados buscados por nombre en las filas 1 a 3) y la de responsables de cada unidad (`RESPONSABLE UNIDAD · UNIDAD DE NEGOCIO / · CORREO`, #A133; menú 18). Los encabezados están en la fila 2 y los datos empiezan en la fila 3. Los encabezados de la tabla de accesos (`DASHBOARD COSTOS · CORREO` / `· UNIDAD DE NEGOCIO`) los crea el menú 9 en la **fila 1** (celdas normales, sin tablas de Google ni listas desplegables) y se buscan por nombre en las filas 1 a 3, así que pueden moverse de columna. |
| **REGLAS_COAPROBADOR** | Reglas de co-aprobación. |
| **COMPARATIVO PRECIOS** / **COMPARATIVO ESTADO** | Ocultas. Las escribe el proyecto aparte del rastreo de precios (#A84): una fila por búsqueda y el estado del rastreo. Desde #A95 cada búsqueda guarda `TARIFA` y `MALETA DE MANO`. Las lee el dashboard de costos. No editarlas. |
| **PPTOS UNIDADES** | Presupuestos por unidad de negocio (dashboard de costos). |
| **INFORMES ENVIADOS** | Oculta. La crea el sistema (#A101): una fila (fecha, informe, mes, para, copia) por cada informe mensual de la política enviado. Evita enviarlo dos veces. No editar. |
| **MEDICION TAREAS** | El catálogo de la medición del uso (#A138, menú 19): cada tarea con sus minutos de antes, su fuente y de dónde salen. **Sí se edita** (un administrador); no cambiar la columna `TAREA`. |
| **REGISTRO USO** / **REGISTRO PROCESOS** | Ocultas (#A138). Tiempo activo en la app y en el dashboard (fecha, correo, nivel, rol, tipo, tarea, solicitud, segundos, veces, origen) y cada corrida de los activadores que hizo algo o falló. No editar. |
| **CAMBIOS RESPONSABLES** | Oculta. La crea el sistema (#A135): una fila (fecha, quién, unidad, antes, ahora) por cada cambio de responsables desde la pestaña «Unidades». No editar. |
| **CONSTANCIA AVISOS** | La crea la app (#A100): una fila (fecha, correo, aviso) por cada solicitante que tocó «Entendido» en la ventana de las reglas nuevas. Es la evidencia de que lo leyó. No editar. |

## Script Properties (Apps Script)

**Secretos / seguridad:** `ADMIN_PIN_HASH`, `APPROVAL_LINK_SECRET`,
`APPROVAL_LINK_HMAC_CUTOVER_AT`, `ANALYST_EMAILS`, `SUPER_ADMIN_EMAILS`,
`INITIAL_ADMIN_PIN`.

**URLs y Drive:** `WEB_APP_URL`, `PLATFORM_URL`, `ROOT_DRIVE_FOLDER_ID`,
`BACKUP_FOLDER_ID`, `REPORT_TEMPLATE_ID`, `EMAIL_LOGO_URL`.

**Correo:** `ADMIN_EMAIL`, `CEO_EMAIL`, `DIRECTOR_EMAIL`, `MAIL_FROM_ALIAS`,
`MAIL_FROM_NAME`, `MAIL_TECH_SUPPORT_EMAIL`, `CORPORATE_DOMAINS`.

**Otros:** `HR_MAESTRO_ID`, `HR_MAESTRO_SHEET`, `COSTS_DASHBOARD_CONFIG_KEY`, `MEDICION_ACTIVA` (#A138: `false` apaga la medición del uso).

Todo se lee con `getConfig_(clave, default)`, así que hay defaults en el código.
Con más de 50 propiedades la GUI de Apps Script se bloquea: usar las funciones
helper del propio `Code.gs` (`verPropiedadesDelScript`, etc.).

`GEMINI_API_KEY` puede seguir ahí, huérfana. Se puede borrar.

## Triggers de Apps Script

| Trigger | Qué hace | Instalación |
|---|---|---|
| `backupDiarioAutomatico` | Copia el spreadsheet a una carpeta externa | `setupBackupDiarioTrigger()` |
| `cleanupExpiredPropsWeekly` | Limpia sesiones, lockouts y contadores de rate limit vencidos | `setupWeeklyCleanupTrigger()` |
| `sendPendingApprovalReminders` / `sendPendingSelectionReminders` / `sendPendingConsultReminders` | Recordatorios; escalan a superadmins tras ~30 h laborales (#A16) | Configurados a mano en la UI |
| `warmupPing` | Cada 10 min, mantiene tibio el isolate de GAS | Configurado a mano |
| `procesarAprobacionesPolitica` | Cada 2 h: deniega las solicitudes fuera de plazo vencidas y, en horario laboral, manda al CFO el resumen de las que esperan (#A100); el primer día hábil del mes, también el informe mensual (#A101) | A mano en Activadores, cada 2 h, con la cuenta de los demás activadores (el menú 13 da los pasos: el manifiesto no tiene `script.scriptapp` y no se le agrega) |

`rastrearPrecios` (#A84, cada 15 min) **no está en este proyecto**: vive en el proyecto aparte
del rastreo de precios, con su propia autorización. Se instala y se quita desde ese proyecto
(`activarRastreo` / `desactivarRastreo`).

**Los triggers corren con la autorización del dueño del script.** Por eso no se
tocan los scopes OAuth a la ligera — ver la sección de IA.

## Estructura de archivos

```
App.tsx                    Componente raíz: routing, sesión, polling (30 s)
types.ts                   Interfaces y enums (fuente de verdad del contrato)
constants.ts               API URL, colores, empresas, APP_VERSION
components/
  AdminDashboard.tsx       Vista analista (tabla + paginación de 50)
  UserDashboard.tsx        Vista solicitante
  RequestForm.tsx          Crear/modificar solicitud (incluye multidestino)
  RequestDetail.tsx        Modal de detalle + acciones
  OptionUploadModal.tsx    Subir imágenes de vuelo/hotel
  CostConfirmationModal.tsx  Confirmar costos finales, con el detalle completo (#A81) y la compra prevista (#A82)
  RequestInfoSections.tsx  Secciones de solo lectura del detalle (las usan el detalle y Confirmar costos, #A81)
  PurchaseInfoFields.tsx   Aerolínea y canal de compra (Confirmar costos y Registrar reserva, #A82) y hotel reservado (#A94)
  FareFields.tsx           Tarifa del manual COM-P-02: recomendada, excepción y aviso al cargar opciones (#A95); aviso del voto del CFO (#A100)
  PolicyNoticeModal.tsx    Ventana con las reglas nuevas de las solicitudes y «Entendido» con constancia (#A100)
  PolicyHeldPanel.tsx      Botón «En espera de preaprobación» del panel del analista: solo lectura (#A100)
  MyApprovalsPanel.tsx     «Mis aprobaciones»: pendientes con aprobar/denegar, historial y cómo va cada aprobación (#A119)
  TripChangeModal.tsx      «Cambiar mi viaje»: elegir el viaje, qué cambia, resumen y motivo (#A103)
  TripChangeInfo.tsx       Antes / ahora, recuadro del cambio con su costo y aviso «Cambiada» (#A103)
  TripChangeContacts.tsx   A quién llamar después del plazo, en una frase o en un recuadro (#A106)
  ChangeControlPanel.tsx   Métricas → Cambios: costo de los cambios, penalidad y por unidad (#A103)
  InvoiceReviewPanel.tsx   Barra "Listas para cerrar" y "Facturas por revisar" del panel del analista (#A83)
  InvoiceValidationModal.tsx  «Validar valores»: lee las facturas subidas, el área de compras corrige y registra (#A143)
  InvoiceFieldsEditor.tsx  Los campos de una factura (número, fecha, valor, IVA, tasas, cargo, total), iguales en las dos ventanas (#A143, #A144)
  AviaturLinkModal.tsx     Facturas de la carpeta de Aviatur de una solicitud: confirmar, quitar, agregar otra y «Asociar y registrar» (#A144)
  ReservationModal.tsx     Registrar reserva (+ guardado parcial, #A57)
  SupportUploadModal.tsx   Soportes post-aprobación
  PassportUploadModal.tsx  Pasaportes (viajes internacionales)
  ChangeRequestModal.tsx   Decisión sobre solicitudes de cambio
  MetricsPanel.tsx         Panel de métricas (admin): tiempos del flujo, aprobaciones, compras y costos y cambios
  ApprovalsLogPanel.tsx    Métricas → Aprobaciones: resultado de cada solicitud, quién aprobó y quién denegó, y el motivo (#A125)
  PurchaseStatsPanel.tsx   Pestaña «Compras y costos»: tiquetes, noches, costos, CSV (#A80)
  BudgetUsageBar.tsx       Barra de presupuesto en el formulario
  PinEntryModal.tsx        Login por PIN
  CancellationModal.tsx    Anulaciones
  CityCombobox.tsx         Autocompletado de ciudades (custom, reemplazó datalist)
  DateInput.tsx            Campo de fecha DD/MM/AAAA con calendario; reemplaza a <input type="date"> (#A105)
  StageTimeline.tsx        Semáforo de la solicitud: etapas con fecha, lo que tardó cada una en horas reales y quién la tuvo (#A121)
  TimeInput.tsx            Campo de hora HH:MM de 24 h, con la hora en palabras y lista propia de horas; reemplaza a <input type="time"> (#A112)
  UpdateBanner.tsx         Aviso «Hay una versión nueva de la plataforma» cuando version.json cambia (#A124)
  CostEvidence.tsx         Soporte del costo: selector de «Confirmar costos» (Ctrl+V, arrastrar, elegir) y recuadro de cuándo y con qué se confirmó (#A128)
  HelpMenu.tsx             Botón «Ayuda» del encabezado: los manuales del rol, desde /manuales/ (#A130)
  WorkOrderPrompt.tsx      Al enviar sin OT: escribirla o confirmar que el viaje no se le cobra a ningún cliente (#A139)
  MeasurementNoticeModal.tsx  Aviso de la medición del uso, con «Entendido» y constancia (#A138)
  Layout.tsx, ConfirmationDialog.tsx
services/gasService.ts     Cliente HTTP hacia GAS (timeout 30 s + AbortController)
utils/dateUtils.ts         Parseo/formato de fechas (zona America/Bogota)
utils/EmailGenerator.ts    Generación de correos HTML (import normal, nunca bajo demanda: #A96)
utils/workOrder.ts         Validación de OT (gemelo de Code.gs, #A66)
utils/birthdate.ts         Validación de fecha de nacimiento (gemelo de Code.gs, #A70)
utils/phone.ts             Validación de celular opcional (gemelo de Code.gs, #A75)
utils/document.ts          Cédula o pasaporte: normalizar el documento y validar el pasaporte (gemelo de Code.gs, #A141)
utils/money.ts             Costos en pesos: formato, mínimo y valor pagado (gemelo de Code.gs, #A79, #A102)
utils/purchase.ts          Aerolínea, canal de compra y hotel reservado (gemelo de Code.gs, #A82, #A94)
utils/fare.ts              Tarifa del tiquete por noches y su justificación (gemelo de Code.gs, #A95)
utils/pdfText.ts           Texto de un PDF sin librerías: FlateDecode con DecompressionStream y ToUnicode por página (#A143)
utils/invoiceReader.ts     Lo que dice una factura de Aviatur: número, fecha, total y cada concepto; nunca adivina (#A143)
utils/invoice.ts           La factura que se va a registrar: pesos, número, fecha y que sumen (gemelo de Code.gs, #A143)
utils/invoiceMatch.ts      De qué solicitud es una factura: misma reserva, o misma cédula y fechas; nunca registra (#A144)
utils/aviaturInbox.ts      La bandeja de la carpeta de Aviatur: lee cada PDF una vez por sesión y agrupa las propuestas (#A144)
utils/otherUnit.ts         Centro de costos de otra unidad: qué unidad paga y la lista agrupada del formulario (gemelo de Code.gs, #A133)
utils/changeWindow.ts      Plazo para pedir un cambio de viaje (gemelo de Code.gs, #A103; sin tiquete comprado, #A120)
utils/stageTimeline.ts     Etapas de la solicitud con su hora, lo que tardó cada una y quién la tuvo (#A121)
utils/approvalLog.ts       Filas de Métricas → Aprobaciones a partir de la línea de tiempo (#A125)
utils/datePresets.ts       Rangos de fecha de Métricas (Hoy, Últimos 7 y 30 días, Todo, Personalizado)
utils/workTime.ts          Medición del uso: tiempo activo por tarea y solicitud, useWorkTask y noteStopped (#A138)
server/
  Code.gs                  Backend completo (~14.400 líneas)
  AdminSidebar.html        «Gestión de Usuarios»: sidebar del Sheets y, con data-mode="mobile", el panel móvil (?action=admin, #A135)
  CostsDashboard.html      Dashboard de costos por unidad (incluye el comparador de precios, #A84)
  ReorgSidebar.html        Workflow de reorganización de columnas
tools/check-gas-syntax.cjs Verifica sintaxis de Code.gs y del JS de los HTML
tools/check-workorder-parity.cjs  Frontend y backend validan la OT igual (#A66)
tools/check-birthdate-rules.cjs   Reglas de fecha de nacimiento; frontend y backend coinciden (#A68/#A70)
tools/check-phone-rules.cjs       Reglas de celular; frontend y backend coinciden (#A75)
tools/check-document-rules.cjs    Cédula o pasaporte: gemelos, cédulas iguales que antes y Code.gs sobre una hoja sintética (usuarios, solicitud, detalle) (#A141)
tools/check-cost-rules.cjs        Reglas de costos en pesos; frontend y backend coinciden (#A79)
tools/check-purchase-stats.cjs    Estadísticas de compra con una hoja sintética, festivos y permiso (#A80)
tools/check-purchase-info-rules.cjs  Aerolínea, canal y hotel; frontend y backend coinciden (#A82, #A94)
tools/check-invoice-review.cjs       Facturas listas para cerrar y por revisar con una hoja sintética; nada se cierra solo (#A83)
tools/check-invoice-reader.cjs       Lectura de facturas: regla gemela, el lector con PDF sintéticos al estilo Crystal y el registro en la hoja (#A143); la carpeta de Aviatur: propuesta, bandeja, asociar y ocultar sobre una carpeta simulada (#A144)
tools/check-price-tracking.cjs       Rastreo de precios: el proyecto aparte y Code.gs juntos sobre una hoja simulada (#A84)
tools/check-savings-analysis.cjs     Caché del dashboard (alcance, invalidación, trozos, fallas) y cuentas de la proyección de ahorro (#A89, #A90)
tools/check-webapp-links.cjs         Enlaces a páginas del web app con el dominio de Equitel (#A91)
tools/check-manuales.cjs             Lo publicado en public/manuales es lo de docs/, sin <script> y ofrecido por el panel (#A130)
tools/check-fare-rules.cjs           Tarifa del manual; frontend y backend coinciden y guardado en la hoja (#A95)
tools/check-single-bundle.cjs        La app es un solo archivo JavaScript, sin cargas bajo demanda (#A96)
tools/check-policy-approval.cjs      Aprobación del CFO por la política: espera, resumen, decisiones, vencimiento, tarifa y aviso (#A100)
tools/check-monthly-report.cjs       Informe mensual de la política: primer día hábil, cifras, cuadros, CSV, envío una sola vez y prueba (#A101)
tools/check-trip-change.cjs          Cambios de viaje: plazo igual en los dos lados, cambio con y sin compra, costo, aprobación, «Cambiada» (#A103)
tools/check-approvals.cjs            Avisos a los aprobadores (caso SOL-000695), recordatorios, «Mis aprobaciones» (#A118, #A119), la línea de tiempo (#A121) y Métricas → Aprobaciones (#A125)
tools/check-cost-evidence.cjs        Soporte del costo: subir, confirmar, correo, «Mis aprobaciones» y las validaciones del servidor (#A128)
tools/check-costs-ot.cjs             Desglose del presupuesto: lo cargado a OT aparte, la barra del 100 % y cada unidad frente a su presupuesto (#A131)
tools/check-unit-report.cjs          Reporte en Excel de una unidad: facturas 4 a 6, mismas cuentas del dashboard, permisos y el .xlsx armado (#A132)
tools/check-other-unit.cjs           Centro de costos de otra unidad: responsables, unidad del viajero, la que paga, el voto extra, menú 17 y el gemelo del formulario (#A133)
tools/check-measurement.cjs          Medición del uso: aviso, logWork con topes y permisos, activadores, nivel, catálogo, tareas de la app y el contador (#A138)
tools/check-user-admin.cjs           Unidad de cada persona, pestaña «Unidades» (sugerencias, quién cambia, la tabla y la constancia) y el panel móvil con todo el sidebar (#A135)
tools/entorno-prueba/      Entorno de prueba local: build de producción + Code.gs real sobre una copia de la base; correos a una bandeja local (#A103)
tools/comparador-precios/  Comparador de precios (Google Flights vía SerpApi): prueba local y núcleo (comparador.cjs);
                           ignav.cjs + README-ignav.md: prueba de Ignav del 9-oct (descartada: no da las tarifas ni el equipaje bien)
tools/comparador-precios/apps-script/  Proyecto de Apps Script APARTE del rastreo de precios (#A84): Rastreo.gs, manifiesto y guía
tools/lector-facturas/     medir_asociacion.py (#A144): mide con la carpeta de Aviatur qué solicitud propone la regla de la app (asociar-ts.cjs, texto-pdf.cjs).
                           Medición del lector con facturas reales: medir_p0.py las baja (solo lectura, fuera del repo) y medir-ts.cjs corre el
                           lector de la app; prototipo_lector.py es el primer prototipo (Python). Las facturas no van al repo
scripts/build-guia.cjs     Genera el HTML y el PDF de las guías y los publica en public/manuales/ (#A130)
public/manuales/           Lo que abre el botón «Ayuda»: copias exactas de docs/, con nombre fijo (#A130)
docs/                      Guías (usuario, área de compras, técnica, hoja de cálculo), la infografía del
                           procedimiento y los planes
```

## Arquitectura y patrones que hay que respetar

- **Sin tests automatizados.** La verificación es `npm run verify` + prueba manual
  contra el deployment de prueba. Por eso los cambios se auditan a conciencia y se
  documentan en `BUG_REPORT.md`.
- **Lectura de columnas por nombre en runtime** (`HEADERS_REQUESTS` es la schema
  canónica). Agregar una columna es seguro; el código tolera cualquier orden.
- **Toda escritura corre bajo `LockService`** (30 s) para evitar carreras.
- **Endpoints "lite"** (`getAllRequestsLite`, `getMyRequestsLite`) omiten
  `analystOptions` para aligerar el dashboard. Ver #A60 antes de usarlos.
- **Caches per-execution** (headers, cédulas, alias de Gmail, fila por requestId)
  se resetean en cada `doGet`/`doPost` — no convertirlos en caches per-isolate.
- **Sanitización:** `escapeHtml_` en correos, `safeSheetValue_` contra formula
  injection en Sheets, y el escape nativo de React en la app.
- **Rate limits:** PIN admin 5 intentos/15 min por correo; regeneración de PIN
  3/hora; creación de solicitudes 10/día.
- **Validadores gemelos.** Las reglas que se aplican en el formulario y en el
  backend (OT, fecha de nacimiento, celular, costos, aerolínea/canal, tarifa) viven en `utils/*.ts` **y** en `Code.gs`,
  porque no se puede compartir código. `npm run verify` compara ambos lados:
  cambiar uno sin el otro lo hace fallar.
- **Campos nuevos en payloads de creación: la clave presente activa la regla.**
  Así un formulario viejo abierto en otra pestaña sigue funcionando igual que
  antes (patrón de `passengerBirthdates`, #A70).

## Integración de IA — RETIRADA (agosto 2026)

Existió un botón opcional "Mejorar con IA" (Gemini) que reescribía la justificación
de una solicitud de modificación. **Se retiró por completo** (#A62).

**Por qué:** el proyecto de Apps Script no tiene concedido el scope
`script.external_request`, así que `UrlFetchApp` no podía hacer llamadas salientes.
El botón devolvía el texto sin cambios **en silencio** (el `catch` se tragaba la
excepción) y nadie lo reportó nunca. Habilitarlo exigía modificar los scopes OAuth
de un sistema en producción —con riesgo para los triggers de recordatorios y
backup, que corren con la autorización del dueño— para recuperar una función
opcional y sin uso. No compensaba.

**Tras la limpieza no queda ni un solo uso de `UrlFetchApp` en el backend: el
sistema no necesita salida a internet.** El rastreo de precios (#A84) sí la necesita, y por
eso vive en un proyecto aparte con sus propios permisos.

**Si algún día se quiere IA de nuevo** (p. ej. el OCR de facturas del plan de
legalizaciones): habilitar `script.external_request` en `appsscript.json`,
**re-autorizar desde el editor de inmediato** (para no dejar los triggers sin
autorización) y verificar antes de crear una versión nueva del web app.

## Trabajo pendiente conocido

### Para retomar (estado al 2026-12-09)

- **#A142 (otra nacionalidad = una fila aparte con el mismo correo; pedido de Laura del 9-dic): DESPLEGADO el 9-dic.** David pegó
  `AdminSidebar.html` y publicó la versión nueva del web app; el panel móvil publicado ya trae el cambio (verificado). David le mandó a
  Laura el mensaje con cómo usar #A141 y #A142.
  - **Le toca a Laura:** editar la segunda fila de Ana (hoy «ANA KREMER (avianca)») y dejarla con *Pasaporte*, el nombre como sale en ese
    pasaporte y la nacionalidad entre paréntesis.
  - **Para revisar en la próxima exportación:** que aparezcan las columnas `Tipo Documento` de USUARIOS y `TIPO DOCUMENTO PASAJEROS (JSON)`.
    Se crean con el primer uso; hasta el 9-dic nadie había usado #A141.
- **Revisión de la hoja de producción del 5-dic** (solo lectura, con el token del reporte diario; para el reporte de David):
  - **#A136 funciona en uso real:** SOL-000828 (2-dic) pasó con OT sin esperar al CFO (`policyOtExempt` en `EVENTOS_JSON`).
  - **#A139 funciona en uso real:** SOL-000834 a 840 (3 y 4-dic) tienen `DECLARACION SIN OT`. SOL-000837, sin OT y fuera de plazo,
    espera al CFO, como debe.
  - **EL RASTREO DE PRECIOS NO ESTÁ ACTIVO.** `COMPARATIVO ESTADO` dice «TERMINADO» por `FIN_ESTUDIO` 2026-10-21, y la última búsqueda
    de `COMPARATIVO PRECIOS` es del 21-oct. El `Rastreo.gs` nuevo sí está pegado: lleva 98 corridas en diciembre, todas sin buscar. **Falta
    que David ejecute `activarRastreo`** en el proyecto aparte y revise que `COMPARATIVO ESTADO` deje de decir «TERMINADO».
  - **LOS APROBADORES DE ENERGÍA PROYECTOS ESTÁN A MEDIAS** (ajuste de Yurani del 1-dic):
    - Para 12 personas la columna G (cédula del aprobador) ya es la de Álvaro López Zubieta, pero H e I (correo y nombre, «auto») siguen
      con Kelly Gómez. **La plataforma le pide el voto al correo de H** (`_getIntegrantesDataFromUsuarios_` → `approverEmail`), así que
      su próxima solicitud le llegaría a Kelly. Desde el 28-nov ninguna fue a ella; la única de ese equipo, SOL-000825, le llegó a Álvaro.
    - El **menú 4** («Recargar resoluciones (cols H, I)») recalcula H e I desde G. Simulado en solo lectura el 5-dic, cambiaría 14 filas:
      esas 12 (Kelly → Álvaro) **y las de Kelly y Alejandra Bejarano mismas** (filas 395 y 399), cuya G apunta a Ana Ochoa y Alexandra
      Olave mientras su H e I dicen Álvaro.
    - **Para David:** si Kelly y Alejandra deben quedar con Álvaro, primero ponerle a Álvaro como aprobador a las dos (Ed. Masiva) y
      después correr el menú 4. Yesid quedó bien: el menú 4 no lo toca.
- **#A143 (lectura de facturas, «Validar valores»; pedido de Yurani): APROBADO el 11-dic** por Yurani y Laura en la reunión «Revisión
  Facturas Tiquetes» (*«lo lanzo así como está como una versión uno»*). **DESPLEGADO el 11-dic:** frontend `cd073036` y David pegó
  `Code.gs` y publicó la versión nueva (verificado: el web app publica `getInvoiceRegister`, `getInvoicePdf` y `registerInvoices`). Laura
  empieza a usarlo ese día; David les avisó por el chat de la reunión. Plan, decisiones y medición:
  [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md); detalle en `BUG_REPORT.md` #A143.
  - **Después:** avisarle a la contadora (columnas `DESGLOSE F<n> …`). Revisar en la constancia `LECTURA FACTURAS (JSON)` cuánto corrige
    Laura lo leído (`edited`).
  - **Un pantallazo (imagen) no se lee** (se probó en la reunión): no tiene texto. Leerlo pediría OCR (librería o IA, o el OCR de Drive con
    un permiso nuevo en el manifiesto), y las facturas de Aviatur llegan en PDF con texto: no se hizo.
  - **Etapa 2: #A144, CONSTRUIDA en la rama `wip/a144-facturas-carpeta-aviatur` y espera la aprobación de Yurani y Laura** (pedido del
    11-dic; diseño de David del mismo día: *«para no crear más ruido en el dashboard»*).
    - **Qué hace:** la barra de «Listas para cerrar» suma «📥 De la carpeta de Aviatur»: las facturas de la carpeta («Facturas Aviatur»,
      `2026 / AVIATUR S.A.S / mes / empresa / día`) que no están registradas, leídas y con su solicitud propuesta.
    - **Cómo propone la solicitud:**
      - **por la reserva** (el PNR o el voucher del hotel está en `No RESERVA`): segura y marcada;
      - **por la cédula y las fechas**: sin marcar, Laura confirma;
      - **sin solicitud**: se asocia a mano o se oculta («No es de ninguna»).
    - **Al registrar:** «Asociar y registrar» copia el PDF a los soportes y registra con las reglas de #A143. La carpeta de Aviatur no se
      toca.
    - **Medido el 11-dic** con las 451 facturas: por la reserva, 69 % sin un solo error; por cédula y fechas, 23 % con 9 errores de 89;
      el 8 % no la encuentra.
    - **Para Yurani y Laura:** la infografía `docs/infografia-asociar-facturas.pdf` y el prototipo interactivo (en Descargas del PC:
      «Demo - Facturas de la carpeta de Aviatur.html»; la fuente, en `.demo-a144/`, fuera del repo).
    - **Si aprueban:**
      1. unir la rama a `main` y correr `npm run verify`;
      2. David pega `Code.gs` y crea la versión nueva;
      3. el push.
      La cuenta del web app debe poder leer la carpeta (hoy está compartida con David). Detalle: `BUG_REPORT.md` #A144 y §9 del plan.
  - **Medir con más facturas reales** (la red a Drive iba lenta el 9-dic):
    `python3 -E -P tools/lector-facturas/medir_p0.py --viva --salida <carpeta fuera del repo>` las baja de a 8 y deja `lista.json`; después,
    `node tools/lector-facturas/medir-ts.cjs <esa carpeta>` corre el lector de la app y compara con lo que escribió Laura.
- **#A142 (otra nacionalidad = una fila aparte con el mismo correo; pedido de Laura del 9-dic): DESPLEGADO el 9-dic.** David pegó
  `AdminSidebar.html` y publicó la versión nueva del web app; el panel móvil publicado ya trae el cambio (verificado). David le mandó a
  Laura el mensaje con cómo usar #A141 y #A142.
  - **Le toca a Laura:** editar la segunda fila de Ana (hoy «ANA KREMER (avianca)») y dejarla con *Pasaporte*, el nombre como sale en ese
    pasaporte y la nacionalidad entre paréntesis.
  - **Para revisar en la próxima exportación:** que aparezcan las columnas `Tipo Documento` de USUARIOS y `TIPO DOCUMENTO PASAJEROS (JSON)`.
    Se crean con el primer uso; hasta el 9-dic nadie había usado #A141.
- **Revisión de la hoja de producción del 5-dic** (solo lectura, con el token del reporte diario; para el reporte de David):
  - **#A136 funciona en uso real:** SOL-000828 (2-dic) pasó con OT sin esperar al CFO (`policyOtExempt` en `EVENTOS_JSON`).
  - **#A139 funciona en uso real:** SOL-000834 a 840 (3 y 4-dic) tienen `DECLARACION SIN OT`. SOL-000837, sin OT y fuera de plazo,
    espera al CFO, como debe.
  - **EL RASTREO DE PRECIOS NO ESTÁ ACTIVO.** `COMPARATIVO ESTADO` dice «TERMINADO» por `FIN_ESTUDIO` 2026-10-21, y la última búsqueda
    de `COMPARATIVO PRECIOS` es del 21-oct. El `Rastreo.gs` nuevo sí está pegado: lleva 98 corridas en diciembre, todas sin buscar. **Falta
    que David ejecute `activarRastreo`** en el proyecto aparte y revise que `COMPARATIVO ESTADO` deje de decir «TERMINADO».
  - **LOS APROBADORES DE ENERGÍA PROYECTOS ESTÁN A MEDIAS** (ajuste de Yurani del 1-dic):
    - Para 12 personas la columna G (cédula del aprobador) ya es la de Álvaro López Zubieta, pero H e I (correo y nombre, «auto») siguen
      con Kelly Gómez. **La plataforma le pide el voto al correo de H** (`_getIntegrantesDataFromUsuarios_` → `approverEmail`), así que
      su próxima solicitud le llegaría a Kelly. Desde el 28-nov ninguna fue a ella; la única de ese equipo, SOL-000825, le llegó a Álvaro.
    - El **menú 4** («Recargar resoluciones (cols H, I)») recalcula H e I desde G. Simulado en solo lectura el 5-dic, cambiaría 14 filas:
      esas 12 (Kelly → Álvaro) **y las de Kelly y Alejandra Bejarano mismas** (filas 395 y 399), cuya G apunta a Ana Ochoa y Alexandra
      Olave mientras su H e I dicen Álvaro.
    - **Para David:** si Kelly y Alejandra deben quedar con Álvaro, primero ponerle a Álvaro como aprobador a las dos (Ed. Masiva) y
      después correr el menú 4. Yesid quedó bien: el menú 4 no lo toca.
- **Lectura automática de facturas (pedido de Yurani, 4-dic): no se empezó el lunes 7; arranca cuando David diga** (estaba para el 7 y el 9-dic). Todo
  está en [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md); **por dónde arrancar: su §5, «Lunes 7-dic»**.
  - Las de Aviatur (89 %) son PDF con texto: se leen en el navegador, sin librerías ni IA.
  - **Decisiones de David (4-dic), ya tomadas** (§7):
    - los conceptos por separado: el valor es la tarifa o el valor del hotel, y **24 columnas nuevas en la hoja** (`DESGLOSE F<n> IVA`,
      `· TASAS E IMPUESTOS`, `· CARGO AVIATUR`, `· IVA CARGO AVIATUR`, n = 1 a 6), porque la contadora revisa desde la hoja y no es
      administradora;
    - Laura toca «Validar valores», ve lo leído de cada factura, lo corrige y registra: nada se registra solo.
  - **Prototipo y medición** en `tools/lector-facturas/` (`prototipo_lector.py`, `medir_p0.py`). Con 60 facturas reales, el desglose
    por conceptos suma el total en 50 de 54. Las facturas bajan con el token de **solo lectura** de David, a una carpeta fuera del repo
    (el script se niega a guardar dentro); nunca se suben.
  - **Desde el Mac:** bajar de nuevo la exportación de la hoja. Si no está `~/.config/reporte-dia/google_token.json`, la medición con
    facturas reales se corre en el PC, y en el Mac se avanza con el código y PDF sintéticos.
- **#A141 (cédula o pasaporte; número de pasaporte de quien tiene cédula; pedido de Laura): DESPLEGADO el 4-dic.** David pegó `Code.gs` y
  `AdminSidebar.html` y publicó la versión nueva; después, el push del frontend. **Verificado el 9-dic:** el panel móvil publicado trae
  «Tipo de documento» y el frontend vivo es `ea4d4c38`. **Nadie lo ha usado todavía:** no existe ninguna de sus columnas, porque se crean
  con el primer uso. **David ya le avisó a Laura (9-dic)** de esto:
  - en Gestión de Usuarios, «Tipo de documento» (cédula o pasaporte);
  - en los viajes internacionales, el número de pasaporte opcional en el formulario, y en el detalle, junto a la fecha de nacimiento.
- **cross-spawn (dependencia de `serve`, en la imagen de producción): desde el 13-dic**, override a la **7.1.1** (no la 7.1.0: la alerta
  GHSA-w3gc-668g-rf8f afecta hasta antes de la 7.1.1; salió el 28-nov y cumple las dos semanas la noche del 12-dic). Las tres alertas son
  solo de Windows y producción corre en Linux (Alpine): no hay prisa. Antes de subir: `npm audit --omit=dev`, `npm run verify` y el visto
  bueno de David (regla 1).

- **#A139 (sin OT, a conciencia) y #A140 (la OT en el asunto de los correos): DESPLEGADOS el 3-dic.** Frontend build `2b6e2c3a`; David
  pegó `Code.gs` y publicó la versión nueva el mismo día, con el visto bueno de Yurani. **Confirmado en uso real el 5-dic:** seis solicitudes
  del 3 y 4-dic tienen la declaración «sin OT» (ver la revisión del 5-dic, arriba). El archivo con `bajarDiegoAAnalista` sigue publicado.
  - **El correo a quienes piden viajes** lo manda **David** (Yurani lo revisó y le pidió enviarlo, 3-dic), con copia a Alejandro y
    Yurani: [docs/correo-ot-yurani-2026-12-03.md](docs/correo-ot-yurani-2026-12-03.md). Dice que la OT va en el campo «Orden de
    trabajo» (no en el asunto ni la descripción) y, como pidió Yurani, que sin OT y con poca anticipación espera a Alejandro y él puede
    negarla. **Desde el 3-dic se dice abiertamente que la OT exime de esa espera**, también en las guías del botón «Ayuda» y la
    infografía (decisión de David).
  - **Pendiente, si David lo aprueba (toca la app):** con OT, el recuadro ámbar del formulario dice «puede necesitar la aprobación de…»
    y «puede requerir… antes de que se compre», y desde #A137 eso no es cierto (con OT no se le pide nada al CFO). Cambiar ese texto en
    `RequestForm.tsx` para que diga que no espera, y el regex de `check-policy-approval.cjs` que lo comprueba.
  - Alejandro escribió a toda la organización que con la OT las aprueba solo. La reserva de #A136 («no decir que la OT exime») quedó
    superada por él. La ventana dice lo que dijo David: sin OT, el costo va a la unidad y «podría tener retrasos».
- **Revisión del 3-dic (Mac): producción = `main`, salvo un resto.** El frontend vivo es el build `269e6d34` (#A138; después solo hubo
  documentación). El web app publica las 219 funciones públicas del `Code.gs` de `main` y **una más que no está en el repo:
  `bajarDiegoAAnalista`**, el script temporal de #A77 (14-sep) que se debía borrar después de correrlo. Repetido no cambia nada (Diego ya
  es analista), pero es código en producción fuera del repo. **Para David, sin prisa:** borrar ese archivo del editor de Apps Script y,
  la próxima vez que publique una versión del web app, desaparece. El panel móvil y el dashboard de costos vivos traen lo de #A138.
  Cómo se revisó: la lista `functionNames` que Apps Script mete en cualquier página del web app (`?view=costs-dashboard`) contra las
  funciones de nivel superior de `server/Code.gs`.

- **Retomar (3-dic):** `git pull`, `npm ci` y `npm run verify`. Todo está en `main` hasta #A139 (#A138 desplegado; #A139 falta pegar). El frontend en producción es
  el de #A138 (build `269e6d34`). Cómo montar el equipo: [MIGRACION.md](MIGRACION.md). Para `npm run prueba:local` hay que bajar de
  nuevo la exportación de la hoja: la del PC no viaja, porque trae datos personales.
- **Rastreo de precios: el 3-dic se pegó `Rastreo.gs`, pero el 5-dic seguía sin buscar** (ver la revisión del 5-dic, arriba). Queda
  decidir el plan de SerpApi (250 gratis o 1.000). Lo de antes:
- **El rastreo de precios estuvo detenido del 21-oct al 3-dic** (lo vi el 2-dic en la exportación del 1-dic).
  - La última búsqueda de `COMPARATIVO PRECIOS` es del 21-oct a las 09:15.
  - `COMPARATIVO ESTADO` dice «TERMINADO: el rastreo terminó el 2026-10-21 (FIN_ESTUDIO). Para seguir, ejecute activarRastreo()».
  - El activador sigue corriendo cada 15 min sin buscar. La continuación de #A115 nunca arrancó, aunque el traspaso decía que se corrió
    `activarRastreo`.
  - **Para arrancarlo (David):** en el proyecto aparte, pegar el `Rastreo.gs` de `main` (trae los contadores de #A138) y ejecutar `activarRastreo`.
    Con el plan gratis de SerpApi (250 al mes) el rastreo continuo gasta ~280 y se detiene en la reserva: decidir antes si se sube al de 1.000.
  - Mientras tanto, «Mes a mes» y el comparador no tienen datos de Google de noviembre.
- **#A138, medición del uso: en producción completa desde el 2-dic.**
  - **Qué hizo David:**
    - pegó el `Code.gs` el 30-nov: los activadores registran desde ese día a las 16:24;
    - corrió el menú 19: 709 operativos, 15 directivos y 46 sin nivel;
    - creó la versión nueva del web app el 2-dic. La página del dashboard ya trae `costsDashboard_logWork`.
  - **Para revisar en la próxima exportación:** que `CONSTANCIA AVISOS` tenga «Entendidos» del aviso `medicion-uso-2026-12` y que `REGISTRO USO` tenga filas. Si no tiene, el error está en la medición, no en el despliegue.
  - **El nivel de los 46 sin nivel: David decidió no hacerlo** (3-dic: «no tengo tiempo… tampoco lo creo importante»). Cuentan como
    «sin nivel» en los informes. `Rastreo.gs`: pegado el 3-dic.
- **#A138, entrega 2: EN PAUSA, sin fecha** (David, 3-dic: ya presentó el reporte semestral de ejecución de tareas; se hace solo si él
  lo pide). La medición de la entrega 1 sigue registrando en `REGISTRO USO`, así que cuando se haga habrá historia. **Lo único que no es
  opcional es el borrado a los 13 meses:** el aviso de #A138 le promete a la gente que el detalle se guarda 13 meses (Ley 1581 de 2012).
  Los primeros registros son del 30-nov-2026 y vencen el **30-dic-2027**: ese borrado (en `cleanupExpiredPropsWeekly`) hay que hacerlo
  antes, haya o no entrega 2. Lo que era la entrega 2 (detalle en `BUG_REPORT.md` #A138, «Sigue», y el plan común en ReporteDiario,
  `informes/logros-H2-2026/medicion-proximo-semestre.md`):
  - el cierre mensual `METRICAS MES`, con las columnas del estándar. Se calcula el día 1 en la pasada de `procesarAprobacionesPolitica`, no se borra y se baja en CSV y .xlsx;
  - el reporte en **Métricas**, solo para administradores: por mes, nivel, rol y tarea; horas liberadas; pesos con tarifas editables;
    errores evitados (incluye `detenido_ot_falta` de #A139); procesos automáticos; CSV y .xlsx. El detalle por persona, solo
    `MED_DETAIL_ALLOWED`;
  - el borrado del detalle a los 13 meses, en la limpieza semanal (este, con fecha: ver arriba).

  La sesión del reporte diario (`reportediario-…`) había pedido que le avisaran con cada entrega: ya no hace falta mientras esté en pausa.
- **SOL-000822 (1-dic):**
  - **El caso:** Juan Manuel Botero (Ingenergía) viaja de Bogotá a Barranquilla del 3 al 5 de diciembre. Alejandro negó la excepción por anticipación. Mauricio Isaza (Gerencia General) le autorizó a Yurani, por WhatsApp, que Juan Manuel asista en su reemplazo.
  - **Por qué no se reabre:** una negada no se reabre (#A77). Editar el estado en la hoja mezclaría la negación y la compra en la misma fila.
  - **Lo que acordamos:** David crea una nueva como administrador, así no queda esperando al CFO. Carga las opciones, salta la selección y confirma los costos con «Saltar etapa de aprobación» y la justificación de Mauricio. Laura compra.
  - **Hecho:** David confirmó el 3-dic que quedó bien.
- **Cifras del semestre 2 para el informe de logros (30-nov):** se le entregaron a la sesión del reporte diario.
  - Salieron de la exportación del 24-nov, en minutos laborales, con la misma cuenta de `_workingMinutesBetween_`.
  - Antes de #A138 no hay tiempo de trabajo, solo la hora de los clics: los minutos de la analista son declarados (150 → 20 min, abril).

- **#A135, #A136 y #A137 desplegados (28-nov):** David pegó `Code.gs` y `AdminSidebar.html` y publicó la versión nueva del web app.
  - **#A135:** responsables de cada unidad (pestaña «Unidades», con sugerencias; solo Yurani y David los cambian), unidad de cada
    persona en el formulario y en Ed. Masiva, y el panel móvil con todo el sidebar. Queda opcional borrar `AdminMobile.html` del
    proyecto de Apps Script (ya no se usa; si se queda, no pasa nada) y probar el panel móvil.
  - **#A136 y #A137 (órdenes de trabajo):** con OT válida la solicitud no espera la preaprobación y **al CFO no se le pide nada** (ni
    presupuesto, ni tarifa superior, ni cambio después del plazo). **Lo primero que hay que revisar al retomar:** con el **menú 14**,
    que la pasada del activador ya corrió y no quedan solicitudes con OT esperando; y en *Métricas → Aprobaciones*, que no quede
    ninguna con OT esperando solo el voto de Alejandro (si quedara, `_policyUnblockWorkOrders_` la destraba en la siguiente pasada).
  - Pendiente sin código: avisarle a Yurani (el mensaje quedó escrito el 28-nov) y confirmar con ella y con Laura que a compras le
    empezaron a llegar directo las de OT fuera de plazo.
- **Ideas que quedaron sobre la mesa el 28-nov (nadie las pidió todavía, preguntar antes de construir):**
  - **El segundo par de ojos del cambio tarde.** El voto del CFO en un cambio pedido después del plazo también protegía el caso en que
    el aprobador de área es quien pide (Mateo, #A129). Con OT ya no está. La vuelta corta sería pedir el voto solo cuando quien pide es
    su propio aprobador, con OT o sin ella. David lo sabe y decidió seguir así.
  - **Separar lo de OT en el informe mensual** (#A101): hoy un viaje con OT pedido fuera de plazo cuenta igual que cualquier otro, y
    Alejandro ya no lo aprueba. Mostrar la parte de OT aparte le cuadraría el informe con lo que ve.
  - **La OT no se puede validar contra nada:** no hay hoja maestra, solo formato (`OT-CUBTA-110256`). Quien quiera saltarse el plazo
    puede inventarse un número bien formado; el rastro queda en «Cargado a OT» del dashboard, con el número.
- **Responsables y aprobadores: el ajuste que mandó Yurani el 1-dic** (archivo «Responsables x UDEN Nov25 v1.xlsx», en Descargas del PC; **no va al repo**, porque su segunda hoja trae copiados los hashes del PIN, las fechas de nacimiento y los celulares). Lo aplica David desde Gestionar Usuarios.
  Los pasos exactos, la tabla final y el mensaje para Yurani están en el Word «Ajustes aprobadores - archivo de Yurani 1-dic-2026.docx», en la
  misma carpeta de Descargas del PC. La tabla de MISC lista para pegar (Q2:R33, 32 filas) está en «Responsables por unidad - para pegar en
  MISC.xlsx». Ninguno de los dos va al repo.
  - **David confirmó el 3-dic que el ajuste de Yurani quedó aplicado, pero el 5-dic estaba a medias:** H e I sin recalcular para 12
    personas (ver la revisión del 5-dic, arriba). La tabla de MISC (Q:R) tiene 31 filas con datos.
  - **Estado (2-dic):** la parte A (Ed. Masiva) ya está aplicada: Álvaro aprueba a 13. Falta que David pegue la tabla en MISC, marque a Yesid
    como autoaprobador y le mande el mensaje a Yurani. Al retomar, revisar en la próxima exportación que Kelly y Alejandra no aprueban a nadie
    y que la tabla de MISC quedó como el Excel.
  - **La tabla se pega directo en MISC:** así no queda constancia en `CAMBIOS RESPONSABLES`, porque solo la deja la pestaña «Unidades».
    La plataforma lee hasta la última fila con datos (`_ouReadTable_`), así que no importa si las 2 filas de más quedan por fuera del formato
    de la tabla de Google.
  - **Decidido por David el 2-dic:**
    - en ENERGIA PROYECTOS quedan **Moisés Kremer y Alexandra Olave** (les llega a los dos y basta con uno);
    - Ana Ochoa se queda por ahora y **no entra al dashboard de costos**. Sus dos filas en USUARIOS se hicieron a propósito para una
      solicitud especial: no se tocan;
    - Álvaro es su propio aprobador, como lo puso Yurani.
  - **Yesid Roncancio** es la única persona de USUARIOS con G y H que no cuadran:
    - la G dice Ana Ochoa y Alexandra Olave, y la H, él mismo;
    - el menú 4, o editarlo, le pasaría las aprobaciones a ellas;
    - David lo marca como autoaprobador (2-dic). Guardarlo ya recalcula su H e I, así que no hace falta el menú 4.
  - **Ed. Masiva, aprobador de cada persona en Energía Proyectos:**
    - 11 personas que hoy aprueba Kelly Gómez pasan a Álvaro López Zubieta (cédula 80091033);
    - Estefanía Velásquez, que hoy aprueba Alejandra Bejarano, pasa a Álvaro;
    - Álvaro queda como su propio aprobador (hoy lo aprueba Mauricio Isaza).
    - Yurani escribió los cambios **en los nombres y correos** (columnas H e I) y dejó las cédulas de la G como estaban. Si se pegaran así, el menú 4 o cualquier edición devolvería las aprobaciones a Kelly. Por eso se aplica con Ed. Masiva, que escribe la cédula.
  - **Pestaña «Unidades», responsables:**
    - INGENERGIA e INGENERGIA- COMAP: Susana López y Ana Ochoa;
    - ENERGIA MYFAL: Moisés Kremer y Ana Ochoa (hoy no tiene a nadie);
    - ADM CARTERA Y FACTURACION, ADM TESORERIA, ADM CONTABILIDAD, ADM GESTION HUMANA, ADM SISTEMAS, ADM JURIDICA y FACTURACION ADMON: Alejandro en vez de Yurani;
    - las otras 18 unidades ya están como ella dice.
  - **Además:** la tabla de MISC tiene filas repetidas (Alexandra Olave dos veces en ENERGIA PROYECTOS, Susana López dos veces en INGENERGIA y en COMAP). Guardar la unidad desde la pestaña las reescribe.
- **#A134 desplegado (24-nov)** («Cambiar mi viaje» → regreso a otra ciudad). Si `Rastreo.gs` no se pegó en el proyecto aparte, el comparador busca
  el regreso al origen en esos viajes (no afecta nada más). **SOL-000801 (Simón, Medellín → Bogotá, regreso a Pereira):** Laura guardó la reserva
  por partes antes del cambio, así que es un cambio de tiquete comprado (#A109): primero «Confirmar lo que se compró» en «Revisar Cambio» (lo
  pagado de verdad; «No se reservó hotel» si aplica), luego aceptar; el cambio lleva solo su costo (penalidad y diferencia de tarifa) y la
  original no se anula. Aprueban Simón y, si aplica, Cadena de Suministro (viaje con el cambio > $1.200.000) y Alejandro (POTENCIA sobre el
  presupuesto). Vuela el 29-nov.
- **#A133 desplegado (24-nov)** (centro de costos de otra unidad: la unidad del viajero, la que paga y el voto del responsable de esa
  unidad; pedido de Yurani). Yurani responde por las unidades ADM y FACTURACION ADMON; MYFAL y PROLUB sin responsable. 652 personas con unidad;
  las 117 restantes (casi todas sin viajes) la registran la primera vez que son primer pasajero. Infografía para Yurani:
  `docs/infografia-otra-unidad.pdf`. Pendiente de Yurani: si alguien responde por MYFAL y PROLUB (hoy no reciben viajes de otras unidades) y, si
  quiere, la unidad de las 117 (las aprueban ~12 personas sin unidad: con la unidad del aprobador, el menú 17 completa su equipo). En USUARIOS,
  `aochoa@` (Ana Elvira Ochoa) tiene dos filas («… (Latam)» y «ANA KREMER (avianca)», cédula 318846610): la plataforma muestra la primera. Siguiente
  paso posible: mostrar y editar la unidad en el panel «Gestionar usuarios».
- **#A132 desplegado (24-nov)** (reporte en Excel de una unidad desde el dashboard de costos; el dashboard suma las facturas 4 a 6). La
  primera descarga en producción se quedó pensando y la segunda bajó en unos 10 s; #A133 le pone contador y aviso al botón.
- **#A131 desplegado (23-nov)** (dashboard de costos: de qué está hecho el %, lo de OT aparte y una barra en vez de la torta; pedido de
  Yurani): David pegó `Code.gs` y `CostsDashboard.html` y publicó la versión nueva del web app. Yurani lo revisó y se queda con esta vista
  (pidió volver a la anterior con un selector de OT o CC y se arrepintió el mismo día: no se hizo).

- **#A130 (20-nov): la infografía del procedimiento y los manuales dentro del portal.** Solo frontend y documentos: **no hay nada que
  pegar en Apps Script**. Lo que se le pasa a quien no usa la plataforma es `docs/infografia-procedimiento.pdf` (dos hojas). Pendientes
  sin código: que Laura lea la [guía del área de compras](docs/guia-area-compras.md) antes de darla por buena, y las fases 3 y 4 del
  plan (ayuda en contexto y enlaces en los correos, que sí tocan `Code.gs`).

- **#A129 desplegado (19-nov)** (después del plazo, alargar el viaje con el voto del CFO; casos SOL-000777 y SOL-000782 de Mateo): David pegó
  `Code.gs` (versión nueva del web app) y el frontend `d351d12` quedó en producción (bundle `index-Cbzb_Rtx.js`). Mateo pide los dos cambios
  desde «Pedir un cambio» (regreso el 20-nov en la tarde) y le avisa a Laura; los aprueban Mateo y Alejandro.

- **#A128 desplegado (18-nov)** (soporte del costo al confirmar costos, pedido de Yurani): David pegó `Code.gs` (versión nueva del web app)
  y el frontend `5c5441a` quedó en producción (bundle `index-Bx3CpPRY.js`). La columna `SOPORTE COSTO (JSON)` se crea sola en la primera
  confirmación. Pendiente sin código: avisarle a Laura (Ctrl+V en *Confirmar costos*). Las confirmaciones de antes no tienen soporte.

- **Retomar en el Mac (10-nov):** todo está en `main` y desplegado hasta #A127, y no queda nada por pegar en Apps Script. En el
  Mac: primero [MIGRACION.md §0](MIGRACION.md) (ya dice «Hecho»), luego
  `git pull`, `rm -rf node_modules && npm ci` y `npm run verify`. Para `npm run prueba:local` hay que descargar de nuevo la
  exportación de la hoja: la del PC Linux se queda allá (datos personales).

- **#A127 desplegado (9-nov):** David pegó `Code.gs` (versión nueva del web app) y el frontend `e9c4c97` quedó en producción. Laura registra
  SOL-000714 con ida el 8-nov desde «Solicitar Cambio» y lo acepta en «Revisar Cambio».
- **#A126 desplegado (9-nov, solo frontend, `ec02c20`):** la ida vencida sin tiquete comprado sale como «IDA VENCIDA · SE PUEDE CAMBIAR». SOL-000714 (Mateo) se puede cambiar
  desde #A120: Laura lo registra con «Solicitar Cambio» en el detalle (ida de hoy en adelante).
- **#A125 desplegado (6-nov)** (Métricas → Aprobaciones, con el motivo de cada denegación). David pegó `Code.gs` (versión nueva del web
  app) y el frontend `f948924` quedó en producción (bundle `index-D4Ap0G2E.js`). Métricas recalcula todo la primera vez (caché versión 4).
  Caso que lo pidió: SOL-000731 a 734, denegadas por Alejandro el 6-nov.
- **#A123 y #A124 desplegados (5-nov)** (cuándo y quién en cada paso del semáforo y Métricas; aviso de versión nueva). David pegó
  `Code.gs` (versión nueva del web app) y el frontend `3ef72b7` es la revisión `00228` de Cloud Run (bundle `index-DwgyBinb.js`). Métricas
  recalcula todo la primera vez (caché versión 3). Las pestañas abiertas antes de este push se recargan a mano una vez; desde ahí el aviso
  sale solo. Desde el ajuste del 5-nov la versión sale del contenido de la app: un push solo de documentación ya no hace salir el aviso
  (el primer push con el ajuste sí lo muestra una vez, porque la versión cambia de formato).
- **#A120, #A121 y #A122 desplegados (5-nov)** (cambio de viaje sin tiquete comprado, caso SOL-000714 de Laura; semáforo de
  cada solicitud y Métricas en horas reales, pedido de Yurani; librerías al día). David pegó `Code.gs` (versión nueva del web app) y el
  frontend `089205d` quedó en producción el 5-nov (bundle `index-CzobHggG.js`). La primera vez que se abra Métricas recalcula todo
  (caché versión 2).
- **#A118 y #A119 desplegados** (David confirmó el 5-nov que el `Code.gs` ya estaba pegado; frontend `fc73695`, revisión `00226`).
- **Informe mensual de octubre (#A101):** llegó el martes 3-nov a Alejandro, Yurani y David.

- **El Mac quedó a punto el 20-nov** ([MIGRACION.md §0](MIGRACION.md), «Hecho»): Node 24.22.1, dependencias reinstaladas,
  `npm run verify` en verde y `npm audit --omit=dev` sin vulnerabilidades. Falta solo lo que pide contraseña: las actualizaciones
  del sistema y `brew upgrade`, que las corre David. El PC Linux está al día desde el 22-oct.
- **#A115, #A116 y #A117 desplegados (David, 29-oct)** (rastreo continuo con el historial de Google, «Mes a mes» y el dashboard por
  pestañas): pegó `Code.gs` y `CostsDashboard.html` (versión nueva), `Rastreo.gs` en el proyecto aparte, corrió `activarRastreo` y
  revisó la fila `COMPLETO` de Juan Camilo en MISC. Con el plan gratis de SerpApi (250 al mes) el rastreo continuo gasta ~280: se
  detiene solo en la reserva hasta que David suba al plan de 1.000. Las filas del historial en «Mes a mes» se llenan con las búsquedas
  desde el 29-oct.
- **«Summary of failures» de los activadores (29-oct):** a veces en la mañana, p. ej. `sendPendingSelectionReminders` el 28-oct a las
  8:02 (4 min y *«We're sorry, a server error occurred»*). David revisó Ejecuciones: todas las fallas de los últimos días son errores
  del servidor de Google o tiempo agotado, sin línea del código. **No hay nada que corregir**: el recordatorio solo lee y envía, y la
  pasada siguiente (2 h después) lo hace.
- **#A111–#A114: desplegados el 28-oct.** David pegó `Code.gs`, `CostsDashboard.html`, `AdminSidebar.html` y `AdminMobile.html` (versión
  nueva); el frontend de #A111/#A112 salió el 27-oct y el de #A114 (calendario) es la revisión `00224` de Cloud Run. Si en MISC aún no está
  la fila `jcpineda@equitel.com.co | COMPLETO`, agregarla y revisarla con el menú 9. Numeración: #A111/#A112 los usó otra sesión el 27-oct;
  los del PC Linux quedaron como #A113 (Juan Camilo, `COMPLETO`) y #A114 (calendario).
- **Reunión del 28-oct con Juan Camilo:** seguir el ahorro de los tiquetes **mes a mes** (hecho: #A115, #A116); David extiende SerpApi al
  plan de 1.000 búsquedas al mes cuando se acaben las actuales; el top 3 de tareas automatizadas de Comex para el 1-dic (otro proyecto).
- **Todo está desplegado hasta #A114 (28-oct).** El 21-oct salieron #A102–#A105 (David pegó `Code.gs`, `CostsDashboard.html`,
  `AdminSidebar.html`, `AdminMobile.html` y `Rastreo.gs`, corrió el menú 12 y publicó la versión nueva); el 22-oct, #A106–#A110.
- **Fechas de compra cambiadas por correcciones (#A102):** SOL-000100, 107, 202, 230, 249, 270, 435, 465, 494, 495, 516,
  526, 527, 545, 552 y 635. Si se quieren corregir, que el área de compras confirme cada fecha y la corrija a mano.
- **Fechas que vienen (sin código):**
  - **21-oct:** terminó el estudio de precios (#A84). Desde #A115 el rastreo sigue sin fecha de fin. Pendiente: revisar la
    proyección con Yurani antes de mostrársela a Alejandro: sin 15 comparaciones exactas no da cifra al año (#A99).
  - **3-nov:** llegó el primer informe mensual (octubre). Octubre trae poca tarifa (se registra desde el 8-oct); desde
    noviembre sale completa.
- **Estudio de precios:** activo del 7 al 21-oct-2026 (124 consultas en 2 semanas); desde #A115, seguimiento continuo (~280
  consultas al mes: plan de 1.000 cuando David lo suba).
- **Decisiones abiertas:** mostrarle el comparador a Laura: **en pausa**, no se ha decidido si se le muestra
  (David, 14-oct). Siguiente paso posible del valor pagado: compararlo con Google en el comparador sin esperar la factura.
- **Fuera del repositorio:** el documento de demostración para Alejandro
  (`Comparador de precios de tiquetes - demostracion 2026-10-06.docx`) quedó en Descargas del
  PC Linux, y los resultados crudos de la prueba del 6-oct en `resultados-comparador/` (no se
  versiona). Ver [MIGRACION.md](MIGRACION.md).
- **Git por SSH, sin tokens** (David, 8-oct): el PC Linux ya sube por SSH (cuenta `dsanchez-ui`); el token
  viejo de la URL quedó fuera del remoto y ya no es válido. En el Mac, revisar con `ssh -T git@github.com`
  (MIGRACION.md, sección 6).

- **Análisis de ahorro y velocidad del dashboard** (#A89, #A90, 8-oct), **lenguaje simple en todo
  el dashboard** (#A92) y **metodología de cada estimación** (#A93): implementados; pendiente pegar `Code.gs` y `CostsDashboard.html` y crear la
  versión nueva del web app. Lo que sigue está en
  [docs/plan-analitica-ahorro.md](docs/plan-analitica-ahorro.md) §9.
- **#A89–#A96 desplegados el 8-oct-2026 (noche):** David pegó `Code.gs`, `CostsDashboard.html` (versión nueva del
  web app) y `Rastreo.gs` en el proyecto aparte; frontend publicado (`bab13c9`). Incluye hotel reservado (#A94),
  tarifa del manual con maleta de bodega y comparador «peras con peras» (#A95) y el arreglo de «Failed to fetch
  dynamically imported module» (#A96, publicado antes, `7000a25`). La vista *misma tarifa* del comparador arranca
  vacía: se llena con los viajes que Laura confirme desde ahora. Infografía de una hoja: `infografia-tarifas.pdf`.
  Pendientes sin código: avisarle a Laura del campo de tarifa; revisar las cifras de ahorro con Yurani antes de
  mostrarlas a Alejandro; pedir a Aviatur el precio de las tres tarifas en cada cotización. La copia
  `public/assets/EmailGenerator-CHBQuqHQ.js` (#A96) se borró el 14-oct. Internacionales: se queda CEO o CDS.
- **#A99, #A100 y #A101 desplegados el 14-oct-2026** (cifras del dashboard que se pueden presentar, aprobación del CFO
  por la política e informe mensual). El activador `procesarAprobacionesPolitica` también envía el informe mensual: no
  hay otro. Si alguna vez se borra, no salen ni el resumen del CFO ni el informe (menú 14 para revisar).
- **#A106 (primero la plataforma; teléfonos de Laura y Diego después del plazo), #A107 («área de compras» en vez de «área de viajes») y
  #A108 (revisión de seguridad: Node 24 en la imagen, `serve` corregido, SRI de Chart.js): DESPLEGADOS el 22-oct.** David cambió el
  celular de Diego, pegó los cuatro archivos, corrió el menú 16 y publicó la versión nueva; el frontend `51ae8de` se construyó con
  `node:24.22.1-alpine` (0 vulnerabilidades) y es la revisión `00218` de Cloud Run. El PC Linux ya tiene Node 24.22.1 (`~/.local`).
  Queda: Node 24 en el Mac ([MIGRACION.md §0](MIGRACION.md)); en el PC, 26 paquetes del sistema sin actualizar (`sudo apt update &&
  sudo apt upgrade`; Python ya trae los parches de octubre en `3.14.4-1ubuntu0.2`); revisar el manifiesto de Apps Script
  ([docs/SEGURIDAD_22OCT.md](docs/SEGURIDAD_22OCT.md) §5, punto 5). markdown-it 14.3.3 quedó fija el 5-nov (#A122).
- **#A109 (reserva por partes = tiquete comprado en los cambios; «No se reservó hotel» = $0 en el dashboard) y #A110 («Excluir del
  ahorro» en el comparador y la respuesta en una frase): DESPLEGADOS el 22-oct.** David pegó `Code.gs` y `CostsDashboard.html` y publicó
  la versión nueva; el frontend `0d71592` es la revisión `00220` de Cloud Run. **SOL-000659** (compra guardada por partes) y su cambio
  **SOL-000667**: David asume que Laura ya lo resolvió a mano; si no, ahora basta «Confirmar lo que se compró» en «Revisar Cambio».
  Pendientes de David:
  - Excluir del ahorro el viaje a Miami (SOL-000658) en el dashboard de costos, con su motivo: queda en 7 viajes y $1.215.647.
  - Reunión del 22-oct (Yurani, David): el ahorro de comprar directo no paga una persona con el salario mínimo ($2,7 M al mes con
    prestaciones). El artefacto de costos (https://claude.ai/artifact/AoWDaTnRmtwBH83yX56zQ7, privado) lo comparte David después de
    reunirse con Alejandro el 23-oct. Siguen: excepciones del manual por cargo (con Alejandro; falta el cargo, que está en la lista de
    RR. HH.), los informes gerenciales de Aviatur (los consigue Yurani), el valor exacto del cargo de Aviatur (por escrito), si la empresa
    tiene la exoneración de aportes (contabilidad), el caso de Sandra Omaña (SOL-000665) y la cifra del comparador con Yurani.
- **#A103 «Cambiar mi viaje», #A104 y #A105: desplegados el 21-oct.** Ya se probó en producción (lo probó otra persona, David, 22-oct) y
  Laura ya tiene la guía «Cómo gestionar un cambio de viaje».
- **Manuales dentro de la app** (#A130, pedido de David del 20-nov): **fases 1 y 2 hechas**. Faltan la ayuda en contexto (§3.4 del
  plan) y los enlaces en los correos (§3.5, toca `Code.gs`): [docs/plan-manuales-en-app.md](docs/plan-manuales-en-app.md).
- **Informe por unidad para cada jefe** (posible segunda etapa de #A101): la presentación de Alejandro dice que «su jefe
  directo recibe el ranking mensual de su unidad». Nadie lo ha pedido todavía; preguntar antes de construirlo.
- **Módulo de legalizaciones de gastos** — plan V2 aprobado en reunión del
  2026-06-01, pendiente de desarrollo. Spec completa y autocontenida en
  [docs/plan-legalizaciones-gastos.md](docs/plan-legalizaciones-gastos.md).
- **Optimizaciones** — plan por etapas en [OPTIMIZACIONES.md](OPTIMIZACIONES.md).
  Etapa 1 completada; el resto documentado con riesgo y beneficio.
- **#A50** — la hoja `INTEGRANTES` se eliminó en abril; en `Code.gs` solo quedan ramas que ya no se
  ejecutan (`USE_USUARIOS_SHEET`). Limpiarlas es opcional y sin urgencia.
- **Plan de la reunión del 2026-09-10** —
  [docs/plan-reunion-2026-09-10.md](docs/plan-reunion-2026-09-10.md). **Desplegado
  en producción** (#A68–#A73): fecha de nacimiento en usuarios, formulario y
  detalle; recordatorio; carga masiva (ejecutada: 636 fechas). Mejoras C1 y C3
  descartadas por David.
- **#A74 y #A75** (detalle sin segunda llamada; celular del pasajero desde la lista
  de RR. HH. y como campo opcional en los formularios): en `main` (`c3c0b8d`) y
  Apps Script desplegado (el menú 8 ya se usó). Los 7 celulares inválidos o faltantes de la
  lista de RR. HH. no se persiguen (David, 14-oct): el formulario los ofrece a quien no tiene uno válido.
- **#A76** (dashboard de costos por unidad) y **#A77** (saltar aprobación solo Yurani y
  David; la API ya no acepta estados arbitrarios): en `main` (`edd641b`; ajuste del menú 9
  en `85ed424`). En Apps Script ya se pegó `Code.gs` y el menú 9 creó los encabezados en
  MISC (H1:I1, con Simón en la fila 2). #A77: Diego ya quedó como analista (script
  temporal ejecutado y verificado con el menú 10 el 2026-09-14: superadmins David y
  Yurani; saltan aprobación solo ellos dos).
- **#A78** (top 10 de viajeros por costo en cada vista del dashboard; variación cotizado
  vs facturado solo Yurani, Diego y David) y **#A79** (costos en pesos reales; el menú 11
  corrige los 11 costos guardados con decimales): en `main` (#A78 en `b52778d`).
  Pendiente en Apps Script, todo junto con #A76/#A77: pegar `Code.gs` y
  `CostsDashboard.html` y guardar → llenar la tabla de MISC con la lista de Yurani
  (revisar con el menú 9) → correr el **menú 11** → **después** crear la versión nueva del
  web app. El export del 29-sep ya muestra el menú 11 aplicado: ningún costo con decimales
  y existe la pestaña «Reporte corrección costos». El 2026-09-29 David publicó una versión
  nueva del web app con el `Code.gs` de `main` (incluye #A76–#A80).
- **#A80** (estadísticas de compra en Métricas → *Compras y costos*; reporte en Excel del
  29-sep entregado aparte): **desplegado** el 2026-09-29. Frontend en `main` (`9adfddf`) y
  versión nueva del web app publicada.
- **Reuniones del 24-sep al 1-oct-2026** — [docs/plan-reuniones-2026-09-24-al-10-01.md](docs/plan-reuniones-2026-09-24-al-10-01.md)
  (borrador). Estado de viajes (2026-10-02):
  - **V1 (#A81), V3 (#A82) y V4 (#A83) implementados**; frontend en `main`. Pendiente en Apps
    Script: pegar `Code.gs`, correr el **menú 12** (crea las columnas; no cierra nada) y crear
    la versión nueva del web app. Con la base del 29-sep: 15 listas para cerrar y 85 por
    revisar. V4 quedó **sin cierre automático** por decisión de David (2-oct).
  - **V2:** comparador de precios. Prueba hecha el 6-oct (documento de demostración para
    Alejandro). **#A84** (rastreo de 2 semanas, oculto para Laura): **desplegado y activo** el
    7-oct (estudio del 7 al 21-oct; el dashboard ya muestra las primeras búsquedas). Plan en
    [docs/plan-comparador-precios.md](docs/plan-comparador-precios.md).
  - **#A85** (regreso con otra aerolínea, pedido de Laura; comparador en lenguaje simple),
    **#A86** (comparador por tramos con detalle por viaje), **#A87** (enlace para comprar y lo
    facturado junto al cotizado) y **#A88** (solo vuelos directos): frontend en `main` (`0cc66b5`, #A85–#A86); pendiente pegar `Code.gs` y
    `CostsDashboard.html` + versión nueva del web app, pegar `Rastreo.gs` en el proyecto aparte
    (`Nucleo` no cambia) y push del frontend.
  - **V5:** lectura de facturas PDF con IA, **solo como plan** (decisión de David del 2-oct):
    [docs/plan-lectura-facturas.md](docs/plan-lectura-facturas.md). Proyecto de Apps Script
    aparte que escribe en la hoja; no toca los permisos del de producción (#A62).
- **Costos de #A79 que el menú 11 no tocaba** (SOL-000310, 378, 379 y 035): corregidos a mano por
  David (14-oct).
- **Carga de fechas (#A72):** las 4 fechas inválidas de la lista de RR. HH. no se persiguen (David,
  14-oct): esas personas no tienen fecha válida y el formulario de vuelos se la pide, porque un texto
  que no es fecha cuenta como vacío. `PRUEBA1` y `PRUEBA2` se quedan a propósito para seguir probando.
