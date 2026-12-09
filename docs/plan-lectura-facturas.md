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
