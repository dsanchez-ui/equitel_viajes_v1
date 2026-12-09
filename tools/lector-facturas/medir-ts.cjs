/**
 * Mide el lector de la app (utils/invoiceReader.ts + utils/pdfText.ts) con las facturas reales que bajó medir_p0.py.
 *
 * Uso: node tools/lector-facturas/medir-ts.cjs <carpeta de salida de medir_p0.py>
 * La carpeta (fuera del repo) trae los PDF (<fileId>.pdf) y lista.json con lo que escribió el área de compras.
 * Imprime solo IDs y cifras.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..', '..');
const dir = process.argv[2];
if (!dir) { console.error('Uso: node tools/lector-facturas/medir-ts.cjs <carpeta de salida de medir_p0.py>'); process.exit(1); }

(async () => {
  const src = esbuild.buildSync({ entryPoints: [path.join(ROOT, 'utils/invoiceReader.ts')], bundle: true, format: 'cjs', platform: 'node', write: false });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', src.outputFiles[0].text)(mod, mod.exports, require);
  const { readInvoicePdf } = mod.exports;
  const lista = JSON.parse(fs.readFileSync(path.join(dir, 'lista.json'), 'utf8'));
  const res = {};
  const otros = [];
  const add = (k) => { res[k] = (res[k] || 0) + 1; };
  for (const x of lista) {
    const p = path.join(dir, x.fileId + '.pdf');
    if (!fs.existsSync(p)) { add('sin PDF'); continue; }
    const r = await readInvoicePdf(new Uint8Array(fs.readFileSync(p)));
    if (r.total === null) { add('no leída: ' + r.reason); otros.push([x.req, x.espacio, 'no leída', r.reason]); continue; }
    if (r.ok) add('propone (los conceptos suman el total)'); else add('no propone: ' + r.reason);
    const totalOk = Math.abs(r.total - x.total) <= 1;
    const a = Math.abs(r.value - x.valor) <= 1;
    const b = Math.abs(r.value + r.fee - x.valor) <= 1;
    const e = !totalOk ? 'otro total que el escrito' : a ? 'igual a lo escrito · regla A' : b ? 'igual a lo escrito · regla B' : 'mismo total, otro reparto';
    add(e);
    if (r.ok && r.number && r.number !== x.factura) add('propone con otro número que el escrito');
    if (r.ok && r.date && r.date !== x.fecha) add('propone con otra fecha que la escrita');
    if (!totalOk || !r.ok) otros.push([x.req, x.espacio, e, r.ok ? '' : r.reason, { escrito: [x.valor, x.iva, x.total], leido: [r.value, r.total - r.value, r.total], conceptos: [r.iva, r.taxes, r.fee, r.feeIva], lineas: r.lines.map(l => l.kind) }]);
  }
  console.log(lista.length + ' facturas de Aviatur');
  Object.keys(res).sort((p, q) => res[q] - res[p]).forEach(k => console.log(String(res[k]).padStart(5), ' ', k));
  console.log('');
  otros.slice(0, 60).forEach(o => console.log(JSON.stringify(o)));
})();
