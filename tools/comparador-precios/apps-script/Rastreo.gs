/**
 * Rastreo de precios de tiquetes (#A84) — PROYECTO DE APPS SCRIPT APARTE.
 *
 * No es parte de la plataforma. Corre en un proyecto propio (instrucciones en
 * README.md de esta carpeta) para no tocar la plataforma en producción: ella no
 * tiene permiso de salir a internet (#A62) y dárselo obligaría a reautorizarla.
 *
 * Qué hace, cada 15 minutos:
 *   1. Lee la hoja «Nueva Base Solicitudes» de la base de datos. NUNCA la escribe.
 *   2. Para cada solicitud de vuelo con fecha de ida futura busca el precio en
 *      Google Flights (vía SerpApi) en dos momentos:
 *        - COTIZACION: está en PENDIENTE_APROBACION y los costos se confirmaron
 *          después del inicio del estudio. Compara lo cotizado con el mercado en
 *          el mismo momento.
 *        - COMPRA: está en APROBADO (Laura va a comprar), o pasó a RESERVADO hace
 *          menos de 6 horas. Es el precio del mercado al comprar.
 *      Una sola búsqueda por solicitud y momento.
 *      Cada tramo se busca por separado (#A86), como se compra: la ida con su
 *      hora pedida y el regreso con la suya. En viajes internacionales de ida y
 *      vuelta también se busca el tiquete redondo, que suele salir más barato.
 *      Solo cuentan los vuelos directos (#A88): a los viajeros no se les compran
 *      vuelos con escala; si un tramo no tiene directos ese día, cuentan los de escala.
 *   3. Escribe una fila por búsqueda en la pestaña oculta «COMPARATIVO PRECIOS» y
 *      el estado del rastreo en «COMPARATIVO ESTADO». El dashboard de costos las
 *      lee (sección restringida; Laura no la ve).
 *
 * Seguimiento continuo (David y Juan Camilo, 28-oct-2026): el estudio del 7 al 21-oct se
 * vuelve permanente para comparar el ahorro mes a mes. Ya no hay fecha de fin (FIN_ESTUDIO
 * es opcional) y cada tramo guarda el historial de precios de Google (price_history: el
 * precio más barato de esa búsqueda, día por día, unos 60 días atrás). Con él se mide
 * cuánto subió el precio entre la solicitud y la compra sin gastar búsquedas de más.
 *
 * Núcleo de la búsqueda: el archivo Nucleo.gs del proyecto es una copia exacta de
 * tools/comparador-precios/comparador.cjs (cpParametros, cpUrl, cpResumir…).
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   SERPAPI_KEY        clave de SerpApi (obligatoria; nunca se escribe en la hoja)
 *   SPREADSHEET_ID     ID de la hoja de la base de datos (obligatorio)
 *   INICIO_ESTUDIO     AAAA-MM-DD (lo pone activarRastreo: hoy). Al cotizar solo se buscan los
 *                      costos confirmados desde ese día.
 *   FIN_ESTUDIO        AAAA-MM-DD, opcional: después no busca. Desde el 28-oct no se pone sola
 *                      (seguimiento continuo) y activarRastreo quita una que ya pasó.
 *   MAX_POR_EJECUCION  búsquedas por ejecución (8)
 *   MAX_BUSQUEDAS_DIA  tope diario de consultas a SerpApi (40)
 *   RESERVA_MINIMA     nunca deja a la cuenta con menos búsquedas que esto (15)
 *   VENDEDORES         no | cotizacion | compra | ambos (no). Cada búsqueda con
 *                      vendedores gasta 1 o 2 consultas más.
 *   DOS_NIVELES        compra | ambos | no (compra). En ese momento se busca también con el
 *                      otro equipaje (sin maleta / con maleta de mano), para ver los dos
 *                      precios de cada vuelo en el dashboard (#A97). Una consulta más por tramo.
 */

var RP_HOJA_SOLICITUDES = 'Nueva Base Solicitudes';
var RP_HOJA = 'COMPARATIVO PRECIOS';
var RP_HOJA_ESTADO = 'COMPARATIVO ESTADO';
var RP_ZONA = 'America/Bogota';
var RP_FUNCION = 'rastrearPrecios';
var RP_MINUTOS = 15;
var RP_VENTANA_COMPRA_MS = 6 * 60 * 60 * 1000;
// #A98: los dos precios de un vuelo (sin maleta / con maleta) solo se comparan si se buscaron
// con menos de 3 horas de diferencia: los precios cambian con el tiempo.
var RP_PAR_MS = 3 * 60 * 60 * 1000;
var RP_TIEMPO_MAX_MS = 270000;
// Formato 2 (#A86): un tramo por consulta y la lista de vuelos de cada tramo en
// TRAMOS. Formato 3 (#A88): solo cuentan los vuelos directos si los hay. Las
// búsquedas de un formato anterior se repiten una vez si la solicitud sigue en su
// momento.
var RP_FORMATO = 3;
var RP_MAX_OPCIONES = 60;

var RP_ENCABEZADOS = [
  'FECHA BUSQUEDA', 'MOMENTO', 'ID SOLICITUD', 'ESTADO', 'ORIGEN', 'DESTINO', 'AEROPUERTOS',
  'FECHA IDA', 'FECHA REGRESO', 'PASAJEROS', 'HORA PEDIDA',
  'COSTO TIQUETES COTIZADO', 'AEROLINEA REGISTRADA', 'CANAL REGISTRADO',
  'MAS BARATO', 'AEROLINEA MAS BARATA', 'SALIDA MAS BARATA',
  'MAS BARATO CERCA HORA', 'AEROLINEA CERCA HORA', 'SALIDA CERCA HORA', 'VUELO CERCA HORA',
  'MISMA AEROLINEA CERCA HORA', 'MISMA AEROLINEA DIA',
  'PRECIOS POR AEROLINEA', 'RANGO TIPICO', 'NIVEL GOOGLE', 'AVIATUR EN GOOGLE', 'VENDEDORES',
  'RESULTADO', 'DETALLE', 'SEGUNDOS', 'CONSULTAS',
  // Formato 2 (#A86). Al final: una pestaña creada antes las recibe al final.
  'FORMATO', 'HORA REGRESO PEDIDA', 'AEROLINEA REGRESO REGISTRADA',
  'REFERENCIA', 'REFERENCIA A LA HORA', 'REFERENCIA TIPO', 'MISMA AEROLINEA', 'IDA Y VUELTA JUNTOS', 'TRAMOS',
  // #A95: la tarifa del viaje y con cuántas maletas de mano se buscó.
  'TARIFA', 'MALETA DE MANO'
];

// Historial de precios de Google por tramo (28-oct): como mucho estos días; Google da unos 60.
var RP_HIST_MAX_DIAS = 120;

// #A95 (reunión del 8-oct, Yurani: «comparar peras con peras»): se busca con el mismo
// equipaje de la tarifa del viaje (manual COM-P-02). TIPO 1 (Basic) sin maleta; TIPO 2
// y 3 con una maleta de mano por pasajero (parámetro bags de Google Flights): en
// Avianca ese precio es el de la Classic, que también trae bodega. La tarifa es la
// registrada por el área de compras (TIPO DE COMPRA DE TKT) o, si falta, la recomendada
// (TARIFA RECOMENDADA). Sin ninguna, se busca sin maleta como antes. Una búsqueda hecha
// con otro equipaje se repite una vez si la solicitud sigue en su momento.
// Se guardan como texto: Sheets convertiría '2026-10-20' o '07:00' en fecha u hora.
var RP_TEXTO = { 'ID SOLICITUD': 1, 'FECHA IDA': 1, 'FECHA REGRESO': 1, 'HORA PEDIDA': 1, 'SALIDA MAS BARATA': 1,
  'SALIDA CERCA HORA': 1, 'VUELO CERCA HORA': 1, 'RANGO TIPICO': 1, 'HORA REGRESO PEDIDA': 1 };

// ---------------------------------------------------------------- configuración

function rpConfig_() {
  var p = PropertiesService.getScriptProperties();
  var get = function(k, d) { var v = p.getProperty(k); return v === null || String(v).trim() === '' ? d : String(v).trim(); };
  var num = function(k, d) { var n = Number(get(k, d)); return isFinite(n) && n >= 0 ? n : d; };
  return {
    clave: get('SERPAPI_KEY', ''),
    hojaId: get('SPREADSHEET_ID', ''),
    inicio: get('INICIO_ESTUDIO', ''),
    fin: get('FIN_ESTUDIO', ''),
    maxPorEjecucion: num('MAX_POR_EJECUCION', 8),
    maxDia: num('MAX_BUSQUEDAS_DIA', 40),
    reserva: num('RESERVA_MINIMA', 15),
    vendedores: get('VENDEDORES', 'no').toLowerCase(),
    dosNiveles: get('DOS_NIVELES', 'compra').toLowerCase()
  };
}

function rpHoy_() { return Utilities.formatDate(new Date(), RP_ZONA, 'yyyy-MM-dd'); }

/** 'AAAA-MM-DD' + n días. */
function rpSumarDias_(iso, n) {
  var p = iso.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- lectura de la base

/** Celda de fecha → 'AAAA-MM-DD' en Bogotá. Acepta Date, 'AAAA-MM-DD…', 'DD-MM-AAAA' y 'DD/MM/AAAA'. */
function rpFecha_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, RP_ZONA, 'yyyy-MM-dd');
  }
  var s = String(v).trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}

/** Celda de hora → 'HH:MM'. Sheets puede devolver un Date (como lo lee la plataforma) o el texto. */
function rpHora_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    return ('0' + v.getHours()).slice(-2) + ':' + ('0' + v.getMinutes()).slice(-2);
  }
  var m = String(v).match(/(\d{1,2}):(\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

/** Igual que _csToNumber_ de la plataforma: tolera '$ 1.234.567' y '1.234,5'. */
function rpNumero_(v) {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  var s = String(v).trim().replace(/[$\s]/g, '');
  if (!s) return 0;
  if (s.indexOf(',') > -1 && s.indexOf('.') > -1) s = s.split('.').join('').replace(',', '.');
  else if (s.indexOf(',') > -1) s = s.replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.split('.').join('');
  var n = parseFloat(s);
  return isFinite(n) ? n : 0;
}

function rpEventos_(raw) {
  if (!raw) return {};
  try { var e = JSON.parse(raw); return e && typeof e === 'object' ? e : {}; } catch (err) { return {}; }
}

/** TIPO de la tarifa (1, 2 o 3) de un texto como 'TIPO 2'; 0 si no hay. */
function rpTarifa_(v) {
  var m = /^(?:tipo|opci[oó]n)?\s*([123])$/i.exec(String(v == null ? '' : v).trim());
  return m ? Number(m[1]) : 0;
}

/**
 * Tarifa del manual por las noches del viaje (#A97), igual que la plataforma: TIPO 1 de 0
 * a 1 noche, TIPO 2 de 2 a 5, TIPO 3 de 6 o más. Sin regreso, las noches de hotel.
 */
function rpTarifaPorNoches_(ida, regreso, nochesHotel) {
  var noches = 0;
  if (ida && regreso) {
    var a = ida.split('-').map(Number), b = regreso.split('-').map(Number);
    noches = Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  } else {
    noches = Math.round(rpNumero_(nochesHotel));
  }
  return !(noches > 1) ? 1 : noches <= 5 ? 2 : 3;
}

/** ¿Ya se buscó ese 'ID|MOMENTO' con ese equipaje (0 = sin maleta, 1 = con maleta de mano)? */
function rpHecha_(hechas, clave, nivel) {
  return !!(hechas[clave] && hechas[clave][nivel]);
}

/** Cuándo fue la última búsqueda de ese 'ID|MOMENTO' con ese equipaje (milisegundos; 0 si no hay). */
function rpUltima_(hechas, clave, nivel) {
  var v = hechas[clave] && hechas[clave][nivel];
  return typeof v === 'number' ? v : (v ? 1 : 0);
}

/** Fecha de la hoja → milisegundos (0 si no se entiende). */
function rpMs_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? 0 : v.getTime();
  var t = Date.parse(String(v || ''));
  return isFinite(t) ? t : 0;
}

/**
 * Claves 'ID|MOMENTO' ya buscadas en el formato actual, con el equipaje de cada una, y
 * consultas hechas hoy (para el tope diario). Una búsqueda del formato anterior no
 * cuenta como hecha.
 */
function rpLeerHechas_(hoja) {
  var hechas = {};
  var consultasHoy = 0;
  if (!hoja || hoja.getLastRow() < 2) return { hechas: hechas, consultasHoy: 0 };
  // Solo las columnas que hacen falta (28-oct): con el seguimiento continuo la pestaña crece y
  // TRAMOS (los vuelos y el historial de cada búsqueda) es lo más pesado; corre cada 15 minutos.
  var h = {};
  hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0].forEach(function(x, i) { h[String(x).trim()] = i; });
  var n = hoja.getLastRow() - 1;
  var columna = function(nombre) {
    return h[nombre] === undefined ? null : hoja.getRange(2, h[nombre] + 1, n, 1).getValues();
  };
  var ids = columna('ID SOLICITUD'), momentos = columna('MOMENTO'), formatos = columna('FORMATO');
  var maletas = columna('MALETA DE MANO'), fechas = columna('FECHA BUSQUEDA'), consultas = columna('CONSULTAS');
  var de = function(col, r) { return col ? col[r][0] : ''; };
  var hoy = rpHoy_();
  for (var r = 0; r < n; r++) {
    var id = String(de(ids, r) || '').trim();
    var formato = formatos ? rpNumero_(de(formatos, r)) : 0;
    if (id && formato >= RP_FORMATO) {
      var clave = id + '|' + String(de(momentos, r) || '').trim();
      var nivel = maletas && rpNumero_(de(maletas, r)) > 0 ? 1 : 0;
      hechas[clave] = hechas[clave] || {};
      // La más reciente de cada equipaje (#A98); 1 si la fecha no se entiende (cuenta como hecha).
      hechas[clave][nivel] = Math.max(hechas[clave][nivel] || 0, rpMs_(de(fechas, r)) || 1);
    }
    if (rpFecha_(de(fechas, r)) === hoy) consultasHoy += rpNumero_(de(consultas, r));
  }
  return { hechas: hechas, consultasHoy: consultasHoy };
}

/** #A103: ¿la celda CAMBIO PEDIDO (JSON) es de un cambio de tiquete ya comprado? */
function rpEsCambioComprado_(raw) {
  if (!raw) return false;
  try {
    var o = typeof raw === 'object' ? raw : JSON.parse(String(raw));
    return !!(o && o.v && o.comprado);
  } catch (e) { return false; }
}

/**
 * Solicitudes que toca buscar ahora. Prioridad: COMPRA antes que COTIZACION y,
 * dentro de cada momento, la ida más próxima primero.
 */
function rpCandidatos_(valores, hechas, cfg, ahoraMs) {
  var h = {};
  valores[0].forEach(function(x, i) { var k = String(x == null ? '' : x).trim(); if (k && h[k] === undefined) h[k] = i; });
  var celda = function(fila, nombre) { return h[nombre] === undefined ? '' : fila[h[nombre]]; };
  var hoy = rpHoy_();
  var out = [];
  for (var r = 1; r < valores.length; r++) {
    var fila = valores[r];
    var id = String(celda(fila, 'ID RESPUESTA') || '').trim();
    if (!id) continue;
    if (String(celda(fila, 'MODO_SOLICITUD') || '').trim() === 'SOLO_HOSPEDAJE') continue;
    // #A103: un cambio de un tiquete ya comprado lleva solo el costo del cambio (penalidad y diferencia
    // de tarifa): compararlo con el precio de un tiquete en Google no tiene sentido.
    if (rpEsCambioComprado_(celda(fila, 'CAMBIO PEDIDO (JSON)'))) continue;
    var origen = cpCiudad(celda(fila, 'CIUDAD ORIGEN'));
    var destino = cpCiudad(celda(fila, 'CIUDAD DESTINO'));
    var ida = rpFecha_(celda(fila, 'FECHA IDA'));
    if (!origen || !destino || !ida || ida < hoy) continue;
    var estado = String(celda(fila, 'STATUS') || '').trim();
    var ev = rpEventos_(celda(fila, 'EVENTOS_JSON'));
    var base = {
      id: id,
      estado: estado,
      viaje: {
        id: id, origen: origen, destino: destino, ida: ida, regreso: rpFecha_(celda(fila, 'FECHA VUELTA')),
        pasajeros: String(Math.max(1, Math.round(rpNumero_(celda(fila, '# PERSONAS QUE VIAJAN'))) || 1)),
        horaIda: rpHora_(celda(fila, 'HORA LLEGADA VUELO IDA')),
        horaRegreso: rpHora_(celda(fila, 'HORA LLEGADA VUELO VUELTA')),
        // #A134: el regreso puede llegar a otra ciudad (vacía = al origen).
        ciudadRegreso: cpCiudad(celda(fila, 'CIUDAD REGRESO')) || '',
        internacional: String(celda(fila, 'ES INTERNACIONAL') || '').trim().toUpperCase() === 'SI'
      },
      cotizado: rpNumero_(celda(fila, 'COSTO_FINAL_TIQUETES')),
      aerolinea: String(celda(fila, 'AEROLINEA') || '').trim(),
      aerolineaRegreso: String(celda(fila, 'AEROLINEA REGRESO') || '').trim(),
      canal: String(celda(fila, 'CANAL DE COMPRA') || '').trim(),
      // La registrada por el área de compras; si falta, la recomendada; si tampoco, la que
      // corresponde por las noches del viaje (#A97), como la compara el dashboard.
      tarifa: rpTarifa_(celda(fila, 'TIPO DE COMPRA DE TKT')) || rpTarifa_(celda(fila, 'TARIFA RECOMENDADA')) ||
        rpTarifaPorNoches_(ida, rpFecha_(celda(fila, 'FECHA VUELTA')), celda(fila, '# NOCHES (AUTOMÁTICO)'))
    };
    base.maletas = base.tarifa >= 2 ? Number(base.viaje.pasajeros) : 0;
    var nivel = base.maletas > 0 ? 1 : 0;
    // #A97: además, el otro equipaje (dos precios por vuelo) en los momentos de DOS_NIVELES.
    // #A98: los dos tienen que ser del mismo momento: si la del otro equipaje es más de 3 h
    // anterior a la del equipaje de la tarifa (o a ahora, si esa aún no se hace), se repite.
    var agregar = function(momento) {
      var clave = id + '|' + momento;
      var principalHecha = rpHecha_(hechas, clave, nivel);
      if (!principalHecha) out.push(rpCopia_(base, momento));
      var dos = cfg.dosNiveles === 'ambos' || cfg.dosNiveles === momento.toLowerCase();
      var referencia = principalHecha ? rpUltima_(hechas, clave, nivel) : ahoraMs;
      var otra = rpUltima_(hechas, clave, 1 - nivel);
      if (dos && (!otra || otra < referencia - RP_PAR_MS)) {
        var extra = rpCopia_(base, momento);
        extra.maletas = nivel ? 0 : Number(base.viaje.pasajeros);
        extra.otroNivel = true;
        out.push(extra);
      }
    };
    if (estado === 'PENDIENTE_APROBACION' && cfg.inicio && ev.costConfirmed && rpFecha_(new Date(ev.costConfirmed)) >= cfg.inicio) {
      agregar('COTIZACION');
    }
    var reservadaHace = ev.reservationRegistered ? ahoraMs - new Date(ev.reservationRegistered).getTime() : null;
    var compra = estado === 'APROBADO' || (estado === 'RESERVADO' && reservadaHace !== null && reservadaHace >= 0 && reservadaHace <= RP_VENTANA_COMPRA_MS);
    if (compra) agregar('COMPRA');
  }
  out.sort(function(a, b) {
    // Primero lo que se compara (el equipaje de la tarifa); el otro equipaje, al final.
    if (!!a.otroNivel !== !!b.otroNivel) return a.otroNivel ? 1 : -1;
    if (a.momento !== b.momento) return a.momento === 'COMPRA' ? -1 : 1;
    return a.viaje.ida < b.viaje.ida ? -1 : a.viaje.ida > b.viaje.ida ? 1 : (a.id < b.id ? -1 : 1);
  });
  return out;
}

function rpCopia_(base, momento) {
  var c = JSON.parse(JSON.stringify(base));
  c.momento = momento;
  return c;
}

// ---------------------------------------------------------------- consulta a SerpApi

function rpError_(tipo, mensaje) { var e = new Error(mensaje); e.tipo = tipo; return e; }

/**
 * Mensaje de error sin direcciones ni clave: los errores de UrlFetchApp traen la URL
 * consultada, y esa URL lleva la clave de SerpApi.
 */
function rpLimpio_(texto, clave) {
  var t = String(texto == null ? '' : texto).replace(/https?:\/\/\S+/g, '[dirección]');
  if (clave) t = t.split(clave).join('***');
  return t.slice(0, 300);
}

/**
 * Una consulta. Lanza CLAVE (401), CUPO (429) o TRANSITORIO (5xx, red, respuesta
 * ilegible: se reintenta en la siguiente ejecución). Un error de la búsqueda en sí
 * (p. ej. sin resultados) vuelve en el JSON y queda escrito en la fila.
 */
function rpConsultar_(params) {
  var resp;
  try {
    resp = UrlFetchApp.fetch(cpUrl(params), { muteHttpExceptions: true });
  } catch (e) {
    throw rpError_('TRANSITORIO', 'Sin conexión con SerpApi: ' + rpLimpio_(e && e.message ? e.message : e, params.api_key));
  }
  var code = resp.getResponseCode();
  var json = null;
  try { json = JSON.parse(resp.getContentText()); } catch (e) { json = null; }
  if (code === 401) throw rpError_('CLAVE', 'SerpApi rechazó la clave (HTTP 401). Revise SERPAPI_KEY.');
  if (code === 429) throw rpError_('CUPO', (json && json.error) || 'SerpApi no tiene búsquedas disponibles (HTTP 429).');
  if (code >= 500 || !json) throw rpError_('TRANSITORIO', 'Respuesta inválida de SerpApi (HTTP ' + code + ').');
  return json;
}

/** Búsquedas que le quedan a la cuenta (la consulta es gratis). null si no se pudo saber. */
function rpQuedan_(clave) {
  try {
    var r = UrlFetchApp.fetch('https://serpapi.com/account.json?api_key=' + encodeURIComponent(clave), { muteHttpExceptions: true });
    if (r.getResponseCode() === 401) throw rpError_('CLAVE', 'SerpApi rechazó la clave (HTTP 401). Revise SERPAPI_KEY.');
    var j = JSON.parse(r.getContentText());
    if (j.error) throw rpError_('CLAVE', 'SerpApi: ' + j.error);
    return typeof j.total_searches_left === 'number' ? j.total_searches_left : j.plan_searches_left;
  } catch (e) {
    if (e.tipo) throw e;
    return null;
  }
}

/** 'Copa Airlines' y 'COPA' son la misma; 'Aeroméxico' y 'Aeromexico' también. */
function rpClaveAerolinea_(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\b(airlines?|lineas aereas)\b/g, '').replace(/\s+/g, ' ').trim();
}

/** Lo más barato de la aerolínea que registró Laura: en el día y cerca de la hora pedida (±2 h). */
function rpMismaAerolinea_(opciones, aerolinea, horaIda) {
  var k = rpClaveAerolinea_(aerolinea);
  var res = { dia: null, cerca: null };
  if (!k || k === 'varias aerolineas') return res;
  var pref = horaIda ? cpMinutos(horaIda) : null;
  (opciones || []).forEach(function(o) {
    if (o.precio === null || rpClaveAerolinea_(o.aerolinea) !== k) return;
    if (!res.dia || o.precio < res.dia.precio) res.dia = o;
    var m = cpMinutos(o.salida);
    if (pref !== null && m !== null && Math.abs(m - pref) <= 120 && (!res.cerca || o.precio < res.cerca.precio)) res.cerca = o;
  });
  return res;
}

var rpHoraDe_ = function(s) { return (String(s || '').match(/\d{1,2}:\d{2}/) || [''])[0]; };

/** Hora de llegada, con «+1» si llega otro día. */
function rpLlegada_(o) {
  var h = rpHoraDe_(o.llegada);
  return h && String(o.llegada).slice(0, 10) !== String(o.salida).slice(0, 10) ? h + ' +1' : h;
}

/** Opción resumida para la hoja: aerolínea, vuelos, salida, llegada y precio. */
function rpOpcion_(o) {
  return o ? { a: o.aerolinea, v: o.vuelos, s: rpHoraDe_(o.salida), l: rpLlegada_(o), p: Math.round(o.precio) } : null;
}

/**
 * Enlace a la misma búsqueda en Google Flights (search_metadata.google_flights_url),
 * para ir a comprar desde el dashboard. Solo direcciones de Google Flights y nunca
 * con la clave; si no, ''.
 */
function rpUrlGoogle_(json, clave) {
  var u = String((json && json.search_metadata && json.search_metadata.google_flights_url) || '');
  if (!/^https:\/\/www\.google\.com\/travel\/flights\?[^\s"'<>]*$/.test(u)) return '';
  if (/api_key/i.test(u) || (clave && u.indexOf(clave) !== -1)) return '';
  return u.slice(0, 1500);
}

/**
 * Historial del precio más barato de Google para esa búsqueda (price_insights.price_history: pares
 * [fecha, precio], unos 60 días atrás), compacto para la hoja: { d: primer día 'AAAA-MM-DD' en
 * Bogotá, p: [precio de cada día desde d; null si ese día no hay] }. null si la respuesta no lo trae.
 * Acepta la fecha en segundos o en milisegundos.
 */
function rpHistorial_(json) {
  var h = json && json.price_insights && json.price_insights.price_history;
  if (!Array.isArray(h) || !h.length) return null;
  var porDia = {};
  h.forEach(function(x) {
    if (!Array.isArray(x) || x.length < 2) return;
    var t = Number(x[0]), precio = Number(x[1]);
    if (!isFinite(t) || t <= 0 || !(precio > 0)) return;
    porDia[Utilities.formatDate(new Date(t < 1e12 ? t * 1000 : t), RP_ZONA, 'yyyy-MM-dd')] = Math.round(precio);
  });
  var dias = Object.keys(porDia).sort();
  if (!dias.length) return null;
  // Si Google trajera más días de la cuenta, se guardan los últimos: los cercanos a la compra son los que importan.
  var ultimo = dias[dias.length - 1];
  var desde = dias[0] < rpSumarDias_(ultimo, 1 - RP_HIST_MAX_DIAS) ? rpSumarDias_(ultimo, 1 - RP_HIST_MAX_DIAS) : dias[0];
  var p = [];
  for (var dia = desde, k = 0; dia <= ultimo && k < RP_HIST_MAX_DIAS; dia = rpSumarDias_(dia, 1), k++) {
    p.push(porDia[dia] === undefined ? null : porDia[dia]);
  }
  return { d: desde, p: p };
}

/** Tramos que se buscan: la ida y, si hay, el regreso con su propia hora y aerolínea. */
function rpTramos_(cand) {
  var v = cand.viaje;
  var t = [{ tramo: 'IDA', origen: v.origen, destino: v.destino, fecha: v.ida, hora: v.horaIda, aerolinea: cand.aerolinea }];
  if (v.regreso) {
    t.push({ tramo: 'REGRESO', origen: v.destino, destino: v.ciudadRegreso || v.origen, fecha: v.regreso, hora: v.horaRegreso,
      aerolinea: cand.aerolineaRegreso || cand.aerolinea });
  }
  return t;
}

/** Consultas que gasta una búsqueda (sin vendedores): una por tramo y la del tiquete redondo internacional. */
function rpConsultasNecesarias_(cand) {
  return rpTramos_(cand).length + (cand.viaje.regreso && cand.viaje.internacional && !cand.viaje.ciudadRegreso ? 1 : 0);
}

/**
 * Vuelos que cuentan para comparar (#A88): si hay vuelos directos, solo los directos
 * (a los viajeros no se les compran vuelos con escala); si no hay, todos.
 */
function rpComparables_(opciones) {
  var conPrecio = (opciones || []).filter(function(o) { return o.precio !== null; });
  var directos = conPrecio.filter(function(o) { return o.escalas === 0; });
  return { lista: directos.length ? directos : conPrecio, soloDirectos: directos.length > 0 };
}

/** El más barato del día y el más barato a la hora pedida (±2 h) de una lista de vuelos. */
function rpElegir_(lista, hora) {
  var pref = hora ? cpMinutos(hora) : null;
  var barato = null, cerca = null;
  lista.forEach(function(o) {
    if (!barato || o.precio < barato.precio) barato = o;
    var m = cpMinutos(o.salida);
    if (pref !== null && m !== null && Math.abs(m - pref) <= 120 && (!cerca || o.precio < cerca.precio)) cerca = o;
  });
  return { barato: barato, cerca: cerca };
}

/**
 * Resumen de una respuesta de Google Flights para la hoja: lo más barato del día, a
 * la hora pedida (±2 h) y con la aerolínea registrada (solo directos si los hay), el
 * rango normal de Google y los vuelos (hasta RP_MAX_OPCIONES: primero los que
 * cuentan, ordenados por hora de salida; después los demás).
 */
function rpResumenTramo_(nombre, params, res, hora, aerolinea, clave) {
  var out = { t: nombre, de: params.departure_id, a: params.arrival_id, f: params.outbound_date, h: hora || '', ar: aerolinea || '' };
  if (params.return_date) out.fr = params.return_date;
  if (!res.ok) {
    out.ok = false;
    out.res = /hasn.t returned any results/i.test(res.error) ? 'SIN_RESULTADOS' : 'ERROR';
    out.err = rpLimpio_(res.error, clave);
    return { tramo: out, refOpt: null };
  }
  var comp = rpComparables_(res.opciones);
  var elegido = rpElegir_(comp.lista, hora);
  var misma = rpMismaAerolinea_(comp.lista, aerolinea, hora);
  var refOpt = elegido.cerca || elegido.barato;
  var g = res.referenciaGoogle;
  out.ok = true;
  out.dir = comp.soloDirectos;
  out.barato = rpOpcion_(elegido.barato);
  out.cerca = rpOpcion_(elegido.cerca);
  out.mismaCerca = rpOpcion_(misma.cerca);
  out.mismaDia = rpOpcion_(misma.dia);
  out.ref = refOpt ? Math.round(refOpt.precio) : null;
  out.refCerca = !!elegido.cerca;
  out.rango = g.rangoTipico ? g.rangoTipico.map(Math.round).join('-') : '';
  out.nivel = g.nivel || '';
  out.total = res.opciones.length;
  var cuenta = function(o) { return comp.lista.indexOf(o) !== -1 ? 0 : 1; };
  out.ops = res.opciones.filter(function(o) { return o.precio !== null; })
    .sort(function(x, y) { return cuenta(x) - cuenta(y) || x.precio - y.precio; })
    .slice(0, RP_MAX_OPCIONES)
    .sort(function(x, y) { return cuenta(x) - cuenta(y) || (cpMinutos(x.salida) || 0) - (cpMinutos(y.salida) || 0) || x.precio - y.precio; })
    .map(function(o) { return [o.aerolinea, o.vuelos, rpHoraDe_(o.salida), rpLlegada_(o), o.escalas, o.duracionMin || '', Math.round(o.precio)]; });
  var porAerolinea = {};
  res.porAerolinea.forEach(function(a) { porAerolinea[a.aerolinea] = Math.round(a.masBarata.precio); });
  return { tramo: out, refOpt: refOpt, porAerolinea: porAerolinea };
}

/** Busca un candidato. Devuelve la fila a escribir y cuántas consultas gastó. */
function rpBuscar_(cand, cfg) {
  var t0 = Date.now();
  var v = cand.viaje;
  var fila = {
    'FECHA BUSQUEDA': new Date(), 'MOMENTO': cand.momento, 'ID SOLICITUD': cand.id, 'ESTADO': cand.estado,
    'ORIGEN': v.origen, 'DESTINO': v.destino, 'FECHA IDA': v.ida, 'FECHA REGRESO': v.regreso || '',
    'PASAJEROS': Number(v.pasajeros), 'HORA PEDIDA': v.horaIda || '', 'HORA REGRESO PEDIDA': v.horaRegreso || '',
    'COSTO TIQUETES COTIZADO': cand.cotizado || '', 'AEROLINEA REGISTRADA': cand.aerolinea, 'CANAL REGISTRADO': cand.canal,
    'AEROLINEA REGRESO REGISTRADA': cand.aerolineaRegreso || '',
    'FORMATO': RP_FORMATO, 'CONSULTAS': 0,
    'TARIFA': cand.tarifa ? 'TIPO ' + cand.tarifa : '', 'MALETA DE MANO': cand.maletas || 0
  };
  var detalle = [];
  var cerrar = function() {
    if (detalle.length) fila['DETALLE'] = detalle.join(' · ');
    fila['SEGUNDOS'] = Math.round((Date.now() - t0) / 100) / 10;
    return fila;
  };
  var tramos = rpTramos_(cand);
  try {
    cpAeropuertos(v.origen);
    cpAeropuertos(v.destino);
  } catch (e) {
    fila['RESULTADO'] = 'SIN_AEROPUERTO';
    fila['DETALLE'] = String(e && e.message ? e.message : e);
    return fila;
  }

  // Un tramo por consulta (solo ida), con la hora y la aerolínea de ese tramo.
  var hechos = tramos.map(function(t) {
    var params = cpParametros({ origen: t.origen, destino: t.destino, ida: t.fecha, pasajeros: v.pasajeros }, cfg.clave, {});
    if (cand.maletas) params.bags = String(cand.maletas);
    var json = rpConsultar_(params);
    fila['CONSULTAS']++;
    var r = rpResumenTramo_(t.tramo, params, cpResumir(json, { horaIda: t.hora }), t.hora, t.aerolinea, cfg.clave);
    r.params = params;
    var url = rpUrlGoogle_(json, cfg.clave);
    if (url) r.tramo.url = url;
    var hist = r.tramo.ok ? rpHistorial_(json) : null;
    if (hist) r.tramo.hist = hist;
    return r;
  });
  fila['AEROPUERTOS'] = hechos[0].params.departure_id + ' → ' + hechos[0].params.arrival_id;
  var legs = hechos.map(function(h) { return h.tramo; });
  var fallido = legs.filter(function(l) { return !l.ok; })[0];
  if (fallido) {
    fila['RESULTADO'] = fallido.res;
    detalle.push((legs.length > 1 ? (fallido.t === 'IDA' ? 'Ida: ' : 'Regreso: ') : '') + fallido.err);
    fila['TRAMOS'] = JSON.stringify(legs);
    return cerrar();
  }

  // Totales del viaje = suma de los tramos ('' si a algún tramo le falta el dato).
  var suma = function(get) {
    var s = 0;
    for (var i = 0; i < legs.length; i++) {
      var x = get(legs[i]);
      if (typeof x !== 'number') return '';
      s += x;
    }
    return s;
  };
  var junta = function(get) { return legs.map(function(l) { return get(l) || '—'; }).join(' / '); };
  var todos = function(k) { return legs.every(function(l) { return !!l[k]; }); };
  fila['MAS BARATO'] = suma(function(l) { return l.barato && l.barato.p; });
  fila['AEROLINEA MAS BARATA'] = todos('barato') ? junta(function(l) { return l.barato.a; }) : '';
  fila['SALIDA MAS BARATA'] = todos('barato') ? junta(function(l) { return l.barato.s; }) : '';
  fila['MAS BARATO CERCA HORA'] = suma(function(l) { return l.cerca && l.cerca.p; });
  fila['AEROLINEA CERCA HORA'] = todos('cerca') ? junta(function(l) { return l.cerca.a; }) : '';
  fila['SALIDA CERCA HORA'] = todos('cerca') ? junta(function(l) { return l.cerca.s; }) : '';
  fila['VUELO CERCA HORA'] = todos('cerca') ? junta(function(l) { return l.cerca.v; }) : '';
  fila['MISMA AEROLINEA CERCA HORA'] = suma(function(l) { return l.mismaCerca && l.mismaCerca.p; });
  fila['MISMA AEROLINEA DIA'] = suma(function(l) { return l.mismaDia && l.mismaDia.p; });
  fila['MISMA AEROLINEA'] = suma(function(l) { var o = l.mismaCerca || l.mismaDia; return o && o.p; });
  fila['REFERENCIA'] = suma(function(l) { return l.ref; });
  var aLaHora = legs.filter(function(l) { return l.refCerca; }).length;
  fila['REFERENCIA A LA HORA'] = aLaHora === legs.length ? 'SI' : aLaHora ? 'PARCIAL' : 'NO';
  fila['REFERENCIA TIPO'] = 'TRAMOS';
  var porAerolinea = {};
  hechos.forEach(function(h) { porAerolinea[h.tramo.t] = h.porAerolinea; });
  fila['PRECIOS POR AEROLINEA'] = JSON.stringify(porAerolinea);
  fila['RANGO TIPICO'] = junta(function(l) { return l.rango; });
  fila['NIVEL GOOGLE'] = junta(function(l) { return l.nivel; });
  fila['RESULTADO'] = 'OK';

  // Internacional de ida y vuelta: el tiquete redondo suele costar menos que dos
  // tiquetes de solo ida. Se busca también y la referencia es el más barato.
  // Con el regreso a otra ciudad (#A134) no hay tiquete redondo que buscar.
  if (v.regreso && v.internacional && !v.ciudadRegreso) {
    try {
      var pr = cpParametros(v, cfg.clave, {});
      if (cand.maletas) pr.bags = String(cand.maletas);
      var jr = rpConsultar_(pr);
      fila['CONSULTAS']++;
      var rr = rpResumenTramo_('IDA Y VUELTA', pr, cpResumir(jr, v), v.horaIda, cand.aerolinea, cfg.clave);
      var urlRt = rpUrlGoogle_(jr, cfg.clave);
      if (urlRt) rr.tramo.url = urlRt;
      var histRt = rr.tramo.ok ? rpHistorial_(jr) : null;
      if (histRt) rr.tramo.hist = histRt;
      legs.push(rr.tramo);
      if (rr.tramo.ok && rr.tramo.ref) {
        fila['IDA Y VUELTA JUNTOS'] = rr.tramo.ref;
        if (fila['REFERENCIA'] === '' || rr.tramo.ref < fila['REFERENCIA']) {
          fila['REFERENCIA'] = rr.tramo.ref;
          fila['REFERENCIA TIPO'] = 'IDA Y VUELTA';
          fila['REFERENCIA A LA HORA'] = rr.tramo.refCerca ? 'SI' : 'NO';
        }
      }
    } catch (e) {
      if (e.tipo === 'CLAVE' || e.tipo === 'CUPO') throw e;
      detalle.push('Ida y vuelta en un solo tiquete no disponible: ' + rpLimpio_(e && e.message ? e.message : e, cfg.clave));
    }
  }

  // Vendedores (opcional): quién vende el vuelo de referencia de cada tramo.
  var conVendedores = cfg.vendedores === 'ambos' || cfg.vendedores === cand.momento.toLowerCase();
  if (conVendedores) {
    try {
      var ventas = [];
      var aviatur = 0;
      var aviaturEnTodos = true;
      hechos.forEach(function(h) {
        var o = h.refOpt;
        if (!o || !o.bookingToken) { aviaturEnTodos = false; return; }
        var lista = cpVendedores(rpConsultar_(Object.assign({}, h.params, { booking_token: o.bookingToken })));
        fila['CONSULTAS']++;
        h.tramo.vend = lista.map(function(x) { return { v: x.vendedor, p: Math.round(x.precio), a: x.esAerolinea }; });
        h.tramo.vend.forEach(function(x) { ventas.push({ t: h.tramo.t, v: x.v, p: x.p, a: x.a }); });
        var av = lista.filter(function(x) { return /aviatur/i.test(x.vendedor); })[0];
        if (av) aviatur += Math.round(av.precio); else aviaturEnTodos = false;
      });
      fila['VENDEDORES'] = JSON.stringify(ventas);
      fila['AVIATUR EN GOOGLE'] = aviaturEnTodos && ventas.length ? aviatur : '';
    } catch (e) {
      if (e.tipo === 'CLAVE' || e.tipo === 'CUPO') throw e;
      detalle.push('Vendedores no disponibles: ' + rpLimpio_(e && e.message ? e.message : e, cfg.clave));
    }
  }
  fila['TRAMOS'] = JSON.stringify(legs);
  return cerrar();
}

// ---------------------------------------------------------------- pestañas

function rpAbrir_(cfg) {
  if (!cfg.hojaId) throw new Error('Falta la propiedad SPREADSHEET_ID (el ID de la hoja de la base de datos).');
  var ss = SpreadsheetApp.openById(cfg.hojaId);
  var base = ss.getSheetByName(RP_HOJA_SOLICITUDES);
  if (!base) throw new Error('No se encontró la hoja «' + RP_HOJA_SOLICITUDES + '» en el archivo ' + cfg.hojaId + '.');
  return { ss: ss, base: base };
}

/** Crea las dos pestañas si faltan: ocultas y con aviso si alguien intenta editarlas. */
function rpPestanas_(ss) {
  var hoja = ss.getSheetByName(RP_HOJA);
  if (!hoja) {
    hoja = ss.insertSheet(RP_HOJA);
    hoja.protect().setDescription('La escribe el rastreo de precios (#A84). No editar.').setWarningOnly(true);
    hoja.hideSheet();
  }
  if (hoja.getLastRow() === 0) {
    hoja.getRange(1, 1, 1, RP_ENCABEZADOS.length).setValues([RP_ENCABEZADOS]).setFontWeight('bold');
    hoja.setFrozenRows(1);
  } else {
    // Pestaña de una versión anterior: las columnas nuevas van al final (#A86).
    var actuales = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0].map(function(x) { return String(x).trim(); });
    var faltan = RP_ENCABEZADOS.filter(function(k) { return actuales.indexOf(k) === -1; });
    if (faltan.length) hoja.getRange(1, actuales.length + 1, 1, faltan.length).setValues([faltan]).setFontWeight('bold');
  }
  var estado = ss.getSheetByName(RP_HOJA_ESTADO);
  if (!estado) {
    estado = ss.insertSheet(RP_HOJA_ESTADO);
    estado.protect().setDescription('La escribe el rastreo de precios (#A84). No editar.').setWarningOnly(true);
    estado.hideSheet();
  }
  return { hoja: hoja, estado: estado };
}

function rpEscribirFila_(hoja, fila) {
  var enc = hoja.getRange(1, 1, 1, hoja.getLastColumn()).getValues()[0].map(function(x) { return String(x).trim(); });
  hoja.appendRow(enc.map(function(k) {
    var v = fila[k];
    if (v === undefined || v === null) return '';
    // Texto literal: fechas y horas como texto, y nada que Sheets lea como fórmula.
    if (typeof v === 'string' && v && (RP_TEXTO[k] || /^[=+\-@]/.test(v))) return "'" + v;
    return v;
  }));
}

/**
 * Conteo por mes (#A138, medición del uso): { 'AAAA-MM': { corridas, ok, error, sin_resultados, sin_aeropuerto,
 * transitorias, sin_cupo, tope_diario, clave_invalida, sin_configurar } }. Vive en la fila «CONTEO POR MES» de esta
 * misma pestaña (el rastreo sigue escribiendo solo sus dos pestañas). Se guardan los últimos 15 meses.
 */
var RP_CONTEO_FILA = 'CONTEO POR MES';
var RP_CONTEO_MESES = 15;

function rpLeerConteo_(estado) {
  try {
    if (!estado || estado.getLastRow() < 1) return {};
    var filas = estado.getRange(1, 1, estado.getLastRow(), 2).getValues();
    for (var i = 0; i < filas.length; i++) {
      if (String(filas[i][0]).trim() === RP_CONTEO_FILA) {
        var c = JSON.parse(String(filas[i][1] || '{}'));
        return c && typeof c === 'object' ? c : {};
      }
    }
  } catch (e) { /* ilegible: se empieza de nuevo */ }
  return {};
}

/** Suma lo de esta corrida al mes en curso. */
function rpSumarConteo_(conteo, corrida) {
  var mes = rpHoy_().slice(0, 7);
  var m = conteo[mes] || (conteo[mes] = {});
  Object.keys(corrida).forEach(function(k) { if (corrida[k]) m[k] = (m[k] || 0) + corrida[k]; });
  var meses = Object.keys(conteo).sort();
  while (meses.length > RP_CONTEO_MESES) delete conteo[meses.shift()];
  return conteo;
}

function rpEscribirEstado_(estado, datos) {
  // #A138: el conteo por mes se conserva aunque quien escriba el estado no lo traiga.
  var conteo = datos.conteo !== undefined ? datos.conteo : rpLeerConteo_(estado);
  var filas = [
    ['ULTIMA EJECUCION', new Date()],
    ['ESTADO', datos.estado],
    ['DETALLE', datos.detalle || ''],
    ['INICIO ESTUDIO', datos.inicio || ''],
    ['FIN ESTUDIO', datos.fin || ''],
    ['BUSQUEDAS EN ESTA EJECUCION', datos.buscadas || 0],
    ['CONSULTAS HOY', datos.consultasHoy || 0],
    ['PENDIENTES', datos.pendientes || 0],
    ['QUEDAN EN SERPAPI', datos.quedan === null || datos.quedan === undefined ? '' : datos.quedan],
    ['VENDEDORES', datos.vendedores || 'no'],
    ['CADA (MINUTOS)', RP_MINUTOS]
  ];
  if (conteo && Object.keys(conteo).length) filas.push([RP_CONTEO_FILA, JSON.stringify(conteo)]);
  estado.clearContents();
  estado.getRange(1, 1, filas.length, 2).setValues(filas);
}

// ---------------------------------------------------------------- ejecución

/** Disparador cada 15 minutos (lo instala activarRastreo). */
function rastrearPrecios() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { estado: 'OCUPADO' };
  try {
    return rpEjecutar_(Date.now());
  } finally {
    lock.releaseLock();
  }
}

function rpEjecutar_(ahoraMs) {
  var cfg = rpConfig_();
  var t0 = Date.now();
  var abierto = rpAbrir_(cfg);
  var tabs = rpPestanas_(abierto.ss);
  var info = { inicio: cfg.inicio, fin: cfg.fin, vendedores: cfg.vendedores, buscadas: 0, pendientes: 0, quedan: null };
  // #A138: lo de esta corrida, para el conteo por mes (búsquedas que funcionan, fallan o no se pudieron hacer).
  var corrida = { corridas: 1 };
  var porEstado = { 'SIN CUPO': 'sin_cupo', 'TOPE DIARIO': 'tope_diario', 'CLAVE INVALIDA': 'clave_invalida', 'SIN CONFIGURAR': 'sin_configurar' };
  var terminar = function(estado, detalle) {
    info.estado = estado;
    info.detalle = detalle;
    if (porEstado[estado]) corrida[porEstado[estado]] = 1;
    info.conteo = rpSumarConteo_(rpLeerConteo_(tabs.estado), corrida);
    rpEscribirEstado_(tabs.estado, info);
    console.log('rastrearPrecios: ' + estado + (detalle ? ' — ' + detalle : '') + ' · buscadas ' + info.buscadas + ', pendientes ' + info.pendientes);
    return info;
  };
  if (!cfg.clave) return terminar('SIN CONFIGURAR', 'Falta la propiedad SERPAPI_KEY.');
  if (!cfg.inicio) return terminar('SIN CONFIGURAR', 'Falta INICIO_ESTUDIO: ejecute activarRastreo().');
  if (cfg.fin && rpHoy_() > cfg.fin) return terminar('TERMINADO', 'El rastreo terminó el ' + cfg.fin + ' (FIN_ESTUDIO). Para seguir, ejecute activarRastreo().');

  var leidas = rpLeerHechas_(tabs.hoja);
  info.consultasHoy = leidas.consultasHoy;
  var valores = abierto.base.getRange(1, 1, abierto.base.getLastRow(), abierto.base.getLastColumn()).getValues();
  var candidatos = rpCandidatos_(valores, leidas.hechas, cfg, ahoraMs);
  info.pendientes = candidatos.length;
  if (!candidatos.length) return terminar('ACTIVO', 'Sin solicitudes nuevas para buscar.');

  try {
    info.quedan = rpQuedan_(cfg.clave);
  } catch (e) {
    return terminar('CLAVE INVALIDA', e.message);
  }

  var gastadas = 0;
  for (var i = 0; i < candidatos.length; i++) {
    if (info.buscadas >= cfg.maxPorEjecucion || Date.now() - t0 > RP_TIEMPO_MAX_MS) break;
    var necesarias = rpConsultasNecesarias_(candidatos[i]);
    if (info.consultasHoy + necesarias > cfg.maxDia) return terminar('TOPE DIARIO', 'Se alcanzó el tope de ' + cfg.maxDia + ' consultas de hoy; sigue mañana.');
    if (info.quedan !== null && info.quedan - gastadas - necesarias < cfg.reserva) {
      return terminar('SIN CUPO', 'A la cuenta de SerpApi le quedan ' + (info.quedan - gastadas) + ' búsquedas (reserva mínima ' + cfg.reserva + ').');
    }
    var fila;
    try {
      fila = rpBuscar_(candidatos[i], cfg);
    } catch (e) {
      if (e.tipo === 'CLAVE') return terminar('CLAVE INVALIDA', e.message);
      if (e.tipo === 'CUPO') return terminar('SIN CUPO', e.message);
      // Transitorio: no se escribe nada y se reintenta en la siguiente ejecución.
      corrida.transitorias = (corrida.transitorias || 0) + 1;
      console.warn('rastrearPrecios: ' + candidatos[i].id + ' ' + candidatos[i].momento + ': ' + e.message);
      continue;
    }
    rpEscribirFila_(tabs.hoja, fila);
    var res = String(fila['RESULTADO'] || '').toLowerCase();
    if (res) corrida[res] = (corrida[res] || 0) + 1;
    info.buscadas++;
    info.pendientes--;
    gastadas += fila['CONSULTAS'] || 0;
    info.consultasHoy += fila['CONSULTAS'] || 0;
  }
  return terminar('ACTIVO', info.pendientes ? 'Quedan ' + info.pendientes + ' por buscar en la siguiente ejecución.' : '');
}

// ---------------------------------------------------------------- funciones para el editor

/**
 * Revisa la configuración sin gastar búsquedas: la hoja, la clave y qué solicitudes
 * buscaría ahora. Ejecútela antes de activarRastreo (la primera vez pide permisos).
 */
function probarConfiguracion() {
  var cfg = rpConfig_();
  var lineas = [];
  if (!cfg.clave) throw new Error('Falta la propiedad SERPAPI_KEY.');
  var abierto = rpAbrir_(cfg);
  lineas.push('✓ Hoja: «' + abierto.ss.getName() + '», ' + (abierto.base.getLastRow() - 1) + ' filas en «' + RP_HOJA_SOLICITUDES + '».');
  var quedan = rpQuedan_(cfg.clave);
  lineas.push('✓ Clave de SerpApi válida. Quedan ' + (quedan === null ? '¿?' : quedan) + ' búsquedas este mes.');
  var hoja = abierto.ss.getSheetByName(RP_HOJA);
  var hechas = rpLeerHechas_(hoja).hechas;
  var valores = abierto.base.getRange(1, 1, abierto.base.getLastRow(), abierto.base.getLastColumn()).getValues();
  var c = rpCandidatos_(valores, hechas, { inicio: cfg.inicio || rpHoy_(), dosNiveles: cfg.dosNiveles }, Date.now());
  lineas.push('Buscaría ahora ' + c.length + ' solicitud(es):');
  c.slice(0, 20).forEach(function(x) {
    lineas.push('  ' + x.id + ' ' + x.momento + ' · ' + x.viaje.origen + ' → ' + x.viaje.destino + ' · ida ' + x.viaje.ida +
      (x.viaje.regreso ? ', regreso ' + x.viaje.regreso : '') + ' · ' + x.viaje.pasajeros + ' pasajero(s) · ' +
      (x.tarifa ? 'TIPO ' + x.tarifa + (x.maletas ? ', con maleta de mano' : ', sin maleta') : 'sin tarifa, sin maleta') +
      (x.otroNivel ? ' (otro equipaje, para los dos precios por vuelo)' : '') + ' · ' +
      rpConsultasNecesarias_(x) + ' consulta(s)');
  });
  lineas.push(cfg.inicio ? 'Seguimiento desde el ' + cfg.inicio + (cfg.fin ? ' hasta el ' + cfg.fin : ', sin fecha de fin') + '.' : 'El rastreo aún no está activo: ejecute activarRastreo().');
  console.log(lineas.join('\n'));
  return lineas.join('\n');
}

/**
 * Fija el inicio (si falta), crea las pestañas, instala el disparador y hace la primera pasada.
 * Seguimiento continuo (28-oct): no pone fecha de fin y quita una que ya pasó (la del estudio del
 * 7 al 21-oct), así basta ejecutarla para reactivar el rastreo. Una FIN_ESTUDIO futura se respeta.
 */
function activarRastreo() {
  var p = PropertiesService.getScriptProperties();
  var cfg = rpConfig_();
  if (!cfg.clave) throw new Error('Falta la propiedad SERPAPI_KEY.');
  var abierto = rpAbrir_(cfg);
  if (!cfg.inicio) p.setProperty('INICIO_ESTUDIO', rpHoy_());
  if (cfg.fin && rpHoy_() > cfg.fin) p.deleteProperty('FIN_ESTUDIO');
  rpPestanas_(abierto.ss);
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === RP_FUNCION) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger(RP_FUNCION).timeBased().everyMinutes(RP_MINUTOS).create();
  var r = rastrearPrecios();
  var fin = p.getProperty('FIN_ESTUDIO');
  var msg = 'Rastreo activo cada ' + RP_MINUTOS + ' minutos desde el ' + p.getProperty('INICIO_ESTUDIO') + (fin ? ' hasta el ' + fin : ', sin fecha de fin') +
    '. Primera pasada: ' + (r.buscadas || 0) + ' búsqueda(s), estado ' + r.estado + (r.detalle ? ' (' + r.detalle + ')' : '') + '.';
  console.log(msg);
  return msg;
}

/** Quita el disparador. Las pestañas y lo buscado se conservan. */
function desactivarRastreo() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === RP_FUNCION) { ScriptApp.deleteTrigger(t); n++; }
  });
  var msg = 'Rastreo desactivado (' + n + ' disparador eliminado). Lo buscado sigue en la pestaña «' + RP_HOJA + '».';
  console.log(msg);
  return msg;
}
