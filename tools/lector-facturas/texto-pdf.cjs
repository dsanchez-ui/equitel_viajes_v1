/**
 * Texto y lectura de cada PDF de una carpeta, con el lector de la app (utils/pdfText.ts + utils/invoiceReader.ts).
 * Lo usa medir_asociacion.py (etapa 2 de #A143).
 *
 * Uso: node tools/lector-facturas/texto-pdf.cjs <carpeta con los PDF> <salida.json>
 * La carpeta y la salida van FUERA del repositorio: las facturas traen nombres y cédulas.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..', '..');
const [dir, salida] = process.argv.slice(2);
if (!dir || !salida) { console.error('Uso: node tools/lector-facturas/texto-pdf.cjs <carpeta con los PDF> <salida.json>'); process.exit(1); }

const load = (rel) => {
  const src = esbuild.buildSync({ entryPoints: [path.join(ROOT, rel)], bundle: true, format: 'cjs', platform: 'node', write: false });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', src.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
};

(async () => {
  const { pdfText } = load('utils/pdfText.ts');
  const { readInvoiceText } = load('utils/invoiceReader.ts');
  const out = {};
  for (const f of fs.readdirSync(dir).filter((x) => /\.pdf$/i.test(x))) {
    try {
      const text = await pdfText(new Uint8Array(fs.readFileSync(path.join(dir, f))));
      const r = readInvoiceText(text);
      out[f] = { text, ok: r.ok, reason: r.reason || '', number: r.number, date: r.date, total: r.total };
    } catch (e) {
      out[f] = { text: '', ok: false, reason: String(e), number: null, date: null, total: null };
    }
  }
  fs.writeFileSync(salida, JSON.stringify(out));
  console.log('PDF leídos:', Object.keys(out).length);
})();
