# Plan — Lectura automática de facturas

> **Estado (2026-12-09): construido como #A143** (`BUG_REPORT.md`), en `main` y pendiente de desplegar. Con 100 facturas reales y el
> lector de la app: propone 98, 89 quedan idénticas a lo escrito por Laura y nunca propuso un total distinto del PDF (detalle en
> `BUG_REPORT.md` #A143). Lo que sigue es el plan
> original, con las decisiones de David.
>
> **Estado (2026-12-04): plan para la semana del 7-dic** (lunes 7 y miércoles 9; el martes 8 es festivo), **con las decisiones de
> David ya tomadas (§7)**. Pedido de Yurani, por David (4-dic): *«que las facturas que vaya cargando Laura a la plataforma sean
> leídas… que el sistema vaya detectando qué valores tienen y los vaya registrando en las columnas correspondientes… haciendo el
> desglose con impuestos y demás»*. Reemplaza el plan V5 del 2-oct (Gemini en un proyecto aparte; ver §8). El número `#Axx` se elige
> al empezar, después de `git fetch`.

---

## 1. Lo que se encontró (4-dic, con la exportación del 1-dic)

- **Laura escribe a mano** en la hoja, por cada factura: número, fecha, valor, IVA y total (seis espacios: la factura 1 usa
  `# DE FACTURA`, `FECHA DE FACTURA`, `VALOR PAGADO A AEROLINEA Y/O HOTEL`, `VALOR PAGADO A AVIATUR Y/O IVA` y `TOTAL FACTURA`; de la 2
  a la 6, `FACTURA n`, `FECHA FACTURA n`, `VALOR FACTURA n`, `IVA FACTURA n` y `TOTAL FACTURA n`). Hay 907 facturas escritas; en
  todas las que tienen las cifras (816), total = valor + IVA. 45 solicitudes reservadas o procesadas no tienen ninguna.
- **El PDF ya está en la plataforma**: lo sube con «Soportes» y casi siempre se llama como el número de la factura (494 de 569
  solicitudes). Así que **la respuesta correcta ya existe** para medir el lector.
- **El 89 % de las facturas son de Aviatur** (octubre a noviembre: 169 de 190), en dos series: `245-…` (tiquetes, y a veces hotel) y
  `164-…` (hotel). El resto son de hoteles o aerolíneas directas, cada una con su formato.
- **Los PDF de Aviatur traen texto, no son escaneados** (los genera Crystal Reports): se pueden leer **sin OCR, sin librerías y sin
  inteligencia artificial**. Cada línea dice qué es: el tiquete («Tarifa», «IVA Tarifa 19 %», «Tasa Aeroportuaria», «Venta a nombre
  de» la aerolínea), el hotel («Valor», «IVA») y el cargo de Aviatur («CAT Resolución Aerocivil…», su IVA). Abajo, «Total Factura».
- **Cómo reparte Laura** (comparando 60 facturas de Aviatur con lo que escribió):
  - hotel: valor e IVA, tal cual;
  - tiquete: en el valor, la **tarifa de la aerolínea**; en la otra columna, **todo lo demás** (IVA, tasa aeroportuaria, cargo de
    Aviatur y su IVA). Así hasta agosto (**regla A**). Desde septiembre suma también el cargo de Aviatur ($25.267) al valor
    (**regla B**). David decidió los conceptos por separado (§7).
- **Prueba con un prototipo** (`tools/lector-facturas/prototipo_lector.py`):
  - primera muestra (60 de Aviatur y 15 de otros): de 56 leídas, **el total sale exacto en 51**, y **el reparto, igual al de Laura
    en 40** (31 con la regla A y 9 con la B);
  - la medición que se puede repetir (`medir_p0.py --n 60 --semilla 7`, solo Aviatur): de 54 leídas, **total exacto en 49** y
    **reparto igual en 45** (35 A y 10 B); 6 no leídas. **El desglose por conceptos (§4) suma el total en 50 de las 54**: esas
    son las que el lector propondría; las otras 4, Laura las escribe;
  - lo demás son casos que el prototipo todavía no reconoce (internacionales con «Otros impuestos», varias líneas de pasajeros) y
    **algunas cifras de Laura que no cuadran con su factura**: por ejemplo, SOL-000437 tiene una factura de hotel de $499.800 escrita
    como $840.818;
  - las de otros proveedores no las lee (formatos distintos): se escriben a mano, como hoy.

## 2. Cómo funcionaría para Laura

1. Sube las facturas en **«Soportes»**, como siempre.
2. Toca **«Validar valores»** (David, 4-dic: *«le aparezcan los valores de cada factura y ella rectifique, de forma que no sea a
   ciegas»*). La app lee cada PDF ahí mismo y le muestra una tabla: número, fecha, valor, el desglose (IVA, tasas e impuestos, cargo
   de Aviatur y su IVA), total y el espacio (1 a 6) donde va a quedar.
3. Laura **revisa y corrige** lo que haga falta, y toca **«Registrar»**. Nada se guarda sin ese clic.
4. Si una factura **no se pudo leer** (otro proveedor, escaneada, un formato nuevo de Aviatur), la tabla lo dice y deja los campos
   para escribirlos ahí mismo: tampoco tiene que ir a la hoja.
5. Para lo que ya está subido y sin cifras, la barra **«Facturas por revisar»** (#A83) tiene «Leer facturas pendientes»: lee los PDF
   ya guardados y muestra la misma tabla.

**Nada se registra sin que Laura lo confirme** (regla 7 del proyecto), y **nada se cierra solo**: con las facturas completas, la
solicitud pasa a «Listas para cerrar» (#A83) y se cierra con el cierre manual de siempre.

## 3. Cómo se construye

| Parte | Qué | Dónde |
|---|---|---|
| **Extractor de texto** | El PDF se lee en el navegador con `DecompressionStream` (lo trae el navegador) y la tabla `ToUnicode` de cada fuente, página por página. Sin librerías: la app sigue siendo un solo archivo (#A96) y no entra una dependencia nueva (#A108). Probado en Python con las facturas reales (prototipo). | `utils/pdfText.ts` |
| **Lector de Aviatur** | Número, fecha, líneas (tiquete, hotel, cargo) y total, con cada concepto por separado (§4). **Si la suma de las líneas no da el «Total Factura», no propone nada**: nunca adivina. | `utils/invoiceReader.ts` |
| **Columnas del desglose** | Cuatro por factura, al final de la hoja, leídas por nombre y creadas por el sistema la primera vez: `DESGLOSE F<n> IVA`, `DESGLOSE F<n> TASAS E IMPUESTOS`, `DESGLOSE F<n> CARGO AVIATUR` y `DESGLOSE F<n> IVA CARGO AVIATUR` (n = 1 a 6; 24 columnas). Las ve la contadora en la hoja, sin entrar a la plataforma. | `Code.gs` |
| **Archivos ya subidos** | Acción nueva, solo administradores: devuelve el PDF en base64 **solo si es de esa solicitud** (está en su `SOPORTES (JSON)`) y pesa poco. | `Code.gs` |
| **Registrar** | Acción nueva `registerInvoices`, solo administradores y bajo el candado (`LockService`). **El servidor no confía en lo que manda el navegador**: valida pesos reales (#A79), total = valor + IVA, fecha no futura, número **no registrado en otra solicitud**, y **solo escribe espacios vacíos** (corregir uno lleno pide confirmarlo). Guarda quién y cuándo (`invoiceRegisteredBy`, #A123) y una constancia en `LECTURA FACTURAS (JSON)`: lo leído, lo guardado y el desglose completo (tarifa, IVA, tasa, cargo, IVA del cargo). Gemelo `utils/invoice.ts` ↔ `_normalizeInvoice_`. | `Code.gs` + `utils/invoice.ts` |
| **Pantallas** | «Validar valores» y la tabla en «Soportes»; las facturas registradas con su desglose en el detalle (administradores); «Leer facturas pendientes» en «Facturas por revisar». | `SupportUploadModal.tsx`, `RequestDetail.tsx`, `InvoiceReviewPanel.tsx` |
| **Medición** (#A138) | Tarea nueva `registrar_facturas` en `MED_TASKS`, para medir el tiempo de Laura antes y después. | `utils/workTime.ts` |
| **Comprobaciones** | `tools/check-invoice-reader.cjs` en `npm run verify`: PDF sintéticos armados en la prueba (las facturas reales traen nombres y cédulas y **no van al repositorio**), las reglas gemelas y el servidor sobre una hoja sintética (duplicados, espacios llenos, permisos). | `tools/` |

**No se toca:** el manifiesto ni los permisos del proyecto de producción (no sale a internet, #A62), las cuentas del dashboard (ya
suman las facturas 1 a 6, #A132) ni las reglas de «Listas para cerrar».

## 4. Lo que el lector debe entender de una factura de Aviatur

- **Tiquete:** «Tarifa» (en pesos; en los internacionales viene también en dólares y se toma la de pesos), «IVA Tarifa», «Tasa
  Aeroportuaria», «Otros Impuestos» y «Venta a nombre de» la aerolínea. Varios pasajeros = varias líneas: se suman.
- **Hotel:** «Valor», «IVA» y «Venta a nombre de» el hotel.
- **Cargo de Aviatur:** «CAT Resolución Aerocivil…» con su «Tarifa» y su IVA.
- **Total Factura** y los pagos; **número** (`245-153345` se guarda `245153345`, como lo escribe Laura) y **fecha de expedición**.

**Dónde queda cada concepto** (decisión de David, 4-dic: *«que queden como los conceptos por separado»*):

| Columna | Tiquete | Hotel |
|---|---|---|
| Valor (`VALOR PAGADO A AEROLINEA Y/O HOTEL` / `VALOR FACTURA n`) | Tarifa de la aerolínea (suma de pasajeros) | Valor del hotel |
| `DESGLOSE Fn IVA` | IVA de la tarifa | IVA del hotel |
| `DESGLOSE Fn TASAS E IMPUESTOS` | Tasa aeroportuaria + otros impuestos | — |
| `DESGLOSE Fn CARGO AVIATUR` | Tarifa del cargo («CAT Resolución Aerocivil») | — |
| `DESGLOSE Fn IVA CARGO AVIATUR` | IVA del cargo | — |
| La de siempre (`VALOR PAGADO A AVIATUR Y/O IVA` / `IVA FACTURA n`) | Todo lo que no es la tarifa: la suma de las cuatro de arriba | El IVA |
| Total (`TOTAL FACTURA` / `TOTAL FACTURA n`) | Total de la factura | Total de la factura |

La columna de siempre sigue sumando todo lo que no es la tarifa: así total = valor + esa columna, como en lo ya escrito, y el dashboard,
«Listas para cerrar» y el reporte de unidad no cambian. Las cuatro nuevas dicen de qué está hecha. Es la regla A: el cargo de Aviatur
**no** va en el valor; desde septiembre Laura lo sumaba (regla B), y eso queda en lo ya escrito, sin tocarlo.

## 5. Calendario

**Lunes 7-dic** (las decisiones ya están: §7)
1. Arreglar en el prototipo lo que no leyó (internacionales con «Otros impuestos», varias líneas de pasajeros) y medirlo con **todas**
   las facturas de Aviatur ya registradas (unas 790):
   `python3 -E -P tools/lector-facturas/medir_p0.py --base "<exportación .xlsx>" --salida <carpeta fuera del repo>`.
   Meta: el total exacto en el 95 % o más, y la lista de las que no cuadran.
2. Extractor y lector en TypeScript, desde el prototipo, con el desglose de §4.
3. Servidor: las dos acciones, las 24 columnas del desglose y su gemelo, con su comprobación.

**Desde el Mac:** el repositorio trae el prototipo, el script de medición y este plan. Hace falta bajar de nuevo la exportación de la
hoja (no viaja: trae datos personales). Para bajar las facturas, el script usa la clase `Google()` del reporte diario con el token de
**solo lectura** de David (`~/.config/reporte-dia/google_token.json`; `--google` apunta a `ReporteDiario/herramientas`). Si en el Mac no
está ese token, la medición se corre en el PC y en el Mac se sigue con el código (el lector se prueba con PDF sintéticos).

**Martes 8-dic:** festivo.

**Miércoles 9-dic**
1. Pantallas: «Soportes», el detalle y «Leer facturas pendientes».
2. Prueba de punta a punta en `npm run prueba:local` (el entorno guarda los archivos subidos), con PDF de Aviatur, de otro proveedor y
   uno que no cuadra.
3. Guía del área de compras, `BUG_REPORT.md`, este plan y el traspaso.
4. `npm run verify`, y proponerle a David el despliegue: **primero** pegar `Code.gs` y crear la versión nueva del web app, **después**
   el push. Con la app de antes y el servidor nuevo no cambia nada; con la app nueva y el servidor de antes, la tabla no aparece (la app
   solo la ofrece si el servidor manda `invoiceReader`).

**Jueves 10-dic en adelante:** Laura lo usa con las facturas que llegan. Revisar con ella la constancia (lo leído contra lo que guardó)
y ajustar el lector.

Si el miércoles no alcanza, se deja para la semana siguiente «Leer facturas pendientes» (los PDF ya subidos), no la lectura al subir.

## 6. Lo que no cubre y los cuidados

- **Otros proveedores** (11 %): se escriben a mano en la misma tabla. Si después se quiere leerlos, la opción es la del plan V5
  (Gemini en un proyecto aparte, §8), con el visto bueno de Yurani o TI para enviar facturas a la API.
- **Facturas escaneadas** (imágenes): no tienen texto; a mano.
- **Notas crédito y anulaciones:** a mano.
- **Si Aviatur cambia su formato**, el lector deja de proponer (la suma no da) y la tabla pide escribirlas: no escribe nada raro.
- **Lo ya registrado no se toca.** Como subproducto, se puede sacar una lista de las facturas cuya cifra no coincide con su PDF (como
  SOL-000437) para que Laura las revise; solo si David lo pide.
- **Datos personales:** el PDF se lee en el navegador de Laura y en Google; no sale a ningún servicio externo.

## 7. Decisiones (David, 4-dic)

1. **Los conceptos por separado.** El valor es la tarifa de la aerolínea o el valor del hotel (regla A), y cada concepto queda en su
   columna (§4).
2. **Con el clic de Laura:** carga las facturas, toca «Validar valores», ve las cifras de cada factura y las corrige antes de
   registrar. Nada se registra solo.
3. **Columnas nuevas para el desglose, visibles en la hoja:** *«la muchacha de contaduría revisa desde ahí y ella no tiene acceso de
   administradora en la plataforma»*. Darle ese acceso complicaría el trabajo; por eso el desglose va en la hoja (§3 y §4).

## 8. Historia: el plan V5 (2-oct)

El 2-oct se planeó leer las facturas con Gemini desde un proyecto de Apps Script aparte, de noche (compromiso con Diego del 30-sep).
Se cambia porque las facturas de Aviatur se pueden leer sin inteligencia artificial y desde la misma app:
- no hay que crear otro proyecto;
- no se envían facturas con nombres y cédulas a un servicio externo;
- no hay choque con lo que Laura escribe (el proyecto aparte no comparte el candado);
- Laura ve y confirma cada cifra en el momento.

Gemini queda como opción para los otros proveedores (§6). El módulo de legalizaciones ([plan-legalizaciones-gastos.md](plan-legalizaciones-gastos.md))
pide un lector parecido: el extractor de texto de este plan sirve para los PDF con texto.

## 9. Etapa 2: tomar las facturas de la carpeta de Aviatur y encontrar su solicitud (pedido del 11-dic)

> **Construido como #A144** (rama `wip/a144-facturas-carpeta-aviatur`), con el diseño de David del 11-dic. Usa la barra de «Listas para
> cerrar», sin pantallas nuevas en el panel, y abre por solicitud una ventana igual a «Validar valores». Espera la aprobación de Yurani y
> Laura: infografía `docs/infografia-asociar-facturas.pdf`. Detalle en `BUG_REPORT.md` #A144. Abajo, el análisis que lo sustenta.

**El pedido** (reunión «Revisión Facturas Tiquetes», 11-dic, al aprobar la versión 1). Laura: *«no sé si lo de la factura se pueda desde el
archivo que te compartí»*. Yurani: *«que lea la factura y de una vez la cargue a la carpetica»*. Hoy Laura baja cada PDF de la carpeta
donde se lo dejan, lo sube a la solicitud en «Soportes» y después valida. La etapa 2 se ahorra la bajada y la subida: la plataforma toma el
PDF de la carpeta y propone a qué solicitud pertenece.

**La carpeta** «Facturas Aviatur», que Laura le compartió a David (ID `1zJifr2CcCpmf4uVCaP5Yb3YfupahJ-HI`):
- La organiza así: `2026 / AVIATUR S.A.S / <mes> / <empresa> / <día>`, más `OTRAS AEROLINEAS`, `HOTEL SAN JORGE` y `GRUPO SLAM`.
- Alguien deja ahí los PDF y Laura los toma de ahí.
- Hasta septiembre las ya registradas iban a una subcarpeta «OK Proceso»; **desde octubre no**, así que eso no sirve para saber cuáles
  faltan.
- El 11-dic eran 451 PDF (46 MB) del 13-ago al 10-dic: 389 de Aviatur y 62 de otros. **385 de las 389 de Aviatur se llaman como su
  número de factura** (`245161998.pdf`).

**Con qué se encuentra la solicitud** (las facturas de Aviatur lo traen en el texto):
- **Tiquete:** `-Reserva: JMMHN6` (el PNR; en LATAM NDC `LA0356823RYTI`, a veces partido en dos), la cédula del pasajero
  (`CC. 11439463`), la ruta y el centro de costos.
- **Hotel:** `Voucher : 32203898`, las fechas (`Entrada: 17/11/2026, Salida: 19/11/2026`), el pasajero con su cédula
  (`(CC) 1136879655`) y la ciudad.
- **En la plataforma**, Laura escribe en «No RESERVA» el PNR **y también el voucher del hotel** (p. ej. `JP48W5 JP48VP 32203898`). Por eso
  el voucher de la factura casi siempre está ahí.

**Medición del 11-dic** (`tools/lector-facturas/medir_asociacion.py`, solo lectura). La respuesta correcta es la solicitud donde Laura ya
escribió ese número de factura; esto da 381 facturas de Aviatur para comparar:

| Cómo la encuentra | Facturas | Acierta | Varias, con la correcta | Se equivoca |
|---|---|---|---|---|
| El PNR o el voucher están en «No RESERVA» | 261 (69 %) | 253 | 8 (la original y su cambio tienen el mismo PNR) | **0** |
| La cédula de un pasajero y las fechas | 89 (23 %) | 78 | 2 | **9** |
| No la encuentra | 31 (8 %) | — | — | — |

- **Por la reserva no se equivocó nunca.**
- **Por cédula y fechas se equivocó en 9 de 89.** Fueron viajeros frecuentes con dos viajes cercanos, o un hotel registrado en otra
  solicitud del mismo viaje. Por eso **la plataforma propone y Laura confirma** (regla 7): la propuesta por cédula se muestra como
  «probable».
- **Las que no encuentra** traen un PNR distinto del que escribió Laura (el corto de LATAM NDC, `15486E`) o una cédula de relleno de
  Aviatur (`CC .564654654654`). Esas, Laura las asocia a mano.
- **El lector propone las cifras en 366 de las 389** (94 %).
- **La carpeta estaba al día:** solo 8 facturas de Aviatur sin registrar, y 6 de ellas con la solicitud encontrada.

**Cómo funcionaría** (a confirmar con David antes de construir):
1. **Bandeja «Facturas de Aviatur por registrar»** en el panel del área de compras, junto a «Listas para cerrar».
   - El servidor (`Code.gs`, con `DriveApp`, que ya tiene permiso de Drive: no sale a internet ni cambia el manifiesto) lista los PDF
     de la carpeta.
   - Quita los que ya tienen su número registrado en alguna solicitud. La misma clave de repetidas de la versión 1, por el nombre del
     archivo o por lo leído.
   - El ID de la carpeta va en una propiedad del script (`AVIATUR_INVOICES_FOLDER_ID`).
2. **La app lee cada PDF en el navegador**, con el mismo lector (sin librerías, #A143). Saca además la reserva, el voucher, las cédulas y
   las fechas, y propone la solicitud con la regla de arriba (gemela en `Code.gs` para revisarla al registrar):
   - verde «misma reserva JMMHN6»;
   - ámbar «misma cédula y fechas, confírmela»;
   - gris «sin solicitud: elíjala».
3. **Laura revisa la solicitud y las cifras y toca «Asociar y registrar».** El servidor:
   - copia el PDF a la carpeta de la solicitud con el número de factura como nombre;
   - lo agrega a sus soportes (`SOPORTES (JSON)`);
   - registra las cifras con las mismas validaciones de `registerInvoices`: estado, repetidas, espacios libres.
   La carpeta de Aviatur **no se toca** (no se mueve ni se borra nada de ella).
4. Lo de otros proveedores (62) aparece en la bandeja para asociarlo a mano y escribir las cifras, como en la versión 1.

**Cuidados:**
- **Quién debe tener acceso a la carpeta.** La cuenta con la que corre el web app debe poder leerla. Hoy está compartida con David;
  revisar con qué cuenta se ejecuta el web app antes de construir.
- **Facturas que llegan con la solicitud ya cerrada** (PROCESADO): la versión 1 no deja registrarlas. Decidir si la bandeja las muestra
  aparte.
- **No es automática del todo, a propósito**: el 2,4 % de las propuestas por cédula serían de otra solicitud.

**Imágenes y pantallazos** (lo que no funcionó en la reunión). Un pantallazo no tiene texto: leerlo pide OCR. Opciones:
- una librería, que va contra #A108;
- IA, que va contra #A62;
- el OCR de Google Drive desde `Code.gs`, que pide activar el servicio avanzado de Drive en el manifiesto y volver a autorizar
  (cuidado con los activadores, #A62).

Las facturas de Aviatur llegan en PDF con texto y con la etapa 2 no habría que subir nada, así que no se propone. Una vuelta corta, si
David la quiere: que «Validar valores» muestre también las imágenes subidas, con la imagen al lado, para escribir las cifras ahí mismo.
