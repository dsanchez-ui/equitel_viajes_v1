# Guía del Google Sheets — Portal de Viajes Equitel

> **Para quién es esta guía:** cualquier persona del área de compras que vaya a manejar el Google Sheets que está detrás del portal.
>
> **En qué se enfoca:** solo en la hoja de cálculo. Qué tiene, qué se puede tocar y qué no, y cómo usar el menú **Equitel Viajes** que aparece arriba del sheet.
>
> **Guías complementarias:** para la operación del portal (roles, trabajo del día a día, usuarios, métricas), ver la [Guía del área de compras](./guia-area-compras.md); para lo técnico (activadores, Script Properties, respaldo), la *Guía técnica del administrador*, que está en el repo. El procedimiento completo, en dos hojas, está en la [infografía del procedimiento](./infografia-procedimiento.html).

---

## ¿Qué es este Google Sheets?

Es la **base de datos** de todo el portal. Cada solicitud, cada usuario, cada PIN, cada reserva — todo vive aquí.

Cuando un empleado crea una solicitud desde el portal, se agrega una fila en este sheet. Cuando un jefe aprueba por correo, se actualiza una celda de esa fila. Cuando el analista registra una reserva, el número de PNR queda guardado acá.

El portal (la página web) y este Sheets están conectados todo el tiempo: **lo que pasa en uno se refleja en el otro.**

---

## Las hojas y qué hay en cada una

El archivo tiene varias pestañas abajo. Aquí explico qué hay en cada una:

### Nueva Base Solicitudes (la más importante)

Una fila por cada solicitud de viaje u hospedaje que se haya creado. Tiene 75 columnas con todo: quién solicita, destino, fechas, pasajeros, costos, número de reserva, observaciones, aprobaciones, archivos adjuntos.

**¿Puedo editar a mano?** Sí, pero con mucho cuidado. Las columnas con fondo amarillo claro son las "editables" (nombre de hotel, tarjeta de crédito, tipo de compra, número de factura, etc.). El resto se llena automático desde el portal.

**Lo que NO debes hacer aquí:**
- Borrar filas (eso rompe los IDs y la trazabilidad).
- Cambiar el status a mano (usa el portal — los correos automáticos no saldrán si lo haces a mano).
- Cambiar el `ID RESPUESTA` de una solicitud.
- Eliminar columnas.
- Editar a mano las celdas de `APROBADO POR ÁREA? (AUTOMÁTICO)`, `APROBADO CDS` o `APROBADO CEO`: el portal las llena solo y usa esas celdas para decidir si la solicitud avanza. Si ves una solicitud con `APROBADO` global pero una celda ejecutiva vacía, la app lo corrige en pantalla automáticamente (no toques la hoja).
- Modificar `EVENTOS_JSON` u `OBSERVACIONES` a mano: son el log de auditoría. Pueden contener marcadores internos (`[CONSULTA_USUARIO_PENDIENTE]`, `[ETAPA SALTADA por …]`, `[RESERVA]: Registrada sin notificación al usuario`) que el backend lee y respeta.

### USUARIOS

Directorio de todas las personas que pueden usar el portal. Cada fila es una persona con:
- Cédula (o el número de pasaporte de quien no tiene cédula colombiana, #A141: ver `Tipo Documento`)
- Nombre
- Correo corporativo
- Empresa (Cumandes, Equitel, Ingenergía, LAP)
- Sede
- Centro de costo (el código de RR. HH., p. ej. `20101` o `2040305`: **no** es el de «CDS vs UDEN»)
- Aprobadores asignados (quiénes le aprueban las solicitudes)
- PIN (automático — no se edita a mano)
- `Unidad de negocio` (#A133, al final): la unidad a la que **pertenece** la persona, escrita como en «CDS vs UDEN» (p. ej. `POTENCIA (GDM - P&M)`). El formulario la toma para el primer pasajero y decide con ella si un centro de costos es de otra unidad. Vacía = el formulario le pregunta a la persona la primera vez que es el primer pasajero y la guarda aquí (nunca cambia una escrita). La llena también el **menú 17**. Se ve y se corrige en **Gestionar Usuarios** (pestaña Usuarios, o Ed. Masiva para varias personas) o en el panel móvil, eligiéndola de la lista (#A135); a mano también se puede, escribiéndola igual que en «CDS vs UDEN» (el menú 17 avisa si alguna está mal escrita).

- `Nivel` (#A138, al final): `OPERATIVO` o `DIRECTIVO` (directivo = gerente, director o jefe de unidad), como en el formato del informe de logros. Separa las horas de cada nivel en la medición del uso. Lo propone el **menú 19** y se cambia en **Gestionar Usuarios** (campo *Nivel*, filtro «Sin nivel» y Ed. Masiva). Vacío = la persona sale «sin nivel» en la medición.

- `Tipo Documento` (#A141, al final; la crea el portal la primera vez): `PASAPORTE` si la persona no tiene cédula colombiana y se registró con su pasaporte; vacía = cédula. Con pasaporte, la primera columna (la de la cédula) **es** el número de pasaporte, con letras y números: aprobadores, PIN y todo lo demás funcionan igual. Se cambia en **Gestionar Usuarios** (campo *Tipo de documento*), no a mano.
- `Numero Pasaporte` (#A141, al final, opcional): el número de pasaporte de quien sí tiene cédula, para que el área de compras no tenga que pedirlo en cada viaje internacional. Lo escribe la persona la primera vez en el formulario de un viaje internacional (nunca reemplaza uno guardado) o el administrador en **Gestionar Usuarios**. Solo lo ven los administradores, en el detalle de la solicitud.

**Tip:** puedes convertir esta hoja a una **tabla de Google Sheets** (menú Formato → Convertir a tabla) para tener filtros por columna, formato bonito, y poder referenciar columnas por nombre en otras fórmulas. No afecta el portal.

**Lo que NO debes hacer:**
- Editar la columna PIN a mano (borraría el PIN del usuario)
- Cambiar el orden de columnas
- Escribir directamente en las columnas "Correos Aprobadores (auto)" o "Nombres Aprobadores (auto)" — esas se llenan solas con base en las cédulas de la columna G

**Lo que SÍ puedes hacer, pero es mejor desde el sidebar** (ver más abajo):
- Agregar usuarios nuevos
- Cambiar aprobadores
- Corregir empresa/sede/centro de costo
- Borrar PINs viejos

### CDS vs UDEN

Catálogo de centros de costo con su descripción y la unidad de negocio a la que pertenecen. El portal lo usa para mostrar el nombre del centro de costo cuando alguien selecciona un código.

**Lo que SÍ puedes hacer:** agregar nuevos centros de costo al final.

**Lo que NO debes hacer:** cambiar las columnas.

### CIUDADES DEL MUNDO

Listado de ciudades con país. Se usa para el autocompletar de origen/destino en el portal, y para detectar si un viaje es internacional.

**Lo que SÍ puedes hacer:** agregar ciudades nuevas al final. Columna A = país, Columna B = ciudad.

**Lo que NO debes hacer:** cambiar el nombre de las columnas.

### MISC

Hoja con dos catálogos pequeños y dos tablas:
- Tarjetas de crédito disponibles (las que aparecen en el dropdown cuando registras una reserva)
- Sedes (para el formulario de nueva solicitud)
- Accesos al dashboard de costos: quién puede verlo y de qué unidad de negocio (ver abajo)
- A quién llama el viajero cuando ya pasó el plazo para cambiar su viaje (ver abajo)
- Quién aprueba los viajes que otras unidades le cargan a cada unidad (ver abajo)

**Lo que SÍ puedes hacer:** agregar sedes o tarjetas nuevas al final.

#### Accesos al dashboard de costos

Dos columnas normales con los encabezados `DASHBOARD COSTOS · CORREO` y `DASHBOARD COSTOS · UNIDAD DE NEGOCIO` en la **fila 1**, que crea el menú 9 para no tener que escribirlos a mano. Los datos van debajo.

- **Analistas y superadmins** ven todas las unidades sin estar en la tabla.
- **Cada fila da acceso a una persona a una unidad:** el correo con el que entra al portal y la unidad de negocio escrita igual que en las solicitudes. El menú 9 muestra la lista de unidades válidas. Para varias unidades, una fila por unidad; `TODAS` da acceso a todas.
- **`COMPLETO` en vez de la unidad: todo el dashboard, solo para mirar** (desde el 28-oct-2026; hoy, Juan Camilo Pineda). Esa persona lo ve como un administrador: todas las unidades, la variación, los cambios de viaje, el comparador de precios y la proyección. No excluye viajes del ahorro ni cambia la configuración, y en la plataforma sigue siendo solicitante. No se le pone a un analista (a Laura le mostraría la variación y el comparador): el menú 9 avisa si pasa.
- **Quien no esté en la tabla no puede entrar al dashboard**, aunque sea aprobador.
- **La vista "Variación cotizado vs facturado" y el comparador de precios** los ven Yurani Prieto, Diego Caballero y David Sánchez (regla fija en el código) y quien tenga `COMPLETO`. Con `TODAS` no se ven. Excluir un viaje del ahorro, solo ellos tres. Se comprueba con **Equitel Viajes → 10. Ver administradores y permisos especiales**.
- La tabla se crea y se revisa con **Equitel Viajes → 9. Accesos al dashboard de costos**. La primera vez escribe solo los dos encabezados, al final de MISC y dejando una columna libre. Cada vez que se usa muestra quién ve qué y las unidades válidas, y avisa de errores: correo no registrado en USUARIOS, unidad mal escrita, filas repetidas o incompletas.
- Los cambios aplican la próxima vez que la persona abra el dashboard. No hay que desplegar nada.

**Lo que NO debes hacer:** cambiar los encabezados de esas dos columnas ni escribir las unidades a mano sin revisarlas con el menú 9 (una unidad mal escrita no muestra datos).

#### Contactos para cambios de viaje (#A106)

Tres columnas con los encabezados `CONTACTO CAMBIOS · CORREO`, `CONTACTO CAMBIOS · NOMBRE` y `CONTACTO CAMBIOS · CARGO` en la **fila 1**. Las crea **Equitel Viajes → 16. Contactos para cambios de viaje**, al final de MISC y dejando una columna libre, con Laura Molina (área de compras) y Diego Caballero (director de compras) debajo.

- **Una fila por persona, en el orden en que se llama:** la primera y, si no responde, la siguiente. Se muestran máximo 3.
- **El nombre y el cargo** son los que ve el viajero. **El correo** es con el que la persona está en USUARIOS: de ahí se toma su celular (columna *Celular*). Si alguien no tiene celular válido, se muestra su correo.
- **Solo se muestra cuando ya no se puede pedir el cambio en el portal** (pasó el plazo) y es urgente. Antes, el portal pide que todo se haga por la plataforma.
- **Si alguien cambia de rol**, se cambia su fila. Si cambia el celular, se corrige en USUARIOS (sidebar o panel móvil). La app lo muestra en unos 10 minutos, o de inmediato al volver a correr el menú 16.
- Sin la tabla, el portal muestra el correo del área de compras, como antes.

#### Responsables de cada unidad (#A133)

Dos columnas con los encabezados `RESPONSABLE UNIDAD · UNIDAD DE NEGOCIO` y `RESPONSABLE UNIDAD · CORREO` en la **fila 1**. Las crea **Equitel Viajes → 18. Responsables de cada unidad**, al final de MISC y dejando una columna libre, con los líderes que ya ven una unidad en la tabla de accesos al dashboard de costos (no `TODAS` ni `COMPLETO`).

- **Una fila por persona:** la unidad escrita como en «CDS vs UDEN» y el correo con el que la persona está en USUARIOS. Si una unidad tiene varias personas, aprueba cualquiera de ellas.
- **Para qué sirve:** cuando un viajero de otra unidad carga su viaje a un centro de costos de esta unidad, la solicitud le pide el voto a su responsable, además del aprobador de siempre.
- **Una unidad sin filas no recibe viajes de otras unidades:** sus centros de costos no aparecen en el formulario para los viajeros de otras unidades.
- El formulario lee la tabla cada vez que se abre: un cambio se ve de inmediato. Las solicitudes ya creadas conservan a quién se le pidió el voto.
- **Se cambia desde la pestaña «Unidades» de Gestionar Usuarios o del panel móvil** (#A135), con sugerencias de quién más ha aprobado los viajes de cada unidad. Solo Yurani Prieto y David Sánchez pueden cambiarla desde ahí; los demás administradores la ven. Cada cambio queda en la hoja oculta `CAMBIOS RESPONSABLES`.

### REGLAS_COAPROBADOR

Define reglas especiales de co-aprobación. Por ejemplo: "si alguien internacional tiene a Juan Pérez como aprobador, también debe aprobarlo María García". Útil para viajes internacionales que requieren doble aprobación.

**Lo que SÍ puedes hacer:** agregar reglas nuevas con la misma estructura.

### INTEGRANTES_OLD

La antigua hoja de usuarios, antes de la migración a USUARIOS. Está ahí como respaldo histórico.

**Lo que NO debes hacer:** borrarla todavía. Déjala al menos 1-2 meses más por si acaso.

### COMPARATIVO PRECIOS y COMPARATIVO ESTADO (ocultas)

Las crea y las escribe el **rastreo de precios** (#A84), un proyecto de Apps Script aparte que
compara lo cotizado con el precio de Google Flights durante el estudio de dos semanas. Una
fila por búsqueda, y el estado del rastreo. Desde #A86 cada búsqueda trae la ida y el regreso
por separado; la columna `TRAMOS` guarda los vuelos de cada tramo (texto en formato JSON, para
el dashboard). Desde #A95 cada búsqueda guarda también la tarifa del viaje (`TARIFA`) y las
maletas de mano pedidas a Google (`MALETA DE MANO`: 0 en TIPO 1, una por pasajero en TIPO 2 y 3),
para comparar con la misma tarifa. El dashboard de costos las lee en la sección
*Comparador de precios* (solo Yurani, Diego y David).

Están ocultas (menú **Ver → Hojas ocultas** para verlas) y avisan si alguien intenta editarlas.
**No las edites ni las borres mientras el estudio esté activo.** Al terminar se pueden borrar:
nada de la plataforma depende de ellas.

### CONSTANCIA AVISOS

La crea la app (#A100) la primera vez que alguien toca **«Entendido»** en la ventana que explica cómo funcionan ahora las solicitudes (se muestra a cada solicitante, sin fecha de fin, hasta que lo acepta). Una fila por persona y aviso: `FECHA`, `CORREO` y `AVISO`. Es la constancia de que cada uno lo leyó. No la edites; si se borra una fila, a esa persona le vuelve a salir la ventana.

Desde el 20-oct también guarda, con el aviso `cambios-de-viaje-2026-10` (#A103), quién leyó la explicación de «Cambiar mi viaje», que sale la primera vez que el viajero toca el botón de cambio.

### MEDICION TAREAS, REGISTRO USO y REGISTRO PROCESOS (#A138)

La **medición del uso** (desde el 30-nov-2026) deja tres hojas. Las crea el **menú 19** (y el sistema, la primera vez que las necesita):

- **MEDICION TAREAS** (visible): el catálogo. Una fila por tarea (crear una solicitud, cargar opciones, aprobar…) con su rol, dónde se hace y los **minutos de antes** de la plataforma: el número, la fuente (`CRONOMETRADO` sobre 10 casos o más, `DECLARADO` por la persona, `ESTIMADO` o `SIN DATO`) y de dónde salen (quién, con su rol, y la fecha). También los minutos que la tarea sigue tomando fuera de la plataforma (Aviatur, la aerolínea). **Esta sí se edita:** cuando alguien cronometre una tarea, se escribe aquí. Una tarea sin minutos de antes no da horas liberadas (sale vacía a propósito). No borres ni cambies la columna `TAREA`.
- **REGISTRO USO** (oculta): una fila por envío de la app o del dashboard de costos: fecha, correo, nivel, rol, tipo, tarea, solicitud, **segundos activos** y veces (descargas o datos que el formulario no dejó pasar). Solo cuenta con la pestaña a la vista y actividad en el último minuto, y a nadie hasta que toca «Entendido» en el aviso de medición (constancia en CONSTANCIA AVISOS, aviso `medicion-uso-2026-12`). **No editar.**
- **REGISTRO PROCESOS** (oculta): una fila por corrida de cada activador que hizo algo o falló: recordatorios, aprobaciones por la política, respaldo diario y limpieza semanal, con los casos, los segundos y los errores. **No editar.**

### CAMBIOS RESPONSABLES (oculta)

La crea el sistema la primera vez que alguien cambia los responsables de una unidad desde la pestaña «Unidades» (#A135): una fila por cambio con la fecha, quién lo hizo, la unidad, los correos de antes y los de ahora. Es la constancia de quién dio el poder de aprobar. **No editar.**

### INFORMES ENVIADOS

La crea el sistema (#A101) la primera vez que envía el informe mensual de cumplimiento de la política. Está oculta. Una fila por informe enviado: `FECHA`, `INFORME`, `MES`, `PARA` y `COPIA`. Sirve de constancia y evita que el informe de un mes salga dos veces. No la edites; si se borra la fila de un mes, ese informe se vuelve a enviar en la siguiente pasada del mismo mes.

### Hojas con `_OLD_` en el nombre

Son respaldos de reorganizaciones anteriores de la hoja principal. **Déjalas quietas** hasta que hayas confirmado que la versión activa funciona bien (usualmente 1-2 semanas) y luego puedes borrarlas.

---

## El menú Equitel Viajes (la barra de herramientas)

Arriba del sheet, al lado de los menús estándar (Archivo, Editar, Ver…), aparece un menú llamado **Equitel Viajes**. Este es tu centro de control.

### Gestionar Usuarios (Sidebar)

Abre un panel lateral a la derecha con **6 pestañas**. Esta es la herramienta principal para manejar la lista de empleados sin tener que tocar la hoja directamente.

#### Pestaña "Usuarios"

**Para qué sirve:** ver, crear, editar o eliminar usuarios.

**Botones y qué hacen:**
- **Buscar** (arriba): escribe un nombre, cédula, correo o unidad de negocio y filtra en tiempo real. Debajo de cada persona sale su unidad (o «Sin unidad de negocio»).
- **+ Nuevo** (botón rojo): abre el formulario para crear un usuario nuevo.
- **Click en un usuario de la lista**: abre el formulario con sus datos para editar.
- **Eliminar** (solo cuando estás editando): borra al usuario.
- **Borrar PIN** (solo cuando estás editando): borra el PIN del usuario para forzarle a generar uno nuevo en su próximo login.
- **Cancelar / Guardar**: descartar o guardar los cambios.

**Tipo de documento y número de pasaporte** (#A141): *Cédula de ciudadanía* o *Pasaporte (no tiene cédula colombiana)*. Con pasaporte, el campo de la cédula se llama «Número de pasaporte» y acepta letras (de 5 a 20 letras y números). Quien tiene cédula puede tener además su **número de pasaporte** (opcional); al editar, solo se guarda si lo tocas.

**Otra nacionalidad** (#A142): quien viaja a veces con el pasaporte de otro país tiene **una fila aparte** con *Pasaporte*, el nombre
como sale en ese pasaporte y la nacionalidad entre paréntesis («ANA KREMER (ESTADOS UNIDOS)»), y **el mismo correo** de su fila de
siempre. El panel lo permite solo si una de las dos filas es un pasaporte, y lo avisa. Las notificaciones llegan a ese correo, y el PIN
es el de la primera fila. En «Duplicados» estas filas no aparecen.

**Unidad de negocio** (#A135): la lista tiene las unidades de «CDS vs UDEN». Al editar, solo se guarda si la cambias: si la que estaba escrita en la hoja no es una de la lista, el formulario lo avisa en rojo para que elijas la correcta. «— Sin unidad —» la borra (el portal se la preguntará a la persona la primera vez que sea primer pasajero).

**Cómo agregar aprobadores a un usuario:**
1. Edita el usuario
2. En el campo "Aprobadores" escribe el nombre o cédula del aprobador
3. Te aparece una lista — los que ya son aprobadores de alguien tienen un chip azul "aprobador" al lado, pero el listado incluye **a todos los usuarios**, no solo a los que ya aprueban a alguien
4. Haz click en la persona que quieres → se agrega como chip amarillo arriba
5. Puedes agregar varios
6. Para quitar uno, click en la "×" de su chip
7. **Guardar**

**Caso especial: el usuario es su propio aprobador (autoaprobador)**

Cuando llega un directivo nuevo que aprueba sus propias solicitudes (CEO, CDS, gerente), no tienes que crearlo primero y luego volver a buscarlo en el picker. El formulario tiene un **checkbox "Esta persona es su propio aprobador"** arriba de la sección de aprobadores:

1. Marca el checkbox → el picker se oculta y aparece un mensaje azul confirmando la acción
2. Llena el resto del formulario normalmente y **Guardar**
3. El sistema escribe la cédula, correo y nombre del propio usuario en las columnas G, H e I de USUARIOS

Si abres a un usuario que ya estaba registrado como autoaprobador, el checkbox aparece pre-marcado automáticamente.

**Detector de duplicados al crear / editar**

Mientras escribes cédula, correo o nombre, el formulario busca en tiempo real si ya existe alguien con esos datos:

- 🔴 **Cédula o correo ya registrado** → aparece un badge rojo con el nombre del usuario existente. El botón **Guardar** se bloquea — no puedes crear duplicados con la misma cédula/correo. El badge incluye un botón **"→ Ver / editar este usuario"** que abre directamente al duplicado para corregir su información en lugar de crear uno nuevo.
- 🟡 **Nombre ya registrado** → badge ámbar de advertencia, pero **no bloquea** el guardado (homónimos legítimos son posibles, ej: "JUAN PÉREZ" en sedes distintas).

**Sugerencias del Maestro RH al escribir el nombre**

El campo "Nombre" autocompleta con empleados del Maestro RH (la fuente externa de RRHH), pero excluye automáticamente a quienes ya están en USUARIOS. Así, las sugerencias solo muestran personas que aún no han sido registradas — útil para crear usuarios nuevos sin volver a registrar a alguien que ya existe.

**Confirmación visual tras crear**

Después de guardar un usuario nuevo, el listado se refresca solo, hace scroll hasta la fila del nuevo usuario y la resalta con un fondo amarillo durante 3 segundos. Te indica visualmente que quedó registrado y puedes verlo en su lugar.

#### Pestaña "Unidades"

**Para qué sirve (#A135):** ver y cambiar quién responde por cada unidad de negocio: la persona que aprueba, además del aprobador de siempre, los viajes que alguien de otra unidad le carga a un centro de costos de esa unidad (#A133).

- Cada unidad muestra a sus responsables (o, en rojo, «Sin responsable: no recibe viajes de otras unidades»), cuántos viajes tuvo en los últimos 6 meses, **quién más aprobó esos viajes** y el último cambio (cuándo y quién).
- **Cambiar** abre la unidad: quitas a alguien con la «×», agregas a una de las personas sugeridas (las que más aprobaron sus viajes como aprobador de área en 6 meses, sin contar cambios de viaje ni viajes cargados desde otra unidad) o buscas a cualquier persona de USUARIOS. Hasta 5 por unidad; con varios, basta el voto de uno.
- **Guardar** pide confirmación. Cuenta desde la siguiente solicitud; las que ya existen conservan a quien se le pidió el voto. Dejar una unidad sin nadie hace que sus centros de costos ya no se ofrezcan a viajeros de otras unidades.
- **Solo Yurani Prieto y David Sánchez pueden cambiarlos** (da poder de aprobar; la lista está en el código, como saltar la aprobación). Los demás administradores ven la pestaña sin el botón «Cambiar».
- Se guarda en la tabla `RESPONSABLE UNIDAD` de MISC (solo esas dos columnas; lo demás de MISC no se toca) y cada cambio queda en la hoja oculta `CAMBIOS RESPONSABLES`.

#### Pestaña "Anomalías"

**Para qué sirve:** diagnóstico rápido de problemas en la hoja USUARIOS.

Hace click en **Recargar** y te muestra en rojo/amarillo:
- **Aprobadores huérfanos** 🚨 — un usuario tiene como aprobador a alguien cuya cédula no está en USUARIOS. Esto impide que le lleguen los correos de aprobación.
- **Sin aprobador** ⚠️ — usuarios que no tienen a nadie asignado como aprobador. Sus solicitudes no pueden avanzar.
- **Correo no corporativo** 📧 — usuarios con un correo que no es @equitel.com.co. No los bloquea, pero conviene actualizarlos.

**Click en cualquier fila** → te lleva directo a editar ese usuario en la pestaña Usuarios.

Si el badge al lado de "Anomalías" muestra un número rojo (ej: "3"), son problemas que debes atender.

#### Pestaña "Reemplazar"

**Para qué sirve:** cambiar a un aprobador por otro en todos los usuarios que lo tienen asignado. Útil cuando alguien sale de la empresa.

**Cómo usarlo:**
1. En "Aprobador a reemplazar (viejo)" busca a la persona que sale
2. En "Aprobador nuevo" busca a quien va a reemplazarla
3. **Vista previa** → te dice cuántos usuarios serán afectados y te muestra la lista
4. Si todo se ve bien → **Confirmar reemplazo**

**Seguro porque:** solo cambia la columna de aprobadores (col G). No borra a nadie ni toca PINs.

#### Pestaña "Ed. Masiva"

**Para qué sirve:** cambios masivos a varios usuarios al mismo tiempo (ej: asignarle a 50 personas el mismo aprobador de una sola vez).

**Cómo usarlo:**

**Paso 1 — Seleccionar usuarios:**
- Escoge un filtro: "Sin aprob." (los que no tienen aprobador asignado), "Por aprob." (busca por aprobador específico), "Búsqueda" (por nombre/cédula/correo/unidad) o "Sin unidad" (sin unidad de negocio, o con una que no está en «CDS vs UDEN»; #A135)
- Marca los checkboxes de los usuarios que quieres cambiar (o usa "Todos" / "Ninguno")
- **Siguiente →**

**Paso 2 — Qué cambiar:**
- Escoge la acción del dropdown:
  - *Asignar aprobador(es)* — reemplaza los aprobadores actuales por los que selecciones
  - *Agregar aprobador* — suma un aprobador sin borrar los que ya tenían
  - *Cambiar empresa / sede / centro de costo*
  - *Cambiar unidad de negocio* (#A135): la elige de la lista de «CDS vs UDEN»
- Completa el valor nuevo
- **Aplicar cambios**

**Advertencia:** los cambios masivos no se pueden deshacer automáticamente. Usa este tab con calma y siempre revisa a quiénes vas a afectar antes de confirmar.

#### Pestaña "Duplicados"

**Para qué sirve:** detectar y limpiar filas repetidas en USUARIOS.

**Cómo usarlo:**
1. **Escanear duplicados** → busca filas con cédula, correo o nombre repetido
2. Cada grupo muestra las filas duplicadas lado a lado con toda su información (datos + si tiene PIN configurado)
3. Compara y decide cuál dejar. La que quieres borrar → botón **Eliminar**.
4. Si la que borras tenía un PIN, el sistema te advierte primero.

**Orden recomendado:**
- Primero elimina los duplicados por **cédula** (los más graves — rompen lookups)
- Luego los de **correo** (el PIN siempre se lee de la primera fila, las demás quedan huérfanas)
- Los de **nombre** son informativos — no siempre son errores, a veces son dos personas distintas con el mismo nombre

---

### Reorganizar Base Principal (Sidebar)

**⚠️ ADVERTENCIA IMPORTANTE:** Esta es una herramienta avanzada. Úsala solo si realmente necesitas cambiar el orden de las columnas de la hoja principal. Si no sabes qué hace o por qué la necesitarías, **no la abras**. Déjala quieta.

**Para qué sirve (si es necesario):** permite al admin reorganizar el orden de las 75 columnas de "Nueva Base Solicitudes" sin romper el portal. El proceso es un workflow de 6 pasos que:
1. Crea una hoja paralela con los headers canónicos
2. Te deja reorganizar las columnas a mano
3. Verifica que no falten columnas
4. Migra todos los datos (con validaciones, colores, formatos)
5. Te permite comparar fila por fila
6. Hace el "switch" final: renombra la hoja vieja a `_OLD_<fecha>` y activa la nueva

**Incluye también** una sección para:
- Crear respaldo completo del archivo antes de hacer cambios
- Ocultar/mostrar columnas (sin afectar el portal)

**Sugerencia:** si alguna vez quieres usarla, léete primero la guía detallada en `docs/guia-reorganizar-base.md` antes.

---

## 📱 Gestionar usuarios desde el celular (panel móvil)

Cuando llega alguien nuevo y necesita acceso inmediato al portal, o hay que corregir a alguien, y tú no estás frente al computador, **no hace falta abrir el Google Sheets**. Desde el 25-nov-2026 (#A135) el panel móvil es **la misma Gestión de Usuarios del sidebar**, con letra y botones para el celular: todo lo que se hace en el sidebar se hace también aquí.

### ¿Cómo accedes?

Abre este enlace desde el navegador de tu teléfono (Safari o Chrome):

```
https://script.google.com/a/macros/equitel.com.co/s/AKfycbymPQQO0C8Xf089bjAVIciWNbsr9DmS50odghFp7t_nh5ZqHGFe7HisbaFF-TqMPxPwwQ/exec?action=admin
```

Usa este enlace, con `/a/macros/equitel.com.co/`: si el celular tiene varias cuentas de Google abiertas, la versión
corta (sin el dominio) muestra *"No se pudo abrir el archivo"* (#A53, #A91).

**Recomendación:** guárdalo como atajo en la pantalla de inicio de tu celular para abrirlo de un solo toque como si fuera una app:
- **iPhone** (Safari): botón compartir → "Añadir a pantalla de inicio"
- **Android** (Chrome): menú ⋮ → "Añadir a pantalla de inicio"

### ¿Cómo entras?

La primera vez te pide:
- Tu correo de administrador.
- El PIN de 8 dígitos (el mismo que usas en el portal normal con el botón negro "Administrador", o tu PIN personal si tienes fila propia en USUARIOS).

Una vez que entras, el teléfono recuerda tu sesión. No tienes que volver a meter el PIN cada vez. Si cambias de celular, borras datos del navegador o tocas **Cerrar sesión** (arriba a la derecha), sí hay que volver a ingresar.

### ¿Qué puedes hacer?

**Lo principal, crear usuarios:** al entrar se abre directamente el formulario «Nuevo usuario» (cédula, nombre, fecha de nacimiento, celular, correo, empresa, sede, centro de costo, **unidad de negocio** y aprobadores), con el autoaprobador, el detector de duplicados y las sugerencias del Maestro RH. **Cancelar** lleva a la lista.

**Y todo lo demás, en las mismas pestañas del sidebar** (ver [Gestionar Usuarios](#gestionar-usuarios-sidebar)):
- **Usuarios:** buscar, editar (también la unidad de negocio), eliminar, borrar el PIN o limpiar el pasaporte. La fecha de nacimiento y el celular de una persona se cargan al abrirla («Cargando...» un momento).
- **Unidades:** quién responde por cada unidad y, para Yurani y David, cambiarlo con las sugerencias.
- **Anomalías, Reemplazar** (incluida «Reevaluar solicitudes pendientes»), **Ed. Masiva** y **Duplicados**.

### ¿Es seguro?

Sí. Aunque el enlace sea público, **sin el PIN nadie puede hacer nada**. Además:
- Solo correos que están en la lista `ANALYST_EMAILS` (los administradores autorizados) pueden usar el módulo. El resto verá la pantalla de login pero su PIN siempre fallará.
- Después de 5 intentos fallidos, el sistema bloquea **a ese correo específico** por 15 minutos (no afecta a los demás administradores).
- Si el login falla por red y no por PIN, el sistema lo detecta y **no** consume intentos del rate-limit.
- Cada acción (cargar datos, crear, editar, cambiar responsables…) re-verifica que tu sesión siga siendo válida y que seas administrador. Si te quitaron de la lista de administradores mientras estabas logueado, la siguiente acción te saca automáticamente.
- El servidor solo deja hacer desde el celular lo que hace el sidebar (nada más), y la lista de usuarios llega sin fechas de nacimiento ni celulares: los de cada persona se piden al abrirla.
- Cambiar los responsables de una unidad sigue reservado a Yurani y David también desde el celular: el servidor lo decide con el correo con el que entraste.

### ¿Afecta a las demás personas mientras yo lo uso?

**No.** Los aprobadores pueden seguir aprobando desde sus correos, los solicitantes pueden seguir creando solicitudes, los usuarios nuevos pueden seguir generando su PIN por primera vez — todo al mismo tiempo que tú creas un usuario desde el celular, sin conflictos.

La única vez que algo espera es si otro admin está creando otro usuario (o cambiando responsables) al mismo segundo desde el sidebar del Sheets. En ese caso, tu cambio espera 2-3 segundos al otro admin y luego procede. Nada grave.

---

**Columnas al final que agrega el sistema (2-oct-2026):**
- `AEROLINEA` y `CANAL DE COMPRA` (#A82): con qué aerolínea y por qué canal (*Aviatur*, *Directo* u *Otra agencia*) se compró. Las llenan "Confirmar costos" y "Registrar reserva".
- `AEROLINEA REGRESO` (#A85, 7-oct-2026): la aerolínea del regreso **solo si es distinta** de la de ida (por ejemplo, `AEROLINEA` = LATAM y `AEROLINEA REGRESO` = Avianca). Vacía = la misma aerolínea o viaje solo de ida.
- `AVISO FACTURAS OMITIDO` (#A83): quién omitió el aviso de facturas incompletas y cuándo. Borrar la celda vuelve a mostrar el aviso en el panel.
- `HOTEL RESERVADO` y `CANAL DE COMPRA HOTEL` (#A94, 8-oct-2026): el hotel que reservó el área de compras (en mayúsculas y sin tildes) y su canal (*Aviatur*, *Directo* u *Otra agencia*). *No se reservó* = al final no hubo hotel. `NOMBRE HOTEL` sigue siendo el que pidió el viajero. Las llena "Registrar reserva".

- `TARIFA RECOMENDADA`, `TARIFA NOMBRE` y `TARIFA JUSTIFICACION` (#A95, 8-oct-2026): la tarifa que recomienda el manual COM-P-02 por las noches del viaje (`TIPO 1`, `TIPO 2` o `TIPO 3`, la calcula el sistema), su nombre en la aerolínea (por ejemplo, *Classic*) y, si se compró otra, el motivo. La tarifa comprada sigue en `TIPO DE COMPRA DE TKT`, que ahora llenan "Confirmar costos" y "Registrar reserva". Ver [manual-com-p-02.md](manual-com-p-02.md).
- `VALOR COMPRA TIQUETES` y `VALOR COMPRA HOTEL` (#A102, 14-oct-2026): lo que se pagó al comprar, en pesos. Opcionales: los llena "Registrar reserva" (o "Corregir reserva") si el área de compras los tiene. Vacías = no se registró. Mientras llega la factura, el dashboard de costos usa este valor en vez de lo cotizado. No confundir con `VALOR PAGADO A AEROLINEA Y/O HOTEL`, que es el valor de la factura 1.
- `MALETA DE BODEGA` (#A95, 8-oct-2026): lo que marcó el viajero en el formulario (*¿Lleva maleta de bodega?*): `SI` o `NO`. Vacía = la solicitud es anterior y no se preguntó. Solo vuelos.
- `JUSTIFICACION ANTICIPACION` (#A100, 14-oct-2026): por qué la solicitud se pidió con menos anticipación de la que pide la política (8 días nacional, 30 internacional). La escribe el solicitante; la lee el CFO antes de decidir.
- `APROBACION CFO ANTICIPACION` (#A100): la decisión sobre esa solicitud: `Sí_correo_fecha` (aprobada), `No_correo_fecha` (rechazada) o `Vencida_sistema_fecha` (nadie la aprobó en 7 días o antes del viaje). Vacía = no la necesitó.
- `REQUIERE APROB TARIFA` (#A100): `SI` cuando la tarifa confirmada es superior a la del manual; entonces la aprobación pide el voto del CFO (el mismo de `APROBADO PRESUPUESTO`). La marca el sistema al confirmar costos.
- `GRUPO MULTIDESTINO` (#A100): llave que enlaza los tramos de un mismo viaje multidestino (`MD-…`). Si un tramo no cumple la anticipación, todos esperan la misma aprobación del CFO.
- `CAMBIO PEDIDO (JSON)` (#A103): en una solicitud de cambio pedida con «Cambiar mi viaje», lo de antes y lo de ahora, si el tiquete ya estaba comprado, lo que costó el viaje original y la compra de la original. La escribe el sistema: **no editar**. Si está llena y dice `"comprado":true`, la solicitud lleva solo el costo del cambio.
- `PENALIDAD CAMBIO` (#A103): de lo que costó un cambio, cuánto es penalidad y cargos (pesos). La escribe el área de compras al confirmar el costo del cambio.
- `REEMPLAZADA POR` (#A103): en la solicitud original, el ID del cambio que la reemplazó («Cambiada»). La original comprada no se anula: su tiquete se pagó y su costo sigue contando.
- `SOPORTE COSTO (JSON)` (#A128): cada confirmación de costos, con cuándo, quién, cuánto y los soportes que adjuntó el área de compras (los archivos `SoporteCosto_…` de la carpeta de la solicitud). La escribe el sistema: **no editar**. Si se confirmó más de una vez, la última es la que ven el aprobador y el viajero.
- `DESGLOSE F1 IVA`, `DESGLOSE F1 TASAS E IMPUESTOS`, `DESGLOSE F1 CARGO AVIATUR` y `DESGLOSE F1 IVA CARGO AVIATUR`, y lo mismo de la
  F2 a la F6 (#A143, se crean la primera vez que se usan): de qué está hecha cada factura registrada con «Validar valores». El valor
  (`VALOR PAGADO A AEROLINEA Y/O HOTEL` / `VALOR FACTURA n`) es la tarifa de la aerolínea o el valor del hotel; la columna de siempre
  (`VALOR PAGADO A AVIATUR Y/O IVA` / `IVA FACTURA n`) es la suma de estas cuatro: el IVA, la tasa aeroportuaria y otros impuestos, el
  cargo de Aviatur y su IVA. Así total = valor + la columna de siempre, como en lo escrito antes. Las facturas escritas a mano antes del
  9-dic-2026 no tienen desglose.
- `LECTURA FACTURAS (JSON)` (#A143): cada factura registrada con «Validar valores»: en qué espacio quedó, el PDF, quién y cuándo, lo que
  leyó la plataforma y lo que se guardó (y si el área de compras lo corrigió). La escribe el sistema: **no editar**.
- `DECLARACION SIN OT` (#A139): la solicitud se creó sin orden de trabajo y quien la creó confirmó que el viaje no se le cobra a ningún cliente (`SI · correo · fecha`). Vacía = trae OT, o se creó antes de que el formulario lo preguntara. La escribe el sistema: **no editar**.
- `CIUDAD REGRESO` (#A134): la ciudad a la que llega el vuelo de regreso cuando no es el origen (se pide con «Cambiar mi viaje» → *Regreso a otra ciudad*). Vacía = regresa al origen. La escribe el sistema: **no editar**.
- `UNIDAD DEL VIAJERO` (#A133): la unidad a la que pertenece el primer pasajero. Si es distinta de `UNIDAD DE NEGOCIO` (la que paga, la dueña del centro de costos), el viaje se cargó a otra unidad. La escribe el sistema.
- `APROBADOR OTRA UNIDAD` y `APROBADO OTRA UNIDAD` (#A133): a quién se le pidió el voto por la unidad del centro de costos (correos) y su decisión (`Sí_correo_fecha` / `No_correo_fecha`). Vacías = no hacía falta. Las escribe el sistema: **no editar**.
- Estado `PENDIENTE_APROBACION_POLITICA` (#A100): la solicitud espera la aprobación del CFO por la política de anticipación; el área de compras no la ve hasta que se apruebe.

Todas las crea el menú *12. Columnas de compra y resumen de facturas* (o el sistema, la primera vez que las necesita). Las tres de #A133 las crea el sistema con la primera solicitud que las necesita.

### 12. Columnas de compra y resumen de facturas

Crea al final de la hoja las columnas `AEROLINEA`, `CANAL DE COMPRA`, `AEROLINEA REGRESO`, `HOTEL RESERVADO`, `CANAL DE COMPRA HOTEL`, `TARIFA RECOMENDADA`, `TARIFA NOMBRE`, `TARIFA JUSTIFICACION`, `MALETA DE BODEGA`, `VALOR COMPRA TIQUETES`, `VALOR COMPRA HOTEL`, `JUSTIFICACION ANTICIPACION`, `APROBACION CFO ANTICIPACION`, `REQUIERE APROB TARIFA`, `GRUPO MULTIDESTINO`, `CAMBIO PEDIDO (JSON)`, `PENALIDAD CAMBIO`, `REEMPLAZADA POR`, `SOPORTE COSTO (JSON)`, `DECLARACION SIN OT` y `AVISO FACTURAS OMITIDO` si aún no existen, y muestra cuántas solicitudes `RESERVADO` hay en cada lista:
- **listas para cerrar:** viaje terminado, facturas que suman lo cotizado o más (diferencias menores a $1.000 son redondeo) y un PDF subido por cada factura escrita
- **facturas por revisar:** les faltan facturas o PDF, a partir del día 7 después del viaje
- avisos omitidos y solicitudes en espera

**No cierra nada.** Las dos listas aparecen en el panel del analista, que es donde se cierran (ver la guía de administrador, 5.5).

### 13. Aprobaciones por política: activar resumen cada 2 h

El disparador `procesarAprobacionesPolitica` (#A100) deniega cada 2 horas las solicitudes fuera de plazo que vencieron. Solo en horario laboral (lunes a viernes de 7:00 a 17:00, sábados de 8:00 a 12:00), además le manda al CFO el resumen de las que esperan su aprobación.

Este proyecto no tiene permiso para crear activadores desde el código, así que **el activador se crea a mano**, igual que los recordatorios. El menú muestra estos pasos:

1. En el editor de Apps Script, abre **Activadores** (el reloj del menú de la izquierda) → **+ Agregar activador**.
2. Función: `procesarAprobacionesPolitica` · Implementación: Principal · Fuente del evento: Según tiempo · Tipo: Temporizador por horas · Intervalo: Cada 2 horas.
3. Guardar.

**Créalo con la misma cuenta de los demás activadores**: los correos salen desde la cuenta que lo crea. Crea uno solo: dos activadores mandarían el resumen dos veces.

### 14. Aprobaciones por política: ver pendientes

Solo lectura. Muestra:

- si las reglas están encendidas;
- quién aprueba (se cambia en la configuración del dashboard de costos, `budgetApproverEmail` / `budgetApproverName`);
- cuántas personas leyeron el aviso;
- la lista de solicitudes en espera, con su fecha de vencimiento.

Si el proyecto no puede consultar los activadores, en vez de decir si el resumen está activo te remite a **Activadores**. Allí debe estar `procesarAprobacionesPolitica`, cada 2 horas.

También dice cuándo sale el próximo informe mensual y cuál fue el último enviado.

### 15. Informe mensual de la política: prueba (solo a mí)

El informe mensual de cumplimiento (#A101) sale solo: la pasada de `procesarAprobacionesPolitica` lo envía **el primer día hábil de cada mes**, en horario laboral, con las cifras del mes anterior. Le llega a quien aprueba en la configuración del dashboard de costos (hoy Alejandro Gómez), con copia a Yurani Prieto y David Sánchez. El primero es el de octubre de 2026, el **martes 3 de noviembre** (el lunes 2 es festivo).

Este menú pide un mes (`AAAA-MM`; vacío = el mes anterior) y te envía ese informe **solo a ti**, sin copia y sin dejar constancia. Sirve para revisarlo antes o para ver un mes cualquiera. Al final te dice cuándo sale el próximo automático y para quién.

### 17. Unidad de negocio de cada persona

Llena la columna `Unidad de negocio` de USUARIOS (#A133; la crea al final si no existe). Para quien no la tiene, la propone así:

1. Por su **historial**: las solicitudes donde es el primer pasajero o quien pide; si tiene al menos 2 y el 80 % es de una unidad, esa.
2. Si no, por su **código de RR. HH.** (la columna *Centro de Costo*): la unidad del 85 % o más de las solicitudes de las personas con ese código (con al menos 3).
3. Si no, por su **aprobador** (el primero de la columna H): la unidad de las demás personas que aprueba, si al menos 2 la tienen y el 80 % es la misma; si casi nadie de su equipo la tiene, la del propio aprobador. Un aprobador con un equipo de varias unidades (la alta gerencia) no reparte la suya. Va en cascada: lo que se propone sirve para el equipo del siguiente. Con la base del 24-nov acertó en el 99 % de quienes ya tenían unidad.
4. Si no hay datos claros, la deja vacía: esa persona elige su unidad en el formulario. El menú dice quiénes aprueban a esas personas: si se les escribe la unidad a ellas (o a alguien de su equipo) y se vuelve a correr el menú, se completan sus equipos.

Antes de escribir, muestra cuántas propone por cada camino y cuántas quedan vacías, y **pregunta**. **Nunca cambia una celda escrita** y avisa las que no son una unidad de «CDS vs UDEN». Se puede correr cuantas veces se quiera (por ejemplo, después de crear usuarios nuevos).

### 18. Responsables de cada unidad (centros de costos de otra unidad)

Crea la tabla `RESPONSABLE UNIDAD` en MISC si no existe (con los líderes del dashboard de costos) y la revisa: quién aprueba por cada unidad, qué unidades no tienen a nadie (no reciben viajes de otras unidades) y qué filas tienen errores (unidad mal escrita, correo inválido o que no está en USUARIOS). No cambia nada si la tabla ya existe. Ver [Responsables de cada unidad](#responsables-de-cada-unidad-a133).

### 19. Medición del uso: catálogo de tareas y nivel de cada persona

Crea el catálogo `MEDICION TAREAS` (o le agrega las tareas nuevas al final, sin tocar lo escrito) y las dos hojas ocultas de registro (#A138). Después **propone el nivel** de quien no lo tiene en la columna `Nivel` de USUARIOS:

- **DIRECTIVO:** Gerencia General, Dirección de Cadena de Suministro, quien aprueba la política (CFO), los responsables de unidad y quienes tienen acceso al dashboard de costos (tablas de MISC).
- **OPERATIVO:** quien no aprueba los viajes de nadie.
- **Sin proponer:** los jefes directos que no están en esas listas. El menú dice quiénes son (con cuántas personas aprueban): su nivel se elige en Gestionar Usuarios (filtro «Sin nivel»).

Antes de escribir **pregunta**, y **nunca cambia un nivel escrito**. Se puede correr cuantas veces se quiera.

### Modo activo: ⚡ USUARIOS (o 📋 INTEGRANTES legacy)

Un item del menú que al hacer click te muestra un diálogo diciendo **qué hoja está leyendo el portal en este momento**. No cambia nada, solo te informa.

En producción debe decir "Modo activo: USUARIOS". Si dice "INTEGRANTES" significa que alguien revirtió el flag.

---

### Opciones de migración (1-4)

Estas opciones (`Crear hoja USUARIOS`, `Migrar desde INTEGRANTES`, `Sincronizar con Maestro RH`, `Recargar resoluciones`) se usaron durante la migración inicial a USUARIOS. **Hoy día casi no las necesitas**, salvo:

- **"Sincronizar con Maestro RH"**: si Recursos Humanos actualiza su base con empleados nuevos, ejecuta esto para traerlos a USUARIOS como filas stub (solo cédula, nombre, correo). Después les asignas aprobador manualmente desde la pestaña Usuarios del sidebar.

- **"Recargar resoluciones"**: si editaste manualmente la columna G (cédulas aprobadores) de USUARIOS, ejecuta esto para que las columnas H e I (correos/nombres auto) se actualicen.

Las otras dos (Crear / Migrar) ya se ejecutaron. No las corras de nuevo a menos que sepas exactamente lo que haces.

---

## Cómo funcionan los campos del formulario de usuarios

Tanto en el sidebar (pestaña Usuarios) como en el panel móvil, los campos tienen reglas automáticas que te ayudan a escribir datos bien formateados sin pensar:

| Campo | Qué pasa mientras escribes |
|---|---|
| **Cédula** | Solo acepta números. Si intentas escribir letras, las ignora. En el celular sale el teclado numérico. |
| **Nombre completo** | Todo lo que escribes se convierte automáticamente a MAYÚSCULAS. Las tildes y la Ñ se respetan — puedes escribir `CÓRDOBA`, `ÁNGEL`, `ZÚÑIGA` normalmente. |
| **Correo** | Se convierte a minúsculas solo. Los espacios se eliminan. Si el formato no es tipo `algo@algo.algo`, el guardado falla y te avisa. |
| **Centro de costo** | Solo acepta números. Teclado numérico en el celular. |

**Duda común:** ¿es importante escribir nombres con tildes y Ñ o sin ellos?
**Respuesta:** Da exactamente lo mismo para el portal. El sistema maneja ambos igual — los correos que salen, los reportes en PDF, los nombres de archivos en Drive, todo funciona idéntico con o sin tildes. Es solo estética. Mi recomendación: escribir con tildes y Ñ para respetar la ortografía real de los nombres, pero si prefieres sin ellos por simplicidad, también está bien.

---

## Reglas de oro

1. **Siempre haz respaldo antes de cambios grandes.** Menú → Reorganizar Base Principal → "Crear respaldo ahora". Tarda 30 segundos y te guarda una copia completa en tu Drive privado.

2. **No edites la columna PIN a mano.** Si necesitas borrar un PIN, usa el botón "Borrar PIN" en la pestaña Usuarios del sidebar.

3. **Para agregar, editar o eliminar usuarios, prefiere el sidebar.** Es más rápido y evita errores comunes.

4. **Nunca cambies el nombre de las columnas.** El portal las busca por nombre exacto. Si cambias "CORREO ENCUESTADO" a "CORREO SOLICITANTE", el portal se rompe.

5. **No cambies los IDs de solicitud.** La trazabilidad depende de ellos.

6. **Si ves algo raro, primero busca en Anomalías.** La mitad de los problemas del portal se detectan ahí.

7. **Para cambios masivos, usa Ed. Masiva — pero con vista previa.** Nunca confirmes sin haber revisado la lista de afectados.

8. **Antes de borrar un usuario, busca duplicados.** Quizás hay dos filas del mismo y puedes consolidar en vez de borrar el "bueno".

9. **No toques la hoja REGLAS_COAPROBADOR salvo que sepas qué estás haciendo.** Un cambio mal hecho ahí rompe las aprobaciones ejecutivas.

10. **Si todo falla, siempre puedes restaurar el respaldo.** Los respaldos están en tu carpeta privada de Drive (la que configuraste en el sidebar de Reorganizar).

11. **No edites las celdas de aprobación (`APROBADO POR ÁREA?`, `APROBADO CDS`, `APROBADO CEO`).** Las llena el portal. Si ves una solicitud `APROBADO` global con alguna de esas celdas vacía, no es un error: el portal la muestra como `APROBADO` en pantalla automáticamente cuando el propio ejecutivo se aprobó a sí mismo.

12. **No toques `EVENTOS_JSON` ni los marcadores dentro de `OBSERVACIONES`.** Son la bitácora que el portal usa para métricas, recordatorios y lógica de negocio. Cualquier edición manual puede romper los badges de cruce de día o impedir que los triggers funcionen.

---

## Preguntas frecuentes

**¿Puedo filtrar la hoja USUARIOS con la herramienta de filtro de Sheets?**
Sí, no afecta el portal. Los filtros son solo visuales para ti.

**¿Puedo ordenar las filas de USUARIOS?**
Sí, pero procura no cortar filas a la mitad. Ordena rangos completos, no columnas sueltas.

**¿Puedo convertir USUARIOS a tabla de Google Sheets (Formato → Convertir a tabla)?**
Sí, te da filtros nativos y referencias por nombre de columna en otras fórmulas. Las filas nuevas que se creen desde el sidebar se absorben automáticamente en la tabla (si la tabla tiene "Extender automáticamente" activado, que es el default). Si vas a hacerlo, haz respaldo antes y prueba creando un usuario después para confirmar.

**¿Puedo dar permisos a otra persona para que edite el sheet?**
Sí, usa **Compartir** (botón azul arriba a la derecha del sheet). Pero **solo da permisos a personas de confianza** — cualquiera con acceso de edición puede abrir los sidebars y hacer cambios masivos.

**¿Qué pasa si borro por error un usuario?**
Tienes dos opciones: (a) ctrl+Z inmediatamente para deshacer en el sheet, o (b) abrir un respaldo reciente y copiarle la fila.

**¿Por qué un usuario no puede iniciar sesión?**
En orden: (1) revisa que su correo esté en USUARIOS, (2) revisa que tenga un aprobador asignado (sidebar → Anomalías), (3) pídele que presione "Reenviar PIN" en el login, (4) borra su PIN manualmente desde el sidebar para forzarle uno nuevo.

**¿Cómo sé si el portal está leyendo de USUARIOS o de INTEGRANTES?**
Menú → "Modo activo". Te lo dice.

**¿Qué pasa si alguien anula una solicitud que tiene un cambio en curso?**
El portal lo impide: si la solicitud tiene una "hija" (modificación) activa, no se puede anular al padre hasta resolver primero la hija. Evita que queden huérfanos en la base.

**¿Qué significan los íconos ⭐ y 👥 en el panel del administrador?**
- ⭐ = solicitud **prioritaria** (al menos un pasajero es ejecutivo del grupo — CEO, CDS o equivalentes). Puede haberse gestionado por fuera.
- 👥 = solicitud **proxy** (la creó una persona distinta a quien viaja; el primer pasajero tiene cédula diferente a la del solicitante).

Se calculan al leer la solicitud y no se guardan como columnas — son derivados.

---

## Referencias cruzadas

- [Guía del área de compras](./guia-area-compras.md) — operación completa del portal, triggers, métricas, seguridad.
- [Guía de reorganización de columnas](./guia-reorganizar-base.md) — workflow de 6 pasos para reordenar "Nueva Base Solicitudes" sin romper el portal.

---

*Última actualización: 2026-12-03*
