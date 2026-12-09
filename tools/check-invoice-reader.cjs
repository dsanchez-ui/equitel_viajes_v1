#!/usr/bin/env node
/**
 * Verifica la lectura de facturas (#A143; plan de lectura de facturas, decisiones de David del 4-dic-2026):
 *   1. Regla gemela: utils/invoice.ts y server/Code.gs dan lo mismo (pesos, número, fecha, que sumen el total).
 *   2. El lector de la app (utils/pdfText.ts + utils/invoiceReader.ts) con PDF SINTÉTICOS armados aquí al estilo Crystal
 *      Reports (las facturas reales traen nombres y cédulas y no van al repositorio): códigos de letra cambiados por
 *      página con su tabla ToUnicode, la fuente puesta en un bloque anterior, TJ con espaciado, cadenas hexadecimales y dos
 *      páginas. Tiquete con cargo de Aviatur, hotel, una que no suma, una que no es de Aviatur y una sin texto.
 *   3. El servidor (Code.gs completo sobre una hoja sintética): el registro de facturas, leer el PDF de la solicitud, registrar
 *      en el siguiente espacio libre con cada concepto en su columna, nunca sobrescribir, números repetidos (aquí y en otra
 *      solicitud), estados, constancia y evento; acciones solo para administradores.
 *   4. La app: «Validar valores» en Soportes, sin campos type="number" ni type="date", con la regla gemela y la medición.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
let passes = 0;
const failures = [];
const ok = (cond, msg) => { if (cond) passes++; else failures.push(msg); };
const eq = (msg, got, want) => ok(JSON.stringify(got) === JSON.stringify(want), msg + ': da ' + JSON.stringify(got) + ', se esperaba ' + JSON.stringify(want));

function loadTs(rel) {
  const out = esbuild.buildSync({ entryPoints: [path.join(ROOT, rel)], bundle: true, format: 'cjs', platform: 'node', write: false });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}

// ---------------------------------------------------------------------------------------------------------------------
// PDF sintéticos al estilo Crystal Reports
// ---------------------------------------------------------------------------------------------------------------------
function hex4(n) { return n.toString(16).padStart(4, '0'); }
function hex2(n) { return n.toString(16).padStart(2, '0'); }

/**
 * pages: [{ lines: [string|{tj:true,text}|{hex:true,text}] }]. Cada página tiene su propia fuente /a con los códigos de las
 * letras barajados (como Crystal) y su ToUnicode; la fuente se pone solo en el primer bloque de la página.
 */
function makePdf(pages, opts = {}) {
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  const catalog = add(null);
  const pagesObj = add(null);
  const kids = [];
  pages.forEach((pg, pi) => {
    const chars = Array.from(new Set(pg.lines.map((l) => (typeof l === 'string' ? l : l.text)).join('')));
    // códigos barajados de forma fija, distintos en cada página
    const codes = chars.map((_, i) => 0x20 + ((i * 37 + pi * 11) % chars.length));
    const map = new Map(chars.map((c, i) => [c, codes[i]]));
    const enc = (s) => Array.from(s).map((c) => map.get(c));
    const lit = (bytes) => '(' + bytes.map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? '\\' + String.fromCharCode(b) : b < 0x20 || b > 0x7e ? '\\' + b.toString(8).padStart(3, '0') : String.fromCharCode(b))).join('') + ')';
    const cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap\n1 begincodespacerange <20> <ff> endcodespacerange\n'
      + chars.length + ' beginbfrange\n' + chars.map((c, i) => '<' + hex2(codes[i]) + '> <' + hex2(codes[i]) + '> <' + hex4(c.charCodeAt(0)) + '>').join('\n')
      + '\nendbfrange\nendcmap CMapName currentdict /CMap defineresource pop end end';
    const cmapZ = zlib.deflateSync(Buffer.from(cmap, 'latin1'));
    const tu = add('<< /Length ' + cmapZ.length + ' /Filter [ /FlateDecode ] >>\nstream\n' + cmapZ.toString('latin1') + '\nendstream');
    const font = add('<< /Type /Font /Subtype /TrueType /BaseFont /AAAAAB+Arial /ToUnicode ' + tu + ' 0 R >>');
    const res = add('<< /Font << /a ' + font + ' 0 R >> >>');
    let content = '';
    pg.lines.forEach((l, li) => {
      const text = typeof l === 'string' ? l : l.text;
      content += 'BT\n1 0 0 1 10 ' + (800 - li * 12) + ' Tm\n' + (li === 0 ? '/a 7.8 Tf\n' : '');
      const bytes = enc(text);
      if (l && l.tj) {
        const half = Math.floor(bytes.length / 2);
        content += '[' + lit(bytes.slice(0, half)) + '38' + lit(bytes.slice(half)) + '] TJ\n';
      } else if (l && l.hex) {
        content += '<' + bytes.map(hex2).join('') + '> Tj\n';
      } else {
        content += lit(bytes) + ' Tj\n';
      }
      content += 'ET\n';
    });
    const z = zlib.deflateSync(Buffer.from(content, 'latin1'));
    const cont = add('<< /Length ' + z.length + ' /Filter [ /FlateDecode ] >>\nstream\n' + z.toString('latin1') + '\nendstream');
    kids.push(add('<< /Type /Page /Parent ' + pagesObj + ' 0 R /Resources ' + res + ' 0 R /Contents [ ' + cont + ' 0 R ] >>'));
  });
  objs[catalog - 1] = '<< /Type /Catalog /Pages ' + pagesObj + ' 0 R >>';
  objs[pagesObj - 1] = '<< /Type /Pages /Kids [ ' + kids.map((k) => k + ' 0 R').join(' ') + ' ] /Count ' + kids.length + ' >>';
  let out = '%PDF-1.4\n';
  objs.forEach((b, i) => { out += (i + 1) + ' 0 obj \n' + b + ' \nendobj \n'; });
  out += 'trailer << /Root ' + catalog + ' 0 R >>\n%%EOF\n';
  if (opts.noText) out = '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n';
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

const HEADER = ['FACTURA ELECTRÓNICA DE VENTA No .', 'Pág 1 / 2', '245-153345', 'Fecha Expedición 22/05/2026   2:32:36p. m.  NIT. 860000018-2',
  'AGENCIA DE VIAJES Y TURISMO AVIATUR S .A. S'];
const TICKET = makePdf([
  { lines: HEADER.concat(['Linea No.', 'E-Ticket: 0333294591 Aerolínea: CLIC AIR S.A.', '540.000,00     Tarifa :', { tj: true, text: '102.600,00 IVA Tarifa 19,0%:' },
    '55.100,00 Tasa Aeroportuaria :', '697.700,00 Venta a Nombre de CLIC AIR S.A. NIT. 9000889157:', 'Linea No.',
    { hex: true, text: '25.267,00 CAT Resolución Aerocivil 03596 Sep 1/2006 (Nal) - Reserva Front  -     Tarifa :' }, '4.801,00 IVA 19,00%:',
    '30.068,00 Venta a Nombre de AGENCIA DE VIAJES Y TURISMO AVIATUR S.A.S NIT. 860000018-2:']) },
  { lines: ['FACTURA ELECTRÓNICA DE VENTA No .', 'Pág 2 / 2', '245-153345', 'Son: Setecientos veintisiete mil setecientos sesenta y ocho pesos  => Total Factura :',
    '727.768,00', 'Pagos:  Comp: 273083 (****5038)', '(697.700,00)'] }
]);
const HOTEL = makePdf([{ lines: ['FACTURA ELECTRÓNICA DE VENTA No .', '164-355246', 'Fecha Expedición 4/11/2026 4:32:59p. m.', 'AGENCIA DE VIAJES Y TURISMO AVIATUR S .A. S',
  'Linea No.', 'HN    Entrada: 04/10/2026, Salida: 10/10/2026, Noches: 6, Pasajeros: 1', '1.434.000,00     Valor :', '272.460,00 IVA :',
  '1.706.460,00 Venta a Nombre de HOTEL ESTANCIA SAS NIT. 901473329:', 'Son: Un millon setecientos seis mil cuatrocientos sesenta pesos  => Total Factura :', '1.706.460,00'] }]);
const NO_SUMA = makePdf([{ lines: HEADER.concat(['Linea No.', '540.000,00     Tarifa :', '102.600,00 IVA Tarifa 19,0%:', '642.600,00 Venta a Nombre de CLIC AIR S.A. NIT. 9000889157:',
  'Son: Seiscientos  => Total Factura :', '700.000,00']) }]);
// Crystal parte un número al dibujarlo («118 .920,00») y a veces el rótulo «Total Factura» no sale en el texto: el total
// impreso solo en su línea vale si es igual a la suma de los conceptos.
const PARTIDO = makePdf([{ lines: HEADER.concat(['Linea No.', '625.900,00     Tarifa :', '118 .920,00 IVA Tarifa 19,0%:', '48.500,00 Tasa Aeroportuaria :',
  '793.320,00 Venta a Nombre de LAN AIRLINES NDC NIT. 8300191898:', 'Linea No.', '25.267,00 CAT Resolución Aerocivil 03596 Sep 1/2006 (Nal) - Reserva Front  -     Tarifa :',
  '4.801,00 IVA 19,00%:', '30.068,00', 'Valor 08abr.2026', '823.388,00', '(30.068,00)', '(793.320,00)']) }]);
const SIN_TOTAL = makePdf([{ lines: HEADER.concat(['Linea No.', '625.900,00     Tarifa :', '118.920,00 IVA Tarifa 19,0%:', '744.820,00 Venta a Nombre de LAN AIRLINES NDC NIT. 8300191898:',
  '800.000,00']) }]);
const OTRO = makePdf([{ lines: ['GRUPO SLAM SAS', 'FACTURA ELECTRONICA DE VENTA', 'AL234294', 'SUBTOTAL 310,000', 'IVA 58,900', 'VALOR TOTAL (COP) 368,900'] }]);
const SIN_TEXTO = makePdf([], { noText: true });

// ---------------------------------------------------------------------------------------------------------------------
// Code.gs sobre una hoja sintética
// ---------------------------------------------------------------------------------------------------------------------
const SLOT_COLS = ['# DE FACTURA', 'FECHA DE FACTURA', 'VALOR PAGADO A AEROLINEA Y/O HOTEL', 'VALOR PAGADO A AVIATUR Y/O IVA', 'TOTAL FACTURA']
  .concat([2, 3, 4, 5, 6].flatMap((n) => ['FACTURA ' + n, 'FECHA FACTURA ' + n, 'VALOR FACTURA ' + n, 'IVA FACTURA ' + n, 'TOTAL FACTURA ' + n]));
const H = ['ID RESPUESTA', 'STATUS', 'SOPORTES (JSON)', 'EVENTOS_JSON'].concat(SLOT_COLS);
const sup = (files) => JSON.stringify({ folderId: 'fold', files });
const rowOf = (id, status, files, slots) => {
  const r = H.map(() => '');
  r[0] = id; r[1] = status; r[2] = sup(files);
  Object.keys(slots || {}).forEach((h) => { r[H.indexOf(h)] = slots[h]; });
  return r;
};
const ROWS = [
  rowOf('SOL-1', 'RESERVADO', [{ id: 'f1', name: '245000001.pdf', mimeType: 'application/pdf' }, { id: 'f2', name: 'factura-nueva.pdf', mimeType: 'application/pdf' },
    { id: 'f3', name: 'hotel.pdf', mimeType: 'application/pdf' }, { id: 'r1', name: 'Reserva X.pdf', isReservation: true }],
  { '# DE FACTURA': 245000001, 'FECHA DE FACTURA': '20/05/2026', 'VALOR PAGADO A AEROLINEA Y/O HOTEL': 300000, 'VALOR PAGADO A AVIATUR Y/O IVA': 80000, 'TOTAL FACTURA': 380000 }),
  rowOf('SOL-2', 'RESERVADO', [{ id: 'g1', name: '245000999.pdf', mimeType: 'application/pdf' }], { 'FACTURA 2': '245000999', 'TOTAL FACTURA 2': 100000 }),
  rowOf('SOL-3', 'PROCESADO', [{ id: 'h1', name: 'x.pdf', mimeType: 'application/pdf' }], {}),
  rowOf('SOL-4', 'APROBADO', [{ id: 'k1', name: 'k.pdf', mimeType: 'application/pdf' }, { id: 'k2', name: 'foto.jpg', mimeType: 'image/jpeg' }], {}),
];

function loadGs() {
  const table = [H.slice(), ...ROWS.map((r) => r.slice())];
  const notes = {};
  const sheet = {
    getName: () => 'Nueva Base Solicitudes', getLastRow: () => table.length, getLastColumn: () => table[0].length, getMaxColumns: () => table[0].length + 50,
    insertColumnsAfter() {}, setColumnWidth() {},
    getRange(r, c, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      const grow = () => table.forEach((row) => { while (row.length < c - 1 + nc) row.push(''); });
      const rng = {
        getValue: () => (table[r - 1] || [])[c - 1] ?? '',
        getValues: () => table.slice(r - 1, r - 1 + nr).map((row) => { const o = row.slice(c - 1, c - 1 + nc); while (o.length < nc) o.push(''); return o; }),
        setValue: (v) => { grow(); table[r - 1][c - 1] = v; return rng; },
        setValues: (vals) => { grow(); vals.forEach((row, i) => row.forEach((v, j) => { table[r - 1 + i][c - 1 + j] = v; })); return rng; },
        setNote: (n) => { notes[c] = n; return rng; }, setFontWeight: () => rng, setBackground: () => rng, setFontColor: () => rng, setNumberFormat: () => rng,
      };
      return rng;
    },
  };
  const bogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const formatDate = (d, tz, f) => { const p = Object.fromEntries(bogota.formatToParts(d).map((x) => [x.type, x.value])); return f.replace(/yyyy|MM|dd|HH|mm/g, (t) => ({ yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour === '24' ? '00' : p.hour, mm: p.minute })[t]); };
  const driveFiles = {
    f2: { type: 'application/pdf', bytes: [37, 80, 68, 70, 1, 2, 3] },
    k2: { type: 'image/jpeg', bytes: [1, 2, 3] },
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} }, Logger: { log() {} },
    Utilities: { formatDate, base64Encode: (b) => Buffer.from(b.map((x) => x & 255)).toString('base64'), sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, getProperties: () => ({}), setProperty() {}, deleteProperty() {}, getKeys: () => [] }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'compras@p.co' }), getEffectiveUser: () => ({ getEmail: () => 'compras@p.co' }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => (n === 'Nueva Base Solicitudes' ? sheet : null) }), flush() {} },
    DriveApp: {
      getFileById: (id) => {
        const f = driveFiles[id];
        if (!f) throw new Error('No existe ' + id);
        return { getBlob: () => ({ getContentType: () => f.type, getBytes: () => f.bytes.slice() }) };
      },
    },
  };
  const stub = () => new Proxy(function () { return stub(); }, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()) });
  for (const g of ['HtmlService', 'ContentService', 'UrlFetchApp', 'DocumentApp', 'MailApp', 'GmailApp', 'ScriptApp']) ctx[g] = stub();
  vm.createContext(ctx);
  new vm.Script(read('server/Code.gs'), { filename: 'Code.gs' }).runInContext(ctx);
  ctx._invoiceTodayIso_ = () => '2026-12-09';
  return { ctx, table, notes };
}

async function main() {
  const tw = loadTs('utils/invoice.ts');
  const reader = loadTs('utils/invoiceReader.ts');
  let env;
  try { env = loadGs(); } catch (e) { console.error('✗ No se pudo cargar server/Code.gs para la lectura de facturas:\n  ' + e.message); process.exit(1); }
  const { ctx, table, notes } = env;

  // 1. Regla gemela ----------------------------------------------------------------------------------------------------
  const PESOS = [null, undefined, '', 0, 12.6, -1, NaN, Infinity, '1234567', '1.234.567', '1.234.567,00', '1.234.567,5', '889.51', '889.518', '1,234,567',
    '$ 1.234.567', '12,5', 'abc', '1.23.456', '0', ' 25.267 ', 1e12, '500.000.001'];
  PESOS.forEach((x) => eq('pesos igual en los dos lados: ' + JSON.stringify(x), ctx._parseInvoicePesos_(x), tw.parseInvoicePesos(x)));
  eq('pesos: los formatos que se aceptan', ['1234567', '1.234.567', '1.234.567,00', '$ 1.234.567', '12,5', ''].map(tw.parseInvoicePesos), [1234567, 1234567, 1234567, 1234567, 13, 0]);
  eq('pesos: lo ambiguo no se adivina', ['889.51', '1,234,567', 'abc', '1.23.456'].map(tw.parseInvoicePesos), [null, null, null, null]);
  const NUMS = ['245-153345', ' fael  14088 ', '245153345.0', null, 'abc', 'TQT29792940', '245 153 345'];
  NUMS.forEach((x) => {
    eq('número igual en los dos lados: ' + JSON.stringify(x), ctx._normalizeInvoiceNumber_(x), tw.normalizeInvoiceNumber(x));
    eq('clave igual en los dos lados: ' + JSON.stringify(x), ctx._invoiceNumberKey_(x), tw.invoiceNumberKey(x));
  });
  eq('«245-153345», «245153345» y «245 153 345» son la misma factura', ['245-153345', '245153345', '245 153 345', '245153345.0'].map(tw.invoiceNumberKey), ['245153345', '245153345', '245153345', '245153345']);
  const T = '2026-12-09';
  const base = { number: '245153345', date: '2026-05-22', value: '540.000', iva: '102.600', taxes: '55.100', fee: '25.267', feeIva: '4.801', total: '727.768' };
  const CASES = [
    base,
    { number: '164355246', date: '2026-11-04', value: 1434000, iva: 272460, total: 1706460 },
    { ...base, number: '' },
    { ...base, number: 'ABC' },
    { ...base, date: '' },
    { ...base, date: '2026-02-30' },
    { ...base, date: '2026-12-10' },
    { ...base, date: '2024-12-31' },
    { ...base, value: '540.000,5' },
    { ...base, value: '889.51' },
    { ...base, total: '700.000' },
    { ...base, total: '0', value: 0, iva: 0, taxes: 0, fee: 0, feeIva: 0 },
    { ...base, total: '600.000.000', value: '600.000.000', iva: 0, taxes: 0, fee: 0, feeIva: 0 },
    { number: 'FE 117334', date: '2026-10-28', value: '580.000', iva: '110.200', total: '690.200' },
    { number: '245160831', date: '2026-11-05', value: 0, fee: '25.267', feeIva: '4.801', total: '30.068' },
  ];
  CASES.forEach((c, i) => eq('factura igual en los dos lados (caso ' + i + ')', ctx._normalizeInvoice_(c, T), tw.normalizeInvoice(c, T)));
  eq('una factura de tiquete válida: la columna de siempre es total − valor', tw.normalizeInvoice(base, T).value,
    { number: '245153345', date: '2026-05-22', value: 540000, iva: 102600, taxes: 55100, fee: 25267, feeIva: 4801, total: 727768, other: 187768 });
  eq('los errores en palabras', [CASES[2], CASES[5], CASES[6], CASES[10]].map((c) => tw.normalizeInvoice(c, T).error), [
    'Escriba el número de la factura.', 'La fecha de la factura 245153345 no es válida.', 'La fecha de la factura 245153345 no puede ser futura.',
    'Los valores de la factura 245153345 suman $727.768 y el total es $700.000.']);
  ok(!tw.normalizeInvoice(CASES[12], T).ok, 'un valor de más de $500 millones no pasa');
  ok(tw.normalizeInvoice(CASES[14], T).ok, 'una factura solo con el cargo de Aviatur (valor 0) sí pasa');

  // 2. El lector ---------------------------------------------------------------------------------------------------------
  const pt = loadTs('utils/pdfText.ts');
  const tText = await pt.pdfText(TICKET);
  ok(/245-153345/.test(tText) && /Total Factura/.test(tText) && /Aerolínea: CLIC AIR/.test(tText), 'el texto sale con la tabla ToUnicode de cada página (también con tildes)');
  ok(/^102\.600,00 IVA Tarifa 19,0%:$/m.test(tText), 'TJ con espaciado: la línea sale completa');
  ok(/^25\.267,00 CAT Resolución Aerocivil/m.test(tText), 'cadena hexadecimal: sale con la tabla de la fuente');
  const t = await reader.readInvoicePdf(TICKET);
  eq('tiquete: lo leído', { ok: t.ok, provider: t.provider, number: t.number, date: t.date, total: t.total, value: t.value, iva: t.iva, taxes: t.taxes, fee: t.fee, feeIva: t.feeIva, lines: t.lines.map((l) => l.kind) },
    { ok: true, provider: 'AVIATUR', number: '245153345', date: '2026-05-22', total: 727768, value: 540000, iva: 102600, taxes: 55100, fee: 25267, feeIva: 4801, lines: ['aereo', 'cargo'] });
  const h = await reader.readInvoicePdf(HOTEL);
  eq('hotel: lo leído', { ok: h.ok, number: h.number, date: h.date, total: h.total, value: h.value, iva: h.iva, taxes: h.taxes, fee: h.fee, lines: h.lines.map((l) => l.kind) },
    { ok: true, number: '164355246', date: '2026-11-04', total: 1706460, value: 1434000, iva: 272460, taxes: 0, fee: 0, lines: ['hotel'] });
  const pa = await reader.readInvoicePdf(PARTIDO);
  eq('número partido («118 .920,00») y total sin rótulo, impreso igual a la suma', [pa.ok, pa.iva, pa.total, pa.value, pa.taxes, pa.fee, pa.feeIva],
    [true, 118920, 823388, 625900, 48500, 25267, 4801]);
  const sn = await reader.readInvoicePdf(SIN_TOTAL);
  eq('sin rótulo y sin un total impreso que coincida: no se adivina', [sn.ok, sn.total], [false, null]);
  const ns = await reader.readInvoicePdf(NO_SUMA);
  eq('si los conceptos no suman el total, no propone', [ns.ok, ns.total, /no suman el total/.test(ns.reason || '')], [false, 700000, true]);
  const ot = await reader.readInvoicePdf(OTRO);
  eq('otro proveedor: no se adivina', [ot.ok, ot.provider, ot.reason], [false, null, 'No es una factura de Aviatur: escriba las cifras.']);
  const st = await reader.readInvoicePdf(SIN_TEXTO);
  eq('PDF sin texto (escaneado)', [st.ok, /no trae texto/.test(st.reason || '')], [false, true]);
  const junk = await reader.readInvoicePdf(new Uint8Array([1, 2, 3, 4]));
  eq('un archivo que no es PDF no revienta', junk.ok, false);
  // lo leído pasa la regla gemela tal cual
  const asInput = { number: t.number, date: t.date, value: t.value, iva: t.iva, taxes: t.taxes, fee: t.fee, feeIva: t.feeIva, total: t.total };
  ok(tw.normalizeInvoice(asInput, T).ok && ctx._normalizeInvoice_(asInput, T).ok, 'lo que propone el lector pasa la regla de los dos lados');

  // 3. El servidor -------------------------------------------------------------------------------------------------------
  const col = (hh) => table[0].indexOf(hh);
  const cell = (id, hh) => { const r = table.find((x) => x[0] === id); const c = col(hh); return c < 0 ? undefined : r[c]; };
  const throws = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };

  let reg = ctx.getInvoiceRegister('SOL-1');
  eq('registro: la factura 1 escrita a mano, su PDF reconocido por el nombre y los de la reserva fuera',
    [reg.canRegister, reg.freeSlots, reg.slots[0].filled, reg.slots[0].number, reg.files.map((f) => f.id + ':' + f.registeredSlot)],
    [true, 5, true, '245000001', ['f1:1', 'f2:null', 'f3:null']]);
  // una factura con solo la fecha escrita cuenta como ocupada: nunca se escribe encima
  table.find((x) => x[0] === 'SOL-4')[table[0].indexOf('FECHA DE FACTURA')] = '01/12/2026';
  eq('una factura con solo la fecha escrita cuenta como ocupada', [ctx.getInvoiceRegister('SOL-4').slots[0].filled, ctx.getInvoiceRegister('SOL-4').freeSlots], [true, 5]);
  table.find((x) => x[0] === 'SOL-4')[table[0].indexOf('FECHA DE FACTURA')] = '';
  eq('registro: APROBADO también se puede; PROCESADO no', [ctx.getInvoiceRegister('SOL-4').canRegister, ctx.getInvoiceRegister('SOL-3').canRegister], [true, false]);

  const pdf = ctx.getInvoicePdf('SOL-1', 'f2');
  eq('leer el PDF de la solicitud', [pdf.fileId, Buffer.from(pdf.data, 'base64').slice(0, 4).toString()], ['f2', '%PDF']);
  ok(/no es un soporte de la solicitud SOL-1/.test(throws(() => ctx.getInvoicePdf('SOL-1', 'g1'))), 'no se lee un PDF de otra solicitud');
  ok(/no es un soporte/.test(throws(() => ctx.getInvoicePdf('SOL-1', 'r1'))), 'no se leen los archivos de la reserva');
  ok(/no es un PDF/.test(throws(() => ctx.getInvoicePdf('SOL-4', 'k2'))), 'solo se leen PDF');

  const inv = { fileId: 'f2', number: '245153345', date: '2026-05-22', value: '540.000', iva: '102.600', taxes: '55.100', fee: '25.267', feeIva: '4.801', total: '727.768',
    read: { number: '245153345', date: '2026-05-22', value: 540000, iva: 102600, taxes: 55100, fee: 25267, feeIva: 4801, total: 727768 } };
  const before1 = JSON.stringify([1, 2, 3, 4, 5].map((k) => cell('SOL-1', SLOT_COLS[k - 1])));
  const res = ctx.registerInvoices('SOL-1', [inv], 'Compras@P.co');
  eq('registrar: va al siguiente espacio libre (la factura 2)', res.registered, [{ n: 2, number: '245153345', total: 727768 }]);
  eq('registrar: las columnas de siempre de la factura 2', ['FACTURA 2', 'FECHA FACTURA 2', 'VALOR FACTURA 2', 'IVA FACTURA 2', 'TOTAL FACTURA 2'].map((x) => cell('SOL-1', x)),
    [245153345, '22/05/2026', 540000, 187768, 727768]);
  eq('registrar: cada concepto en su columna nueva', ['DESGLOSE F2 IVA', 'DESGLOSE F2 TASAS E IMPUESTOS', 'DESGLOSE F2 CARGO AVIATUR', 'DESGLOSE F2 IVA CARGO AVIATUR'].map((x) => cell('SOL-1', x)),
    [102600, 55100, 25267, 4801]);
  ok(Object.values(notes).some((n) => /DESGLOSE|Desglose de la factura 2/.test(n)), 'las columnas nuevas llevan su nota');
  eq('registrar: la factura 1 (escrita a mano) no se toca', JSON.stringify([1, 2, 3, 4, 5].map((k) => cell('SOL-1', SLOT_COLS[k - 1]))), before1);
  const lect = JSON.parse(cell('SOL-1', 'LECTURA FACTURAS (JSON)'));
  eq('constancia: espacio, PDF, quién, lo leído y lo guardado', [lect.length, lect[0].n, lect[0].fileId, lect[0].fileName, lect[0].by, lect[0].edited, lect[0].saved.total, lect[0].read.fee],
    [1, 2, 'f2', 'factura-nueva.pdf', 'compras@p.co', false, 727768, 25267]);
  const ev = JSON.parse(cell('SOL-1', 'EVENTOS_JSON'));
  eq('evento: quién registró las facturas', ev.invoicesRegisteredBy && ev.invoicesRegisteredBy.email, 'compras@p.co');
  eq('el registro dice en qué factura quedó el PDF', ctx.getInvoiceRegister('SOL-1').files.map((f) => f.id + ':' + f.registeredSlot), ['f1:1', 'f2:2', 'f3:null']);

  eq('no se registra dos veces la misma factura en la solicitud', throws(() => ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'f3', number: '245-153345' }], 'compras@p.co')),
    'La factura 245-153345 ya está registrada en esta solicitud (factura 2).');
  eq('ni una registrada en otra solicitud', throws(() => ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'f3', number: '245000999' }], 'compras@p.co')),
    'La factura 245000999 ya está registrada en SOL-2.');
  eq('ni dos veces en el mismo envío', throws(() => ctx.registerInvoices('SOL-4', [{ ...inv, fileId: 'k1', number: '999001' }, { ...inv, fileId: 'k1', number: '999-001' }], 'compras@p.co')),
    'La factura 999-001 viene dos veces.');
  ok(/no es un soporte de esta solicitud/.test(throws(() => ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'g1', number: '777001' }], 'compras@p.co'))), 'el PDF tiene que ser de la solicitud');
  ok(/APROBADO o RESERVADO/.test(throws(() => ctx.registerInvoices('SOL-3', [{ ...inv, fileId: 'h1', number: '777002' }], 'compras@p.co'))), 'con la solicitud PROCESADO no se registra');
  ok(/suman/.test(throws(() => ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'f3', number: '777003', total: '1' }], 'compras@p.co'))), 'el servidor revisa que sumen el total');
  const before4 = JSON.stringify(table.find((x) => x[0] === 'SOL-4'));
  const many = [1, 2, 3, 4, 5, 6, 7].map((k) => ({ ...inv, fileId: 'k1', number: '88800' + k }));
  ok(/hasta 6 facturas/.test(throws(() => ctx.registerInvoices('SOL-4', many, 'compras@p.co'))), 'máximo 6 por envío');
  eq('un error no escribe nada', JSON.stringify(table.find((x) => x[0] === 'SOL-4')), before4);

  // corregido por el área de compras: la constancia lo dice
  ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'f3', number: '164355246', value: '1.434.000', iva: '272.460', taxes: 0, fee: 0, feeIva: 0, total: '1.706.460',
    read: { number: '164355246', value: 1430000, iva: 272460, total: 1706460 } }], 'compras@p.co');
  const lect2 = JSON.parse(cell('SOL-1', 'LECTURA FACTURAS (JSON)'));
  eq('constancia: si el área de compras corrigió lo leído, queda marcado', [lect2.length, lect2[1].n, lect2[1].edited], [2, 3, true]);
  // sin espacios libres
  ['FACTURA 4', 'FACTURA 5', 'FACTURA 6'].forEach((hh, k) => { table.find((x) => x[0] === 'SOL-1')[col(hh)] = '1000' + k; });
  ok(/Quedan 0 espacios/.test(throws(() => ctx.registerInvoices('SOL-1', [{ ...inv, fileId: 'f1', number: '555001' }], 'compras@p.co'))), 'sin espacios libres no se registra');

  // dispatch y medición
  const gs = read('server/Code.gs');
  const adminList = /const adminOnlyActions = \[([^\]]*)\]/.exec(gs)[1];
  ['getInvoiceRegister', 'getInvoicePdf', 'registerInvoices'].forEach((a) => ok(adminList.indexOf("'" + a + "'") > -1, a + ' es solo para administradores'));
  ok(/'registerInvoices'\]\.includes\(action\)/.test(gs), 'registrar facturas corre bajo el candado (escritura)');
  ok(/case 'registerInvoices': result = registerInvoices\(payload\.requestId, payload\.invoices, currentUserEmail\)/.test(gs), 'quién registra sale de la sesión, no del navegador');
  ok(ctx.MED_TASKS_BY_ID.registrar_facturas && ctx.MED_TASKS_BY_ID.registrar_facturas.admin === true, 'la medición tiene la tarea registrar_facturas (administrador)');

  // 4. La app ------------------------------------------------------------------------------------------------------------
  const modal = read('components/InvoiceValidationModal.tsx');
  const support = read('components/SupportUploadModal.tsx');
  ok(/useWorkTask\('registrar_facturas'/.test(modal), '«Validar valores» mide su tiempo');
  ok(/normalizeInvoice\(/.test(modal) && /readInvoicePdf\(/.test(modal) && /<DateInput/.test(modal), 'la ventana usa el lector, la regla gemela y DateInput');
  ok(!/type="number"/.test(modal) && !/type="date"/.test(modal), 'sin campos type="number" (#A79) ni type="date" (#A105)');
  ok(/gasService\.getInvoiceRegister/.test(support) && /<InvoiceValidationModal/.test(support) && /data-validate-invoices/.test(support), 'Soportes ofrece «Validar valores»');
  ok(/catch\(\(e\) => \{ console\.warn\('getInvoiceRegister/.test(support), 'con un servidor anterior, Soportes sigue como antes (sin el botón)');
  ok(!/import\(/.test(modal + read('utils/pdfText.ts') + read('utils/invoiceReader.ts')), 'sin cargas bajo demanda (#A96)');

  if (failures.length) {
    console.error('✗ Lectura de facturas (#A143): ' + failures.length + ' falla(s), ' + passes + ' bien.');
    failures.forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ Lectura de facturas (#A143): ' + passes + ' comprobaciones — regla gemela, lector con PDF sintéticos (tiquete, hotel, no suma, otro proveedor, sin texto) y registro en la hoja sin sobrescribir.');
}

// El generador de PDF sintéticos también lo usa la prueba de punta a punta del agente (entorno local).
module.exports = { makePdf };
if (require.main === module) {
  main().catch((e) => { console.error('✗ Lectura de facturas (#A143): ' + (e && e.stack || e)); process.exit(1); });
}
