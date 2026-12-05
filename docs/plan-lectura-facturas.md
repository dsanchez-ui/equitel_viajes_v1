# Plan — Lectura automática de facturas

> **Estado (2026-12-04): plan para la semana del 7-dic** (lunes 7 y miércoles 9; el martes 8 es festivo). Pedido de Yurani, por
> David (4-dic): *«que las facturas que vaya cargando Laura a la plataforma sean leídas… que el sistema vaya detectando qué valores
> tienen y los vaya registrando en las columnas correspondientes… haciendo el desglose con impuestos y demás»*.
> Reemplaza el plan V5 del 2-oct (Gemini en un proyecto aparte; ver §8). El número `#Axx` se elige al empezar, después de `git fetch`.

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
    (**regla B**). Hay que fijar una (§7).
- **Prueba con un prototipo** (`tools/lector-facturas/prototipo_lector.py`, 60 facturas de Aviatur y 15 de otros, al azar):
  - de 56 leídas, **el total sale exacto en 51**, y **el reparto, igual al de Laura en 40** (31 con la regla A y 9 con la B);
  - lo demás son casos que el prototipo todavía no reconoce (internacionales con «Otros impuestos», varias líneas de pasajeros,
    4 que no leyó) y **algunas cifras de Laura que no cuadran con su factura**: por ejemplo, SOL-000437 tiene una factura de hotel
    de $499.800 escrita como $840.818;
  - las 15 de otros proveedores no las lee (formatos distintos): se escriben a mano, como hoy.

## 2. Cómo funcionaría para Laura

1. Sube las facturas en **«Soportes»**, como siempre.
2. La app **lee cada PDF ahí mismo** y le muestra una tabla con lo leído: número, fecha, valor, IVA y otros, total y el espacio
   (1 a 6) donde va a quedar, con lo que dice la factura en cada línea (tiquete, hotel, cargo de Aviatur).
3. Laura revisa y toca **«Registrar»** (una por una, o todas las que cuadran). Puede corregir cualquier cifra antes.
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
| **Lector de Aviatur** | Número, fecha, líneas (tiquete, hotel, cargo) y total; el reparto con la regla que se decida. **Si la suma de las líneas no da el «Total Factura», no propone nada**: nunca adivina. | `utils/invoiceReader.ts` |
| **Archivos ya subidos** | Acción nueva, solo administradores: devuelve el PDF en base64 **solo si es de esa solicitud** (está en su `SOPORTES (JSON)`) y pesa poco. | `Code.gs` |
| **Registrar** | Acción nueva `registerInvoices`, solo administradores y bajo el candado (`LockService`). **El servidor no confía en lo que manda el navegador**: valida pesos reales (#A79), total = valor + IVA, fecha no futura, número **no registrado en otra solicitud**, y **solo escribe espacios vacíos** (corregir uno lleno pide confirmarlo). Guarda quién y cuándo (`invoiceRegisteredBy`, #A123) y una constancia en `LECTURA FACTURAS (JSON)`: lo leído, lo guardado y el desglose completo (tarifa, IVA, tasa, cargo, IVA del cargo). Gemelo `utils/invoice.ts` ↔ `_normalizeInvoice_`. | `Code.gs` + `utils/invoice.ts` |
| **Pantallas** | La tabla en «Soportes»; las facturas registradas en el detalle (administradores); «Leer facturas pendientes» en «Facturas por revisar». | `SupportUploadModal.tsx`, `RequestDetail.tsx`, `InvoiceReviewPanel.tsx` |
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

## 5. Calendario

**Lunes 7-dic**
1. A primera hora, las decisiones de §7 (15 minutos con Laura o Yurani).
2. Extractor y lector en TypeScript, desde el prototipo.
3. **Medirlo con todas las facturas de Aviatur ya registradas** (unas 790; se bajan en el PC con el token de solo lectura y se quedan
   fuera del repositorio). Meta: el total exacto en el 95 % o más, y la lista de las que no cuadran.
4. Servidor: las dos acciones y su gemelo, con su comprobación.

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

## 7. Decisiones antes de empezar (David, con Laura o Yurani)

1. **¿Cómo se reparte un tiquete?**
   - Regla A: valor = tarifa de la aerolínea; el cargo de Aviatur va con los impuestos (así hasta agosto).
   - Regla B: valor = tarifa + cargo de Aviatur (así desde septiembre).

   Lo que se decida queda para todas las facturas nuevas; el desglose completo se guarda igual en la constancia.
2. **¿Registrar con un clic de Laura (recomendado) o que las de Aviatur que cuadran se registren solas?** Recomendación: con su clic
   las dos primeras semanas; si la constancia muestra que casi nunca corrige nada, se decide si se automatizan.
3. **¿Columnas nuevas para el desglose** (IVA del tiquete, tasa aeroportuaria, cargo de Aviatur)? Recomendación: no por ahora; queda
   en la constancia y se puede sacar después sin volver a leer nada.

## 8. Historia: el plan V5 (2-oct)

El 2-oct se planeó leer las facturas con Gemini desde un proyecto de Apps Script aparte, de noche (compromiso con Diego del 30-sep).
Se cambia porque las facturas de Aviatur se pueden leer sin inteligencia artificial y desde la misma app:
- no hay que crear otro proyecto;
- no se envían facturas con nombres y cédulas a un servicio externo;
- no hay choque con lo que Laura escribe (el proyecto aparte no comparte el candado);
- Laura ve y confirma cada cifra en el momento.

Gemini queda como opción para los otros proveedores (§6). El módulo de legalizaciones ([plan-legalizaciones-gastos.md](plan-legalizaciones-gastos.md))
pide un lector parecido: el extractor de texto de este plan sirve para los PDF con texto.
