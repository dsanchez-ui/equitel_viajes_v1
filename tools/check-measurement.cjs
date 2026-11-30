#!/usr/bin/env node
/**
 * Verifica la medición del uso de #A138 (David, 30-nov-2026). Corre `server/Code.gs` completo con una hoja
 * SINTÉTICA en memoria (sin datos reales ni correos), el contador de la app (`utils/workTime.ts`, compilado
 * con esbuild) con un reloj simulado, y el conteo por mes del rastreo de precios. Comprueba:
 *   - el aviso: el arranque lo pide hasta el «Entendido»; sin él no se guarda nada; el «Entendido» deja constancia;
 *   - logWork: la persona es la de la sesión, el nivel sale de USUARIOS y el rol de la tarea; tareas
 *     desconocidas o de administrador (para quien no lo es) se ignoran; topes de segundos, de veces y de
 *     envíos por minuto; el número de solicitud se limpia; la hoja REGISTRO USO se crea oculta; con
 *     MEDICION_ACTIVA = false no se mide; logWork no toma el candado ni invalida la caché del dashboard;
 *   - los activadores: siguen devolviendo lo mismo, registran la corrida si hicieron algo, registran la falla
 *     y la vuelven a lanzar, y un registro que falla no los hace fallar;
 *   - el nivel en USUARIOS: lista, crear, editar (solo si viene la clave), edición masiva y la propuesta del
 *     menú 19 (directivos de las listas, operativos sin equipo, jefes directos sin proponer, nunca pisa);
 *   - el catálogo: se crea con todas las tareas y no toca lo escrito;
 *   - toda tarea que usan la app y el dashboard existe en el catálogo del servidor;
 *   - el contador de la app: solo con la pestaña a la vista y actividad en el último minuto, el tiempo es de
 *     la pantalla de encima, envía en tandas, reintenta lo que falló y se apaga si el servidor no mide;
 *   - el rastreo de precios: el conteo por mes suma cada corrida y se conserva cuando se escribe el estado.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'server', 'Code.gs'), 'utf8');
const TODAY = '2026-12-07';

function makeSheet(name, table) {
  const width = () => table.reduce((m, r) => Math.max(m, r.length), 0);
  const sh = {
    hidden: false,
    getName: () => name, getLastRow: () => {
      let n = table.length;
      while (n > 0 && table[n - 1].every((v) => v === '' || v === null || v === undefined)) n--;
      return n;
    },
    getLastColumn: () => width(), getMaxColumns: () => width(), getMaxRows: () => table.length,
    insertColumnsAfter() {}, setColumnWidth() {}, setFrozenRows() {}, hideSheet() { sh.hidden = true; },
    protect: () => ({ setDescription: () => ({ setWarningOnly() {} }) }),
    appendRow(vals) { table.push(vals.slice()); },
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
        setValue: (v) => { grow(); table[r - 1][c - 1] = v; return rng; },
        setValues: (vals) => { grow(); vals.forEach((row, i) => row.forEach((v, j) => { table[r - 1 + i][c - 1 + j] = v; })); return rng; },
        clearContent: () => rng, setNote: () => rng, setFontWeight: () => rng, setBackground: () => rng, setFontColor: () => rng, setNumberFormat: () => rng,
      };
      return rng;
    },
  };
  return sh;
}

const USERS_HEAD = ['Cedula', 'Nombre', 'Correo', 'Empresa', 'Sede', 'Centro de Costo', 'Cedulas Aprobadores', 'Correos Aprobadores (auto)',
  'Nombres Aprobadores (auto)', 'PIN', 'Pasaporte Fecha', 'Pasaporte File ID', 'Fecha Nacimiento', 'Celular', 'Unidad de negocio'];
const user = (ced, name, email, approvers) => [ced, name, email, 'Cumandes', 'BOGOTA', '20101', '', approvers || '', '', 'hash', '', '', '', '', 'ADM SISTEMAS'];

function load(opts) {
  opts = opts || {};
  const props = Object.assign({}, opts.props || {});
  const cacheStore = new Map();
  const users = [USERS_HEAD,
    user('1', 'GERENTE GENERAL', 'misaza@equitel.com.co', ''),
    user('2', 'PRIETO YURANI', 'yprieto@equitel.com.co', ''),
    user('3', 'GOMEZ ALEJANDRO', 'agdg@equitel.com.co', ''),
    user('4', 'LIDER POTENCIA', 'lider@p.co', ''),
    user('5', 'JEFE DIRECTO', 'jefe@p.co', 'misaza@equitel.com.co'),
    user('6', 'TECNICO UNO', 'tecnico1@p.co', 'jefe@p.co'),
    user('7', 'TECNICO DOS', 'tecnico2@p.co', 'jefe@p.co, lider@p.co'),
    user('8', 'MOLINA LAURA', 'compras@p.co', 'yprieto@equitel.com.co'),
    user('9', 'YA TIENE NIVEL', 'ya@p.co', '')];
  if (opts.levelCol) { users[0].push('Nivel'); users.slice(1).forEach((r) => r.push('')); users[9][15] = 'Directivo'; }
  const misc = [
    ['TARJETAS', '', '', '', '', '', '', 'DASHBOARD COSTOS · CORREO', 'DASHBOARD COSTOS · UNIDAD DE NEGOCIO', '', 'RESPONSABLE UNIDAD · UNIDAD DE NEGOCIO', 'RESPONSABLE UNIDAD · CORREO'],
    ['VISA', '1234', '', 'SEDES', '', '', '', 'lider@p.co', 'POTENCIA', '', 'POTENCIA', 'lider@p.co'],
  ];
  const sheets = { USUARIOS: makeSheet('USUARIOS', users), MISC: makeSheet('MISC', misc), 'Nueva Base Solicitudes': makeSheet('Nueva Base Solicitudes', [['ID RESPUESTA']]) };
  const log = { locks: 0, dashInvalidated: 0 };
  const fmt = (d, tz, f) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d).map((x) => [x.type, x.value]));
    const hour = p.hour === '24' ? '00' : p.hour;
    return f.replace(/yyyy|MM|dd|HH|mm/g, (t) => ({ yyyy: p.year, MM: p.month, dd: p.day, HH: hour, mm: p.minute })[t]);
  };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} }, Logger: { log() {} },
    Utilities: { formatDate: fmt, getUuid: () => crypto.randomUUID(), sleep() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null), getProperties: () => ({}), setProperty() {}, deleteProperty() {}, getKeys: () => [] }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null), put: (k, v) => { cacheStore.set(k, String(v)); }, remove: (k) => { cacheStore.delete(k); },
      getAll: () => ({}), putAll() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { log.locks++; return true; }, waitLock() { log.locks++; }, releaseLock() {}, hasLock: () => true }) },
    Session: { getActiveUser: () => ({ getEmail: () => '' }), getEffectiveUser: () => ({ getEmail: () => '' }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets[n] || null,
        insertSheet: (n) => { if (sheets[n]) throw new Error('Ya existe una hoja con el nombre ' + n); sheets[n] = makeSheet(n, []); return sheets[n]; },
      }),
      flush() {},
      getUi: () => { throw new Error('getUi no está disponible fuera de la hoja'); },
    },
    MailApp: { sendEmail() { throw new Error('no debe enviar'); } }, GmailApp: { sendEmail() { throw new Error('no debe enviar'); }, getAliases: () => [] },
  };
  const stub = () => new Proxy(function () { return stub(); }, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()) });
  for (const g of ['DriveApp', 'ContentService', 'UrlFetchApp', 'DocumentApp', 'ScriptApp', 'HtmlService']) ctx[g] = stub();
  const NOW = Date.parse(TODAY + 'T15:00:00Z');
  ctx.Date = class extends Date {
    constructor(...a) { super(...(a.length ? a : [NOW])); }
    static now() { return NOW; }
  };
  vm.createContext(ctx);
  new vm.Script(SRC, { filename: 'Code.gs' }).runInContext(ctx);
  ctx.isUserAnalyst = (e) => ['compras@p.co', 'yprieto@equitel.com.co'].includes(String(e || '').toLowerCase());
  ctx.isSuperAdmin = () => false;
  ctx.validateUserSession_ = (email, token) => (token === 'ok' ? { email } : null);
  ctx.validateUserEmail_ = () => true;
  ctx._csLoadConfig_ = () => ({ budgetApproverEmail: 'agdg@equitel.com.co', budgetApproverName: 'Alejandro Gómez' });
  const realInvalidate = ctx._dashInvalidate_;
  ctx._dashInvalidate_ = function () { log.dashInvalidated++; try { return realInvalidate && realInvalidate(); } catch (e) { return undefined; } };
  return { ctx, users, sheets, props, cacheStore, log };
}

async function main() {
  const failures = [];
  const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: da ${JSON.stringify(got)}, se esperaba ${JSON.stringify(want)}`); };
  const ok = (name, cond) => { if (!cond) failures.push(name); };
  const throws = (name, fn, re) => {
    try { fn(); failures.push(name + ': no lanzó error'); } catch (e) { if (re && !re.test(String(e.message))) failures.push(name + ': error inesperado «' + e.message + '»'); }
  };
  let env;
  try { env = load(); } catch (e) { console.error('✗ No se pudo cargar server/Code.gs:\n  ' + e.stack); process.exit(1); }
  const { ctx, sheets, log } = env;
  const reset = () => ctx._resetPerExecutionCaches_();
  const useRows = () => (sheets['REGISTRO USO'] ? sheets['REGISTRO USO'].getRange(2, 1, Math.max(0, sheets['REGISTRO USO'].getLastRow() - 1), 10).getValues() : []);
  const call = (email, entries, origin) => { reset(); return ctx.dispatch('logWork', { userEmail: email, sessionToken: 'ok', entries, origin }); };

  // ---------------------------------------------------------------------------
  // 1. El aviso y el arranque
  reset();
  const info = ctx._medInfoFor_('tecnico1@p.co');
  eq('arranque: mide y pide el aviso', [info.enabled, info.showNotice, info.noticeId, info.flushSeconds], [true, true, 'medicion-uso-2026-12', 300]);
  eq('arranque: quién ve el detalle y cuánto se guarda', [info.detailViewers, info.retentionMonths], [['Yurani Prieto', 'Diego Caballero', 'David Sánchez'], 13]);
  ok('arranque: bootstrap manda la medición', /measurement: \(function\(\) \{ try \{ return _medInfoFor_\(sessionEmail\)/.test(SRC));
  let r = call('tecnico1@p.co', [{ task: 'crear_solicitud', seconds: 60 }]);
  eq('sin «Entendido» no se guarda nada', [r.success, r.data.saved, r.data.reason, !!sheets['REGISTRO USO']], [true, 0, 'notice', false]);
  reset();
  eq('el «Entendido» del aviso de medición deja constancia', ctx.dispatch('ackPolicyNotice', { userEmail: 'tecnico1@p.co', sessionToken: 'ok', noticeId: 'medicion-uso-2026-12' }).data, true);
  reset();
  eq('después del «Entendido» el aviso ya no sale', ctx._medInfoFor_('tecnico1@p.co').showNotice, false);
  eq('un aviso con otro id no se acepta', ctx.ackPolicyNotice('otro-aviso', 'tecnico1@p.co'), false);
  ['tecnico2@p.co', 'compras@p.co', 'yprieto@equitel.com.co', 'ya@p.co'].forEach((e) => { reset(); ctx.ackPolicyNotice('medicion-uso-2026-12', e); });

  // ---------------------------------------------------------------------------
  // 2. logWork
  const locksBefore = log.locks, invBefore = log.dashInvalidated;
  r = call('tecnico1@p.co', [
    { task: 'crear_solicitud', seconds: 125.4, requestId: 'sol-000714' },
    { task: 'cargar_opciones', seconds: 30, requestId: 'SOL-000714' },          // de administrador: no
    { task: 'no_existe', seconds: 30 },                                       // desconocida: no
    { task: 'consultar_solicitud', seconds: 99999, requestId: '=HYPERLINK("x")' }, // tope y solicitud limpiada
    { task: 'consultar_solicitud', seconds: 0 },                              // nada que guardar
    { task: 'detenido_ot', times: 2, seconds: 500 },                          // veces, sin segundos
    { task: 'votar_correo', times: 1 },                                       // la cuenta el cierre, no la app
  ]);
  eq('logWork: guarda lo válido y descarta el resto', [r.data.saved, r.data.dropped], [3, 4]);
  let rows = useRows();
  eq('logWork: filas (persona de la sesión, rol de la tarea, solicitud limpia, topes)',
    rows.map((x) => [x[1], x[3], x[4], x[5], x[6], x[7], x[8], x[9]]),
    [['tecnico1@p.co', 'SOLICITANTE', 'tiempo', 'crear_solicitud', 'SOL-000714', 125, 0, 'app'],
      ['tecnico1@p.co', 'SOLICITANTE', 'tiempo', 'consultar_solicitud', '', 1800, 0, 'app'],
      ['tecnico1@p.co', 'SOLICITANTE', 'detenido', 'detenido_ot', '', 0, 2, 'app']]);
  ok('logWork: la hoja REGISTRO USO se crea oculta y con encabezados', sheets['REGISTRO USO'].hidden && sheets['REGISTRO USO'].getRange(1, 1, 1, 10).getValues()[0].join('|') === 'FECHA|CORREO|NIVEL|ROL|TIPO|TAREA|SOLICITUD|SEGUNDOS|VECES|ORIGEN');
  eq('logWork: no toma el candado ni invalida la caché del dashboard', [log.locks - locksBefore, log.dashInvalidated - invBefore], [0, 0]);
  ok('logWork: no está entre las escrituras con candado', !/const isWriteAction = \[[^\]]*'logWork'/.test(SRC));

  r = call('compras@p.co', [{ task: 'cargar_opciones', seconds: 200, requestId: 'SOL-000800' }, { task: 'subir_soportes', seconds: 40 }, { task: 'detenido_costo', times: 1 }]);
  rows = useRows().slice(-3);
  eq('logWork: un administrador registra sus tareas; «AUTO» = ADMINISTRADOR', rows.map((x) => [x[3], x[5], x[7], x[8]]),
    [['ADMINISTRADOR', 'cargar_opciones', 200, 0], ['ADMINISTRADOR', 'subir_soportes', 40, 0], ['ADMINISTRADOR', 'detenido_costo', 0, 1]]);
  r = call('compras@p.co', Array.from({ length: 5 }, (_, i) => ({ task: 'revisar_solicitud', seconds: 1800, requestId: 'SOL-00090' + i })));
  eq('logWork: tope de una hora por envío', useRows().slice(-r.data.saved).reduce((a, x) => a + x[7], 0), 3600);
  r = call('tecnico2@p.co', Array.from({ length: 30 }, () => ({ task: 'detenido_fechas', times: 999 })));
  eq('logWork: máximo 20 entradas por envío y 50 veces por entrada', [r.data.saved, useRows().slice(-1)[0][8]], [20, 50]);
  r = call('tecnico2@p.co', [{ task: 'dashboard_costos', seconds: 90, times: 1 }], 'dashboard');
  reset();
  r = ctx.costsDashboard_logWork({ userEmail: 'tecnico2@p.co', sessionToken: 'ok', entries: [{ task: 'reporte_excel_unidad', times: 1 }] });
  eq('dashboard: rol DIRECCION para quien no es administrador, origen dashboard', useRows().slice(-1).map((x) => [x[3], x[5], x[8], x[9]]), [['DIRECCION', 'reporte_excel_unidad', 1, 'dashboard']]);
  reset();
  eq('sin sesión no se registra', ctx.dispatch('logWork', { userEmail: 'tecnico2@p.co', sessionToken: 'mal', entries: [{ task: 'crear_solicitud', seconds: 5 }] }).code, 'SESSION_EXPIRED');
  let last;
  for (let i = 0; i < 14; i++) last = call('ya@p.co', [{ task: 'crear_solicitud', seconds: 5 }]);
  eq('logWork: máximo 12 envíos por minuto y persona', last.data.reason, 'rate');

  // Nivel de cada persona en las filas
  const env2 = load({ levelCol: true });
  env2.users[3][15] = 'DIRECTIVO'; // agdg
  ['agdg@equitel.com.co'].forEach((e) => { env2.ctx._resetPerExecutionCaches_(); env2.ctx.ackPolicyNotice('medicion-uso-2026-12', e); });
  env2.ctx._resetPerExecutionCaches_();
  env2.ctx.dispatch('logWork', { userEmail: 'agdg@equitel.com.co', sessionToken: 'ok', entries: [{ task: 'dashboard_costos', seconds: 20, times: 1 }] });
  eq('logWork: el nivel sale de USUARIOS', env2.sheets['REGISTRO USO'].getRange(2, 3).getValue(), 'DIRECTIVO');

  // Medición apagada
  const env3 = load({ props: { MEDICION_ACTIVA: 'false' } });
  env3.ctx._resetPerExecutionCaches_();
  eq('MEDICION_ACTIVA = false: no se mide ni sale el aviso', [env3.ctx._medInfoFor_('tecnico1@p.co').enabled, env3.ctx.logWork({ entries: [{ task: 'crear_solicitud', seconds: 5 }] }, 'tecnico1@p.co').reason], [false, 'off']);

  // ---------------------------------------------------------------------------
  // 3. Activadores
  const procRows = () => (sheets['REGISTRO PROCESOS'] ? sheets['REGISTRO PROCESOS'].getRange(2, 1, Math.max(0, sheets['REGISTRO PROCESOS'].getLastRow() - 1), 7).getValues() : []);
  reset();
  eq('_medRun_: devuelve lo mismo que el activador', ctx._medRun_('P', 'recordatorio_aprobacion', () => 3), 3);
  eq('_medRun_: con casos deja una fila', procRows().map((x) => [x[1], x[2], x[3], x[5]]), [['P', 'recordatorio_aprobacion', 3, 0]]);
  ctx._medRun_('P', 'recordatorio_aprobacion', () => 0);
  ctx._medRun_('P', 'recordatorio_aprobacion', () => undefined);
  eq('_medRun_: sin casos (o fuera de horario) no deja fila', procRows().length, 1);
  throws('_medRun_: la falla del activador se vuelve a lanzar', () => ctx._medRun_('P', 'respaldo_diario', () => { throw new Error('Drive caído'); }), /Drive caído/);
  eq('_medRun_: y queda registrada', procRows().slice(-1).map((x) => [x[2], x[3], x[5], x[6]]), [['respaldo_diario', 0, 1, 'Drive caído']]);
  eq('_medRun_: cuenta los casos con la función que se le da', ctx._medRun_('P', 'aprobaciones_politica', () => ({ released: ['a'], expired: ['b', 'c'], listed: 2, monthly: '2026-11' }),
    (x) => x.released.length + x.expired.length + x.listed + (x.monthly ? 1 : 0)).listed, 2);
  eq('_medRun_: casos del resumen', procRows().slice(-1)[0][3], 6);
  const savedSheet = sheets['REGISTRO PROCESOS'];
  sheets['REGISTRO PROCESOS'] = { appendRow() { throw new Error('hoja rota'); } };
  eq('_medRun_: si el registro falla, el activador no falla', ctx._medRun_('P', 'limpieza_semanal', () => 9), 9);
  sheets['REGISTRO PROCESOS'] = savedSheet;
  [['sendPendingApprovalReminders', 'recordatorio_aprobacion'], ['sendPendingSelectionReminders', 'recordatorio_seleccion'], ['sendPendingConsultReminders', 'recordatorio_consulta'],
    ['procesarAprobacionesPolitica', 'aprobaciones_politica'], ['backupDiarioAutomatico', 'respaldo_diario'], ['cleanupExpiredPropsWeekly', 'limpieza_semanal']].forEach(([fn, task]) => {
    const m = new RegExp('function ' + fn + '\\(\\) \\{\\n  return _medRun_\\([^,]+, \'' + task + '\', _' + fn + 'Run_').exec(SRC);
    ok('activador ' + fn + ': el nombre de siempre corre su cuerpo con _medRun_ (' + task + ')', !!m);
    ok('activador ' + fn + ': su tarea está en el catálogo', !!ctx.MED_TASKS_BY_ID[task]);
  });
  ok('recordatorios: devuelven cuántos correos enviaron', (SRC.match(/return remindersSent; \/\/ #A138/g) || []).length === 3);

  // ---------------------------------------------------------------------------
  // 4. Nivel en USUARIOS
  const E = load();
  const levelOf = (ced) => { const u = E.users; const col = u[0].indexOf('Nivel'); return col < 0 ? undefined : (u.find((r) => r[0] === ced) || [])[col]; };
  const base = (over) => Object.assign({ cedula: '6', nombre: 'TECNICO UNO', correo: 'tecnico1@p.co', empresa: 'Cumandes', sede: 'BOGOTA', centroCosto: '20101', cedulasAprobadores: '' }, over || {});
  E.ctx._resetPerExecutionCaches_();
  eq('lista: sin columna, nivel vacío', E.ctx.usuarios_listAll().find((u) => u.cedula === '6').nivel, '');
  E.ctx._resetPerExecutionCaches_(); E.ctx.usuarios_update('6', base());
  eq('editar: sin la clave no se crea la columna', levelOf('6'), undefined);
  E.ctx._resetPerExecutionCaches_(); E.ctx.usuarios_update('6', base({ nivel: 'directivo' }));
  eq('editar: el nivel se guarda en mayúsculas en la columna nueva «Nivel»', levelOf('6'), 'DIRECTIVO');
  E.ctx._resetPerExecutionCaches_(); throws('editar: un nivel que no existe da error', () => E.ctx.usuarios_update('6', base({ nivel: 'gerente' })), /Operativo o Directivo/);
  E.ctx._resetPerExecutionCaches_(); E.ctx.usuarios_update('6', base({ nivel: '' }));
  eq('editar: vacío = sin nivel', levelOf('6'), '');
  E.ctx._resetPerExecutionCaches_(); E.ctx.usuarios_bulkUpdate({ action: 'nivel', cedulas: ['6', '7'], value: 'Operativo' });
  eq('edición masiva: nivel', [levelOf('6'), levelOf('7')], ['OPERATIVO', 'OPERATIVO']);
  E.ctx._resetPerExecutionCaches_(); throws('edición masiva: un nivel que no existe da error', () => E.ctx.usuarios_bulkUpdate({ action: 'nivel', cedulas: ['6'], value: 'x' }), /Operativo o Directivo/);
  E.ctx._resetPerExecutionCaches_();
  eq('lista: trae el nivel', E.ctx.usuarios_listAll().find((u) => u.cedula === '7').nivel, 'OPERATIVO');

  const P = load({ levelCol: true });
  P.ctx._resetPerExecutionCaches_();
  const prop = P.ctx._medProposeLevels_();
  const by = Object.fromEntries(prop.proposals.map((x) => [x.name, x.level]));
  eq('propuesta: directivos de las listas (Gerencia, CDS, CFO, líderes de MISC)', ['GERENTE GENERAL', 'PRIETO YURANI', 'GOMEZ ALEJANDRO', 'LIDER POTENCIA'].map((n) => by[n]), ['DIRECTIVO', 'DIRECTIVO', 'DIRECTIVO', 'DIRECTIVO']);
  eq('propuesta: operativos = no aprueban viajes de nadie', ['TECNICO UNO', 'TECNICO DOS', 'MOLINA LAURA'].map((n) => by[n]), ['OPERATIVO', 'OPERATIVO', 'OPERATIVO']);
  eq('propuesta: el jefe directo que no está en las listas queda sin proponer', prop.undecided.map((x) => [x.name, x.team]), [['JEFE DIRECTO', 2]]);
  eq('propuesta: lo ya escrito no se toca', [prop.already, by['YA TIENE NIVEL']], [1, undefined]);
  P.users[6][15] = 'OPERATIVO'; // alguien lo escribe a mano antes de confirmar
  const w = P.ctx._medWriteLevels_(prop.proposals);
  eq('escribir: solo celdas vacías', [w.written, P.users[6][15], P.users[9][15], P.users[1][15]], [6, 'OPERATIVO', 'Directivo', 'DIRECTIVO']);

  // ---------------------------------------------------------------------------
  // 5. Catálogo
  reset();
  let seed = ctx._medSeedCatalog_();
  const cat = sheets['MEDICION TAREAS'];
  eq('catálogo: se crea con todas las tareas', [seed.created, seed.added, cat.getLastRow() - 1], [true, ctx.MED_TASKS.length, ctx.MED_TASKS.length]);
  const catRow = (id) => cat.getRange(2, 1, cat.getLastRow() - 1, 10).getValues().find((x) => x[0] === id);
  eq('catálogo: la solicitud completa del área de compras trae lo declarado en abril', catRow('solicitud_completa_compras').slice(4, 9).map(String),
    ['150', 'DECLARADO', 'La analista de compras, abril de 2026 (presentación de impacto de junio de 2026): 150 min por correo y 20 min con la plataforma.', '5', 'DECLARADO']);
  eq('catálogo: una tarea sin base queda SIN DATO', catRow('cargar_opciones').slice(4, 6), ['', 'SIN DATO']);
  cat.getRange(3, 5).setValue(12); // un administrador escribe el «antes» de una tarea
  seed = ctx._medSeedCatalog_();
  eq('catálogo: correrlo otra vez no agrega ni toca nada', [seed.created, seed.added, cat.getRange(3, 5).getValue()], [false, 0, 12]);

  // ---------------------------------------------------------------------------
  // 6. Toda tarea que usan la app y el dashboard está en el catálogo del servidor
  const appTasks = new Set();
  const scan = (file) => {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/useWorkTask\(([^;]*?)\);/g)) for (const t of m[1].matchAll(/'([a-z_]+)'/g)) appTasks.add(t[1]);
    for (const m of src.matchAll(/noteStopped\('([a-z_]+)'/g)) appTasks.add('detenido_' + m[1]);
    for (const m of src.matchAll(/medCount\('([a-z_]+)'\)/g)) appTasks.add(m[1]);
    for (const m of src.matchAll(/task: '([a-z_]+)'/g)) appTasks.add(m[1]);
  };
  [path.join(ROOT, 'App.tsx'), ...fs.readdirSync(path.join(ROOT, 'components')).map((f) => path.join(ROOT, 'components', f)), path.join(ROOT, 'server', 'CostsDashboard.html')].forEach(scan);
  const kinds = fs.readFileSync(path.join(ROOT, 'utils', 'workTime.ts'), 'utf8').match(/noteStopped\(kind: ([^,]+),/)[1].match(/'([a-z_]+)'/g).map((k) => 'detenido_' + k.slice(1, -1));
  kinds.forEach((k) => appTasks.add(k));
  const missing = [...appTasks].filter((t) => !ctx.MED_TASKS_BY_ID[t] || ['tiempo', 'veces', 'detenido'].indexOf(ctx.MED_TASKS_BY_ID[t].tipo) === -1);
  ok('la app y el dashboard usan al menos 20 tareas (' + appTasks.size + ')', appTasks.size >= 20);
  eq('toda tarea de la app y del dashboard está en el catálogo del servidor', missing, []);
  const adminScreens = { cargar_opciones: 'OptionUploadModal', confirmar_costos: 'CostConfirmationModal', registrar_reserva: 'ReservationModal', revisar_cambio: 'ChangeRequestModal', panel_compras: 'AdminDashboard', metricas: 'MetricsPanel' };
  Object.keys(adminScreens).forEach((t) => ok('tarea de administrador ' + t + ' marcada admin en el servidor', ctx.MED_TASKS_BY_ID[t].admin === true));

  // ---------------------------------------------------------------------------
  // 7. El contador de la app
  const esbuild = require('esbuild');
  const tsSrc = fs.readFileSync(path.join(ROOT, 'utils', 'workTime.ts'), 'utf8');
  const js = esbuild.transformSync(tsSrc, { loader: 'ts', format: 'cjs', target: 'es2020' }).code;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (n) => (n === 'react' ? { useEffect() {} } : require(n)));
  const { WorkTracker } = mod.exports;
  let now = 1_000_000; let visible = true;
  const t = new WorkTracker(() => now, () => visible);
  const sent = [];
  let reply = 'ok'; let syncCalled = false;
  t.configure({ enabled: true, flushSeconds: 300, sender: (entries) => { syncCalled = true; sent.push(entries); return Promise.resolve(reply); } });
  const step = (secs, active) => { for (let i = 0; i < secs / 5; i++) { now += 5000; if (active) t.touch(); t.tick(); } };
  const panel = t.start('panel_compras');
  step(60, true);
  const detail = t.start('revisar_solicitud', 'SOL-000001');
  step(30, true);
  const modal = t.start('cargar_opciones', 'SOL-000001');
  step(20, true);
  t.stop(modal);
  step(10, true);
  const sec = (task, req) => (t.pending().find((e) => e.task === task && (e.requestId || '') === (req || '')) || {}).seconds;
  eq('contador: el tiempo es de la pantalla de encima', [sec('panel_compras'), sec('revisar_solicitud', 'SOL-000001'), sec('cargar_opciones', 'SOL-000001')], [60, 40, 20]);
  step(120, false);
  eq('contador: sin actividad cuenta solo hasta un minuto después', sec('revisar_solicitud', 'SOL-000001'), 100);
  t.touch(); visible = false; step(30, true); visible = true;
  eq('contador: con la pestaña oculta no cuenta', sec('revisar_solicitud', 'SOL-000001'), 100);
  now += 3600000; t.touch(); t.tick();
  eq('contador: un tick atrasado (equipo dormido) suma máximo 10 s', sec('revisar_solicitud', 'SOL-000001'), 110);
  t.stop(detail); t.stop(panel);
  t.count('detenido_ot');
  const p = t.flush();
  ok('contador: la llamada sale sin esperar (alcanza a salir al cerrar sesión)', syncCalled);
  await p;
  eq('contador: envía lo acumulado y vacía', [sent.length, sent[0].map((e) => e.task).sort().join(','), t.pending().length], [1, 'cargar_opciones,detenido_ot,panel_compras,revisar_solicitud', 0]);
  t.start('crear_solicitud'); step(10, true);
  reply = 'retry'; await t.flush();
  eq('contador: si falla, lo guarda para el siguiente envío', sec('crear_solicitud'), 10);
  reply = 'ok';
  for (let i = 0; i < 25; i++) t.count('detenido_fechas', 'SOL-00' + i);
  await t.flush();
  eq('contador: máximo 20 entradas por envío; el resto sale en el siguiente', [sent[sent.length - 1].length, t.pending().length], [20, 6]);
  reply = 'stop'; await t.flush();
  eq('contador: si el servidor no mide, se apaga y descarta', [t.isEnabled(), t.pending().length], [false, 0]);
  t.count('detenido_ot'); t.start('crear_solicitud'); step(10, true);
  eq('contador: apagado no cuenta nada', t.pending().length, 0);
  const off = new WorkTracker(() => now, () => true);
  off.start('crear_solicitud'); now += 5000; off.touch(); off.tick();
  eq('contador: sin activar (antes del «Entendido») no cuenta', off.pending().length, 0);

  // ---------------------------------------------------------------------------
  // 8. Rastreo de precios: conteo por mes
  const RSRC = fs.readFileSync(path.join(ROOT, 'tools', 'comparador-precios', 'apps-script', 'Rastreo.gs'), 'utf8');
  const rctx = { console: { log() {}, warn() {}, error() {} }, Utilities: { formatDate: (d) => new Date(d).toISOString().slice(0, 10) } };
  vm.createContext(rctx);
  new vm.Script(RSRC, { filename: 'Rastreo.gs' }).runInContext(rctx);
  const est = makeSheet('COMPARATIVO ESTADO', []);
  est.clearContents = () => { est.getRange(1, 1, est.getLastRow(), 2).setValues(Array.from({ length: est.getLastRow() }, () => ['', ''])); };
  const tbl = () => Object.fromEntries(est.getRange(1, 1, est.getLastRow(), 2).getValues().filter((x) => x[0]));
  let c = rctx.rpSumarConteo_(rctx.rpLeerConteo_(est), { corridas: 1, ok: 2, error: 1 });
  rctx.rpEscribirEstado_(est, { estado: 'ACTIVO', conteo: c });
  c = rctx.rpSumarConteo_(rctx.rpLeerConteo_(est), { corridas: 1, sin_cupo: 1 });
  rctx.rpEscribirEstado_(est, { estado: 'SIN CUPO', conteo: c });
  const mes = new Date().toISOString().slice(0, 7);
  eq('rastreo: el conteo del mes suma cada corrida', JSON.parse(tbl()['CONTEO POR MES'])[mes], { corridas: 2, ok: 2, error: 1, sin_cupo: 1 });
  rctx.rpEscribirEstado_(est, { estado: 'DETENIDO' });
  eq('rastreo: escribir el estado sin conteo lo conserva', JSON.parse(tbl()['CONTEO POR MES'])[mes].corridas, 2);
  const many = {}; for (let i = 1; i <= 20; i++) many['2025-' + String(i).padStart(2, '0')] = { corridas: 1 };
  eq('rastreo: guarda los últimos 15 meses', Object.keys(rctx.rpSumarConteo_(many, { corridas: 1 })).length, 15);
  ok('rastreo: cada búsqueda escrita suma su resultado y cada estado de parada su contador',
    /corrida\[res\] = \(corrida\[res\] \|\| 0\) \+ 1/.test(RSRC) && /'SIN CUPO': 'sin_cupo'/.test(RSRC) && /corrida\.transitorias/.test(RSRC));

  if (failures.length) {
    console.error('✗ Medición del uso (#A138): ' + failures.length + ' falla(s):');
    failures.forEach((f) => console.error('  - ' + f));
    process.exit(1);
  }
  console.log('✓ Medición del uso (#A138): aviso, registro del tiempo con sus topes y permisos, activadores, nivel en USUARIOS, catálogo, tareas de la app y del dashboard, contador de la app y conteo del rastreo');
}

main().catch((e) => { console.error('✗ Medición del uso (#A138): ' + (e && e.stack ? e.stack : e)); process.exit(1); });
