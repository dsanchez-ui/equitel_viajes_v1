#!/usr/bin/env node
/**
 * Verifica #A141 (pedido de Laura, 4-dic-2026): quien no tiene cédula colombiana se registra con su número de
 * pasaporte, y quien tiene cédula puede tener además su número de pasaporte, que solo ve el área de compras.
 *
 *   1. Las reglas gemelas dan lo mismo en los dos lados:
 *        server/Code.gs  → _sanitizeCedula_, _docIdHasLetters_, _validatePassportNumber_, _validateOptionalPassport_
 *        utils/document.ts → normalizeDocId, docIdHasLetters, validatePassportNumber, validateOptionalPassport
 *      y, con una cédula (sin letras), el documento queda igual que con la regla de antes (solo dígitos).
 *   2. Corre `server/Code.gs` completo sobre una hoja SINTÉTICA en memoria (sin datos reales ni correos):
 *      crear y editar usuarios con pasaporte, el directorio, la consulta del formulario, el plan de la
 *      solicitud (tipo de documento y pasaportes opcionales), el detalle para administradores y el rótulo.
 *   3. Revisa en el código lo que no se puede correr aquí: el formulario, el detalle y el sidebar.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'server', 'Code.gs'), 'utf8');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let failures = 0;
let passes = 0;
function ok(cond, msg) {
  if (cond) { passes++; return; }
  failures++;
  console.error('  ✗ ' + msg);
}
function throwsLike(fn, re, msg) {
  try { fn(); } catch (e) { ok(re.test(String(e && e.message)), msg + ' (mensaje: ' + (e && e.message) + ')'); return; }
  ok(false, msg + ' (no lanzó)');
}

// ---------------------------------------------------------------------------------------------------------
// 1. Gemelos
// ---------------------------------------------------------------------------------------------------------
function loadFrontend() {
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'));
  const out = esbuild.transformSync(read('utils/document.ts'), { loader: 'ts', format: 'cjs' });
  const mod = { exports: {} };
  new vm.Script(out.code, { filename: 'document.ts' }).runInNewContext({ module: mod, exports: mod.exports, require });
  for (const f of ['normalizeDocId', 'docIdHasLetters', 'validatePassportNumber', 'validateOptionalPassport', 'passengerDocType', 'docTypeLabel']) {
    if (typeof mod.exports[f] !== 'function') throw new Error('utils/document.ts no exporta ' + f + '()');
  }
  return mod.exports;
}

const oldRule = (raw) => (raw === null || raw === undefined ? '' : String(raw).replace(/\D+/g, '').substring(0, 30));

// ---------------------------------------------------------------------------------------------------------
// 2. Hoja sintética
// ---------------------------------------------------------------------------------------------------------
// Como Sheets: un texto que empieza con apóstrofo se guarda como texto, sin el apóstrofo.
const asSheets = (v) => (typeof v === 'string' && v.charAt(0) === "'" ? v.substring(1) : v);

function makeSheet(name, table) {
  const width = () => table.reduce((m, r) => Math.max(m, r.length), 0);
  return {
    getName: () => name,
    getLastRow: () => {
      let n = table.length;
      while (n > 0 && table[n - 1].every((v) => v === '' || v === null || v === undefined)) n--;
      return n;
    },
    getLastColumn: () => width(), getMaxColumns: () => width(), getMaxRows: () => table.length,
    insertColumnsAfter() {}, setColumnWidth() {}, setFrozenRows() {}, hideSheet() {},
    appendRow(vals) { table.push(vals.map(asSheets)); },
    deleteRow(r) { table.splice(r - 1, 1); },
    getRange(r, c, nr, nc) {
      nr = nr || 1; nc = nc || 1;
      const grow = () => {
        while (table.length < r - 1 + nr) table.push(new Array(width()).fill(''));
        table.forEach((row) => { while (row.length < c - 1 + nc) row.push(''); });
      };
      const rng = {
        getValue: () => (table[r - 1] || [])[c - 1] ?? '',
        getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = table[r - 1 + i] || []; const o = row.slice(c - 1, c - 1 + nc); while (o.length < nc) o.push(''); out.push(o); } return out; },
        setValue: (v) => { grow(); table[r - 1][c - 1] = asSheets(v); return rng; },
        setValues: (vals) => { grow(); vals.forEach((row, i) => row.forEach((v, j) => { table[r - 1 + i][c - 1 + j] = asSheets(v); })); return rng; },
        clearContent: () => { grow(); for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) table[r - 1 + i][c - 1 + j] = ''; return rng; },
        setNote: () => rng, setFontWeight: () => rng, setBackground: () => rng, setFontColor: () => rng, setNumberFormat: () => rng,
      };
      return rng;
    },
  };
}

const USERS_HEAD = ['Cedula', 'Nombre', 'Correo', 'Empresa', 'Sede', 'Centro de Costo', 'Cedulas Aprobadores', 'Correos Aprobadores (auto)',
  'Nombres Aprobadores (auto)', 'PIN', 'Pasaporte Fecha', 'Pasaporte File ID', 'Fecha Nacimiento', 'Celular'];
const BIRTH = new Date(Date.UTC(1990, 4, 6, 12));
const user = (ced, name, email, approver) => [ced, name, email, 'Cumandes', 'BOGOTA', '20101', approver || '', '', '', 'hash', '', '', BIRTH, '3001234567'];

function load() {
  const m = /const HEADERS_REQUESTS = (\[[\s\S]*?\]);/.exec(SRC);
  // eslint-disable-next-line no-new-func
  const H = new Function('return ' + m[1])();
  const tables = {
    req: [H.slice()],
    users: [USERS_HEAD.slice(),
      user(1010, 'PEREZ ANA', 'aperez@p.co', '1010'),
      user(1020, 'GOMEZ LUIS', 'lgomez@p.co', '1010')],
  };
  const sheets = { 'Nueva Base Solicitudes': makeSheet('Nueva Base Solicitudes', tables.req), USUARIOS: makeSheet('USUARIOS', tables.users) };
  const fmt = (d, tz, f) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d).map((x) => [x.type, x.value]));
    const hour = p.hour === '24' ? '00' : p.hour;
    return f.replace(/yyyy|MM|dd|HH|mm|M|d|H/g, (t) => ({ yyyy: p.year, MM: p.month, dd: p.day, HH: hour, mm: p.minute, M: String(+p.month), d: String(+p.day), H: String(+hour) })[t]);
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} }, Logger: { log() {} },
    Utilities: { formatDate: fmt, getUuid: () => crypto.randomUUID(), sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, getProperties: () => ({}), setProperty() {}, deleteProperty() {}, getKeys: () => [] }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {}, getAll: () => ({}), putAll() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {}, hasLock: () => true }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'dsanchez@equitel.com.co' }), getEffectiveUser: () => ({ getEmail: () => 'dsanchez@equitel.com.co' }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; } }),
      flush() {},
      getUi: () => { throw new Error('getUi no está disponible fuera de la hoja'); },
    },
    MailApp: { sendEmail() { throw new Error('no debe enviar'); } }, GmailApp: { sendEmail() { throw new Error('no debe enviar'); }, getAliases: () => [] },
  };
  const stub = () => new Proxy(function () { return stub(); }, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()) });
  for (const g of ['DriveApp', 'ContentService', 'UrlFetchApp', 'DocumentApp', 'ScriptApp', 'HtmlService']) ctx[g] = stub();
  const NOW = Date.parse('2026-12-04T15:00:00Z');
  ctx.Date = class extends Date {
    constructor(...a) { super(...(a.length ? a : [NOW])); }
    static now() { return NOW; }
  };
  vm.createContext(ctx);
  new vm.Script(SRC, { filename: 'Code.gs' }).runInContext(ctx);
  const run = (expr, vars) => { Object.assign(ctx, vars || {}); return vm.runInContext(expr, ctx); };
  return { ctx, run, tables, H };
}

function main() {
  let front;
  let env;
  try {
    front = loadFrontend();
    env = load();
  } catch (e) {
    console.error('✗ No se pudo cargar el código: ' + e.message);
    process.exit(1);
  }
  const { run, tables } = env;
  const back = {
    normalize: (x) => run('_sanitizeCedula_(__x)', { __x: x }),
    letters: (x) => run('_docIdHasLetters_(__x)', { __x: x }),
    passport: (x) => JSON.parse(JSON.stringify(run('_validatePassportNumber_(__x)', { __x: x }))),
    optional: (x) => JSON.parse(JSON.stringify(run('_validateOptionalPassport_(__x)', { __x: x }))),
  };

  // --- 1. gemelos y compatibilidad -----------------------------------------------------------------------
  const IDS = ['1.234.567', ' 80091033 ', 1020304050, 1020304050.0, '79 123-456', 'ab 123456', 'AB-123.456', 'x1y2z3', 'Ñ12345',
    '0012345', '1E5', '', null, undefined, '  ', 'CC 1234', 'p@ss#port 99', '12345678901234567890123456789012345'];
  for (const raw of IDS) {
    ok(back.normalize(raw) === front.normalizeDocId(raw), `normalizar ${JSON.stringify(raw)}: servidor «${back.normalize(raw)}» ≠ app «${front.normalizeDocId(raw)}»`);
    ok(back.letters(raw) === front.docIdHasLetters(raw), `¿tiene letras? ${JSON.stringify(raw)}: servidor y app difieren`);
    if (!/[a-zA-Z]/.test(String(raw == null ? '' : raw))) {
      ok(back.normalize(raw) === oldRule(raw), `una cédula ${JSON.stringify(raw)} debe quedar igual que antes de #A141 («${oldRule(raw)}»)`);
    }
  }
  // [entrada, ok obligatorio, valor]
  const PASSPORTS = [
    ['AB123456', true, 'AB123456'], ['ab 123 456', true, 'AB123456'], ['PE-089.123', true, 'PE089123'], ['123456789', true, '123456789'],
    ['0012345', true, '0012345'], ['X1234', true, 'X1234'], ['A1B2C3D4E5F6G7H8I9J0', true, 'A1B2C3D4E5F6G7H8I9J0'],
    ['', false], ['AB12', false], ['ABCDEFG', false], ['A1B2C3D4E5F6G7H8I9J0K', false], ['----', false],
  ];
  for (const [raw, expOk, expVal] of PASSPORTS) {
    const b = back.passport(raw);
    const f = front.validatePassportNumber(raw);
    ok(b.ok === expOk, `pasaporte ${JSON.stringify(raw)}: el servidor dice ok=${b.ok}, se esperaba ${expOk}`);
    ok(b.ok === f.ok && b.value === f.value && (b.error || '') === (f.error || ''), `pasaporte ${JSON.stringify(raw)}: servidor y app difieren (${JSON.stringify(b)} vs ${JSON.stringify(f)})`);
    if (expOk) ok(b.value === expVal, `pasaporte ${JSON.stringify(raw)} se guarda «${expVal}», no «${b.value}»`);
    const bo = back.optional(raw);
    const fo = front.validateOptionalPassport(raw);
    ok(JSON.stringify(bo) === JSON.stringify(fo), `pasaporte opcional ${JSON.stringify(raw)}: servidor y app difieren`);
  }
  ok(back.optional('').ok && back.optional('   ').ok && back.optional(null).ok, 'el número de pasaporte opcional acepta vacío');
  ok(front.passengerDocType({ idNumber: 'AB123' }) === 'PASAPORTE' && front.passengerDocType({ idNumber: '123', idType: 'PASAPORTE' }) === 'PASAPORTE'
    && front.passengerDocType({ idNumber: '123' }) === 'CC', 'passengerDocType: letras o idType = pasaporte; si no, cédula');
  ok(front.docTypeLabel('PASAPORTE') === 'Pasaporte' && front.docTypeLabel('CC') === 'CC', 'docTypeLabel: «Pasaporte» / «CC»');

  // --- 2. servidor ---------------------------------------------------------------------------------------
  ok(run("_docIdNeedsText_('1234567')") === false && run("_docIdNeedsText_(80091033)") === false && run("_docIdNeedsText_('')") === false, 'una cédula se escribe como siempre');
  ok(run("_docIdNeedsText_('0012345')") && run("_docIdNeedsText_('1E5')") && run("_docIdNeedsText_('AB123')"),
    'un pasaporte va en una celda con formato de texto, para que Sheets no lo vuelva número');
  ok(run("_docLabel_('AB123456')") === 'Pasaporte AB123456' && run("_docLabel_('123', 'PASAPORTE')") === 'Pasaporte 123' && run("_docLabel_('80091033')") === 'CC 80091033',
    'rótulo del documento en mensajes y correos');

  const base = { nombre: 'SMITH JOHN', correo: 'jsmith@p.co', empresa: 'Equitel', sede: 'BOGOTA', centroCosto: '20101', cedulasAprobadores: '1010', fechaNacimiento: '1985-03-02' };
  // Crear con pasaporte
  run('usuarios_create(__d)', { __d: Object.assign({}, base, { cedula: 'ab 123 456', tipoDocumento: 'PASAPORTE' }) });
  const uh = tables.users[0];
  const colTipo = uh.indexOf('Tipo Documento');
  const colPas = uh.indexOf('Numero Pasaporte');
  const smith = tables.users.find((r) => r[2] === 'jsmith@p.co');
  ok(!!smith && smith[0] === 'AB123456', 'con pasaporte, la columna A guarda el pasaporte en mayúsculas (' + (smith && smith[0]) + ')');
  ok(colTipo > 13 && smith[colTipo] === 'PASAPORTE', 'la columna «Tipo Documento» se crea al final y dice PASAPORTE');
  ok(colPas === -1, 'sin número de pasaporte que guardar no se crea «Numero Pasaporte»');
  // Pasaporte solo con números y cero al comienzo: queda como texto
  run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'mrossi@p.co', nombre: 'ROSSI MARIO', cedula: '0012345', tipoDocumento: 'PASAPORTE' }) });
  const rossi = tables.users.find((r) => r[2] === 'mrossi@p.co');
  ok(rossi && rossi[0] === '0012345', 'un pasaporte «0012345» no pierde los ceros (' + (rossi && rossi[0]) + ')');
  // Errores
  throwsLike(() => run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'x1@p.co', cedula: 'AB12', tipoDocumento: 'PASAPORTE' }) }), /pasaporte válido/, 'un pasaporte corto se rechaza');
  throwsLike(() => run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'x2@p.co', cedula: '12A345', tipoDocumento: 'CC' }) }), /solo lleva números/, 'una cédula con letras se rechaza');
  throwsLike(() => run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'x3@p.co', cedula: 'AB123456', tipoDocumento: 'PASAPORTE' }) }), /Ya existe/, 'un pasaporte repetido se rechaza');
  throwsLike(() => run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'x4@p.co', cedula: '5551234', pasaporte: 'ZZ' }) }), /pasaporte válido/, 'un número de pasaporte opcional mal escrito se rechaza');
  // Crear con cédula y número de pasaporte
  run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'mlopez@p.co', nombre: 'LOPEZ MARTA', cedula: '5551234', pasaporte: 'xy 987654' }) });
  const colPas2 = tables.users[0].indexOf('Numero Pasaporte');
  const lopez = tables.users.find((r) => r[2] === 'mlopez@p.co');
  ok(colPas2 > 13 && lopez[colPas2] === 'XY987654', 'con cédula, el número de pasaporte opcional se guarda en «Numero Pasaporte»');
  ok(!lopez[tables.users[0].indexOf('Tipo Documento')], 'con cédula, «Tipo Documento» queda vacío');
  // Sin la clave tipoDocumento (sidebar anterior), como antes
  run('usuarios_create(__d)', { __d: Object.assign({}, base, { correo: 'old@p.co', nombre: 'ANTERIOR SIDEBAR', cedula: '7778889' }) });
  ok(tables.users.find((r) => r[2] === 'old@p.co')[0] === '7778889', 'sin la clave tipoDocumento se crea con cédula, como antes');

  // Lista del sidebar y panel móvil
  const list = JSON.parse(JSON.stringify(run('usuarios_listAll()')));
  const lSmith = list.find((u) => u.correo === 'jsmith@p.co');
  const lLopez = list.find((u) => u.correo === 'mlopez@p.co');
  const lAna = list.find((u) => u.correo === 'aperez@p.co');
  ok(lSmith.tipoDocumento === 'PASAPORTE' && lLopez.tipoDocumento === 'CC' && lAna.tipoDocumento === 'CC', 'la lista dice el tipo de documento de cada persona');
  ok(lLopez.pasaporte === 'XY987654' && lAna.pasaporte === '', 'la lista del sidebar trae el número de pasaporte');
  const mobile = JSON.parse(JSON.stringify(run("_adminMobileApi_('dsanchez@equitel.com.co').usuarios_listAll()")));
  ok(mobile.length > 0 && mobile.every((u) => !('pasaporte' in u) && !('fechaNacimiento' in u)), 'la lista del panel móvil no trae números de pasaporte');
  const detail = JSON.parse(JSON.stringify(run("_usuariosGetUserDetail_('5551234')")));
  ok(detail.pasaporte === 'XY987654', 'el panel móvil pide el número de pasaporte al abrir a la persona');

  // Editar
  run("usuarios_update('5551234', __d)", { __d: Object.assign({}, base, { correo: 'mlopez@p.co', nombre: 'LOPEZ MARTA', cedula: '5551234' }) });
  ok(tables.users.find((r) => r[2] === 'mlopez@p.co')[colPas2] === 'XY987654', 'editar sin la clave pasaporte no lo toca');
  run("usuarios_update('5551234', __d)", { __d: Object.assign({}, base, { correo: 'mlopez@p.co', nombre: 'LOPEZ MARTA', cedula: '5551234', tipoDocumento: 'CC', pasaporte: 'XY111222' }) });
  ok(tables.users.find((r) => r[2] === 'mlopez@p.co')[colPas2] === 'XY111222', 'desde Gestión de Usuarios se reemplaza el número (pasaporte renovado)');
  run("usuarios_update('7778889', __d)", { __d: Object.assign({}, base, { correo: 'old@p.co', nombre: 'ANTERIOR SIDEBAR', cedula: 'k 445566', tipoDocumento: 'PASAPORTE' }) });
  const old = tables.users.find((r) => r[2] === 'old@p.co');
  ok(old[0] === 'K445566' && old[tables.users[0].indexOf('Tipo Documento')] === 'PASAPORTE', 'se puede cambiar una cédula por un pasaporte');
  throwsLike(() => run("usuarios_update('K445566', __d)", { __d: Object.assign({}, base, { correo: 'old@p.co', nombre: 'ANTERIOR SIDEBAR', cedula: 'K445566', tipoDocumento: 'CC' }) }),
    /solo lleva números/, 'volver a cédula con un documento con letras se rechaza');

  // Directorio (lo recibe cualquier usuario): el tipo sí, el número de pasaporte nunca
  const dir = JSON.parse(JSON.stringify(run('getIntegrantesData()')));
  const dSmith = dir.find((i) => i.email === 'jsmith@p.co');
  const dLopez = dir.find((i) => i.email === 'mlopez@p.co');
  ok(dSmith && dSmith.idType === 'PASAPORTE' && dSmith.idNumber === 'AB123456', 'el directorio marca a quien se registró con pasaporte');
  ok(dLopez && !('idType' in dLopez), 'el directorio no marca a quien tiene cédula');
  ok(dir.every((i) => !('pasaporte' in i) && !('passport' in i) && JSON.stringify(i).indexOf('XY111222') === -1), 'el directorio nunca trae un número de pasaporte');

  // Aprobador del primer pasajero, comparando normalizado
  const appr = run("_resolveApproverForFirstPassenger_('ab123456', false)");
  ok(appr && appr.email === 'aperez@p.co', 'el aprobador de quien se registró con pasaporte se encuentra');

  // Consulta del formulario: booleanos, nunca el número
  const st = JSON.parse(JSON.stringify(run("getBirthdateStatus(['AB123456', '5551234', '1020', '999000111'])")));
  const s = Object.fromEntries(st.map((x) => [x.cedula, x]));
  ok(s.AB123456.docType === 'PASAPORTE' && s.AB123456.hasPassportNumber === true, 'consulta: con pasaporte como documento ya «tiene» pasaporte');
  ok(s['5551234'].docType === 'CC' && s['5551234'].hasPassportNumber === true, 'consulta: con cédula y número guardado');
  ok(s['1020'].hasPassportNumber === false && s['999000111'].registered === false && s['999000111'].hasPassportNumber === false, 'consulta: sin número / externo');
  ok(JSON.stringify(st).indexOf('XY111222') === -1, 'la consulta del formulario nunca devuelve el número de pasaporte');

  // Plan de la solicitud
  const plan = (d) => JSON.parse(JSON.stringify(run('_planPassengerDocs_(__d)', { __d: d })));
  const p1 = plan({ passengers: [
    { name: 'SMITH JOHN', idNumber: 'AB123456' },              // registrado con pasaporte
    { name: 'GOMEZ LUIS', idNumber: '1020' },                  // registrado con cédula, sin número
    { name: 'EXTERNO LETRAS', idNumber: 'ZX998877' },          // externo con letras
    { name: 'EXTERNO MARCADO', idNumber: '445566778', idType: 'PASAPORTE' }, // externo numérico marcado
    { name: 'EXTERNO CEDULA', idNumber: '80091033' }],          // externo con cédula
  passengerPassports: { 1020: 'gl 556677', 80091033: 'EC 445566', AB123456: 'NO SE USA', 77777: 'NO ES PASAJERO' } });
  ok(p1.types.AB123456 === 'PASAPORTE' && p1.types.ZX998877 === 'PASAPORTE' && p1.types['445566778'] === 'PASAPORTE', 'plan: los tres pasaportes quedan marcados');
  ok(!p1.types['1020'] && !p1.types['80091033'], 'plan: las cédulas no se marcan');
  ok(p1.registered['1020'] === 'GL556677' && Object.keys(p1.registered).length === 1, 'plan: el número del registrado con cédula va a USUARIOS');
  ok(p1.external['80091033'] === 'EC445566' && Object.keys(p1.external).length === 1, 'plan: el del externo con cédula va en la solicitud; el de un pasaporte y el de quien no es pasajero se ignoran');
  const p2 = plan({ passengers: [{ name: 'MARCADO POR ERROR', idNumber: '1020', idType: 'PASAPORTE' }] });
  ok(!p2.types['1020'], 'plan: a un registrado con cédula el navegador no lo vuelve pasaporte');
  throwsLike(() => plan({ passengers: [{ name: 'CORTO', idNumber: 'AB12' }] }), /pasaporte no válido/, 'plan: el pasaporte de un externo debe ser válido');
  throwsLike(() => plan({ passengers: [{ name: 'GOMEZ LUIS', idNumber: '1020' }], passengerPassports: { 1020: 'ZZ' } }), /es opcional/, 'plan: un número opcional mal escrito se rechaza');
  const p3 = plan({ passengers: [{ name: 'LOPEZ MARTA', idNumber: '5551234' }], passengerPassports: { 5551234: 'OTRO 123456' } });
  ok(Object.keys(p3.registered).length === 0, 'plan: no reemplaza un número de pasaporte ya guardado');
  ok(JSON.stringify(plan({ passengers: [{ name: 'GOMEZ LUIS', idNumber: '1020' }] })) === JSON.stringify({ types: {}, registered: {}, external: {} }), 'plan: un formulario anterior (sin la clave) no cambia nada');

  // Se guarda una sola vez
  const colPasNow = tables.users[0].indexOf('Numero Pasaporte');
  ok(run("_fillUsuariosPassports_({ '1020': 'GL556677' })") === 1 && tables.users.find((r) => r[2] === 'lgomez@p.co')[colPasNow] === 'GL556677', 'el número se completa en USUARIOS');
  ok(run("_fillUsuariosPassports_({ '1020': 'OTRO999' })") === 0 && tables.users.find((r) => r[2] === 'lgomez@p.co')[colPasNow] === 'GL556677', 'y no se reemplaza después');

  // Validación de la solicitud: el documento llega normalizado
  const data = { requesterEmail: 'a@p.co', company: 'Equitel', origin: 'BOGOTA', destination: 'MIAMI', departureDate: '2026-12-20',
    passengers: [{ name: 'SMITH JOHN', idNumber: 'ab-123 456' }, { name: 'GOMEZ LUIS', idNumber: '1.020' }] };
  run('validateRequestInput_(__d)', { __d: data });
  ok(data.passengers[0].idNumber === 'AB123456' && data.passengers[1].idNumber === '1020', 'la solicitud guarda el documento normalizado');

  // Fila de solicitud: rótulo para todos y pasaporte solo en el detalle de administradores
  const H = (h) => run('H(__h)', { __h: h });
  run("_ensureRequestColumn_(REQUEST_DOC_TYPES_HEADER, ''); _ensureRequestColumn_(REQUEST_PASSPORTS_HEADER, '')");
  const width = tables.req[0].length;
  const row = new Array(width).fill('');
  const set = (h, v) => { const i = H(h); if (i < 0) throw new Error('falta la columna ' + h); row[i] = v; };
  set('NOMBRE PERSONA 1', 'SMITH JOHN'); set('CÉDULA PERSONA 1', 'AB123456');
  set('NOMBRE PERSONA 2', 'EXTERNO MARCADO'); set('CÉDULA PERSONA 2', 445566778);
  set('NOMBRE PERSONA 3', 'EXTERNO CEDULA'); set('CÉDULA PERSONA 3', 80091033);
  set('NOMBRE PERSONA 4', 'GOMEZ LUIS'); set('CÉDULA PERSONA 4', 1020);
  set('TIPO DOCUMENTO PASAJEROS (JSON)', JSON.stringify({ AB123456: 'PASAPORTE', 445566778: 'PASAPORTE' }));
  set('PASAPORTES PASAJEROS (JSON)', JSON.stringify({ 80091033: 'EC445566' }));
  const req = JSON.parse(JSON.stringify(run('mapRowToRequest(__r, true)', { __r: row })));
  const types = req.passengers.map((p) => p.idType || 'CC');
  ok(JSON.stringify(types) === JSON.stringify(['PASAPORTE', 'PASAPORTE', 'CC', 'CC']), 'la solicitud dice quién viaja con pasaporte (' + types.join(', ') + ')');
  ok(JSON.stringify(req).indexOf('EC445566') === -1 && JSON.stringify(req).indexOf('GL556677') === -1, 'la solicitud que recibe cualquiera no trae números de pasaporte');
  const info = JSON.parse(JSON.stringify(run("_passengerAdminInfoFromRow_(__r, 'SOL-TEST')", { __r: row })));
  const byCed = Object.fromEntries(info.map((x) => [x.cedula, x]));
  ok(byCed.AB123456.docType === 'PASAPORTE' && byCed.AB123456.passport === 'AB123456', 'detalle: el registrado con pasaporte');
  ok(byCed['445566778'].docType === 'PASAPORTE' && byCed['445566778'].passport === '445566778', 'detalle: el externo con pasaporte numérico');
  ok(byCed['80091033'].docType === 'CC' && byCed['80091033'].passport === 'EC445566', 'detalle: el pasaporte del externo con cédula');
  ok(byCed['1020'].docType === 'CC' && byCed['1020'].passport === 'GL556677', 'detalle: el pasaporte del registrado con cédula');

  // --- 3. lo que no se corre aquí ------------------------------------------------------------------------
  const gs = SRC;
  ok(/case 'getRequestById'[\s\S]{0,1500}passengerAdminInfo/.test(gs) || /result\.passengerAdminInfo = _passengerAdminInfoFromRow_/.test(gs), 'el detalle con pasaportes sigue llegando solo por getRequestById');
  ok(/const _docPlan = _planPassengerDocs_\(data\)/.test(gs) && /_fillUsuariosPassports_\(_docPlan\.registered\)/.test(gs)
    && /set\(REQUEST_DOC_TYPES_HEADER/.test(gs) && /set\(REQUEST_PASSPORTS_HEADER/.test(gs), 'createNewRequest valida y guarda el plan del documento');
  ok(/_docIdNeedsText_\(p\[i\]\.idNumber\)[\s\S]{0,120}_docTextCols\.push/.test(gs) && /_docTextCols\.forEach\(function\(ci\) \{ sheet\.getRange\(targetRow, ci \+ 1\)\.setNumberFormat\('@'\)/.test(gs)
    && /if \(_docIdNeedsText_\(data\.cedula\)\) sheet\.getRange\(rowNumber, 1\)\.setNumberFormat\('@'\)/.test(gs),
    'un pasaporte se escribe en una celda con formato de texto (solicitud y USUARIOS), antes de escribir');
  ok(/if \(x\.idType\) o\.idType = x\.idType/.test(gs), '«Cambiar mi viaje» conserva el tipo de documento de cada pasajero');
  const form = read('components/RequestForm.tsx');
  ok(!/field === 'idNumber'\)\s*\{\s*finalValue = value\.replace\(\/\[\^0-9\]\/g/.test(form) && /finalValue = normalizeDocId\(value\)/.test(form), 'el formulario acepta letras en el documento del pasajero');
  ok(/Cédula o pasaporte \*/.test(form) && /data-doc-passport-check/.test(form) && /data-passport-for/.test(form), 'el formulario tiene «Cédula o pasaporte», la casilla y el número opcional');
  ok(/passengerPassports: passportsPayload/.test(form) && (form.match(/passengerPassports: passportsPayload/g) || []).length === 2, 'las dos maneras de enviar (normal y multidestino) mandan los pasaportes');
  const info2 = read('components/RequestInfoSections.tsx');
  ok(/sanitizeCedula = \(raw: string\) => normalizeDocId\(raw\)/.test(info2) && /<PassengerDocText passenger=\{p\} \/>/.test(info2) && /PassengerPassportPart/.test(info2),
    'el detalle normaliza igual, rotula el documento y muestra el pasaporte a los administradores');
  const sb = read('server/AdminSidebar.html');
  ok(/id="f_tipoDoc"/.test(sb) && /id="f_pasaporte"/.test(sb) && /tipoDocumento: isPassportDocType\(\) \? 'PASAPORTE' : 'CC'/.test(sb) && /attachDocIdInput\('f_cedula'\)/.test(sb),
    'Gestión de Usuarios tiene el tipo de documento y el número de pasaporte');

  // #A142: otra nacionalidad = una fila aparte por pasaporte con el MISMO correo. Se ejecutan las funciones reales del panel
  // (checkDuplicates, isPassportProfileGroup) con un DOM mínimo y una lista de usuarios de prueba.
  {
    const grab = (name) => {
      const start = sb.indexOf('function ' + name + '(');
      ok(start > -1, 'el panel tiene ' + name);
      let depth = 0, i = sb.indexOf('{', start);
      for (; i < sb.length; i++) { if (sb[i] === '{') depth++; else if (sb[i] === '}' && --depth === 0) break; }
      return sb.slice(start, i + 1);
    };
    const harness = new Function('fields', 'allUsers', 'currentEditing', 'docType', [
      'var alerts = {}; var btnSave = { disabled: false, title: "" };',
      'var document = { getElementById: function(id) { if (id === "btnSave") return btnSave; return { value: fields[id] || "" }; } };',
      'function renderDupeAlert(id, match, type, headline) { alerts[id] = match ? { type: type, headline: headline } : null; }',
      'function isPassportDocType() { return docType === "PASAPORTE"; }',
      grab('normalizeDocId'), grab('cleanDocIdValue'), grab('checkDuplicates'), grab('isPassportProfileGroup'),
      'checkDuplicates();',
      'return { alerts: alerts, blocked: btnSave.disabled, isPassportProfileGroup: isPassportProfileGroup };'
    ].join('\n'));
    const users = [
      { cedula: '52111222', nombre: 'ANA PRUEBA', correo: 'ana@equitel.com.co', tipoDocumento: 'CC' },
      { cedula: 'PE0123456', nombre: 'ANA PRUEBA KREMER', correo: 'ana@equitel.com.co', tipoDocumento: 'PASAPORTE' },
      { cedula: '80111222', nombre: 'OTRA PERSONA', correo: 'otra@equitel.com.co', tipoDocumento: 'CC' }
    ];
    // Crear el perfil con pasaporte de alguien que ya tiene su fila con cédula: se puede guardar, con un aviso.
    let r = harness({ f_cedula: 'US987654', f_correo: 'otra@equitel.com.co', f_nombre: 'OTRA PERSONA SMITH' }, users, null, 'PASAPORTE');
    ok(!r.blocked && r.alerts.dupe_correo && r.alerts.dupe_correo.type === 'warn', 'un perfil con pasaporte puede repetir el correo de la fila con cédula (aviso, no bloqueo)');
    // Una segunda fila con cédula y el mismo correo sigue bloqueada.
    r = harness({ f_cedula: '79000111', f_correo: 'otra@equitel.com.co', f_nombre: 'OTRA PERSONA' }, users, null, 'CC');
    ok(r.blocked && r.alerts.dupe_correo.type === 'block', 'dos filas con cédula y el mismo correo siguen bloqueadas');
    // Editar la fila con cédula de quien ya tiene un perfil con pasaporte: no se bloquea por el correo.
    r = harness({ f_cedula: '52111222', f_correo: 'ana@equitel.com.co', f_nombre: 'ANA PRUEBA' }, users, '52111222', 'CC');
    ok(!r.blocked, 'la fila con cédula se puede editar aunque su perfil con pasaporte comparta el correo');
    // El mismo documento sigue bloqueado, aunque sea un pasaporte.
    r = harness({ f_cedula: 'pe 0123456', f_correo: 'nuevo@equitel.com.co', f_nombre: 'X' }, users, null, 'PASAPORTE');
    ok(r.blocked, 'un documento repetido sigue bloqueado');
    // El escaneo de duplicados no lista a la misma persona con su pasaporte, pero sí a dos filas con cédula.
    const g = r.isPassportProfileGroup;
    ok(g({ users: [{ cedula: '52111222' }, { cedula: 'PE0123456' }] }) === true, 'el escaneo de duplicados no cuenta el perfil con pasaporte de la misma persona');
    ok(g({ users: [{ cedula: '52111222' }, { cedula: '80111222' }] }) === false, 'el escaneo sigue mostrando dos filas con cédula y el mismo correo');
    ok(/data\.byCorreo = byCorreo\.filter\(function\(g\) \{ return !isPassportProfileGroup\(g\); \}\)/.test(sb), 'el escaneo filtra esos grupos antes de dibujar y contar');
  }

  if (failures > 0) {
    console.error(`\n✗ Documento de identidad (#A141): ${failures} falla(s), ${passes} bien.`);
    process.exit(1);
  }
  console.log(`✓ Documento de identidad (#A141): ${passes} comprobaciones — cédula igual que antes, pasaporte en usuarios, solicitudes y detalle; servidor y app coinciden.`);
}

main();
