/**
 * Propone la solicitud de cada factura con la regla de la app (utils/invoiceMatch.ts). Lo usa medir_asociacion.py (#A144).
 *
 * Uso: node tools/lector-facturas/asociar-ts.cjs <textos.json> <solicitudes.json> <salida.json>
 * textos.json: { "<archivo>.pdf": { text, date } } (de texto-pdf.cjs); solicitudes.json: [MatchRequest]. Todo FUERA del repositorio.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..', '..');
const [textos, solicitudes, salida] = process.argv.slice(2);
if (!salida) { console.error('Uso: node tools/lector-facturas/asociar-ts.cjs <textos.json> <solicitudes.json> <salida.json>'); process.exit(1); }
const src = esbuild.buildSync({ entryPoints: [path.join(ROOT, 'utils/invoiceMatch.ts')], bundle: true, format: 'cjs', platform: 'node', write: false });
const mod = { exports: {} };
new Function('module', 'exports', 'require', src.outputFiles[0].text)(mod, mod.exports, require);
const { extractInvoiceRefs, matchInvoice } = mod.exports;
const T = JSON.parse(fs.readFileSync(textos, 'utf8'));
const reqs = JSON.parse(fs.readFileSync(solicitudes, 'utf8'));
const out = {};
for (const [k, v] of Object.entries(T)) out[k] = matchInvoice(extractInvoiceRefs(v.text || ''), v.date || null, reqs);
fs.writeFileSync(salida, JSON.stringify(out));
console.log('Propuestas:', Object.keys(out).length);
